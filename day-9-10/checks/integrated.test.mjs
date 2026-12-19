import assert from 'node:assert/strict'
import {before,after,test} from 'node:test'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,utimesSync,existsSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import {reconcileCase} from '../../day-7-8/lab/project-scenarios.ts'
import {comparisons,recovery,protection} from '../lab/project-experiments.ts'
import {reconcile} from '../../day-7-8/src/evidence.ts'
import {assemble,html} from '../src/project-report.ts'
import {pilot} from '../src/model.ts'
import {caseNames,projectPilot} from '../src/report-source.ts'
import {browser,executable} from '../lab/browser.mjs'

const root=fileURLToPath(new URL('../..',import.meta.url))
let capture,model,dir,project
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const caseAt=kind=>capture.pilots[caseNames.indexOf(kind)]
const result=kind=>model.pilot.find(p=>p.kind===kind)

before(async()=>{
  dir=mkdtempSync(join(tmpdir(),'cg910-check-'))
  project=join(dir,'day-9-10')
  for(const name of ['src','day-3-4/src','day-3-4/fixtures','day-5-6/src','day-7-8/src','day-9-10/src','day-9-10/web']){
    mkdirSync(join(dir,name),{recursive:true})
    cpSync(join(root,name),join(dir,name),{recursive:true})
  }
  mkdirSync(join(project,'demo'))
  cpSync(join(root,'day-9-10/demo/cues.json'),join(project,'demo/cues.json'))
  mkdirSync(join(project,'.local'),{mode:0o700})
  capture={schema:1,mode:'SIMULATED',
    pilots:await Promise.all(caseNames.map(kind=>reconcileCase(kind,{capture:true,pendingLast:true}))),
    trials:comparisons(),recovery:await recovery(),safety:[await protection(false),await protection(true)]}
  model=assemble(capture)
  writeFileSync(join(project,'.local','capture.json'),JSON.stringify(capture))
  writeFileSync(join(dir,'deny-writes.mjs'),`
    import {DatabaseSync} from 'node:sqlite'
    import net from 'node:net'
    import http from 'node:http'
    import https from 'node:https'
    const no=()=>{process.stderr.write('FORBIDDEN_EFFECT\\n');process.exit(73)}
    DatabaseSync.prototype.exec=DatabaseSync.prototype.prepare=no
    globalThis.fetch=net.Socket.prototype.connect=http.request=http.get=https.request=https.get=no
  `)
})
after(()=>{if(dir)rmSync(dir,{recursive:true,force:true})})

const mutate=(kind,edit)=>{
  const x=structuredClone(caseAt(kind))
  edit(x)
  return ()=>projectPilot(x,kind)
}
function report(){
  return spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--import',join(dir,'deny-writes.mjs'),
    './src/project-cli.ts','report'],{cwd:project,encoding:'utf8',timeout:12000})
}

test('frozen target identity prevents a missing result from shrinking the denominator',()=>{
  assert.throws(mutate('healthy',p=>p.results.details.splice(0,1)),/CONTRADICTORY_DAY8_DETAILS/)
  assert.throws(mutate('healthy',p=>p.scope.targets.pop()),/WRONG_WORKSPACE_OR_REVISION/)
  const held=result('lostAccess')
  assert.equal(held.expected,3)
  assert.deepEqual(held.rows.filter(r=>r.outcome==='UNRESOLVED').map(r=>r.id),['M2','M3'])
})

test('duplicate outcomes, overlapping sets and owner reassignment fail even if the count is unchanged',()=>{
  assert.throws(mutate('healthy',p=>p.results.verified[1]=p.results.verified[0]),/CONTRADICTORY_DAY8_TOTALS/)
  assert.throws(mutate('healthy',p=>p.results.unresolved.push('M1')),/CONTRADICTORY_DAY8_TOTALS/)
  assert.throws(mutate('healthy',p=>p.results.details[0].owner='B'),/CONTRADICTORY_DAY8_DETAILS/)
  assert.throws(mutate('healthy',p=>p.capture.preview.rows[0].owner='B'),/REVIEW_MEMBERSHIP_DRIFT/)
  for(const p of model.pilot){
    for(const k of ['expected','verified','unresolved','protected'])
      assert.equal(p.owners.reduce((n,o)=>n+o[k],0),p[k])
    assert.equal(p.traffic.requests.length,p.owners.reduce((n,o)=>n+o.requests,0))
  }
})

