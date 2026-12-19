// Offline regression cases for the integrated worker, evidence reader and request gate.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {directory,dispose} from '../../day-5-6/lab/files.ts'
import {START} from '../../day-5-6/lab/project.ts'
import {initialize,time,WIN} from '../../day-7-8/lab/integrated.ts'
import {reconcileCase,walkSweep} from '../../day-7-8/lab/project-scenarios.ts'
import {budget} from '../../day-7-8/src/budget.ts'
import {requestGate} from '../../day-7-8/src/request-gate.ts'
import {freeze,evidence} from '../../day-7-8/src/integrated-evidence.ts'
import {runWorker} from '../../day-7-8/src/worker-adapter.ts'
import {projectPilot} from '../src/report-source.ts'

test('an accepted stop requires both sweeps to start at or after its receipt',async()=>{
  const x=await reconcileCase('healthy',{capture:true})
  const job=x.capture.plan.jobs.find(j=>j.owner==='A')
  const attempt=x.capture.attempts.find(a=>a.id===job.id)
  assert.equal(attempt.response,'ACCEPTED')
  const permit=x.audit.ledger.permits.find(p=>{
    const q=JSON.parse(p.scope)
    return q.operation==='STOP'&&q.task[0]===job.id
  })
  const start=x.capture.packets[0].opened
  permit.reply_at=attempt.replied_at=start-1
  assert.equal(projectPilot(x,'healthy').scopedCoverage,'COMPLETE')
  // The job and wire receipts agree. Only the first sweep now predates acceptance.
  permit.reply_at=attempt.replied_at=start+1
  assert.throws(()=>projectPilot(x,'healthy'),/CONTRADICTORY_DAY8_TOTALS/)
})

test('a page cannot finish before the matching read has returned',async()=>{
  const x=await reconcileCase('healthy',{capture:true})
  const r=x.capture.packets[0].pages.find(r=>r.page.bucket==='leads'&&r.page.campaign==='P1')
  const permit=x.audit.ledger.permits.find(p=>{
    const q=JSON.parse(p.scope)
    return q.operation==='leads'&&q.task[0]===x.capture.packets[0].round&&q.task[1]==='P1'
  })
  assert.equal(permit.reply_at,r.finished)
  permit.reply_at=r.finished+1
  assert.throws(()=>projectPilot(x,'healthy'),/PAGE_WITHOUT_MATCHING_RECEIPT/)
})

function setup(t,file){
  const ledger=budget(file)
  t.after(()=>ledger.close())
  let at=1000,seq=0
  const gate=requestGate(ledger,()=>at,'lab','run',{A:'p'})
  const take=()=>gate.reserve('A','leads',[++seq])
  const fire=(p,headers)=>gate.issue('A',p,()=>({status:200,headers}))
  return {take,fire,advance:ms=>{at+=ms},ledger}
}
const minute={'RateLimit-Limit':'30','RateLimit-Remaining':'29','RateLimit-Reset':'60'}

test('an unused permit cannot cross a minute boundary, even after another worker reserves',async t=>{
  const {take,fire,advance,ledger}=setup(t)
  await fire(take(),minute)
  advance(59_999)
  const old=take()
  advance(1)
  const fresh=take()
  await assert.rejects(fire(old),/STALE_WINDOW_PERMIT/)
  await fire(fresh)
  for(let i=1;i<30;i++)await fire(take())
  assert.throws(take,/MINUTE/)
  assert.equal(ledger.snapshot().permits.filter(p=>p.started===61000).length,30)
})

test('late first dispatch cannot shift 31 starts into one actual minute',async t=>{
  const dir=directory(),file=join(dir,'budget.sqlite')
  const {take,fire,advance,ledger}=setup(t,file)
  t.after(()=>dispose(dir))
  const first=take()
  advance(59_999)
  await fire(first)
  advance(1)
  for(let i=0;i<29;i++)await fire(take())
  const extra=take()
  await assert.rejects(fire(extra),/MINUTE/)
  const oldSchema=new DatabaseSync(file)
  try{
    // Simulate a persisted pool from before the separate start counter.
    oldSchema.exec("UPDATE pools SET value=json_remove(value,'$.starts')")
  }finally{oldSchema.close()}
  await assert.rejects(fire(extra),/MINUTE/)
  assert.equal(ledger.snapshot().permits.filter(p=>p.started!==null).length,30)
  advance(60_000)
  await fire(take())
})

test('old unused permits do not erase a fresh minute header after a day',async t=>{
  const {take,fire,advance}=setup(t)
  for(let i=0;i<29;i++)take()
  advance(86_400_001)
  await fire(take(),minute)
  for(let i=0;i<29;i++)await fire(take())
  assert.throws(take,/MINUTE/)
})

test('a lost reply stays charged inside its window and ages out of subsequent headers',async t=>{
  const {take,fire,advance,ledger}=setup(t)
  const orphan=take()
  assert.ok(ledger.start(orphan,1000).ok)
  await fire(take(),minute)
  assert.equal(ledger.snapshot().pools[0].remaining[0],28)
  advance(60_001)
  await fire(take(),minute)
  assert.equal(ledger.snapshot().pools[0].remaining[0],29)
})

test('a new campaign can expose post-win activity without expanding the reviewed scope',async()=>{
  const dir=directory(),clock=time()
  let lab
  try{
    lab=await initialize(dir,clock)
    const worker=lab.makeWorker()
    await runWorker(worker,at=>clock.at=at,START+20_000)
    const s=freeze(lab.plan,['A','B'],WIN,START),rounds=[]
    for(let i=1;i<=2;i++){
      if(i===2){
        lab.newCampaign('NEW','A')
        lab.project.db.add({id:'M9',owner:'A',contactId:'C1',campaignId:'NEW',state:'active'})
        lab.addEvent('S9','A','NEW','C1','sent',WIN+1000)
      }
      clock.at+=5000
      const end=clock.at+120_000,round='pass-'+i
      lab.scan.begin(s,round,clock.at,end)
      await walkSweep(lab,s,round,worker,end)
      rounds.push(lab.scan.read(s,round))
    }
    const r=evidence(s,rounds,lab.plan,lab.project.queue)
    assert.equal(r.scopedEvidence,'HELD')
    assert.equal(r.expected,3)
    assert.deepEqual(r.unreviewed,['A/NEW/C1/M9'])
    assert.deepEqual(r.lateSentRecords,[])
    assert.deepEqual(r.unreviewedActivity,['A/NEW/S9'])
  }finally{lab?.close();dispose(dir)}
})
