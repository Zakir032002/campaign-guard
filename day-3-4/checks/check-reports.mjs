import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = name => readFileSync(new URL('../reports/' + name,import.meta.url),'utf8')
const [day3,day4] = [3,4].map(day => JSON.parse(read(`day-${day}.json`)))
for (const d of [day3,day4]) {
  assert.equal(d.source,'SIMULATED')
  assert.equal(d.day2Decision,'UNKNOWN')
  assert.equal(d.implementationStatus,'LOCAL_READY')
  assert.equal(d.salesforceEvidence,'UNTESTED')
  assert.equal(d.fuseEvidence,'UNTESTED')
  assert.equal(d.writeAllowed,false)
}
assert.equal(day3.opening.won,false)
assert.deepEqual(day3.steps.map(s => [s.result.receipt.classification,s.state.pending]),
  [['ACCEPTED',1],['DUPLICATE',1],['DUPLICATE',1],['REOPENED',0],['DUPLICATE',0],['STALE',0],['ACCEPTED',1]])
assert.equal(day3.conflict.conflict.state.conflicts,1)
assert.equal(day3.conflict.conflict.state.pending,0)
assert.equal(day3.reopenedPreview,null)
assert.deepEqual(day3.rollback.persisted,{events:0,intents:0,streams:0})
assert.equal(day3.rollback.retry.state.pending,1)
assert.ok([...day3.steps,day3.conflict.first,day3.conflict.conflict,day3.rollback.failed,day3.rollback.retry]
  .every(x => x.externalEffectAttempts === 0))
const [baseline,pair,partial] = ['current','pairConflict','ownerGap'].map(k => day4[k].result.preview)
assert.deepEqual(baseline.candidates,['M1','M2','M3'])
assert.deepEqual(baseline.preserved,['M4','M5','M6'])
assert.deepEqual(baseline.review,['M7','M8'])
assert.deepEqual(pair.candidates,['M2','M3'])
assert.equal(pair.rows.find(r => r.id === 'M1').reason,'PAIR_CONFLICT')
assert.equal(pair.rows.find(r => r.id === 'M9').reason,'EXPLICIT_EXCEPTION')
assert.deepEqual(partial.candidates,['M1'])
assert.deepEqual(partial.coverageGaps,['B'])
assert.equal(partial.totals.observed,8)
assert.equal(day4.invalidated.preview,null)
assert.equal(day4.externalEffectAttempts,0)
for (const p of [baseline,pair,partial]) {
  assert.equal(p.writeAllowed,false)
  assert.match(p.fingerprint,/^[0-9a-f]{64}$/)
  const partition = [...p.candidates,...p.preserved,...p.review].sort()
  assert.deepEqual(partition,p.rows.map(r => r.id))
  assert.equal(new Set(partition).size,partition.length)
}
assert.match(read('day-3.md'),/duplicateAfterRestart/)
assert.match(read('day-4.md'),/revision 7 no longer has a viewable preview/i)
console.log('Day 3 and Day 4 report invariants passed.')