test('cross-tenant pages, pre-request reads, revision drift and reused scans cannot enter a fresh report',()=>{
  assert.throws(mutate('healthy',p=>p.capture.packets[0].pages[0].page.workspace='TENANT_2'),/STALE_OR_WRONG_SCOPE/)
  assert.throws(mutate('healthy',p=>p.capture.packets[0].pages[0].page.asOf=p.capture.packets[0].pages[0].started-1),/STALE_OR_WRONG_SCOPE/)
  assert.throws(mutate('healthy',p=>p.capture.signal.revision++),/WRONG_WORKSPACE_OR_REVISION/)
  assert.throws(mutate('healthy',p=>p.capture.packets[1]=p.capture.packets[0]),/MISSING_OR_REUSED_SWEEP/)
  assert.throws(mutate('healthy',p=>p.capture.plan.review.fingerprint='0'.repeat(64)))
  assert.throws(mutate('healthy',p=>p.capture.source='LIVE'),/INVALID_SOURCE/)
  assert.throws(mutate('healthy',p=>p.capture.packets[0].pages[0].page.revision=8),/BAD_PAGE/)
  assert.throws(mutate('healthy',p=>p.capture.preview.mappingVersion='MAP2'),/REVIEW_DRIFT/)
  assert.throws(mutate('healthy',p=>p.audit.actual[0].reference='WRONG_JOB'),/PERMIT_TASK_MISMATCH/)
  assert.throws(mutate('healthy',p=>p.capture.attempts[0].response='RAW_ERROR'),/BAD_ATTEMPT_RECEIPT/)
})

test('partial final pages hold the exact pair and retain earlier late evidence',async()=>{
  const late=await reconcileCase('newEnrollment',{capture:true,latePages:true,fault:q=>
    q.round.endsWith('-1')&&q.owner==='A'&&q.campaign==='P1'&&q.bucket==='sent'&&q.page===2?{status:503}:null})
  const report=projectPilot(late,'newEnrollment')
  assert.deepEqual(report.late,['A/P1/S1'])
  assert.equal(report.rows.find(r=>r.id==='M1').outcome,'UNRESOLVED')
  assert.ok(report.rows.find(r=>r.id==='M1').reasons.includes('INCOMPLETE_SENT'))
  const p=await reconcileCase('pendingApproval',{capture:true,pendingLast:true,fault:q=>
    q.round.endsWith('-1')&&q.owner==='A'&&q.campaign==='P1'&&q.bucket==='approval_required'&&q.page===2?
      {status:503}:null})
  const pending=projectPilot(p,'pendingApproval')
  assert.ok(pending.rows.find(r=>r.id==='M1').reasons.includes('INCOMPLETE_APPROVAL_REQUIRED'))
  assert.equal(pending.rows.find(r=>r.id==='M2').outcome,'VERIFIED')
  assert.equal(result('pendingApproval').rows.find(r=>r.id==='M1').reasons.includes('APPROVAL_REQUIRED'),true)
})

test('a changed control outranks all verified targets; inaccessible controls and manual cases remain open',()=>{
  const drift=result('controlDrift'), access=result('lostAccess')
  assert.equal(drift.verified,3)
  assert.equal(drift.incident,true)
  assert.equal(drift.rows.find(r=>r.id==='M4').outcome,'CHANGED')
  assert.equal(drift.rows.find(r=>r.id==='M7').outcome,'UNOBSERVED')
  assert.equal(access.rows.find(r=>r.id==='M5').outcome,'UNOBSERVED')
  assert.equal(access.rows.find(r=>r.id==='M7').hold,true)
  assert.equal(access.owners.find(o=>o.owner==='B').access,'DENIED')
  assert.equal(access.owners.find(o=>o.owner==='B').expected,2)
})

test('four isolated, metered benchmark branches reproduce timing misses, cost and unintended sibling effect',()=>{
  const t=Object.fromEntries(model.trials.map(t=>[t.kind,t]))
  assert.deepEqual(Object.values(t).map(t=>[t.reviewed,t.eligible,t.cached.eligibleStopped,t.direct.eligibleStopped,
    t.cached.harm.length,t.direct.harm.length]),[
    [42,43,42,43,0,0],[42,42,42,42,0,0],[42,43,42,42,0,0],[42,42,42,42,1,1]
  ])
  for(const b of Object.values(t)){
    assert.deepEqual([b.cached.requests,b.cached.permits,b.direct.requests,b.direct.permits],[35,35,70,70])
  }
  assert.equal(t.clean.direct.misses404,28)
  assert.deepEqual(t.late.cached.missed,['L-NEW'])
  assert.equal(t.late.newRow.campaign,t.after.newRow.campaign)
  assert.deepEqual(t.sibling.cached.harm,['L-NEW'])
})

