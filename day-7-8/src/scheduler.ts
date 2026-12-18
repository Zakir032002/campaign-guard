import type {Budget,Request} from './budget.ts'
export type Task={id:string,owner:string,kind:'STOP'|'CHECK'|'BACKGROUND',
  queued:number,ready:number,due:number|null,unknown?:boolean,expires:number|null,allowed:boolean}
// due is the earliest trusted, fresh deadline across all pairs of an immutable job.
// Unknowns acquire a synthetic priority after 15 seconds. This is never a send time.
const rank=(t:Task)=>t.kind==='BACKGROUND'?Infinity:
  t.kind==='CHECK'?t.queued+20_000:Math.min(t.due??Infinity,t.due===null||t.unknown?t.queued+15_000:Infinity)
export const order=(tasks:Task[],policy:'deadline'|'fifo')=>[...tasks].sort(
  (a,b)=>(policy==='deadline'?(rank(a)-rank(b)):0)||a.queued-b.queued||(a.id<b.id?-1:1))
export function pick(tasks:Task[],b:Budget,now:number,policy:'deadline'|'fifo'='deadline'){
  if(!Number.isSafeInteger(now)||now<0||new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error('BAD_QUEUE')
  const wait:{id:string,reason:string,until:number|null}[]=[]
  const ordered=order(tasks,policy)
  for(const t of ordered){
    function defer(reason:string,until:number|null=null){wait.push({id:t.id,reason,until})}
    if(!['STOP','CHECK','BACKGROUND'].includes(t.kind)||t.allowed!==true||
       ![t.queued,t.ready,...(t.due===null?[]:[t.due])].every(n=>Number.isSafeInteger(n)&&n>=0)||
       t.queued>now){defer('HELD');continue}
    if(t.kind==='STOP'&&(t.expires===null||!Number.isSafeInteger(t.expires)||t.expires<=now)){defer('EXPIRED');continue}
    if(t.ready>now){defer('NOT_DUE',t.ready);continue}
    const req:Request={owner:t.owner,surface:'campaign',attempt:t.id,background:t.kind==='BACKGROUND'}
    const result=b.reserve(req,now)
    if(!result.ok){defer(result.reason,result.until);continue}
    return {chosen:t,permit:req,wait}
  }
  return {chosen:null,permit:null,wait}
}

type PairJob={owner:string,contact:string,pairs:{campaign:string}[]}
export type Hint={run:string,owner:string,contact:string,campaign:string,observed:number,
  status:'scheduled'|'approval_required',due:number|null}
// Positive hints only. Missing coverage is a reason to give the job an earlier
// sorting priority, never evidence that the queued step is gone.
export function timing(job:PairJob,run:string,hints:Hint[],now:number,queued:number){
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(queued)||queued<0||queued>now||!job.pairs.length)
    throw Error('BAD_TIMING_SCOPE')
  const due:number[]=[]
  let unknown=false
  for(const p of job.pairs){
    const scoped=hints.filter(h=>h.run===run&&h.owner===job.owner&&h.contact===job.contact&&
      h.campaign===p.campaign&&Number.isSafeInteger(h.observed)&&h.observed<=now&&h.observed>=now-30_000)
    if(!scoped.length)unknown=true
    for(const h of scoped){
      if(h.status==='scheduled'&&h.due!==null&&Number.isSafeInteger(h.due)&&h.due>=0)due.push(h.due)
      else unknown=true
    }
  }
  const earliest=due.length?Math.min(...due):null
  return {due:earliest,unknown,sortAt:Math.min(earliest??Infinity,unknown?queued+15_000:Infinity)}
}
