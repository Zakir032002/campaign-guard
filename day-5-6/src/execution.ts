import { canonical } from '../../day-3-4/src/model.ts'
import { examine } from './evidence.ts'
import { MAX_ATTEMPTS } from './outbox.ts'
import type { Queue,Ticket } from './outbox.ts'
import { parentView } from './parent.ts'
import type { ParentSource } from './parent.ts'
import { buildJobs,demand,runKey,validJob } from './operations.ts'
import type { Plan } from './operations.ts'
import { parseReply } from './transport.ts'
import type { Provider } from './transport.ts'

export type Execution={parent:ParentSource,queue:Queue,provider:Provider}
export const runFor=(p:ParentSource)=>runKey({workspace:p.signal.workspaceId,org:p.signal.orgId,
  opportunity:p.signal.opportunityId},p.signal.revision)
const reasonCodes=new Set(['NO_CURRENT_PREVIEW','EVENT_DRIFT','OPPORTUNITY_DRIFT','NOT_A_WIN','SCOPE_EXPIRED',
  'INCOMPLETE_ROSTER','PREVIEW_DRIFT','PREVIEW_SUPERSEDED','BINDING_DRIFT','EXPIRED_REVIEW',
  'DAY2_EXECUTION_DEFERRED','NON_SIMULATED_SOURCE'])
const permanentlyStale=new Set(['NO_CURRENT_PREVIEW','OPPORTUNITY_DRIFT','NOT_A_WIN','EVENT_DRIFT',
  'PREVIEW_SUPERSEDED','DAY2_EXECUTION_DEFERRED'])
function holdReason(e:unknown){
  return e instanceof Error&&reasonCodes.has(e.message)?e.message:'REVALIDATION_FAILED'
}

export class RequestDeferred extends Error {
  readonly until:number
  constructor(until:number,reason:string){super(reason);this.until=until}
}
export type Admission={
  jobId:string,
  read:(ticket:Ticket,kind:'PREFLIGHT'|'RECOVERY'|'VALIDATION')=>unknown|Promise<unknown>,
  reserveStop:(ticket:Ticket)=>void,
  dispatch:(ticket:Ticket)=>unknown|Promise<unknown>,
  marked?:()=>void
  retryAt?:(candidate:number)=>number
}
async function read(r:Execution,owner:string,a?:Admission,t?:Ticket,kind:'PREFLIGHT'|'RECOVERY'|'VALIDATION'='PREFLIGHT'){
  try{return await (a&&t?a.read(t,kind):r.provider.read(owner))}
  catch(e){if(e instanceof RequestDeferred)throw e;return null}
}

async function binding(r:Execution,t:Ticket['job'],plan:Plan){
  demand(r.parent.clock()<plan.review.expires,'EXPIRED_REVIEW')
  const {fresh,scope}=await parentView(r.parent)
  demand(fresh.fingerprint===plan.review.fingerprint&&fresh.accountId===plan.approval?.account&&
    canonical(scope.members)===canonical(plan.baseline)&&
    canonical(buildJobs(plan.run,plan.binding,plan.targets,scope.members).find(j=>j.id===t.id))===canonical(t),
    'BINDING_DRIFT')
}

