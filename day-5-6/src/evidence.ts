import { exact } from '../../src/evidence-format.ts'
import { labAlias } from './operations.ts'
import type { BaselineRow,Job,Plan } from './operations.ts'
import type { Observation } from './outbox.ts'

type ReadRow=BaselineRow & {scheduled:boolean,approvalRequired:boolean,late:boolean}
type ReadView={owner:string,actor:string,at:number,queueAt:number,campaigns:string[],
  inventoryComplete:boolean,membershipComplete:boolean,queueComplete:boolean,members:ReadRow[]}

function row(v:unknown):v is ReadRow{
  return exact(v,['id','owner','campaignId','contactId','state','scheduled','approvalRequired','late'])&&
    [v.id,v.owner,v.campaignId,v.contactId].every(labAlias)&&
    (v.state==='active'||v.state==='completed'||v.state==='stopped')&&
    [v.scheduled,v.approvalRequired,v.late].every(x=>typeof x==='boolean')
}

function decode(value:unknown):ReadView|null{
  if(!exact(value,['status','owner','actor','at','queueAt','inventoryComplete','membershipComplete','queueComplete',
    'campaigns','members']) || value.status!==200 || !labAlias(value.owner) || !labAlias(value.actor) ||
    !Number.isSafeInteger(value.at)||!Number.isSafeInteger(value.queueAt)||
    ![value.inventoryComplete,value.membershipComplete,value.queueComplete].every(v=>typeof v==='boolean')||
    !Array.isArray(value.campaigns)||![...value.campaigns].every(labAlias)||
    new Set(value.campaigns).size!==value.campaigns.length||
    !Array.isArray(value.members)||![...value.members].every(row)||
    new Set(value.members.map(m=>m.id)).size!==value.members.length)return null
  return value as unknown as ReadView
}

export const memberIds=(job:Job)=>job.pairs.flatMap(p=>p.members).sort()

export function examine(raw:unknown,job:Job,plan:Plan,now:number,minAt:number,phase:'BEFORE'|'AFTER'):{
  issue:string|null, observation:Observation
}{
  const targets=memberIds(job)
  const controls=(plan.baseline??[]).filter(m=>m.owner===job.owner&&!plan.targets.includes(m.id))
  const out:Observation={at:now,reason:'UNREADABLE',complete:false,members:[],
    protectedObserved:[],missingControls:controls.map(m=>m.id).sort(),unplanned:[],unplannedStopped:[],unintended:[],late:[]}
  const unavailable=(reason:string)=>{
    out.reason=reason
    out.members=targets.map(member=>({member,state:'unknown',reason,late:false}))
    return {issue:reason,observation:out}
  }
  if(exact(raw,['status'])&&(raw.status===401||raw.status===403))
    return unavailable(phase==='BEFORE'?'OWNER_UNAVAILABLE':'UNREADABLE')
  if(raw===null||exact(raw,['status'])&&raw.status===503)return unavailable('UNREADABLE')
  const read=decode(raw)
  if(!read)return unavailable('MALFORMED_READ')
  if(read.owner!==job.owner||read.actor!==job.owner||read.members.some(m=>m.owner!==job.owner))
    return unavailable(phase==='BEFORE'?'OWNER_UNAVAILABLE':'IDENTITY_MISMATCH')
  if(read.at>now||read.queueAt>read.at||read.at<minAt||now-read.at>5000||
    phase==='AFTER'&&(read.queueAt<minAt||now-read.queueAt>5000))return unavailable('STALE_READ')

  const ids=new Map(read.members.map(m=>[m.id,m]))
  const observed=new Set(plan.observed)
  out.at=read.at
  out.unplanned=read.members.filter(m=>!observed.has(m.id)).map(m=>m.id).sort()
  out.unplannedStopped=read.members.filter(m=>m.state==='stopped'&&!observed.has(m.id)).map(m=>m.id).sort()
  out.late=read.members.filter(m=>m.late&&plan.targets.includes(m.id)&&plan.baseline?.some(b=>
    b.id===m.id&&b.owner===m.owner&&b.contactId===m.contactId&&b.campaignId===m.campaignId)).map(m=>m.id).sort()
  for(const c of controls){
    const m=ids.get(c.id)
    if(m?.campaignId===c.campaignId&&m.contactId===c.contactId){
      if(m.state==='stopped'&&c.state!=='stopped')out.unintended.push(c.id)
      if(read.membershipComplete&&m.state===c.state)out.protectedObserved.push(c.id)
    }
  }
  out.protectedObserved.sort()
  out.missingControls=out.missingControls.filter(id=>!out.protectedObserved.includes(id))
  out.unintended.sort()
  const complete=read.inventoryComplete&&read.membershipComplete&&(phase==='BEFORE'||read.queueComplete)
  out.complete=complete
  let issue:string|null=complete?null:(phase==='BEFORE'?'INCOMPLETE_READ':'PARTIAL_READ')
  for(const p of job.pairs){
    if(!read.campaigns.includes(p.campaign)){
      issue??=phase==='BEFORE'?'CAMPAIGN_DRIFT':'SCOPE_CHANGED'
    }
    const hits=read.members.filter(m=>m.campaignId===p.campaign&&m.contactId===job.contact)
    if(hits.some(m=>m.state==='active'&&!p.members.includes(m.id))){
      issue??=phase==='BEFORE'?'PAIR_DRIFT':'SCOPE_CHANGED'
    }
    for(const member of p.members){
      const r=ids.get(member)
      let reason:string
      if(!complete)reason=issue??'PARTIAL_READ'
      else if(!read.campaigns.includes(p.campaign))reason='SCOPE_CHANGED'
      else if(!r)reason=phase==='BEFORE'?'PAIR_DRIFT':'MISSING_ROW'
      else if(r.campaignId!==p.campaign||r.contactId!==job.contact)reason='IDENTITY_MISMATCH'
      else if(phase==='BEFORE')reason=r.state==='active'?'ELIGIBLE':'PAIR_DRIFT'
      else if(r.state!=='stopped')reason='ACTIVE_OR_UNKNOWN'
      else if(r.scheduled||r.approvalRequired)reason='PENDING_STEP'
      else reason='OBSERVED_STOPPED'
      if(reason!=='ELIGIBLE'&&reason!=='OBSERVED_STOPPED')issue??=reason
      out.members.push({member,state:r?.state??'unknown',reason,late:out.late.includes(member)})
    }
  }
  out.members.sort((a,b)=>a.member.localeCompare(b.member))
  out.reason=issue??(phase==='BEFORE'?'ELIGIBLE':'OBSERVED_STOPPED')
  return {issue,observation:out}
}
