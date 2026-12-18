import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(name)=>readFileSync(new URL('../reports/'+name,import.meta.url),'utf8')
const [d7,d8]=[7,8].map(n=>JSON.parse(read('day-'+n+'.json')))
for(const report of [d7,d8]){
  assert.equal(report.source,'SIMULATED')
  assert.equal(report.day2Decision,'UNKNOWN')
  assert.equal(report.liveValidation,'UNTESTED')
  assert.equal(report.writeAllowed,false)
  assert.equal(report.implementation,'LOCAL_READY')
}
assert.deepEqual(d7.reference.lastSlot.map(x=>x.slots.filter(x=>x.afterDeadline).length),[1,0])
for(const trial of d7.actual){
  const b=trial.timing.filter(t=>t.owner==='B').sort((a,b)=>a.due-b.due)
  const first=trial.requests.actual.find(r=>r.owner==='B'&&r.operation==='PREFLIGHT')
  assert.equal(first.reference,b[trial.policy==='deadline'?0:1].job)
  assert.equal(b.find(t=>t.missed).job,b[0].job)
}
assert.equal(d7.refusal.resumed-d7.refusal.start,6000)
assert.ok(d7.refusal.missed)
assert.ok(d7.refusal.trace.actual.some(r=>r.owner==='B'&&r.at===d7.refusal.start+1))
assert.equal(d7.reopen.resumed,null)
assert.deepEqual(d7.restarts.map(x=>[x.exit,x.unusedPermits,x.stopRequests,x.recoveryReads]),
  [[87,1,1,1],[85,1,0,1],[86,0,1,1]])
for(const r of Object.values(d8.cases)){
  assert.equal(r.results.expected,3)
  assert.deepEqual([...r.results.verified,...r.results.unresolved].sort(),r.scope.targets)
  assert.equal(new Set(r.audit.actual.map(r=>r.permit)).size,r.audit.requests)
  assert.equal(r.audit.permits-r.audit.unusedPermits,r.audit.requests)
}
const {healthy,lostAccess,pendingApproval,lostReceipt,newEnrollment,quotaExhaustion,controlDrift}=d8.cases
assert.deepEqual(healthy.results.verified,['M1','M2','M3'])
assert.deepEqual(lostAccess.results.unresolved,['M2','M3'])
assert.deepEqual(pendingApproval.results.pending,['M1'])
assert.deepEqual(lostReceipt.results.verified,['M1','M2','M3'])
assert.deepEqual(newEnrollment.results.verified,['M1','M2','M3'])
assert.deepEqual(newEnrollment.results.unreviewed,['A/P1/C2/M9'])
assert.deepEqual(newEnrollment.results.lateSentRecords,['A/P1/S1'])
assert.deepEqual(newEnrollment.results.protectedUnchanged,['M4','M5','M6'])
assert.deepEqual(newEnrollment.results.manual,['M7','M8'])
assert.equal(newEnrollment.results.scopedEvidence,'HELD')
assert.equal(quotaExhaustion.results.scopedEvidence,'HELD')
assert.ok(controlDrift.results.details.find(r=>r.id==='M4').reasons.includes('CONTROL_CHANGED'))
assert.match(read('day-7.md'),/Refusal and other-owner progress/)
assert.match(read('day-8.md'),/A\/P1\/C2\/M9/)
console.log('Day 7 and Day 8 integrated report invariants passed.')
