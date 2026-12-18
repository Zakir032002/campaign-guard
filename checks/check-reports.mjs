import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = name => readFileSync(new URL('../reports/' + name,import.meta.url),'utf8')
const caps = JSON.parse(read('capabilities.json'))
const scenarios = JSON.parse(read('scenarios.json'))
const decision = JSON.parse(read('decision.json'))
assert.equal(caps.source,'ASSIGNMENT_BRIEF_UNVERIFIED')
assert.deepEqual(caps.inventory.map(r => r.key),['won_trigger','account_contacts','campaign_filter',
  'existing_stop','automation_identity','cross_owner_action','rest_ownership',
  'partial_failure_reporting','independent_readback'])
assert.ok(caps.inventory.every(r => r.workspaceState === 'UNKNOWN'))
assert.equal(scenarios.source,'SIMULATED')
assert.equal(scenarios.reports.length,6)
for (const r of [...scenarios.reports,...scenarios.controls,scenarios.comparison.snapshot]) {
  assert.deepEqual([...r.verified,...r.unresolved].sort(),r.proposed)
  assert.equal(r.stopRequests,r.writes.length)
  assert.equal(r.acceptedWrites,r.writes.filter(w => w.outcome === 'ACCEPTED').length)
}
assert.deepEqual(scenarios.comparison.missed,['M9'])
assert.deepEqual(scenarios.replay,{attempted:4,sharedResult:true})
assert.equal(decision.source,'UNTESTED')
assert.equal(decision.verdict,'UNKNOWN')
assert.deepEqual(decision.trials.map(t => [t.kind,t.ref,t.effect,t.reporting]),[
  ['healthy',null,'UNKNOWN','UNKNOWN'],['outage',null,'UNKNOWN','UNKNOWN']
])
assert.match(read('day-1.md'),/proxy denied/)
const day2 = read('day-2.md')
assert.match(day2,/Native decision \*\*UNKNOWN\*\*/)
assert.match(day2,/guardrailFailure \| UNSAFE/)
assert.match(day2,/\(SIMULATED\)/)
assert.ok(day2.trimEnd().endsWith(decision.operatorQuestion))
console.log('Default report invariants passed.')
