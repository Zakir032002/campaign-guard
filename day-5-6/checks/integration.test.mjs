import assert from 'node:assert/strict'
import {execFile,spawnSync} from 'node:child_process'
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {FixtureReader} from '../../day-3-4/src/source.ts'
import {baseline,pilot as priorPilot} from '../../day-3-4/src/samples.ts'
import {processSignal} from '../../day-3-4/src/orchestrate.ts'
import {capture,initProject,openProject,labReview,reopenDeal,START} from '../lab/project.ts'
import {directory,dispose} from '../lab/files.ts'
import {child,projectCrash,scenario} from '../lab/project-trace.ts'
import {approve} from '../src/review.ts'
import {drainApproved,workApproved,restoreApproved,runFor} from '../src/execution.ts'
import {executionReport} from '../src/execution-report.ts'
import {outbox,LEASE} from '../src/outbox.ts'
import {parseReply,wireRequest} from '../src/transport.ts'

const standard=['M1','M2','M3']
const receipt=(r,ref='R-1')=>({action:'SIMULATED_STOP',reference:ref,
  digest:r.parent.ledger.view(r.parent.signal,r.parent.clock())?.fingerprint,members:standard})
async function setup(t, options={}){
  const dir=directory()
  t.after(()=>dispose(dir))
  let now=START
  const r=await initProject(dir,()=>now,options.sample,options.pilot)
  t.after(()=>r.close())
  const run=runFor(r.parent)
  const authorized=options.authorized===false?null:await labReview(r,options.targets??standard)
  return {...r,run,plan:authorized?.plan,setNow:n=>now=n,clock:()=>now}
}
const summary=r=>executionReport(r.plan,r.queue,r.clock())
function expanded(n){
  const sample=baseline(),pilot=structuredClone(priorPilot)
  const o=sample.scope.owners[0], expected=pilot.expectedOwners[0]
  for(let i=1;i<n;i++){
    const id='W'+String(i).padStart(3,'0')
    const mid='MW'+i
    sample.scope.campaigns.push({id,owner:'A',purpose:'prospecting',approved:true})
    o.campaignIds.push(id)
    expected.campaignIds.push(id)
    o.pages[0].members.push({id:mid,owner:'A',campaignId:id,contactId:'C1',state:'active'})
    expected.knownMemberIds.push(mid)
  }
  return {sample,pilot,targets:[...standard,...expected.knownMemberIds.filter(x=>x.startsWith('MW'))]}
}
const stop=(r,fault)=>workApproved({...r,provider:{...r.provider,attempt:j=>r.transport.send(j.owner,j.id,r.transport.make(j),fault)}})

test('actual Day 4 preview remains read-only and a reopening invalidates the execution path',async t=>{
  const r=await setup(t)
  const before=r.parent.ledger.view(r.parent.signal,r.clock())
  assert.equal(before.writeAllowed,false)
  assert.deepEqual(before.candidates,standard)
  assert.deepEqual(r.plan.targets,before.candidates)
  assert.equal(r.db.calls().length,0)
  assert.equal((await reopenDeal(r)).receipt.classification,'REOPENED')
  assert.equal(r.parent.ledger.view(r.parent.signal,r.clock()),null)
  await drainApproved(r)
  assert.equal(r.db.calls().length,0)
  assert.ok(r.queue.states(r.run).every(s=>s.phase==='HELD'))
})

