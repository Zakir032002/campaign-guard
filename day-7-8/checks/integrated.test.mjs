import assert from 'node:assert/strict'
import {test} from 'node:test'
import {once} from 'node:events'
import {fork,spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {directory,dispose} from '../../day-5-6/lab/files.ts'
import {START,reopenDeal,capture,labReview} from '../../day-5-6/lab/project.ts'
import {pilot} from '../../day-3-4/src/samples.ts'
import {processSignal} from '../../day-3-4/src/orchestrate.ts'
import {budget} from '../src/budget.ts'
import {requestGate} from '../src/request-gate.ts'
import {nextWork,runWorker,restoreOwner} from '../src/worker-adapter.ts'
import {freeze,evidence} from '../src/integrated-evidence.ts'
import {walkSweep,refusalTrial,reconcileCase} from '../lab/project-scenarios.ts'
import {actors,audit,initialize,openLab,time,WIN} from '../lab/integrated.ts'

const child=fileURLToPath(new URL('../lab/integrated-child.mjs',import.meta.url))
const root=fileURLToPath(new URL('..',import.meta.url))
const raw=(lab)=>lab.actual().map(x=>[x.owner,x.operation,x.at])
const stops=lab=>lab.actual().filter(x=>x.operation==='STOP')
const scope=lab=>freeze(lab.plan,['A','B'],WIN,START)
const reasons=(r,id)=>r.details.find(m=>m.id===id).reasons
const childRun=(d,kind,at)=>spawnSync(process.execPath,['--disable-warning=ExperimentalWarning',child,d,kind,String(at)],{timeout:15_000,encoding:'utf8'})
async function labSetup(t,custom){
  const d=directory()
  t.after(()=>dispose(d))
  const clock=time()
  const lab=await initialize(d,clock,...(custom??[]))
  t.after(()=>lab.close())
  return lab
}
async function drain(lab,worker=lab.makeWorker(),until=START+20_000) {
  await runWorker(worker,at=>lab.clock.at=at,until)
}
async function sweep(lab,id,edit=undefined,existing=null){
  const s=existing??scope(lab)
  const start=lab.clock.at+5000
  const horizon=start+120_000
  lab.clock.at=start
  lab.scan.begin(s,id,start,horizon)
  await walkSweep(lab,s,id,lab.makeWorker(),horizon,edit)
  return lab.scan.read(s,id)
}
const reconcile=(lab,...r)=> evidence(scope(lab),r,lab.plan,lab.project.queue)

test('original win replay retains one reviewed plan and only three provider stops',async t=>{
  const lab=await labSetup(t)
  const parent=lab.project.parent
  const replay=await processSignal({...parent,deliveryId:parent.signal.deliveryId,day2Decision:'UNKNOWN'})
  assert.equal(replay.receipt.classification,'DUPLICATE')
  assert.equal(parent.ledger.summary(parent.signal).intentCount,1)
  assert.equal((await labReview(lab.project,['M3','M1','M2'],'R-2')).receipt,'DUPLICATE')
  assert.equal(lab.project.queue.intents(),1)
  assert.equal(lab.project.queue.states(lab.run).length,3)
  assert.equal(lab.project.parent.ledger.view(lab.project.parent.signal,START).writeAllowed,false)
  await drain(lab)
  await drain(lab)
  assert.equal(stops(lab).length,3)
  assert.equal(new Set(stops(lab).map(s=>s.permit)).size,3)
  assert.equal(audit(lab).requests,9)
})

test('independent processes race for the last slot and same job, then resume once after reset', {timeout:20_000},async t=>{
  const d=directory()
  t.after(()=>dispose(d))
  const lab=await initialize(d,time())
  lab.clock.at-=40_000
  await lab.preload(29,'A','race')
  lab.close()
  const kids=Array.from({length:2},()=>fork(child,[d,'RACE',String(START)],{
    execArgv:['--disable-warning=ExperimentalWarning'],stdio:['ignore','ignore','inherit','ipc']
  }))
  t.after(()=>kids.filter(k=>k.exitCode===null).forEach(k=>k.kill()))
  const exits=kids.map(k=>once(k,'exit'))
  assert.deepEqual((await Promise.all(kids.map(k=>once(k,'message')))).map(r=>r[0]),['ready','ready'])
  kids.forEach(k=>k.send('go'))
  assert.deepEqual(await Promise.all(exits),[[0,null],[0,null]])
  const initial=openLab(d,time())
  try {
    assert.equal(initial.actual().filter(r=>r.operation==='PREFLIGHT').length,1)
    assert.equal(stops(initial).length,0)
    assert.equal(audit(initial).permits,30)
  }finally{initial.close()}
  const recovered=childRun(d,'RECOVER',START+20_000)
  assert.equal(recovered.status,0,recovered.stderr)
  assert.equal(childRun(d,'RECOVER',START+20_001).status,0)
  const final=openLab(d,{at:START+20_001})
  try{
    assert.equal(stops(final).length,1)
    assert.equal(final.project.queue.states(final.run)[0].phase,'VERIFIED')
    assert.equal(audit(final).unusedPermits,0)
  }finally{final.close()}
})

test('real exits after reservation, marker, and effect preserve distinct request and recovery counts', {timeout:20_000},async t=>{
  for(const [crash,code,phase,initialStops,finalStops,unused] of [
    ['RESERVE',87,'CLAIMED',0,1,1],['MARK',85,'CHECK',0,0,1],['EFFECT',86,'CHECK',1,1,0]
  ]){
    const d=directory();t.after(()=>dispose(d))
    const lab=await initialize(d,time());lab.close()
    assert.equal(childRun(d,crash,START).status,code)
    const before=openLab(d,time())
    assert.equal(before.project.queue.states(before.run)[0].phase,phase)
    assert.equal(stops(before).length,initialStops)
    assert.equal(audit(before).unusedPermits,unused)
    if(crash==='EFFECT')assert.ok(before.b.snapshot().permits.find(p=>p.id===stops(before)[0].permit).reply_at===null)
    before.close()
    assert.equal(childRun(d,'RECOVER',START+5001).status,0)
    const after=openLab(d,{at:START+5001})
    try{
      assert.equal(stops(after).length,finalStops)
      assert.equal(after.actual().filter(r=>r.operation==='RECOVERY').length,1)
      assert.equal(after.project.queue.states(after.run)[0].phase,crash==='MARK'?'HELD':'VERIFIED')
      assert.equal(audit(after).unusedPermits,unused)
    }finally{after.close()}
  }
})

test('canonical principal shares campaign buckets across sessions and day reset does not follow midnight',async()=>{
  const b=budget()
  const start=Date.parse('2026-12-31T23:59:30Z')
  let at=start
  const g1=requestGate(b,()=>at,'w1','r1',actors),g2=requestGate(b,()=>at,'w2','r2',actors)
  try{
    for(let i=0;i<1000;i++){
      at=start+Math.floor(i/30)*60_000
      g1.reserve('A','campaign_details',[i])
    }
    // The binding day window is unchanged across UTC midnight.
    assert.throws(()=>g2.reserve('A','STOP',[0]),/DAY/)
    assert.doesNotThrow(()=>g2.reserve('B','STOP',[0]))
    assert.doesNotThrow(()=>g2.reserve('A','contact',[0]))
    assert.doesNotThrow(()=>g2.reserve('A','identity',[0]))
    assert.throws(()=>g2.reserve('A','unknown-route',[0]),/UNKNOWN_OPERATION/)
    at=start+86_400_000
    const p=g1.reserve('A','leads',[41])
    const older=g1.reserve('A','scheduled',[42])
    await g1.issue('A',p,()=>({status:200,headers:{'RateLimit-Limit':'30','RATELIMIT-REMAINING':'0','RateLimit-Reset':'22'}}))
    await assert.rejects(g1.issue('A',older,()=>{throw Error('must not start')}),/STALE_HEADER_PERMIT/)
    at+=22000
    const daily=g1.reserve('A','STOP',[50])
    await g1.issue('A',daily,()=>({status:429,headers:{'RateLimit-Limit':'1000','RateLimit-Remaining':'0','RateLimit-Reset':'33'}}))
    assert.throws(()=>g2.reserve('A','leads',[51]),/COOLDOWN.*DAY_HEADER/)
    const unknown=g1.reserve('B','leads',[100])
    await g1.issue('B',unknown,()=>({status:200,headers:{'RateLimit-Limit':'750','RateLimit-Remaining':'123','RateLimit-Reset':'1'}}))
    at+=60_000
    assert.throws(()=>g2.reserve('B','leads',[101]),/COOLDOWN/)
  }finally{b.close()}
})

test('a leads-page refusal between preflight and dispatch blocks the claimed stop and preserves a longer pause',async t=>{
  const lab=await labSetup(t)
  let injected=false
  const worker=lab.makeWorker(), transport=worker.transport
  // Header from an already in-flight synthetic operation can arrive during the preflight.
  const inflight=lab.gate.reserve('A','leads',['r0','P1',1,1,1])
  let end
  const delayed=lab.gate.issue('A',inflight,p=>new Promise(resolve=>{
    lab.pageTransport({workspace:'lab',run:lab.run,round:'r0',owner:'A',campaign:'P1',bucket:'leads',page:1,limit:2},p)
    end=resolve
  }))
  await nextWork({...worker,selectedJob:lab.plan.jobs[0].id,async transport(op,o,p,j){
    const result=await transport(op,o,p,j)
    if(op==='PREFLIGHT'&&o==='A'&&!injected){
      injected=true
      const q={workspace:'lab',run:lab.run,round:'r0',owner:'A',campaign:'P1',bucket:'leads',page:1,limit:2}
      const page=lab.gate.reserve('A','leads',['r0','P1',1,1,2])
      await lab.gate.issue('A',page,p=>lab.pageTransport(q,p,()=>({status:429,headers:{'Retry-After':'12'}})))
      end({status:429,headers:{'Retry-After':'1'}})
      await delayed
    }
    return result
  }})
  assert.equal(stops(lab).length,0)
  lab.clock.at=START+5999
  await nextWork(worker)
  assert.equal(stops(lab).filter(x=>x.owner==='B').length,1)
  lab.clock.at=START+11_999
  await drain(lab,worker,lab.clock.at)
  assert.equal(stops(lab).filter(x=>x.owner==='A').length,0)
  lab.clock.at=START+12_000
  await drain(lab,worker)
  assert.equal(stops(lab).filter(x=>x.owner==='A').length,1)
  const requests=audit(lab)
  assert.equal(requests.requests,12)
  assert.equal(requests.byOperation['A/leads'],2)
  assert.equal(requests.byOperation['A/PREFLIGHT'],2)
})

test('a second 429 exhausts attempts and reopening or expiry fences writes while CHECK can read',async t=>{
  const lab=await labSetup(t), worker=lab.makeWorker([], (op,o)=>op==='STOP'&&o==='A'?'429':undefined)
  await nextWork({...worker,selectedJob:lab.plan.jobs[0].id})
  lab.clock.at=START+6000
  await nextWork({...worker,selectedJob:lab.plan.jobs[0].id})
  lab.clock.at=START+12_000
  await drain(lab,worker)
  assert.equal(stops(lab).filter(r=>r.owner==='A').length,2)
  assert.equal(lab.project.queue.states(lab.run)[0].phase,'HELD')
  const reopen=await refusalTrial(true)
  assert.equal(reopen.resumed,null)
  const exp=await labSetup(t)
  exp.clock.at=exp.plan.review.expires-1000
  await nextWork({...exp.makeWorker([], (op,o)=>op==='STOP'&&o==='A'?'429':undefined),selectedJob:exp.plan.jobs[0].id})
  exp.clock.at=exp.plan.review.expires+6000
  await drain(exp,exp.makeWorker(),exp.clock.at)
  assert.equal(stops(exp).length,1)
  const lost=await labSetup(t)
  await nextWork({...lost.makeWorker([], (op,o)=>op==='STOP'&&o==='A'?'AFTER_EFFECT':undefined),selectedJob:lost.plan.jobs[0].id})
  await reopenDeal(lost.project)
  lost.clock.at=START+6000
  await drain(lost)
  assert.equal(stops(lost).length,1)
  assert.ok(lost.actual().some(r=>r.operation==='RECOVERY'))
  assert.equal(lost.project.queue.states(lost.run)[0].phase,'VERIFIED')
  const recovery=await labSetup(t)
  recovery.project.db.access('B',false)
  await drain(recovery)
  assert.equal(stops(recovery).length,1)
  recovery.project.db.access('B',true)
  await drain(recovery)
  assert.equal(stops(recovery).length,1)
  assert.equal(await restoreOwner(recovery.makeWorker(),'B','R-2',p=>recovery.identity('B',p)),2)
  await drain(recovery)
  assert.equal(stops(recovery).length,3)
  assert.equal(audit(recovery).byOperation['B/identity'],1)
})

test('every inventory, bucket, later leads page, and page retry has a matching permit',async t=>{
  const lab=await labSetup(t)
  await drain(lab)
  let failed=false
  const round=await sweep(lab,'r1',q=>{
    if(!failed&&q.owner==='B'&&q.campaign==='P2'&&q.bucket==='leads'&&q.page===2){
      failed=true
      return {status:429,headers:{'Retry-After':'6'}}
    }
    return null
  })
  assert.equal(round.gaps.size,0)
  const scored=audit(lab)
  for(const bucket of ['scheduled','approval_required','sent'])assert.equal(scored.byOperation['A/'+bucket],3)
  assert.equal(scored.byOperation['A/inventory'],2)
  const replays=lab.actual().filter(r=>r.reference==='r1/P2/2'&&r.operation==='leads')
  assert.equal(replays.length,2)
  assert.equal(replays[1].at-replays[0].at,6000)
  assert.equal(scored.permits,scored.requests)
  // A rogue transport page has no matching permit. The app never uses this direct path.
  lab.pageTransport({workspace:'lab',run:lab.run,round:'rogue',owner:'A',campaign:'P1',bucket:'leads',page:1,limit:2},null)
  assert.throws(()=>audit(lab),/TRANSPORT_WITHOUT_MATCHING_PERMIT/)
})

test('204 cannot verify active, missing, completed, mismatched, inaccessible or foreign-page evidence',async t=>{
  for(const fault of ['active','missing','completed','mismatch','access','run','owner']){
    const lab=await labSetup(t)
    await drain(lab)
    assert.equal(stops(lab).length,3)
    if(['active','missing','completed','mismatch'].includes(fault)){
      lab.project.db.remove('M1')
      if(fault!=='missing')lab.project.db.add({id:'M1',owner:'A',campaignId:'P1',
        contactId:fault==='mismatch'?'C4':'C1',state:fault==='completed'?'completed':fault==='mismatch'?'stopped':'active'})
    }
    if(fault==='access')lab.project.db.access('A',false)
    const faulty=q=>{
      if(!['run','owner'].includes(fault)||q.owner!=='A'||q.campaign!=='P1'||q.bucket!=='leads')return null
      return {status:200,body:{...q,[fault]:fault==='run'?'OTHER_RUN':'B',asOf:lab.clock.at,total:0,pageSize:2,totalPages:1,items:[]}}
    }
    const r=reconcile(lab,await sweep(lab,'r1',faulty),await sweep(lab,'r2',faulty))
    assert.deepEqual(r.verified,['M2','M3'])
    assert.ok(reasons(r,'M1').length)
    assert.equal(stops(lab).length,3)
  }
})

test('final-page approval blocks both siblings and remains visible after a clean later sweep',async t=>{
  const sample=capture(), cfg=structuredClone(pilot)
  sample.scope.owners[0].pages[0].members.push({id:'M10',owner:'A',campaignId:'P1',contactId:'C1',state:'active'})
  cfg.expectedOwners[0].knownMemberIds.push('M10')
  const lab=await labSetup(t,[sample,cfg,['M1','M2','M3','M10']])
  await drain(lab)
  lab.addEvent('AA','A','P1','C4','approval_required')
  lab.addEvent('AB','A','P1','C2','approval_required')
  lab.addEvent('ZZ','A','P1','C1','approval_required')
  const first=await sweep(lab,'r1')
  assert.ok(lab.actual().some(r=>r.operation==='approval_required'&&r.reference==='r1/P1/2'))
  lab.removeEvents()
  const res=reconcile(lab,first,await sweep(lab,'r2'))
  assert.deepEqual(res.verified,['M2','M3'])
  for(const id of ['M1','M10'])assert.ok(reasons(res,id).includes('APPROVAL_REQUIRED'))
  assert.equal(stops(lab).filter(s=>s.owner==='A').length,1)
})

test('checkpoint restart after the first page keeps late evidence and flags moved/repeated/changed pages',async t=>{
  for(const fault of ['repeat','totals','moved']){
    const lab=await labSetup(t)
    await drain(lab)
    const sc=scope(lab), start=lab.clock.at+5000
    lab.clock.at=start
    lab.scan.begin(sc,'r1',start,start+120_000)
    for(let i=0;i<3;i++)assert.ok(await lab.scan.step(sc,'r1',()=>lab.clock.at,lab.gate,(q,p)=>lab.pageTransport(q,p)))
    const marker=audit(lab).requests
    const restarted=openLab(lab.dir,lab.clock)
    try{
      restarted.addEvent('S1','A','P1','C1','sent',WIN+1)
      let injected=false
      const f=q=>{
        if(q.bucket!=='leads'||q.campaign!=='P2'||q.page!==2||injected)return null
        injected=true
        if(fault==='totals')return {status:200,body:{...q,asOf:lab.clock.at,total:4,pageSize:2,totalPages:2,
          items:[{id:'M7',status:'active',campaignId:'P2',contactId:'C3'},{id:'EXTRA',status:'active',campaignId:'P2',contactId:'C3'}]}}
        return {status:200,body:{...q,asOf:lab.clock.at,total:3,pageSize:2,totalPages:2,
          items:[{id:fault==='repeat'?'M2':'M3',status:'stopped',campaignId:'P2',contactId:fault==='repeat'?'C1':'C2'}]}}
      }
      await walkSweep(restarted,sc,'r1',restarted.makeWorker(),start+120_000,f)
      const first=restarted.scan.read(sc,'r1')
      assert.ok(audit(restarted).requests>marker)
      assert.equal(restarted.actual().filter(r=>r.reference==='r1//1'&&r.owner==='A').length,1)
      assert.ok(first.gaps.has('B/P2/leads'))
      restarted.removeEvents()
      const res=reconcile(restarted,first,await sweep(restarted,'r2'))
      assert.deepEqual(res.lateSentRecords,['A/P1/S1'])
      assert.deepEqual(res.unresolved,['M2','M3'])
    }finally{restarted.close()}
  }
})

test('historical timing is strict; missing/equal/future/conflicting records are distinct and duplicates never inflate late',async t=>{
  const lab=await labSetup(t)
  await drain(lab)
  for(const [id,time] of [['PRE',WIN-1],['EQ',WIN],['LATE',WIN+1],['TIMELESS',null]])lab.addEvent(id,'A','P1','C1','sent',time)
  const first=await sweep(lab,'r1')
  lab.removeEvents()
  for(const [id,time] of [['LATE',WIN+1000],['EQ',WIN],['ZZZ-FUTURE',START+600_000]])lab.addEvent(id,'A','P1','C1','sent',time)
  const res=reconcile(lab,first,await sweep(lab,'r2'))
  assert.deepEqual(res.lateSentRecords,['A/P1/LATE'])
  assert.deepEqual(res.uncertainSentTime,['A/P1/EQ','A/P1/TIMELESS'])
  assert.ok(res.gaps.some(g=>g.includes('CONFLICTING_HISTORY')))
  assert.ok(res.gaps.some(g=>g.includes('BAD_ROW_OR_DUPLICATE')))
  assert.ok(!JSON.stringify(res).includes('delivered'))
})

test('second sweep discovers M9, a same-pair sibling, and a new campaign without widening authorization',async()=>{
  for(const [kind,verified,extra] of [['newEnrollment',['M1','M2','M3'],'A/P1/C2/M9'],
    ['sibling',['M2','M3'],'A/P1/C1/M9'],['newCampaign',['M1','M2','M3'],null]]){
    const report=await reconcileCase(kind),r=report.results
    assert.deepEqual(r.verified,verified)
    assert.equal(r.expected,3)
    assert.equal(r.scopedEvidence,'HELD')
    assert.equal(report.audit.byOperation['A/STOP']+report.audit.byOperation['B/STOP'],3)
    if(extra)assert.deepEqual(r.unreviewed,[extra])
    if(kind==='newEnrollment'){
      assert.deepEqual(r.lateSentRecords,['A/P1/S1'])
      assert.deepEqual(r.unreviewedActivity,['A/P1/S2'])
      assert.ok(r.sightings[0].firstObserved>r.rounds[0].finish)
    }
    if(kind==='newCampaign')assert.deepEqual(r.newCampaigns,['A/NEW'])
  }
})

test('changed controls and missing manual leads remain distinct under the original denominator',async()=>{
  const {results:r}=await reconcileCase('controlDrift')
  assert.equal(r.expected,3)
  assert.deepEqual(r.protectedUnchanged,['M5','M6'])
  assert.deepEqual(r.reviewUnchanged,['M8'])
  assert.deepEqual(r.manual,['M7','M8'])
  assert.ok(reasons(r,'M4').includes('CONTROL_CHANGED'))
  assert.ok(reasons(r,'M7').includes('MISSING_OR_MISMATCHED'))
  assert.equal(r.scopedEvidence,'HELD')
  const lost=await reconcileCase('lostAccess')
  assert.equal(lost.results.owners.find(o=>o.owner==='B').expected,2)
  assert.ok(lost.results.owners.find(o=>o.owner==='B').gaps.length)
})

test('mid-scan quota exhaustion lets B finish, then disk restart resumes A without duplicate pages or writes',async t=>{
  const d=directory();t.after(()=>dispose(d))
  const clock=time(), lab=await initialize(d,clock)
  clock.at=START-40_000
  await lab.preload(20,'A','pressure')
  clock.at=START
  await drain(lab)
  const s=scope(lab), plan=lab.project.queue.plan(lab.run)
  clock.at+=1000
  lab.scan.begin(s,'r1',clock.at,START+100_000)
  await walkSweep(lab,s,'r1',lab.makeWorker(),START+10_000)
  const before=lab.scan.read(s,'r1')
  assert.ok([...before.gaps.keys()].some(k=>k.startsWith('A/')))
  assert.ok([...before.gaps.keys()].every(k=>!k.startsWith('B/')))
  const calls=stops(lab).length
  const pages=before.pages.length
  lab.close()
  const after=openLab(d,clock)
  try{
    await walkSweep(after,s,'r1',after.makeWorker(),START+100_000)
    const finished=after.scan.read(s,'r1')
    assert.equal(finished.gaps.size,0)
    assert.ok(finished.pages.length>pages)
    const ids=after.actual().filter(r=>String(r.reference).startsWith('r1/')).map(r=>[r.owner,r.operation,r.reference].join('/'))
    assert.equal(new Set(ids).size,ids.length)
    assert.equal(stops(after).length,calls)
    assert.deepEqual(after.project.queue.plan(after.run),plan)
  }finally{after.close()}
})

test('network-denied integrated commands ignore credentials and page snapshots strip injected raw fields',async t=>{
  const lab=await labSetup(t)
  await drain(lab)
  const s=scope(lab)
  lab.clock.at+=5000
  lab.scan.begin(s,'r1',lab.clock.at,lab.clock.at+120000)
  for(let n=0;n<60;n++){
    if(!await lab.scan.step(s,'r1',()=>lab.clock.at,lab.gate,(q,p)=>{
      const r=lab.pageTransport(q,p)
      if('body' in r&&Array.isArray(r.body?.items)){
        for(const row of r.body.items)Object.assign(row,{email:'fake-secret@example.invalid',body:'FAKE_MESSAGES'})
      }
      return r
    })){
      const next=lab.scan.nextAt('r1')
      if(next>lab.clock.at&&next<START+120000){lab.clock.at=next;continue}
      break
    }
  }
  const db=new DatabaseSync(join(lab.dir,'scan.sqlite'),{readOnly:true})
  try{
    const persisted=JSON.stringify(db.prepare('SELECT body FROM pages').all())
    assert.ok(persisted.includes('M1'))
    assert.doesNotMatch(persisted,/fake-secret|FAKE_MESSAGES/)
  }finally{db.close()}
  const deny=fileURLToPath(new URL('../../day-3-4/checks/deny-network.mjs',import.meta.url))
  const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','src/project-cli.ts','all'],
    {cwd:root,env:{...process.env,NODE_OPTIONS:'--import='+deny,FUSE_TOKEN:'FAKE_TOKEN'},encoding:'utf8',timeout:40000})
  assert.equal(r.status,0,r.stderr)
  assert.doesNotMatch(r.stdout+r.stderr,/FAKE_TOKEN|fake-secret|UNEXPECTED_NETWORK/)
  for(const name of ['request-gate','worker-adapter','scan-store','integrated-evidence']){
    const source=readFileSync(new URL('../src/'+name+'.ts',import.meta.url),'utf8')
    assert.doesNotMatch(source,/fake-fuse|\.truth\(|provider\.rows\(|fixtureAudit/)
  }
})
