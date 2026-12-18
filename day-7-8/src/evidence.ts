import type {Budget} from './budget.ts'

export type Member={id:string,owner:string,campaignId:string,contactId:string,state:string}
export type Scope={workspace:string,run:string,owners:string[],members:Member[],
  targets:string[],protected:string[],manual:string[],win:number,fence:number}
export type Bucket='inventory'|'leads'|'scheduled'|'approval_required'|'sent'
export type Query={workspace:string,run:string,round:string,owner:string,campaign:string,bucket:Bucket,page:number}
export type Row={id:string,status:string,contactId?:string,campaignId?:string,sentAt?:number|null}
export type Page=Query & {asOf:number,total:number,pageSize:number,totalPages:number,items:Row[]}
export class AccessDenied extends Error {}
export class Refused extends Error {
  retryAfter:string
  constructor(seconds:string){super('RATE_LIMITED');this.retryAfter=seconds}
}
export type Reader=(q:Query)=>Page
const buckets:Bucket[]=['leads','scheduled','approval_required','sent']
const alias=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x)
const nat=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0
export const ident=(...ids:string[])=>ids.join('/')
function check(s:Scope){
  const labels=[...s.targets,...s.protected,...s.manual]
  if(![s.workspace,s.run,...s.owners].every(alias)||!s.owners.length||new Set(s.owners).size!==s.owners.length||
    !nat(s.win)||!nat(s.fence)||s.win>s.fence||new Set(labels).size!==labels.length||
    new Set(s.members.map(m=>m.id)).size!==s.members.length||
    JSON.stringify(labels.sort())!==JSON.stringify(s.members.map(m=>m.id).sort())||
    !s.members.every(m=>[m.id,m.contactId,m.campaignId].every(alias)&&s.owners.includes(m.owner)&&m.state==='active'))
    throw Error('BAD_SCOPE')
}
function valid(row:Row,q:Query,asOf:number){
  if(!row||!alias(row.id)||!alias(row.status))return false
  if(q.bucket==='inventory')return true
  if(!alias(row.contactId)||row.campaignId!==q.campaign)return false
  if(q.bucket==='leads')return true
  if(row.status!==q.bucket)return false
  if(q.bucket==='sent')return row.sentAt===null||(nat(row.sentAt)&&Number(row.sentAt)<=asOf)
  return row.sentAt===null
}
// Synchronous lab boundary. Every attempted page consumes its own permit.
// Only normalized, scoped evidence reaches reconciliation. No stop receipts.
export function sweep(s:Scope,round:string,start:number,read:Reader,b:Budget,blocked=new Set<string>()){
  check(s)
  if(!alias(round)||!nat(start)||start<=s.fence)throw Error('BAD_SWEEP')
  const rows=new Map<string,Row[]>(), gaps=new Map<string,string>()
  let requests=0
  function pages(owner:string,campaign:string,bucket:Bucket){
    const group=ident(owner,campaign,bucket)
    const found:Row[]=[], ids=new Set<string>()
    if(blocked.has(ident(s.workspace,owner))){gaps.set(group,'AUTH_REQUIRED');return}
    let shape='',end=1
    rows.set(group,found)
    // Keep trusted positive observations even if coverage later becomes incomplete.
    for(let page=1;page<=end;page++){
      const q:Query={workspace:s.workspace,run:s.run,round,owner,campaign,bucket,page}
      const req={owner,surface:'campaign' as const,attempt:ident(s.workspace,s.run,round,group,String(page))}
      const pass=b.reserve(req,start)
      if(!pass.ok){gaps.set(group,pass.reason);return}
      requests++
      let p:Page
      try{p=read({...q})}catch(e){
        if(e instanceof AccessDenied){
          blocked.add(ident(s.workspace,owner))
          gaps.set(group,'AUTH_REQUIRED')
        }else if(e instanceof Refused){
          b.observe(req,start,429,{retryAfter:e.retryAfter})
          gaps.set(group,'RATE_LIMITED')
        }else gaps.set(group,'UNREADABLE')
        return
      }
      b.observe(req,start,200)
      if(!p||!Object.entries(q).every(([k,v])=>p[k as keyof Query]===v)||
        !nat(p.asOf)||p.asOf!==start){gaps.set(group,'STALE_OR_WRONG_SCOPE');return}
      const meta=JSON.stringify([p.pageSize,p.total,p.totalPages])
      if(!nat(p.total)||!nat(p.pageSize)||p.pageSize<1||p.pageSize>100||p.totalPages>100||
        p.totalPages!==Math.max(1,Math.ceil(p.total/p.pageSize))||(shape&&meta!==shape)||
        !Array.isArray(p.items)||p.items.length!==Math.min(p.pageSize,p.total-(page-1)*p.pageSize)){
        gaps.set(group,'BAD_PAGINATION');return
      }
      end=p.totalPages
      shape=meta
      for(const row of p.items){
        if(!valid(row,q,p.asOf)||ids.has(row.id)){gaps.set(group,'BAD_ROW_OR_DUPLICATE');return}
        ids.add(row.id)
        found.push({id:row.id,status:row.status,contactId:row.contactId,campaignId:row.campaignId,sentAt:row.sentAt})
      }
    }
  }
  for(const owner of s.owners){
    pages(owner,'','inventory')
    const known=s.members.filter(m=>m.owner===owner).map(m=>m.campaignId)
    const inventory=rows.get(ident(owner,'','inventory'))??[]
    for(const c of new Set([...known,...inventory.map(r=>r.id)])){
      if(!inventory.some(r=>r.id===c))gaps.set(ident(owner,c,'inventory'),'MISSING_CAMPAIGN')
      for(const bucket of buckets)pages(owner,c,bucket)
    }
  }
  return {round,start,scope:JSON.stringify(s),rows,gaps,requests}
}
export type Sweep=ReturnType<typeof sweep>
export function reconcile(s:Scope,passes:Sweep[]){
  check(s)
  if(passes.some((p,i)=>p.scope!==JSON.stringify(s)||p.start<=(passes[i-1]?.start??s.fence))||
     new Set(passes.map(p=>p.round)).size!==passes.length)throw Error('MIXED_EVIDENCE')
  const reasons=new Map(s.members.map(m=>[m.id,new Set<string>()]))
  const extra=new Set<string>(),newCampaigns=new Set<string>(),gaps=new Set<string>()
  const late=new Set<string>(),unknownTime=new Set<string>(),history=new Map<string,string>()
  const atRisk=new Set<string>()
  const targets=s.members.filter(m=>s.targets.includes(m.id))
  const memberKey=(m:Member)=>ident(m.owner,m.campaignId,m.contactId,m.id)
  const campaigns=new Set(s.members.map(m=>ident(m.owner,m.campaignId)))
  const matches=(owner:string,c:string,id:string)=>targets.filter(m=>m.owner===owner&&m.campaignId===c&&m.contactId===id)
  if(passes.length!==2)gaps.add('NEED_TWO_SWEEPS')
  for(const p of passes){
    for(const [k,v] of p.gaps)gaps.add(ident(p.round,k,v))
    for(const [k,items] of p.rows){
      const [owner,c,bucket]=k.split('/')
      for(const r of items){
        if(bucket==='inventory'&&!campaigns.has(ident(owner,r.id)))newCampaigns.add(ident(owner,r.id))
        if(bucket==='leads'){
          const key=ident(owner,c,r.contactId!,r.id)
          if(!s.members.some(m=>memberKey(m)===key)){
            extra.add(key)
            for(const m of matches(owner,c,r.contactId!))reasons.get(m.id)!.add('PAIR_DRIFT')
          }
        }
        if(bucket==='sent'){
          const id=ident(owner,c,r.id), value=JSON.stringify([r.contactId,r.sentAt])
          if(history.has(id)&&history.get(id)!==value)gaps.add(ident('CONFLICTING_HISTORY',id))
          history.set(id,value)
          if(!matches(owner,c,r.contactId!).length)continue
          if(r.sentAt==null||r.sentAt===s.win)unknownTime.add(id)
          else if(r.sentAt>s.win)late.add(id)
        }
      }
    }
    for(const m of s.members){
      const why=reasons.get(m.id)!, o=m.owner,c=m.campaignId,target=s.targets.includes(m.id)
      const get=(bucket:Bucket)=>p.rows.get(ident(o,c,bucket))??[]
      const inventory=p.rows.get(ident(o,'','inventory'))??[]
      if(p.gaps.has(ident(o,'','inventory'))||!inventory.some(r=>r.id===c&&r.status==='active'))why.add('INVENTORY_UNCERTAIN')
      const needed=target?buckets:['leads']
      for(const k of needed)if(!p.rows.has(ident(o,c,k))||p.gaps.has(ident(o,c,k)))why.add('INCOMPLETE_'+k.toUpperCase())
      const row=get('leads').find(r=>r.id===m.id&&r.contactId===m.contactId)
      if(!row)why.add('MISSING_OR_MISMATCHED')
      else if(row.status!==(target?'stopped':m.state))why.add(target?'STOP_UNCONFIRMED':'CONTROL_CHANGED')
      if(target)for(const k of ['scheduled','approval_required'] as const){
        if(get(k).some(r=>r.contactId===m.contactId)){why.add(k.toUpperCase());atRisk.add(m.id)}
      }
    }
  }
  if(passes.length!==2)for(const why of reasons.values())why.add('NEED_TWO_SWEEPS')
  const details=s.members.map(m=>({id:m.id,owner:m.owner,group:s.targets.includes(m.id)?'TARGET':
    s.protected.includes(m.id)?'PRESERVE':'REVIEW',reasons:[...reasons.get(m.id)!].sort()}))
  const clear=(ids:string[])=>ids.filter(id=>!reasons.get(id)!.size).sort()
  const verified=clear(s.targets)
  const complete=!!s.targets.length&&verified.length===s.targets.length&&!extra.size&&!newCampaigns.size&&
    !gaps.size&&!details.some(r=>r.reasons.length)&&!unknownTime.size
  return {mode:'SIMULATED',observedThrough:passes.at(-1)?.start??null,
    requests:passes.reduce((n,p)=>n+p.requests,0),expected:s.targets.length,verified,
    unresolved:s.targets.filter(id=>!verified.includes(id)).sort(),pending:[...atRisk].sort(),
    protectedUnchanged:clear(s.protected),reviewUnchanged:clear(s.manual),manual:[...s.manual].sort(),
    lateSentRecords:[...late].sort(),uncertainSentTime:[...unknownTime].sort(),
    unreviewed:[...extra].sort(),newCampaigns:[...newCampaigns].sort(),gaps:[...gaps].sort(),
    scopedEvidence:!s.targets.length?'NO_TARGETS':complete?'COMPLETE':'HELD',
    needsAttention:!complete||!!late.size||!!s.manual.length,details}
}
