import {readFileSync} from 'node:fs'
import {budget} from '../src/budget.ts'
import {pick} from '../src/scheduler.ts'
import type {Task} from '../src/scheduler.ts'
import {sweep,reconcile,AccessDenied} from '../src/evidence.ts'
import type {Scope,Page,Row,Reader,Member} from '../src/evidence.ts'

export const WIN=Date.parse('2026-12-18T09:00:00Z'), NOW=WIN+60_000
export const seed=()=>JSON.parse(readFileSync(new URL('../fixtures/scope.json',import.meta.url),'utf8'))
export function scope():Scope{
  return {workspace:'lab',run:'demo7',owners:['A','B'],win:WIN,fence:NOW,members:seed().members,
    targets:['M1','M2','M3'],protected:['M4','M5','M6'],manual:['M7','M8']}
}
export function task(id:string,owner='A',delta=5000,fields:Partial<Task>={}):Task{
  return {id,owner,kind:'STOP',queued:NOW,ready:NOW,due:NOW+delta,expires:NOW+120_000,allowed:true,...fields}
}
export function comparison(policy:'deadline'|'fifo'){
  const b=budget()
  try{
    for(let i=0;i<29;i++)b.reserve({owner:'A',surface:'campaign',attempt:'prior'+i},NOW-40_000)
    const list=[task('later','A',50_000,{queued:NOW-100}),task('urgent','A',5000)]
    const first=pick(list,b,NOW,policy).chosen!
    const remaining=list.filter(t=>t.id!==first.id)
    const blocked=pick(remaining,b,NOW,policy).wait[0]
    const second=pick(remaining,b,blocked.until!,policy).chosen!
    const times=[NOW,blocked.until!]
    return {policy,slots:[first,second].map((t,i)=>({id:t.id,admittedMs:times[i]-NOW,
      dueMs:t.due!-NOW,afterDeadline:times[i]>=t.due!})),blocked:blocked.reason}
  }finally{b.close()}
}
export function isolation(){
  const b=budget()
  try{
    const a=task('A-C1-first'),a2=task('A-C1-retry','A',5000,{ready:NOW+6000})
    const aRead=task('A-read','A',0,{kind:'CHECK'}),other=task('B-C1','B',40_000)
    const first=pick([a,other],b,NOW)
    b.observe(first.permit!,NOW,429,{retryAfter:'6'})
    const next=pick([aRead,other,a2],b,NOW+1)
    const early=pick([a2,aRead],b,NOW+5999)
    const retry=pick([a2,aRead],b,NOW+6000)
    return {first:first.chosen?.id,refusal:429,retryAfterSeconds:6,at1ms:next.chosen?.id,
      deferred:next.wait,at5999ms:early.chosen?.id??null,at6000ms:retry.chosen?.id,
      retryMissedDeadline:(retry.chosen?.due??Infinity)<NOW+6000}
  }finally{b.close()}
}
export type World={members:Member[],campaigns:{id:string,owner:string,status:string}[],sends:(Row&{owner:string})[]}
// Independently specified local evidence. Changing the reviewed target list must not change these effects.
export function world():World{
  const raw=seed()
  for(const m of raw.members)if(['M1','M2','M3'].includes(m.id))m.state='stopped'
  return {members:raw.members,campaigns:raw.campaigns.map(({id,owner}:any)=>({id,owner,status:'active'})),sends:[]}
}
export function send(status='sent',sentAt:number|null=status==='sent'?WIN+10_000:null,id='S1'){
  return {owner:'A',campaignId:'P1',contactId:'C1',status,sentAt,id}
}
export function enroll(w:World,contactId='C2'){
  w.members.push({id:'M9',owner:'A',campaignId:'P1',contactId,state:'active'})
}
// All data here is already projected to synthetic aliases. Empty pages use a single envelope.
export function reader(w:World,now:number,size=2):Reader{
  return q=>{
    const {owner,campaign,bucket,page}=q
    const items:Row[]=bucket==='inventory'?w.campaigns.filter(c=>c.owner===owner).map(c=>({id:c.id,status:c.status})):
      bucket==='leads'?w.members.filter(m=>m.owner===owner&&m.campaignId===campaign)
        .map(m=>({id:m.id,status:m.state,campaignId:m.campaignId,contactId:m.contactId})):
      w.sends.filter(r=>r.owner===owner&&r.campaignId===campaign&&r.status===bucket)
        .map(({owner,...row})=>row)
    return {...q,asOf:now,total:items.length,pageSize:size,totalPages:Math.max(1,Math.ceil(items.length/size)),
      items:items.slice((page-1)*size,page*size)}
  }
}
export function exercise(change:(w:World,round:number)=>void=()=>{},edit:(p:Page,round:number)=>void=()=>{},s=scope()){
  const b=budget()
  try{
    const blocked=new Set<string>()
    const passes=[1,2].map(round=>{
      const w=world(),time=s.fence+round*5000
      change(w,round)
      const fetchPage=reader(w,time)
      return sweep(s,'r'+round,time,q=>{const p=fetchPage(q);edit(p,round);return p},b,blocked)
    })
    return reconcile(s,passes)
  }finally{b.close()}
}
export function day7(){return {mode:'SIMULATED',lastSlot:[comparison('fifo'),comparison('deadline')],owners:isolation()}}
export function day8(){
  return {
    baseline:exercise(),
    afterRecheck:exercise((w,i)=>{if(i===1)w.sends.push(send());else enroll(w)}),
    pendingApproval:exercise(w=>{w.sends.push(send('approval_required'))}),
    lostAccess:exercise(()=>{},p=>{if(p.owner==='B')throw new AccessDenied()})
  }
}
