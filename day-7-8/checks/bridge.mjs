// Test-only adapter for the unmodified Day 6 starter. No application imports private fixture truth.
import assert from 'node:assert/strict'
import {context,create,directory,dispose,NOW} from '../../day-5-6/lab/runtime.ts'
import {drain} from '../../day-5-6/src/worker.ts'
import {scope,seed,task,world,reader,send,enroll,NOW as CLOCK} from '../lab/scenario.ts'
import {budget} from '../src/budget.ts'
import {pick} from '../src/scheduler.ts'
import {sweep,reconcile} from '../src/evidence.ts'
const dir=directory(),b=budget()
let r
try{
  assert.deepEqual(context().scope,seed())
  assert.equal(NOW,CLOCK)
  r=create(dir)
  const plan=r.plan,s=scope()
  for(const k of ['targets','protected','manual'])assert.deepEqual(s[k],plan[k])
  assert.deepEqual(s.members.map(m=>m.id).sort(),plan.observed)
  assert.equal(plan.jobs.length,3)
  s.run=plan.run
  const tasks=plan.jobs.map((job,i)=>task(job.id,job.owner,[30000,5000,60000][i],{expires:plan.review.expires}))
  const choice=pick(tasks,b,NOW)
  assert.equal(choice.chosen.id,plan.jobs[1].id)
  assert.deepEqual(plan.jobs.map(j=>j.pairs.flatMap(p=>p.members)),[['M1'],['M2'],['M3']])
  // Independent Day 6 execution for compatibility only. Its existing worker does not use this scheduler.
  drain(r,NOW)
  assert.equal(r.provider.calls().length,3)
  const fixture=world()
  const oracle=r.provider.rows().map(({pending,late,approval,...m})=>m)
  assert.deepEqual(oracle,fixture.members)
  const evidence=[1,2].map(i=>{
    const snapshot=structuredClone(fixture)
    if(i===1)snapshot.sends.push(send())
    else enroll(snapshot)
    const at=NOW+i*5000
    return sweep(s,'r'+i,at,reader(snapshot,at),b)
  })
  const result=reconcile(s,evidence)
  assert.deepEqual(result.verified,plan.targets)
  assert.deepEqual(result.unreviewed,['A/P1/C2/M9'])
  assert.deepEqual(result.lateSentRecords,['A/P1/S1'])
  assert.equal(result.scopedEvidence,'HELD')
  assert.equal(r.provider.calls().length,3)
  console.log('PASS | Day 6 plan and effects, scheduling projection, two synthetic reads, M9 held and one late record retained.')
}finally{r?.close();b.close();dispose(dir)}