export async function workApproved(r:Execution,crash?:'CLAIM'|'MARK'|'EFFECT',a?:Admission){
  const {queue,provider,parent}=r, run=runFor(parent), now=parent.clock
  const plan=queue.plan(run)
  if(!plan)return false
  const t=queue.claim(run,now,a?.jobId)
  if(!t)return false
  const j=t.job
  demand(validJob(j,plan.binding),'TAMPERED_OUTBOX')

  async function observe(){
    const earliest=Number(queue.attempts(run).filter(a=>a.id===j.id).at(-1)?.marked_at??now())
    let value:unknown
    try{value=await read(r,j.owner,a,t!,'RECOVERY')}
    catch(e){
      if(e instanceof RequestDeferred){queue.finish(t!,now,'CHECK',e.message,e.until);return}
      throw e
    }
    const at=now()
    const {issue,observation}=examine(value,j,plan!,at,earliest,'AFTER')
    queue.finish(t!,now,issue?'HELD':'VERIFIED',observation.reason,0,observation)
  }
  // A persisted CHECK owns observation only. Current authorization gates new writes.
  if(t.mode==='READ'){await observe();return true}
  if(crash==='CLAIM')process.exit(84)
  let gate
  try{
    await binding(r,j,plan)
    const before=now()
    const evidence=await read(r,j.owner,a,t)
    gate=examine(evidence,j,plan,now(),before,'BEFORE')
    if(gate.issue){queue.hold(t,now,gate.issue,gate.observation);return true}
    await binding(r,j,plan)
    demand(gate.observation.at>=now()-5000,'SCOPE_EXPIRED')
    a?.reserveStop(t)
  }catch(e){
    if(e instanceof RequestDeferred){queue.park(t,now,e.until,e.message);return true}
    const reason=holdReason(e)
    if(permanentlyStale.has(reason))queue.invalidate(run,now,reason)
    else queue.hold(t,now,reason)
    return true
  }
  if(!queue.begin(t,now,gate.observation.at))return true
  if(crash==='MARK')process.exit(85)
  a?.marked?.()
  if(parent.ledger.view(parent.signal,now())?.fingerprint!==plan.review.fingerprint){
    queue.invalidate(run,now,'PREVIEW_SUPERSEDED')
    return true
  }
  if(!queue.dispatchAllowed(t,now()))return true
  const markedAt=now()
  let raw:unknown,lost=false
  try{raw=await (a?a.dispatch(t):provider.attempt(j))}
  catch(e){
    if(e instanceof RequestDeferred){queue.finish(t,now,'CHECK',e.message,e.until);return true}
    raw=null;lost=true
  }
  const receivedAt=now()
  const reply=parseReply(raw,receivedAt)
  if(lost)reply.code='AMBIGUOUS_IO'
  if(crash==='EFFECT'&&reply.state==='ACCEPTED')process.exit(86)
  if(reply.state==='ACCEPTED'){
    if(queue.receipt(t,now,reply.code,reply.correlation))await observe()
    return true
  }
  if(reply.state==='UNCERTAIN'){
    queue.finish(t,now,'CHECK',reply.code,receivedAt+reply.delay,undefined,reply);return true
  }
  if(reply.state==='THROTTLED'){
    queue.finish(t,now,t.attempts+1<MAX_ATTEMPTS?'RETRY':'HELD',reply.code,a?.retryAt?.(receivedAt+reply.delay)??receivedAt+reply.delay,undefined,reply)
    return true
  }
  let readback
  if(reply.code==='INVALID_CAMPAIGN'){
    try{readback=examine(await read(r,j.owner,a,t,'VALIDATION'),j,plan,now(),markedAt,'BEFORE').observation}
    catch(e){if(!(e instanceof RequestDeferred))throw e}
  }
  queue.finish(t,now,'HELD',reply.code,0,readback,reply)
  return true
}

export async function drainApproved(r:Execution){
  const n=r.queue.plan(runFor(r.parent))?.jobs.length??0
  for(let i=0;i<=n*2+5;i++)if(!await workApproved(r))return
  throw Error('UNBOUNDED_DRAIN')
}

export async function restoreApproved(r:Execution,id:string){
  const plan=r.queue.plan(runFor(r.parent))
  const job=plan?.jobs.find(j=>j.id===id)
  if(!plan||!job)return false
  try{
    await binding(r,job,plan)
    const start=r.parent.clock(), raw=await read(r,job.owner)
    if(examine(raw,job,plan,r.parent.clock(),start,'BEFORE').issue)return false
    await binding(r,job,plan)
    return r.queue.requestRecovery(job,r.parent.clock,'RESTORE_ACCESS')
  }catch{return false}
}