test('preview alone, forged fields, altered digest, wrong tenant or actor, and expiry prevent attempts',async t=>{
  const r=await setup(t,{authorized:false})
  const good=receipt(r)
  assert.equal(await workApproved(r),false)
  for(const [actor,request,parent] of [
    ['other',good,r.parent],['LAB_REVIEWER',{...good,approved:true},r.parent],
    ['LAB_REVIEWER',{...good,digest:'1'.repeat(64)},r.parent],
    ['LAB_REVIEWER',{...good,members:['M1','M1','M2','M3']},r.parent],
    ['LAB_REVIEWER',good,{...r.parent,pilot:{...r.parent.pilot,identity:{...r.parent.pilot.identity,orgId:'OTHER'}}}],
    ['LAB_REVIEWER',good,{...r.parent,reader:{identity:{...r.parent.pilot.identity,actorId:'FOREIGN'},
      source:'SIMULATED',readSignal:()=>{throw new Error('should not read')}}}]
  ])await assert.rejects(approve(parent,r.queue,actor,request))
  assert.equal(r.queue.intents(),0)
  const {plan}=await labReview(r,standard)
  r.setNow(plan.review.expires)
  await drainApproved(r)
  assert.equal(r.db.calls().length,0)
  assert.ok(r.queue.states(r.run).every(s=>s.reason==='EXPIRED_REVIEW'))
  const incomplete=capture()
  incomplete.scope.owners.find(o=>o.owner==='B').inventoryComplete=false
  const gap=await setup(t,{authorized:false,sample:incomplete})
  await assert.rejects(labReview(gap,['M1']),/INCOMPLETE_ROSTER/)
  assert.equal(gap.queue.intents(),0)
  assert.equal(gap.db.calls().length,0)
  const tampered=await setup(t)
  const db=new DatabaseSync(join(tampered.dir,'outbox.sqlite'))
  try{
    const j={...tampered.plan.jobs[0],contact:'C2'}
    db.prepare('UPDATE jobs SET body=? WHERE id=?').run(JSON.stringify(j),j.id)
    await assert.rejects(workApproved(tampered),/TAMPERED_OUTBOX/)
    assert.equal(tampered.db.calls().length,0)
  }finally{db.close()}
})

test('separate enqueuer processes with different deliveries retain one approval and one job set',async t=>{
  const r=await setup(t,{authorized:false})
  const launch=promisify(execFile)
  const results=await Promise.all(['E7','E7R'].map(id=>launch(process.execPath,
    ['--disable-warning=ExperimentalWarning',child,r.dir,'APPROVE',id],{timeout:10_000})))
  assert.deepEqual(results.map(x=>x.stdout.trim()).sort(),['DUPLICATE','QUEUED'])
  const first=r.queue.plan(r.run)
  r.setNow(START+10_000)
  assert.equal((await labReview(r,standard,'R-2')).receipt,'DUPLICATE')
  assert.deepEqual(r.queue.plan(r.run),first)
  assert.equal(r.queue.intents(),1)
  assert.equal(r.queue.states(r.run).length,3)
  assert.equal(r.db.calls().length,0)
  await Promise.all([1,2].map(()=>launch(process.execPath,
    ['--disable-warning=ExperimentalWarning',child,r.dir,'DRAIN'],{timeout:10_000})))
  assert.equal(r.db.calls().length,3)
  assert.equal(new Set(r.db.calls().map(c=>c.job)).size,3)
  assert.ok(r.queue.states(r.run).every(s=>s.phase==='VERIFIED'))
})

test('a real changed binding fences unstarted jobs and leaves a possibly committed effect readable',async t=>{
  const r=await setup(t)
  await stop(r,'AFTER_EFFECT')
  const changed=capture()
  changed.scope.mappingVersion='NEW_MAP'
  const reader=new FixtureReader(r.parent.pilot,changed)
  const replacement={...r.parent,reader}
  const p=(await processSignal({...replacement,deliveryId:'E7',day2Decision:'UNKNOWN'})).preview
  assert.ok(p)
  const outcome=await approve(replacement,r.queue,'LAB_REVIEWER',
    {action:'SIMULATED_STOP',reference:'R-2',digest:p.fingerprint,members:standard})
  assert.equal(outcome.receipt,'CONFLICT')
  assert.deepEqual(r.queue.states(r.run).map(s=>s.phase),['CHECK','HELD','HELD'])
  r.setNow(START+1000)
  await drainApproved(r)
  assert.deepEqual(summary(r).verified,['M1'])
  assert.equal(r.db.calls().length,1)
})

