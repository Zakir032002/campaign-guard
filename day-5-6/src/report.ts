import type {Runtime} from './worker.ts'
import {fixtureScore} from '../lab/audit.ts'
// Execution outcomes come only from durable receipts. The second part is an independent
// fixture audit. A real service has no privileged view of database truth.
export function report(r:Runtime){
  const {plan,queue,provider}=r
  const states=queue.states(plan.run)
  const checked=plan.jobs.filter(j=>states.find(s=>s.id===j.id)?.phase==='VERIFIED')
    .flatMap(j=>j.pairs.flatMap(p=>p.members)).sort()
  const open=plan.targets.filter(id=>!checked.includes(id))
  const observed=r.ctx.scope.owners.flatMap(o=>provider.readOwner(o.id,0).members??[])
  const controls=r.ctx.scope.members.filter(m=>!plan.targets.includes(m.id)&&m.state==='active')
  const harm=controls.filter(m=>observed.some(a=>a.id===m.id&&a.state==='stopped')).map(m=>m.id)
  const missing=controls.filter(m=>!observed.some(a=>a.id===m.id)).map(m=>m.id)
  const drift=observed.filter(m=>!plan.observed.includes(m.id)).map(m=>m.id)
  const late=observed.filter(m=>m.late&&plan.targets.includes(m.id)).map(m=>m.id)
  const state=harm.length?'UNSAFE':open.length||late.length||drift.length||missing.length?'PARTIAL':'VERIFIED_SCOPE'
  return {source:'SIMULATED',nativeDecision:'UNKNOWN',status:state,
    reviewedMemberships:plan.targets.length,verified:checked,unresolved:open,
    protected:plan.protected,manualReview:plan.manual,
    batches:states.map(s=>({owner:s.owner,phase:s.phase,reason:s.reason,dispatchMarkers:s.attempts})),
    fixtureAudit:{...fixtureScore(provider),unintended:harm,missingControls:missing,unplanned:drift,late}}
}