test('the real worker vetoes a sibling before preflight and reconciles the residual race',()=>{
  const [before,after]=model.guard
  assert.equal(before.stopRequests,0)
  assert.equal(before.state,'PAIR_DRIFT')
  assert.equal(before.stopped,false)
  assert.equal(after.stopRequests,1)
  assert.equal(after.stopped,true)
  assert.equal(after.coverage,'HELD')
  for(const timeline of [before,after]){
    assert.ok(timeline.discovered.includes('A/P1/C1/M10'))
    assert.ok(timeline.unresolved.includes('M1'))
  }
})

test('actual Day 6 uncertainty differs before and after effect; scale recovery preserves access gap and incident',()=>{
  const [before,after]=model.recovery.project
  assert.deepEqual([before.exit,before.phase,before.beforeEffects,before.firstBatchAttempts],[85,'CHECK',0,0])
  assert.deepEqual([after.exit,after.phase,after.beforeEffects,after.firstBatchAttempts],[86,'CHECK',1,1])
  assert.equal(after.beforeVerified,0)
  assert.deepEqual(before.unresolved,[{member:'M1',reason:'ACTIVE_OR_UNKNOWN'}])
  assert.deepEqual(after.unresolved,[])
  const frames=model.recovery.frames
  assert.deepEqual(frames.map(f=>f.counts.verified),[0,0,34,34,42])
  assert.deepEqual(frames.map(f=>f.counts.late),[0,0,0,1,1])
  assert.deepEqual(frames[2].owners.find(o=>o.id==='R5').blocked,8)
})

test('field allowlist strips private sentinels and injectable labels from the operator model',()=>{
  const safe=structuredClone(caseAt('healthy'))
  safe.capture.packets[0].pages[0].page.items[0].body='DUMMY_SECRET@example.invalid'
  safe.capture.plan.baseline[0].rawSubject='DUMMY_SECRET@example.invalid'
  // The frozen baseline must still bind. A metadata-only sentinel on sanitized page rows is safely ignored.
  assert.throws(()=>projectPilot(safe,'healthy'))
  delete safe.capture.plan.baseline[0].rawSubject
  const p=projectPilot(safe,'healthy')
  assert.doesNotMatch(JSON.stringify(p),/DUMMY_SECRET|example\.invalid/)
  assert.throws(mutate('healthy',p=>p.capture.preview.mappingVersion='<img onerror=alert(1)>'))
  assert.doesNotMatch(html({reason:'</script><img onerror=alert(1)>'}),/<img onerror=/)
})

test('read-only CLI generates the real report without network or SQLite, and stale input replaces old positive output',()=>{
  const file=join(project,'.local','capture.json')
  const run=report()
  assert.equal(run.status,0,run.stderr)
  const stored=read(join(project,'.local','operator.json'))
  assert.equal(stored.state,'AVAILABLE')
  assert.deepEqual(stored.pilot[0],model.pilot[0])
  assert.equal(report().status,0)
  assert.deepEqual(read(join(project,'.local','operator.json')),stored)
  const date=new Date(Date.now()-172800000)
  utimesSync(file,date,date)
  try{
    const stale=report()
    assert.equal(stale.status,1)
    assert.match(stale.stderr,/STALE_CAPTURE/)
    const held=read(join(project,'.local','operator.json'))
    assert.equal(held.state,'HELD')
    assert.ok(!held.pilot)
  }finally{writeFileSync(file,JSON.stringify(capture))}
  assert.equal(report().status,0)
})

async function ui(){
  const app=await browser()
  try{
    const file=join(project,'.local','operator.html')
    await app.viewport(1440,900)
    await app.open(file)
    return {app,file}
  }catch(e){await app.close();throw e}
}
const click=(app,selector)=>app.evaluate('document.querySelector('+JSON.stringify(selector)+').click()')
const select=(app,id,value)=>app.evaluate('(()=>{const n=document.getElementById('+JSON.stringify(id)+');n.value='+JSON.stringify(value)+';n.dispatchEvent(new Event("change",{bubbles:true}))})()')

