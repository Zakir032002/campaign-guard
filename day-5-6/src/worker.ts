import {prepare,demand} from './plan.ts'
import type {Context,Plan} from './plan.ts'
import type {Ledger} from '../compat/day4/ledger.ts'
import {MAX_ATTEMPTS} from './outbox.ts'
import type {Queue} from './outbox.ts'
import type {LocalProvider,Fault,Reply} from '../lab/fake-fuse.ts'

export type Runtime={
  db:Ledger,queue:Queue,provider:LocalProvider,ctx:Context,plan:Plan,
  revoked:boolean
}
export type Step={fault?:Fault,crash?:'CLAIM'|'MARK'|'EFFECT',loseRead?:boolean}
export function workOne(r:Runtime,now:number,step:Step={}):boolean{
  const {queue,provider,plan}=r
  const ticket=queue.claim(plan.run,now)
  if(!ticket)return false
  const job=ticket.job
  // A worker reclaimed after a possibly committed write is restricted to readback.
  function observe(){
    let outcome:string
    try { outcome=provider.inspect(job) } catch {outcome='UNREADABLE'}
    if(outcome==='OBSERVED_STOPPED')queue.finish(ticket!,now,'VERIFIED','OBSERVED_STOPPED')
    else queue.finish(ticket!,now,'HELD',outcome)
  }
  if(ticket.mode==='READ'){observe();return true}
  if(step.crash==='CLAIM')process.exit(84)
  try {
    demand(!r.revoked,'REVOKED')
    const fresh=prepare(r.ctx,r.db,plan.review,now)
    const expected=fresh.jobs.find(j=>j.id===job.id)
    demand(fresh.binding===plan.binding&&JSON.stringify(expected)===JSON.stringify(job),'PLAN_CHANGED')
  } catch {
    queue.hold(ticket,now,'REVALIDATION_FAILED')
    return true
  }
  const issue=provider.gate(job)
  if(issue){queue.hold(ticket,now,issue);return true}
  // Persist the uncertainty marker BEFORE calling the independent provider.
  if(!queue.begin(ticket,now))return true
  if(step.crash==='MARK')process.exit(85)
  let answer:Reply
  try{
    answer=provider.stop(job,step.fault)
    if(step.fault==='AFTER_EFFECT')throw Error('SIMULATED_LOST_RESPONSE')
  } catch {
    queue.finish(ticket,now,'CHECK','AMBIGUOUS_IO',now+1000)
    return true
  }
  if(step.crash==='EFFECT'&&answer.status===204)process.exit(86)
  if(answer.status===204) {
    if(step.loseRead)provider.access(job.owner,true,false)
    observe()
  } else if(answer.status===429) {
    const delay=Number.isSafeInteger(answer.retryMs)&&Number(answer.retryMs)>0?Number(answer.retryMs):5000
    queue.finish(ticket,now,ticket.attempts+1<MAX_ATTEMPTS?'RETRY':'HELD','RATE_LIMITED',now+delay)
  } else if(answer.status===404) {
    queue.finish(ticket,now,'HELD',answer.code==='CONTACT_NOT_IN_CAMPAIGN'?'NO_MATCH':
      answer.code==='CAMPAIGN_NOT_FOUND'?'INVALID_CAMPAIGN':'UNKNOWN_404')
  } else if([401,403].includes(answer.status)) {
    queue.finish(ticket,now,'HELD','AUTH_REQUIRED')
  } else if(answer.status===422) {
    queue.finish(ticket,now,'HELD','INVALID_REQUEST')
  } else {
    queue.finish(ticket,now,'CHECK','AMBIGUOUS_RESPONSE',now+1000)
  }
  return true
}
export function drain(r:Runtime,now:number){
  // No sleeps or internal clock advancement. Deferred work remains visible.
  for(let i=0;i<=r.plan.jobs.length*2+5;i++)if(!workOne(r,now))return
  throw Error('UNBOUNDED_LOOP')
}

// One deliberate action per operation. This helper has no external transport.
export function restoreAccess(r:Runtime,jobId:string,now:number){
  const job=r.plan.jobs.find(j=>j.id===jobId)
  if(!job||r.revoked)return false
  try{
    const fresh=prepare(r.ctx,r.db,r.plan.review,now)
    if(fresh.binding!==r.plan.binding || !fresh.jobs.some(j=>JSON.stringify(j)===JSON.stringify(job)))return false
    if(r.provider.gate(job))return false
    return r.queue.requestRecovery(job,now,'RESTORE_ACCESS')
  }catch{return false}
}
