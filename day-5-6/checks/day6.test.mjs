import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {sample,wide} from './helpers.mjs'
import {NOW,context,create,reopen,dispose,directory} from '../lab/runtime.ts'
import {crashDemo,childPath} from '../lab/crash.ts'
import {workOne,drain} from '../src/worker.ts'
import {report} from '../src/report.ts'
import {LEASE,outbox} from '../src/outbox.ts'
import {join} from 'node:path'

test('22 transaction rollback leaves no intent, partial job or audit trail',t=>{
 const r=sample(t,context(),false)
 assert.throws(()=>r.queue.enqueue(r.plan,NOW,true),/INJECTED_ROLLBACK/)
 assert.deepEqual(r.queue.states(r.plan.run),[]);assert.equal(r.queue.intents(),0);assert.equal(r.queue.history().length,0)
 const restart=outbox(join(r.dir,'outbox.sqlite'))
 try{assert.equal(restart.intents(),0);assert.deepEqual(restart.states(r.plan.run),[])}
 finally{restart.close()}
 assert.equal(r.queue.enqueue(r.plan,NOW),'QUEUED');assert.equal(r.queue.states(r.plan.run).length,3)
})
test('23 100 redeliveries never multiply outbox rows',t=>{
 const r=sample(t)
 for(let i=0;i<100;i++)assert.equal(r.queue.enqueue(r.plan,NOW),'DUPLICATE')
 assert.equal(r.queue.intents(),1);assert.equal(r.queue.states(r.plan.run).length,3)
 drain(r,NOW);assert.equal(r.provider.calls().length,3)
})
test('24 conflicting approval under one event fences out a prior dispatch claim',t=>{
 const r=sample(t),old=r.queue.claim(r.plan.run,NOW)
 assert.equal(r.queue.enqueue({...r.plan,binding:'DIFFERENT'},NOW),'CONFLICT')
 assert.equal(r.queue.begin(old,NOW+1),false);drain(r,NOW+LEASE+1)
 assert.equal(r.provider.calls().length,0)
})
test('25 concurrent claims on two connections get distinct jobs',t=>{
 const r=sample(t),b=outbox(join(r.dir,'outbox.sqlite'));t.after(()=>b.close())
 const first=r.queue.claim(r.plan.run,NOW),second=b.claim(r.plan.run,NOW)
 assert.notEqual(first.job.id,second.job.id)
})
test('26 expired holder cannot mark dispatch after another worker takes its lease',t=>{
 const r=sample(t),q=r.queue
 const old=q.claim(r.plan.run,NOW),fresh=q.claim(r.plan.run,NOW+LEASE)
 assert.equal(old.job.id,fresh.job.id);assert.ok(fresh.epoch>old.epoch)
 assert.equal(q.begin(old,NOW+LEASE+1),false);assert.equal(q.begin(fresh,NOW+LEASE+1),true)
})
test('27 a stale receipt cannot overwrite a newer recovery claim',t=>{
 const r=sample(t),q=r.queue
 const old=q.claim(r.plan.run,NOW)
 assert.ok(q.begin(old,NOW));const reader=q.claim(r.plan.run,NOW+LEASE)
 assert.equal(reader.mode,'READ');assert.equal(reader.job.id,old.job.id)
 assert.equal(q.begin(reader,NOW+LEASE+1),false)
 assert.equal(q.finish(old,NOW+LEASE+1,'VERIFIED','STALE_WORKER'),false)
 assert.equal(q.states(r.plan.run)[0].phase,'CHECK')
})
test('28 child exits after claim only, renewed worker can still send once',()=>{
 const r=crashDemo('CLAIM')
 assert.equal(r.exit,84);assert.equal(r.before.fixtureAudit.providerRequests,0)
 assert.equal(r.after.status,'VERIFIED_SCOPE');assert.equal(r.firstBatchRequests,1)
})
test('29 child exits after marker but before provider call, no blind retry',()=>{
 const r=crashDemo('MARK')
 assert.equal(r.exit,85);assert.equal(r.firstBatchRequests,0)
 assert.equal(r.before.fixtureAudit.effects,0);assert.deepEqual(r.after.unresolved,['M1'])
 assert.equal(r.after.batches[0].reason,'ACTIVE_OR_UNKNOWN')
})
test('30 child exits after provider commit, durable readback confirms without a second POST',()=>{
 const r=crashDemo('EFFECT')
 assert.equal(r.exit,86);assert.equal(r.before.fixtureAudit.effects,1);assert.equal(r.before.verified.length,0)
 assert.equal(r.firstBatchRequests,1);assert.equal(r.after.fixtureAudit.providerRequests,3)
 assert.deepEqual(r.after.verified,['M1','M2','M3'])
 assert.deepEqual(r.firstBatchTrail,['READY','CLAIM_DISPATCH','DISPATCH_INTENT','CLAIM_READ','OBSERVED_STOPPED'])
})
test('31 simulated transport timeout after commit stays CHECK until the read is due',t=>{
 const r=sample(t)
 workOne(r,NOW,{fault:'AFTER_EFFECT'});drain(r,NOW+999)
 assert.equal(report(r).batches[0].phase,'CHECK')
 assert.deepEqual(report(r).unresolved,['M1']);drain(r,NOW+1000)
 assert.equal(report(r).status,'VERIFIED_SCOPE');assert.equal(r.provider.calls().length,3)
})
test('32 a 5xx with no effect is read and held, never retried blindly',t=>{
 const r=sample(t);workOne(r,NOW,{fault:'500'});drain(r,NOW+1000)
 assert.equal(report(r).batches[0].reason,'ACTIVE_OR_UNKNOWN');assert.equal(r.provider.calls().length,3)
 assert.equal(report(r).status,'PARTIAL')
})
test('33 approval revoked after uncertain outcome still allows observation but no fresh writes',t=>{
 const r=sample(t)
 workOne(r,NOW,{fault:'AFTER_EFFECT'});r.queue.invalidate(r.plan.run,NOW+1);drain(r,NOW+2000)
 assert.deepEqual(report(r).verified,['M1']);assert.equal(r.provider.calls().length,1)
})
test('34 204 plus unreadable provider state is held',t=>{
 const r=sample(t);workOne(r,NOW,{loseRead:true});drain(r,NOW+2000)
 assert.equal(report(r).batches[0].reason,'UNREADABLE');assert.deepEqual(report(r).unresolved,['M1'])
})
test('35 incomplete cancellation after 204 is never marked verified',t=>{
 const r=sample(t);workOne(r,NOW,{fault:'PENDING'});drain(r,NOW)
 assert.equal(report(r).batches[0].reason,'PENDING_STEP');assert.deepEqual(report(r).unresolved,['M1'])
})
test('36 missing expected member during recovery remains unresolved',t=>{
 const r=sample(t);workOne(r,NOW,{fault:'AFTER_EFFECT'});r.provider.remove('M1');drain(r,NOW+1000)
 assert.equal(report(r).batches[0].reason,'MISSING_ROW');assert.deepEqual(report(r).unresolved,['M1'])
})
test('37 429 defers entire owner without blocking its teammate and then retries once',t=>{
 const contender=sample(t,wide())
 const q=contender.queue,k=contender.plan.run
 const first=q.claim(k,NOW),second=q.claim(k,NOW)
 assert.equal(first.job.owner,second.job.owner)
 assert.ok(q.begin(first,NOW))
 assert.ok(q.finish(first,NOW,'RETRY','RATE_LIMITED',NOW+6000))
 assert.equal(q.begin(second,NOW+1),false)
 const r=sample(t,wide())
 workOne(r,NOW,{fault:'429'});drain(r,NOW+5999)
 assert.deepEqual(r.provider.calls().map(c=>c.owner),['A','B','B'])
 assert.deepEqual(report(r).verified,['M2','M3']);drain(r,NOW+6000)
 assert.equal(report(r).verified.length,53);assert.equal(r.provider.calls().length,5)
})
test('38 repeated 429s exhaust the bounded attempt count',t=>{
 const r=sample(t)
 workOne(r,NOW,{fault:'429'});workOne(r,NOW+6000,{fault:'429'});drain(r,NOW+15000)
 const v=report(r);assert.equal(v.batches[0].phase,'HELD');assert.equal(v.batches[0].dispatchMarkers,2)
 assert.equal(r.provider.calls().filter(c=>c.owner==='A').length,2)
})
test('39 revocation is durable across closing and reopening the database',()=>{
 const dir=directory()
 try{
  const a=create(dir);a.queue.invalidate(a.plan.run,NOW);a.close()
  const r=reopen(dir)
  try{drain(r,NOW+1);assert.equal(r.provider.calls().length,0);assert.equal(report(r).unresolved.length,3)}
  finally{r.close()}
 }finally{dispose(dir)}
})
test('40 two worker processes drain one durable outbox with no duplicate simulated calls',async()=>{
 const dir=directory()
 try{
  create(dir).close()
  await Promise.all([1,2].map(()=>promisify(execFile)(process.execPath,[childPath,dir,'DRAIN'],{timeout:12000})))
  const r=reopen(dir)
  try{
   const calls=r.provider.calls()
   assert.equal(calls.length,3);assert.equal(new Set(calls.map(c=>c.job)).size,3)
   assert.equal(report(r).status,'VERIFIED_SCOPE')
  }finally{r.close()}
 }finally{dispose(dir)}
})
import {restoreAccess} from '../src/worker.ts'
test('41 only explicitly released never-dispatched jobs recover after B access returns',t=>{
 const r=sample(t);r.provider.access('B',false);drain(r,NOW)
 const ids=r.plan.jobs.filter(j=>j.owner==='B').map(j=>j.id)
 assert.equal(restoreAccess(r,ids[0],NOW+1),false)
 r.provider.access('B',true)
 drain(r,NOW+2);assert.equal(r.provider.calls().length,1)
 for(const id of ids)assert.equal(restoreAccess(r,id,NOW+3),true)
 drain(r,NOW+4);assert.equal(report(r).status,'VERIFIED_SCOPE')
 assert.equal(r.provider.calls().length,3);assert.equal(restoreAccess(r,ids[0],NOW+5),false)
})
test('42 restored credentials cannot resurrect stale or revoked work',t=>{
 const r=sample(t);r.provider.access('A',false);drain(r,NOW);r.provider.access('A',true)
 const j=r.plan.jobs[0]
 assert.equal(restoreAccess(r,j.id,r.plan.review.expires),false)
 r.queue.invalidate(r.plan.run,NOW+1)
 assert.equal(restoreAccess(r,j.id,NOW+2),false)
})
test('43 a previously unreadable write permits a read-only recheck after access returns',t=>{
 const r=sample(t);workOne(r,NOW,{loseRead:true});drain(r,NOW)
 r.provider.access('A',true)
 const j=r.plan.jobs[0]
 assert.equal(restoreAccess(r,j.id,NOW+1),false)
 assert.equal(r.queue.requestRecovery(j,NOW+2,'RECHECK'),true)
 drain(r,NOW+3)
 assert.equal(report(r).status,'VERIFIED_SCOPE');assert.equal(r.provider.calls().length,3)
})
test('44 an uncertain attempt still active cannot be replayed via access recovery',t=>{
 const r=sample(t);workOne(r,NOW,{fault:'500'});drain(r,NOW+1000)
 const j=r.plan.jobs[0]
 assert.equal(restoreAccess(r,j.id,NOW+1500),false)
 assert.equal(r.queue.requestRecovery(j,NOW+2000,'RECHECK'),true)
 drain(r,NOW+2001)
 assert.equal(report(r).status,'PARTIAL');assert.equal(r.provider.calls().length,3)
})
