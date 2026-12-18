import {workApproved,runFor,RequestDeferred} from '../../day-5-6/src/execution.ts'
import type {Admission,Execution} from '../../day-5-6/src/execution.ts'
import type {Ticket} from '../../day-5-6/src/outbox.ts'
import {parentView} from '../../day-5-6/src/parent.ts'
import type {Job,Plan} from '../../day-5-6/src/operations.ts'
import {order,timing} from './scheduler.ts'
import type {Hint,Task} from './scheduler.ts'
import type {Operation,Permit,Reply,RequestGate} from './request-gate.ts'
import {HOLD} from './request-gate.ts'

export type WorkTransport=(operation:Operation,owner:string,permit:Permit,job:Job)=>Reply|Promise<Reply>
export type Worker={execution:Execution,gate:RequestGate,transport:WorkTransport,hints:readonly Hint[],
  policy?:'deadline'|'fifo',selectedJob?:string}

export function pending(w:Worker,plan:Plan,now:number){
  const {queue}=w.execution
  const history=queue.history(), states=queue.states(plan.run)
  const tasks:Task[]=plan.jobs.flatMap(job=>{
    const state=states.find(s=>s.id===job.id)
    if(w.selectedJob&&w.selectedJob!==job.id)return []
    if(!state||!['READY','RETRY','CLAIMED','CHECK'].includes(state.phase))return []
    const queued=Number(history.find(e=>e.id===job.id&&e.action==='READY')?.at??plan.approval?.grantedAt??now)
    const hint=timing(job,plan.run,[...w.hints],now,queued)
    return [{id:job.id,owner:job.owner,kind:state.phase==='CHECK'?'CHECK':'STOP',queued,
      ready:Math.max(state.due,state.until_ms),due:hint.due,unknown:hint.unknown,
      expires:plan.review.expires,allowed:true}]
  })
  return order(tasks,w.policy??'deadline')
}

export async function nextWork(w:Worker,crash?:'RESERVE'|'MARK'|'EFFECT'){
  const {execution:r,gate,transport}=w
  const now=r.parent.clock
  const plan=r.queue.plan(runFor(r.parent))
  if(!plan)return false
  for(const task of pending(w,plan,now())){
    if(task.ready>now()||task.kind==='CHECK'&&gate.isBlocked(task.owner))continue
    let stop:Permit|undefined, pause=0
    const admission:Admission={
      jobId:task.id,
      async read(t,kind){
        const ticket:Ticket=kind==='PREFLIGHT'?t:{...t,mode:'READ'}
        const valid=(at:number)=>r.queue.owns(ticket,at)
        const p=gate.reserve(t.job.owner,kind,[t.job.id,t.epoch,t.attempts],false,valid)
        const raw=await gate.issue(t.job.owner,p,permit=>transport(kind,t.job.owner,permit,t.job),valid)
        if(raw.status===429)throw new RequestDeferred(raw.pause,'RATE_LIMITED_READ')
        if(raw.status===200)return raw.body
        return {status:raw.status}
      },
      reserveStop(t){
        stop=gate.reserve(t.job.owner,'STOP',[t.job.id,t.epoch,t.attempts+1],false,at=>r.queue.owns(t,at))
        if(crash==='RESERVE')process.exit(87)
      },
      async dispatch(t){
        if(!stop)throw new RequestDeferred(HOLD,'MISSING_STOP_PERMIT')
        const raw=await gate.issue(t.job.owner,stop,async p=>{
          const value=await transport('STOP',t.job.owner,p,t.job)
          if(crash==='EFFECT'&&value.status===204)process.exit(86)
          return value
        },
          at=>r.queue.dispatchAllowed(t,at))
        pause=raw.pause
        return {status:raw.status,headers:{
          ...(raw.evidence.retryAfter?{'retry-after':raw.evidence.retryAfter}:{})
        },body:raw.body}
      },
      retryAt:at=>Math.max(at,pause)
    }
    if(await workApproved(r,crash==='MARK'||crash==='EFFECT'?crash:undefined,admission))return true
  }
  return false
}

export async function runWorker(w:Worker,advance:(at:number)=>void,horizon:number,max=500){
  for(let n=0;n<max;n++){
    const {parent,queue}=w.execution, plan=queue.plan(runFor(parent))
    if(!plan)return
    if(parent.clock()>horizon)return
    if(await nextWork(w))continue
    const next=Math.min(...pending(w,plan,parent.clock())
      .filter(t=>t.ready>parent.clock()).map(t=>t.ready))
    if(next<=horizon)advance(next)
    else return
  }
  throw Error('WORK_BOUND_EXCEEDED')
}

export async function restoreOwner(w:Worker,owner:string,reviewAlias:string,
  readIdentity:(p:Permit)=>Reply|Promise<Reply>){
  const {parent,queue}=w.execution,run=runFor(parent)
  if(!await w.gate.restore(owner,reviewAlias,readIdentity))return 0
  // Credit no write eligibility until the parent preview still matches.
  const fresh=await parentView(parent).catch(()=>null)
  if(!fresh||fresh.fresh.fingerprint!==queue.plan(run)?.review.fingerprint)
    queue.invalidate(run,parent.clock,'PREVIEW_SUPERSEDED')
  return queue.restoreUnsent(run,owner,parent.clock)
}
