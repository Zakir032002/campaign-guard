import type {Queue} from '../../day-5-6/src/outbox.ts'
import {LEASE} from '../../day-5-6/src/outbox.ts'
import type {Plan} from '../../day-5-6/src/operations.ts'
import {ident,reconcile} from './evidence.ts'
import type {Scope,Sweep} from './evidence.ts'
import type {scans} from './scan-store.ts'
type Round=ReturnType<ReturnType<typeof scans>['read']>

export function freeze(plan:Plan,owners:string[],win:number,fence:number):Scope {
  if(!plan.approval||!plan.baseline)throw Error('NO_REVIEWED_SCOPE')
  return {workspace:plan.approval.workspace,run:plan.run,owners:[...owners].sort(),win,fence,
    members:structuredClone(plan.baseline),targets:[...plan.targets],protected:[...plan.protected],manual:[...plan.manual]}
}

export function evidence(scope:Scope,rounds:Round[],plan:Plan,queue:Pick<Queue,'attempts'|'states'>) {
  // Never use Day 6 VERIFIED to confirm a membership. Attempt times are only a lower bound.
  const attempts=queue.attempts(plan.run)
  const jobs=queue.states(plan.run)
  const base=reconcile(scope,rounds)
  const details=base.details.map(row=>{
    const member=scope.members.find(m=>m.id===row.id)!
    const key=ident(member.owner,member.campaignId,'leads')
    const membership=ident(member.owner,member.campaignId,member.contactId,member.id)
    const facts={...row,campaignId:member.campaignId,contactId:member.contactId,
      observations:rounds.map(p=>({round:p.round,observedAt:p.firstSeen[membership]??null,
        state:p.rows.get(key)?.find(x=>x.id===member.id&&x.contactId===member.contactId)?.status??'UNOBSERVED',
        complete:p.rows.has(key)&&!p.gaps.has(key)}))}
    if(row.group!=='TARGET')return facts
    const job=plan.jobs.find(j=>j.pairs.some(p=>p.members.includes(row.id)))
    const attempt=attempts.filter(a=>a.id===job?.id).at(-1)
    // Outbox attempts store replied_at. Only the quota ledger calls it reply_at.
    const receipt=attempt?.replied_at
    const marked=attempt?.marked_at
    const validMark=typeof marked==='number'&&Number.isSafeInteger(marked)&&marked>=scope.fence
    const lower=!validMark?Infinity:attempt?.response!=='ACCEPTED'?marked+LEASE:
      typeof receipt==='number'&&Number.isSafeInteger(receipt)&&receipt>=marked?receipt:Infinity
    const reasons=new Set(row.reasons)
    if(!Number.isSafeInteger(lower))reasons.add('NO_DISPATCH_BOUNDARY')
    if(attempt&&['NO_MATCH','INVALID_CAMPAIGN','UNKNOWN_404','AUTH_REQUIRED','INVALID_REQUEST','RATE_LIMITED']
      .includes(String(attempt.response)))reasons.add('STOP_REFUSED_'+String(attempt.response))
    if(attempt&&rounds.some(p=>p.start<lower))reasons.add('OBSERVATION_BEFORE_BOUNDARY')
    if(jobs.find(j=>j.id===job?.id)?.phase==='CHECK')reasons.add('POSSIBLE_IN_FLIGHT')
    return {...facts,reasons:[...reasons].sort()}
  })
  const verified=details.filter(r=>r.group==='TARGET'&&!r.reasons.length).map(r=>r.id).sort()
  const extra=unreviewedActivity(scope,base.unreviewed,rounds)
  const sightings=base.unreviewed.map(key=>({
    key,firstObserved:rounds.find(p=>Object.hasOwn(p.firstSeen,key))?.firstSeen[key]??null
  }))
  const scopedEvidence=!scope.targets.length?'NO_TARGETS':
    verified.length===scope.targets.length&&base.scopedEvidence==='COMPLETE'&&!extra.length?'COMPLETE':'HELD'
  return {...base,details,verified,scopedEvidence,unreviewedActivity:extra,sightings,
    through:rounds.at(-1)?.finish??null,unresolved:scope.targets.filter(t=>!verified.includes(t)),
    needsAttention:base.needsAttention||scopedEvidence!=='COMPLETE',
    owners:scope.owners.map(owner=>({owner,expected:details.filter(r=>r.owner===owner&&r.group==='TARGET').length,
      verified:details.filter(r=>r.owner===owner&&verified.includes(r.id)).length,
      gaps:base.gaps.filter(g=>g.split('/')[1]===owner)})),
    rounds:rounds.map(r=>({round:r.round,start:r.start,finish:r.finish,pages:r.pages,gaps:[...r.gaps],history:r.history}))}
}

function unreviewedActivity(scope:Scope,extras:string[],passes:Sweep[]){
  const reviewed=scope.members.filter(m=>scope.targets.includes(m.id))
  // A newly discovered campaign has no reviewed campaign row. Keep activity
  // for known contacts visible, without assigning campaign purpose or authority.
  const potential=new Set(extras.map(key=>key.split('/')).filter(([, ,contact])=>
    reviewed.some(m=>m.contactId===contact))
    .map(([o,c,contact])=>ident(o,c,contact)))
  const records=new Set<string>()
  for(const pass of passes)for(const [group,rows] of pass.rows){
    const [o,c,b]=group.split('/')
    if(b!=='sent')continue
    for(const send of rows)if(typeof send.sentAt==='number'&&send.sentAt>scope.win&&
      potential.has(ident(o,c,send.contactId!)))records.add(ident(o,c,send.id))
  }
  return [...records].sort()
}