test('a failure after inserting the first job leaves zero intent, job and audit records in a reopened database',async t=>{
  const r=await setup(t,{authorized:false})
  await assert.rejects(approve(r.parent,r.queue,'LAB_REVIEWER',receipt(r),true),/INJECTED_ROLLBACK/)
  const db=new DatabaseSync(join(r.dir,'outbox.sqlite'),{readOnly:true})
  try{
    for(const table of ['intents','jobs','audit','attempts','observations'])
      assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
  }finally{db.close()}
  assert.equal((await labReview(r,standard)).receipt,'QUEUED')
  assert.equal(r.queue.states(r.run).length,3)
})

test('widths 1, 49, 50, 51, and 101 preserve deterministic owner/contact batches under permutation',async t=>{
  for(const n of [1,49,50,51,101]){
    const cfg=expanded(n),r=await setup(t,cfg)
    const a=r.plan.jobs.filter(j=>j.owner==='A')
    const widths=Array.from({length:Math.ceil(n/50)},(_,i)=>Math.min(50,n-i*50))
    assert.deepEqual(a.map(j=>j.pairs.length),widths)
    assert.equal(new Set(a.flatMap(j=>j.pairs.map(p=>p.campaign))).size,n)
    assert.ok(a.every(j=>j.contact==='C1'&&j.pairs.every(p=>p.campaign!=='P2')))
    const reordered=structuredClone(cfg.sample)
    reordered.scope.owners.reverse()
    reordered.scope.links.reverse()
    reordered.scope.campaigns.reverse()
    for(const o of reordered.scope.owners){o.campaignIds.reverse();o.pages[0].members.reverse()}
    const reader=new FixtureReader(cfg.pilot,reordered)
    const original=r.queue.plan(r.run)
    const again=await approve({...r.parent,reader},r.queue,'LAB_REVIEWER',{...receipt(r),members:cfg.targets.reverse()})
    assert.equal(again.receipt,'DUPLICATE')
    assert.deepEqual(again.plan,original)
  }
})

test('captured wire parser rejects extra fields, case-duplicates and atomic mixed or unknown IDs',async t=>{
  const r=await setup(t)
  const [a,b]=r.plan.jobs
  const req=r.transport.make(a)
  for(const malformed of [
    {...req,extra:'DUMMY_SECRET'}, {...req,contentType:'text/plain'},{...req,path:'https://example.invalid'},
    {...req,body:{campaignIds:[...req.body.campaignIds],extra:true}},
    {...req,body:{campaignIds:['junk',...req.body.campaignIds]}},
    {...req,body:{campaignIds:[req.body.campaignIds[0],req.body.campaignIds[0].toUpperCase()]}}
  ])assert.equal(r.transport.send('A',a.id,malformed).status,422)
  assert.equal(r.db.calls().length,0)
  const mixed={...req,body:{campaignIds:[...req.body.campaignIds,...r.transport.make(b).body.campaignIds]}}
  assert.equal(r.transport.send('A',a.id,mixed).body.code,'CAMPAIGN_NOT_FOUND')
  const bogus={...req,body:{campaignIds:[...req.body.campaignIds,'f'.repeat(24)]}}
  assert.equal(r.transport.send('A',a.id,bogus).body.code,'CAMPAIGN_NOT_FOUND')
  assert.ok(r.db.rows().every(m=>m.state==='active'))
  assert.equal(r.transport.send('B',a.id,req).status,404)
  assert.throws(()=>wireRequest('A',['b'.repeat(24)]))
})

