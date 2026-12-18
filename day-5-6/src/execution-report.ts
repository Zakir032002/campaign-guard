import type { Plan } from './operations.ts'
import type { Queue } from './outbox.ts'

type Inspect=Pick<Queue,'states'|'attempts'|'observations'|'decision'>
const unique=(ids:string[])=>[...new Set(ids)].sort()

export function executionReport(plan:Plan,q:Inspect,at:number){
  const states=q.states(plan.run)
  const observations=q.observations(plan.run)
  const attempts=q.attempts(plan.run)
  const batchEvidence=new Map(observations.map(o=>[o.id,o]))
  const jobs=plan.jobs.map(j=>{
    const s=states.find(x=>x.id===j.id)
    const evidence=batchEvidence.get(j.id)
    return {owner:j.owner,contact:j.contact,campaigns:j.pairs.map(p=>p.campaign),
      expected:j.pairs.flatMap(p=>p.members).sort(),phase:s?.phase??'HELD',reason:s?.reason??'JOB_MISSING',
      markers:s?.attempts??0,leaseUntil:s?.until_ms??0,due:s?.due??0,lastObservation:evidence?.at??null,
      evidence:evidence?.members??[]}
  })
  const verified=unique(jobs.flatMap(j=>j.evidence.filter(e=>e.reason==='OBSERVED_STOPPED').map(e=>e.member)))
  const unresolved=plan.targets.filter(t=>!verified.includes(t)).map(member=>{
    const job=jobs.find(j=>j.expected.includes(member))
    const memberReason=job?.evidence.find(e=>e.member===member)?.reason
    return {member,owner:job?.owner??null,reason:memberReason&&memberReason!=='ELIGIBLE'?
      memberReason:job?.reason??'JOB_MISSING',
      observedAt:job?.lastObservation??null}
  })
  const latestByOwner=new Map(observations.map(o=>[plan.jobs.find(j=>j.id===o.id)?.owner,o]))
  const latest=[...latestByOwner.values()]
  const seenControls=new Set(latest.flatMap(o=>o.protectedObserved))
  const missingControls=[...plan.protected,...plan.manual].filter(id=>!seenControls.has(id)).sort()
  const late=unique(observations.flatMap(o=>o.late))
  const unplanned=unique(observations.flatMap(o=>o.unplanned))
  const unplannedStopped=unique(observations.flatMap(o=>o.unplannedStopped??[]))
  const unintended=unique(observations.flatMap(o=>o.unintended))
  const incompleteBatches=jobs.filter(j=>j.phase!=='VERIFIED').length
  return {source:'SIMULATED',day2Decision:'UNKNOWN',writeAllowed:false,execution:'ISOLATED_SIMULATOR_ONLY',
    status:unintended.length||unplannedStopped.length?'UNSAFE':unresolved.length||incompleteBatches||unplanned.length||late.length||missingControls.length?
      'PARTIAL':'VERIFIED_SCOPE',decision:q.decision(plan.run),asOf:at,revision:plan.revision,
    approval:plan.approval?.reference??null,expires:plan.review.expires,
    totals:{jobs:plan.jobs.length,expectedOwners:new Set(plan.baseline?.map(m=>m.owner)).size,
      plannedOwners:new Set(jobs.map(j=>j.owner)).size,contacts:new Set(jobs.map(j=>j.contact)).size,
      reviewed:plan.targets.length,baseline:plan.observed.length,markers:attempts.length,
      acceptedReceipts:attempts.filter(a=>a.response==='ACCEPTED').length,verified:verified.length,
      protected:plan.protected.length,manual:plan.manual.length,incompleteBatches},
    verified,unresolved,protected:plan.protected,manual:plan.manual,missingControls,unplanned,unplannedStopped,unintended,late,
    overdue:jobs.filter(j=>j.phase!=='VERIFIED'&&j.phase!=='HELD'&&
      (j.phase==='CHECK'&&j.leaseUntil<=at&&j.due<=at||plan.review.expires<=at)).map(j=>j.expected),
    jobs}
}