test('Chromium filters and exports on desktop/mobile without dispatch, including a full keyboard-operable tour',
  {skip:!executable('chromium'),timeout:40000},async()=>{
    if(!existsSync(join(project,'.local','operator.html')))assert.equal(report().status,0)
    const original=read(join(project,'.local','operator.json'))
    const {app,file}=await ui()
    try{
      assert.match(await app.evaluate('document.querySelector("h1").textContent'),/42 reviewed stops.*1 eligible/)
      await click(app,'[data-view="1"]')
      await select(app,'owner','R5')
      await select(app,'group','open')
      assert.match(await app.evaluate('document.getElementById("shown").textContent'),/8 \/ 58/)
      assert.match(await app.evaluate('document.querySelector(".cards").textContent'),/34 \/ 42/)
      await select(app,'group','late')
      assert.match(await app.evaluate('document.querySelector(".ledger").textContent'),/No rows match these filters/)
      await click(app,'[data-stage="4"]')
      assert.equal(await app.evaluate('document.getElementById("owner").value'),'all')
      await select(app,'group','late')
      assert.equal(await app.evaluate('document.querySelector(".ledger tbody td").textContent'),'L51')
      const downloads=join(dir,'downloads')
      mkdirSync(downloads)
      await app.downloads(downloads)
      await click(app,'#export')
      const exported=join(downloads,'campaign-guard-evidence.json')
      for(let i=0;i<30&&!existsSync(exported);i++)await sleep(60)
      assert.deepEqual(read(exported),original)
      assert.deepEqual(read(join(project,'.local','operator.json')),original)

      await app.viewport(390,844)
      for(const selector of ['[data-view="0"]','[data-view="1"]','[data-view="2"]']){
        await click(app,selector)
        assert.ok(await app.evaluate('document.documentElement.scrollWidth<=innerWidth'))
      }
      assert.match(await app.evaluate('document.querySelector("#content").textContent'),/M9/)
      await click(app,'[data-pilot="8"]')
      assert.match(await app.evaluate('document.querySelector(".grid").textContent'),/A\/NEW\/S9/)
      assert.equal(await app.evaluate('getComputedStyle(document.querySelector(".owner-status tbody td:nth-child(3)")).whiteSpace'),'nowrap')
      await click(app,'[data-pilot="6"]')
      assert.match(await app.evaluate('document.querySelector("#content").textContent'),/Safety incident/)
      await click(app,'[data-pilot="2"]')
      assert.match(await app.evaluate('document.querySelector(".grid").textContent'),/B0 \/ 2Denied/)
      await select(app,'owner','B')
      await select(app,'group','open')
      assert.match(await app.evaluate('document.getElementById("shown").textContent'),/2 \/ 8/)

      await app.evaluate("document.getElementById('play').focus()")
      await app.key('Enter')
      assert.equal(await app.evaluate('document.activeElement.id'),'pause')
      await app.key('Enter')
      assert.equal(await app.evaluate("document.getElementById('pause').textContent"),'Resume')
      const cues=[]
      for(let i=0;i<12;i++){
        if(i){await app.evaluate("document.getElementById('next').focus()");await app.key('Enter')}
        cues.push(await app.evaluate("document.getElementById('chapter').textContent"))
        assert.equal(await app.evaluate("document.getElementById('pause').textContent"),'Resume')
      }
      assert.equal(new Set(cues).size,12)
      await app.evaluate("document.getElementById('pause').focus()")
      await app.key('Enter')
      assert.equal(await app.evaluate("document.getElementById('pause').textContent"),'Pause')
      await app.key('Escape')
      assert.equal(await app.evaluate("document.getElementById('tour').hidden"),true)
      assert.equal(await app.evaluate('document.activeElement.id'),'play')
      await app.open(file)
      assert.match(await app.evaluate('document.querySelector("h1").textContent'),/42 reviewed stops/)
      const noTargets=join(project,'.local','zero-target-browser.html')
      const emptyDay8=reconcile({...caseAt('healthy').scope,members:[],targets:[],protected:[],manual:[]},[])
      const empty=pilot({...emptyDay8,observedThrough:0},[],{target:[],preserve:[],review:[]})
      const emptyView={...model.pilot[0],...empty,scopedCoverage:empty.coverage,incident:false,owners:[],discoveries:[]}
      writeFileSync(noTargets,html({...model,pilot:[emptyView,...model.pilot.slice(1)]}))
      await app.open(noTargets)
      await click(app,'[data-view="2"]')
      assert.equal(await app.evaluate('document.querySelector("h1").textContent'),'No reviewed targets.')
      assert.match(await app.evaluate('document.querySelector(".grid .tag").textContent'),/NO_TARGETS/)
      assert.doesNotMatch(await app.evaluate('document.querySelector(".cards").textContent'),/100%|NaN/)
      assert.deepEqual([...new Set(app.requested.filter(u=>/^https?:/.test(u)))],[app.local])
      assert.deepEqual(app.errors,[])
    }finally{await app.close()}
  })

test('missing evidence renders a held report with no scale or simulated fallback data',()=>{
  const file=join(project,'.local','capture.json')
  const good=readFileSync(file)
  try{
    rmSync(file)
    assert.equal(report().status,1)
    const held=read(join(project,'.local','operator.json'))
    assert.deepEqual(held,{schema:2,state:'HELD',source:'UNAVAILABLE',reason:'MISSING_CAPTURE'})
  }finally{writeFileSync(file,good)}
  assert.equal(report().status,0)
})