test('approval veto, same-pair enrollment drift and new previously empty pairs differ in evidence',async()=>{
  const [veto,drift,fresh]=await Promise.all(['veto','pairDrift','newPair'].map(scenario))
  assert.deepEqual(veto.observed.verified,['M2','M3'])
  assert.deepEqual(veto.observed.manual,['M1','M7','M8'])
  assert.ok(veto.observed.protected.includes('M9'))
  assert.equal(drift.observed.unresolved[0].reason,'PAIR_DRIFT')
  assert.deepEqual(drift.observed.unplanned,['M9'])
  assert.equal(drift.fixtureAudit.providerRequests,2)
  assert.deepEqual(fresh.observed.verified,standard)
  assert.deepEqual(fresh.observed.unplanned,['M9'])
  assert.equal(fresh.observed.status,'PARTIAL')
  assert.equal(fresh.fixtureAudit.effects,3)
  const raced=await scenario('inFlightPairRace')
  assert.equal(raced.fixtureAudit.effects,4)
  assert.equal(raced.observed.status,'UNSAFE')
  assert.deepEqual(raced.observed.unplannedStopped,['M9'])
})

test('owner, campaign, account, mapping, policy, and won drift are checked after enqueue',async t=>{
  for(const fault of ['actor','campaign','account','mapping','policy','won']){
    const r=await setup(t)
    let runtime=r
    if(fault==='actor')r.db.setActor('A','B')
    else if(fault==='campaign')r.db.transfer('P1','B')
    else{
      const c=capture()
      if(fault==='account')c.current.accountId='OTHER'
      if(fault==='mapping')c.scope.mappingVersion='NEXTMAP'
      if(fault==='policy')c.scope.policyVersion='NEXTPOL'
      if(fault==='won')c.current.won=false
      runtime={...r,parent:{...r.parent,reader:new FixtureReader(r.parent.pilot,c)}}
    }
    await drainApproved(runtime)
    assert.equal(r.db.calls().filter(c=>c.owner==='A').length,0)
    assert.deepEqual(summary(r).verified,(fault==='actor'||fault==='campaign')?['M2','M3']:[])
  }
})

test('401/403 isolate the owner and explicit recovery cannot release attempted, revoked or expired jobs',async t=>{
  for(const refusal of ['401','403']){
    const r=await setup(t,expanded(51))
    await stop(r,refusal)
    await drainApproved(r)
    assert.equal(r.db.calls().filter(c=>c.owner==='A').length,1)
    assert.deepEqual(summary(r).verified,['M2','M3'])
    assert.ok(r.queue.states(r.run).filter(x=>x.owner==='A').every(x=>x.reason==='AUTH_REQUIRED'))
    assert.equal(await restoreApproved(r,r.plan.jobs[0].id),false)
  }
  for(const mode of ['recover','revoke','expire']){
    const r=await setup(t)
    r.db.access('B',false)
    await drainApproved(r)
    r.db.access('B',true)
    await drainApproved(r)
    assert.equal(r.db.calls().length,1)
    if(mode==='revoke')r.queue.invalidate(r.run,START+1)
    if(mode==='expire')r.setNow(r.plan.review.expires)
    for(const job of r.plan.jobs.filter(j=>j.owner==='B'))assert.equal(await restoreApproved(r,job.id),mode==='recover')
    await drainApproved(r)
    assert.equal(r.db.calls().length,mode==='recover'?3:1)
  }
})

