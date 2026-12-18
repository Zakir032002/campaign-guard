import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trial,recover,guardDisposition} from '../lab/experiment.mjs'
import {fixture,classify,people} from '../lab/scale/scenario.mjs'
import {stages,total} from '../src/model.ts'
const raw=recover(),frames=stages(raw.frames)
const frameChange=fn=>{const f=structuredClone(raw.frames);fn(f);return ()=>stages(f)}
const clean=trial('clean'),late=trial('late'),after=trial('after'),sibling=trial('sibling')
test('fixture contains seven known contacts and five distinct owners',()=>{
  const x=fixture(),s=classify(x)
  assert.equal(people.length,7)
  assert.equal(new Set(x.campaigns.map(c=>c.owner)).size,5)
  assert.deepEqual([s.targets.length,s.review.length,s.preserve.length],[42,1,15])
  assert.equal(x.members.length,58)
})
test('all three protection classes remain distinct',()=>{
  for(const key of ['onboarding','expansion','Other account'])
    assert.equal(frames.at(-1).rows.filter(r=>r.purpose===key&&r.group==='preserved').length,5)
})
test('preview partitions frozen work and controls',()=>{
  assert.deepEqual(frames[0].counts,{target:42,verified:0,open:42,protected:15,review:1,late:0,blocked:0})
  assert.equal(frames[0].stopCalls,0)
})
test('real child exits after one effect while one operation is uncertain',()=>{
  assert.deepEqual([raw.exit,raw.committed,raw.uncertain],[86,1,1])
  assert.equal(frames[1].counts.verified,0)
  assert.equal(frames[1].stopCalls,1)
})
test('replay does not create another plan or repeat the first dispatch',()=>{
  assert.equal(raw.duplicates,0)
  assert.equal(raw.jobs,35)
  assert.equal(frames[4].stopCalls,35)
  assert.equal(frames[4].reads,42)
})
test('blocked fifth owner accounts for exactly eight outstanding enrollments',()=>{
  assert.deepEqual(frames[2].owners.map(o=>o.verified),[9,9,8,8,0])
  assert.equal(frames[2].counts.blocked,8)
  assert.equal(frames[2].counts.open,8)
  assert.equal(frames[2].counts.verified,34)
})
test('one late record persists across restored access',()=>{
  assert.deepEqual(frames.map(f=>f.counts.late),[0,0,0,1,1])
  assert.deepEqual(frames[4].rows.filter(r=>r.late).map(r=>r.id),['L51'])
  assert.equal(frames[4].decision,'ATTENTION')
  assert.equal(frames[4].counts.verified,42)
})
test('owners reconcile to the grand total on every stage',()=>{
  for(const f of frames){
    for(const k of Object.keys(f.counts))assert.equal(f.owners.reduce((n,o)=>n+o[k],0),f.counts[k])
    assert.equal(f.counts.verified+f.counts.open,42)
    assert.equal(f.harm,0)
  }
})
test('tampered history cannot hide a late incident',()=>{
  assert.throws(frameChange(f=>{f[4].rows.find(r=>r.late).late=false}),/ERASED_LATE_HISTORY/)
})
test('an unsafe outcome outranks a clean target total',()=>{
  const f=structuredClone(raw.frames)
  f[4].harm=1
  assert.equal(stages(f)[4].decision,'UNSAFE')
})
test('missing or reassigned row cannot disappear from the plan',()=>{
  assert.throws(frameChange(f=>f[2].rows.pop()),/FRAME_DRIFT/)
  assert.throws(frameChange(f=>{f[3].rows[2].owner='R5'}),/FRAME_DRIFT/)
})
test('missing stages and out-of-order observations are rejected',()=>{
  assert.throws(frameChange(f=>f.shift()),/MISSING_FRAME/)
  assert.throws(frameChange(f=>{f[2].at=0}),/FRAME_DRIFT/)
})
test('empty selection has no implicit success rate',()=>assert.equal(total([]).target,0))
test('control case has equal coverage with different attempt counts',()=>{
  assert.deepEqual([clean.cached.requests,clean.direct.requests],[35,70])
  assert.deepEqual([clean.cached.eligibleStopped,clean.direct.eligibleStopped],[42,42])
  assert.equal(clean.direct.misses404,28)
  assert.equal(clean.guard,'SCOPE_ONLY')
})
test('pre-dispatch enrollment changes coverage while the reviewed denominator is frozen',()=>{
  assert.equal(late.reviewed,42)
  assert.equal(late.eligible,43)
  assert.equal(late.cached.reviewed,42)
  assert.deepEqual(late.cached.missed,['L-NEW'])
  assert.equal(late.direct.eligibleStopped,43)
  assert.equal(late.guard,'REVIEW_NEW')
})
test('a later arrival defeats both plans',()=>{
  for(const name of ['cached','direct'])assert.deepEqual(after[name].missed,['L-NEW'])
})
test('an unreviewed protected sibling can be stopped by both unguarded plans',()=>{
  for(const name of ['cached','direct'])assert.deepEqual(sibling[name].harm,['L-NEW'])
  assert.equal(sibling.guard,'VETO_PAIR')
})
test('guard compares owner, campaign and contact including all siblings',()=>{
  const a=fixture().members[0],b={...a,row:'new'}
  assert.equal(guardDisposition([a],[a,b]),'VETO_PAIR')
  for(const k of ['owner','contact','campaign'])assert.equal(guardDisposition([a],[a,{...b,[k]:'other'}]),'REVIEW_NEW')
})
test('counterfactual runs keep attempt counts comparable and use isolated ledgers',()=>{
  for(const v of [late,after,sibling])assert.deepEqual([v.cached.requests,v.direct.requests],[35,70])
  assert.deepEqual(trial('clean'),clean)
  assert.throws(()=>trial('live'),/INVALID_TRIAL/)
})