test('a 429 after a sibling claim blocks its marker, bounds retries, and respects expiry',async t=>{
  const r=await setup(t,expanded(51))
  const sending=Promise.withResolvers(), unthrottle=Promise.withResolvers()
  const preflight=Promise.withResolvers(), proceed=Promise.withResolvers()
  const first=workApproved({...r,provider:{...r.provider,async attempt(j){
    sending.resolve()
    await unthrottle.promise
    return r.transport.send(j.owner,j.id,r.transport.make(j),'429')
  }}})
  await sending.promise
  const sibling=workApproved({...r,provider:{...r.provider,async read(owner){
    preflight.resolve()
    await proceed.promise
    return r.provider.read(owner)
  }}})
  await preflight.promise
  unthrottle.resolve()
  await first
  proceed.resolve()
  await sibling
  assert.equal(r.db.calls().length,1)
  r.setNow(START+5999)
  await drainApproved(r)
  assert.deepEqual(r.db.calls().map(c=>c.owner),['A','B','B'])
  r.setNow(START+6000)
  await drainApproved(r)
  assert.equal(r.db.calls().length,5)
  const reply=header=>({status:429,headers:header,body:{code:'RATE_LIMITED'}})
  for(const header of [{},{'retry-after':'invalid'},{'retry-after':6}])
    assert.equal(parseReply(reply(header),START).delay,5000)
  assert.equal(parseReply(reply({'retry-after':'6'}),START).delay,6000)
  assert.equal(parseReply(reply({'retry-after':new Date(START+8000).toUTCString()}),START).delay,8000)
  assert.equal(parseReply({...reply({}),body:null},START).state,'UNCERTAIN')
  const cap=await setup(t)
  await stop(cap,'429')
  cap.setNow(START+6000)
  await stop(cap,'429')
  cap.setNow(START+30_000)
  await drainApproved(cap)
  assert.equal(cap.db.calls().filter(c=>c.owner==='A').length,2)
  const exp=await setup(t)
  exp.setNow(exp.plan.review.expires-1000)
  await stop(exp,'429')
  exp.setNow(exp.plan.review.expires+6000)
  await drainApproved(exp)
  assert.equal(exp.db.calls().filter(c=>c.owner==='A').length,1)
  assert.equal(exp.queue.states(exp.run)[0].reason,'EXPIRED_REVIEW')
})

test('integrated child exits 84, 85, 86 preserve independent provider and receipt counts across processes',async()=>{
  const claim=await projectCrash('CLAIM'), mark=await projectCrash('MARK'), effect=await projectCrash('EFFECT')
  assert.deepEqual([claim.exit,mark.exit,effect.exit],[84,85,86])
  assert.deepEqual([claim,mark,effect].map(x=>x.before.observed.jobs[0].phase),['CLAIMED','CHECK','CHECK'])
  assert.deepEqual([claim,mark,effect].map(x=>x.before.fixtureAudit.effects),[0,0,1])
  assert.deepEqual([claim,mark,effect].map(x=>x.before.observed.totals.acceptedReceipts),[0,0,0])
  assert.deepEqual([claim,mark,effect].map(x=>x.firstBatchRequests),[1,0,1])
  assert.equal(effect.after.fixtureAudit.providerRequests,3)
  assert.deepEqual(effect.after.observed.verified,standard)
  assert.deepEqual(mark.after.observed.unresolved.map(x=>x.member),['M1'])
  assert.equal(mark.after.observed.unresolved[0].reason,'ACTIVE_OR_UNKNOWN')
})

test('expired preflight cannot mark and an attempt already handed off can finish without a durable stale receipt',async t=>{
  for(const stage of ['preflight','inFlight']){
    const r=await setup(t)
    const entered=Promise.withResolvers(),release=Promise.withResolvers()
    const delayed=stage==='preflight'?{async read(owner){
      entered.resolve();await release.promise;return r.provider.read(owner)
    }}:{async attempt(j){
      entered.resolve();await release.promise;return r.provider.attempt(j)
    }}
    const pending=workApproved({...r,provider:{...r.provider,...delayed}})
    await entered.promise
    r.setNow(START+LEASE+1)
    const replacement=openProject(r.dir,r.clock)
    try{await workApproved(replacement)}finally{replacement.close()}
    release.resolve()
    await pending
    assert.equal(r.db.calls().filter(c=>c.owner==='A').length,1)
    assert.equal(r.queue.states(r.run)[0].attempts,1)
    if(stage==='preflight'){
      assert.equal(r.queue.states(r.run)[0].phase,'VERIFIED')
      assert.equal(summary(r).totals.acceptedReceipts,1)
    }else{
      assert.equal(r.queue.states(r.run)[0].phase,'HELD')
      assert.equal(summary(r).totals.acceptedReceipts,0)
      assert.equal(r.db.rows().find(m=>m.id==='M1').state,'stopped')
      assert.ok(r.queue.requestRecovery(r.plan.jobs[0],r.clock(),'RECHECK'))
      await workApproved(r)
      assert.equal(r.queue.states(r.run)[0].phase,'VERIFIED')
      assert.equal(r.db.calls().filter(c=>c.owner==='A').length,1)
    }
  }
})

test('lost response or 5xx invokes only read recovery; a new pair remains active and unplanned',async t=>{
  for(const fault of ['AFTER_EFFECT','500']){
    const r=await setup(t)
    await stop(r,fault)
    assert.equal(r.queue.states(r.run)[0].phase,'CHECK')
    r.db.add({id:'M9',owner:'A',campaignId:'P1',contactId:'C2',state:'active'})
    r.setNow(START+1000)
    await drainApproved(r)
    assert.equal(r.db.calls().filter(c=>c.owner==='A').length,1)
    assert.equal(r.db.rows().find(m=>m.id==='M9').state,'active')
    assert.deepEqual(summary(r).unplanned,['M9'])
    assert.deepEqual(summary(r).verified,fault==='AFTER_EFFECT'?standard:['M2','M3'])
  }
})

test('partial reads, missing or wrong identities, stale queue, either pending bucket, and late effects remain distinct',async t=>{
  for(const fault of ['partial','missing','stale','scheduled','approval','identity','unreadable','late']){
    const r=await setup(t)
    let wrote=false
    if(fault==='late')r.db.late('M1')
    const result=await workApproved({...r,provider:{
      attempt(j){wrote=true;return r.provider.attempt(j)},
      async read(owner){
        const raw=await r.provider.read(owner)
        if(!wrote||raw.status!==200)return raw
        const target=raw.members.find(m=>m.id==='M1')
        if(fault==='partial')raw.membershipComplete=false
        if(fault==='missing')raw.members=raw.members.filter(m=>m.id!=='M1')
        if(fault==='stale')raw.queueAt=START-1
        if(fault==='scheduled')target.scheduled=true
        if(fault==='approval')target.approvalRequired=true
        if(fault==='identity')target.contactId='C2'
        if(fault==='unreadable')return {status:503}
        return raw
      }
    }})
    assert.equal(result,true)
    const p=summary(r)
    assert.equal(p.totals.acceptedReceipts,1)
    assert.equal(r.db.calls().length,1)
    assert.deepEqual(p.verified,fault==='late'?['M1']:[])
    assert.deepEqual(p.late,fault==='late'?['M1']:[])
    if(fault!=='late')assert.equal(p.unresolved.find(x=>x.member==='M1').reason,
      {partial:'PARTIAL_READ',missing:'MISSING_ROW',stale:'STALE_READ',scheduled:'PENDING_STEP',
        approval:'PENDING_STEP',identity:'IDENTITY_MISMATCH',unreadable:'UNREADABLE'}[fault])
  }
})

test('two confirmed members in a three-member pair never verify the batch',async t=>{
  const sample=capture(), owner=sample.scope.owners[0]
  for(const id of ['M9','M10'])owner.pages[0].members.push({id,owner:'A',campaignId:'P1',contactId:'C1',state:'active'})
  const r=await setup(t,{sample,targets:[...standard,'M9','M10']})
  let dispatched=false
  await workApproved({...r,provider:{
    attempt(j){dispatched=true;return r.provider.attempt(j)},
    async read(owner){
      const read=await r.provider.read(owner)
      if(dispatched&&read.status===200)read.members=read.members.filter(m=>m.id!=='M10')
      return read
    }
  }})
  const report=summary(r)
  assert.deepEqual(report.verified,['M1','M9'])
  assert.deepEqual(report.jobs[0].expected,['M1','M10','M9'])
  assert.equal(report.jobs[0].phase,'HELD')
  assert.equal(report.unresolved.find(u=>u.member==='M10').reason,'MISSING_ROW')
  assert.equal(report.totals.reviewed,5)
  assert.equal(report.status,'PARTIAL')
})

function sandbox(t){
  const d=directory()
  t.after(()=>dispose(d))
  const root=fileURLToPath(new URL('../..',import.meta.url))
  for(const name of ['src','fixtures','.gitignore'])cpSync(join(root,name),join(d,name),{recursive:true})
  for(const name of ['day-3-4','day-5-6']){
    const dir=join(d,name)
    mkdirSync(dir)
    for(const file of ['src','fixtures','checks',...(name==='day-5-6'?['lab','compat','package.json','.gitignore']:[])])
      cpSync(join(root,name,file),join(dir,file),{recursive:true})
  }
  const deny=join(d,'day-3-4/checks/deny-network.mjs')
  const call=(...args)=>spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','src/cli.ts',...args],{
    cwd:join(d,'day-5-6'),encoding:'utf8',env:{...process.env,NODE_OPTIONS:'--import='+deny,FUSE_TOKEN:'FAKE-SECRET@example.invalid'},
    timeout:20_000
  })
  const git=(...args)=>{
    const r=spawnSync('git',args,{cwd:d,encoding:'utf8'})
    assert.equal(r.status,0,r.stderr)
    return r.stdout
  }
  return {d,call,git}
}

test('worker can use only the declared port, and the demo runs with networking denied and redacted output',async t=>{
  const r=await setup(t)
  let wrong=0
  const guarded=new Proxy(r.provider,{get(target,key){
    if(!['read','attempt'].includes(key)){wrong++;throw new Error('FAKE-SECRET@example.invalid')}
    return target[key]
  }})
  await drainApproved({...r,provider:guarded})
  assert.equal(wrong,0)
  assert.deepEqual(summary(r).verified,standard)
  const p=parseReply({status:404,body:{code:'FAKE-SECRET@example.invalid'},headers:{
    'x-lab-correlation':'FAKE-SECRET@example.invalid'
  }},START)
  assert.equal(p.code,'UNKNOWN_404')
  assert.equal(p.correlation,null)
  const sb=sandbox(t)
  const result=sb.call('demo')
  assert.equal(result.status,0,result.stderr)
  assert.doesNotMatch(result.stdout+result.stderr,/FAKE-SECRET|UNEXPECTED_NETWORK|example\.invalid/)
  assert.equal(JSON.parse(result.stdout).day6.effect.firstBatchRequests,1)
})

test('clean runs reproduce reports, exclude private state, and CLI review and revoke persist independently',t=>{
  const s=sandbox(t)
  s.git('init','-q')
  s.git('add','.')
  s.git('-c','user.name=Local Test','-c','user.email=local@invalid','-c','commit.gpgsign=false','commit','-qm','Test inputs')
  const file=path=>readFileSync(join(s.d,'day-5-6',path),'utf8')
  const generate=()=>{
    for(const cmd of ['day5','day6']){const r=s.call(cmd);assert.equal(r.status,0,r.stderr)}
    return ['day-5.json','day-5.md','day-6.json','day-6.md'].map(n=>file('reports/'+n))
  }
  assert.deepEqual(generate(),generate())
  const command=action=>{
    const r=s.call('session',action)
    assert.equal(r.status,0,r.stderr)
    return JSON.parse(r.stdout)
  }
  assert.equal(command('status').status,'NO_SESSION')
  assert.equal(command('review').receipt,'QUEUED')
  assert.equal(command('status').totals.markers,0)
  assert.equal(command('review').receipt,'DUPLICATE')
  assert.equal(command('revoke').decision,'REVOKED')
  assert.equal(command('run').totals.markers,0)
  assert.equal(command('review').receipt,'REVOKED')
  assert.equal(s.git('status','--porcelain'),'')
  assert.equal(s.git('diff','--check'),'')
  assert.doesNotMatch(s.git('ls-files'),/\.sqlite|\/reports\/|\/private\/|\.env/)
})
