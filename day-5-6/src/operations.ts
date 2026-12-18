import {createHash} from 'node:crypto'

const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

export type Review={kind:'LAB_REVIEW',fingerprint:string,members:string[],expires:number}
export type Pair={campaign:string,members:string[]}
export type Job={id:string,run:string,owner:string,contact:string,pairs:Pair[]}
export type BaselineRow={id:string,owner:string,campaignId:string,contactId:string,state:string}
export type Approval={reference:string,reviewer:string,action:'SIMULATED_STOP',
  workspace:string,org:string,opportunity:string,account:string,grantedAt:number}
export type Plan={
  run:string,binding:string,review:Review,jobs:Job[],targets:string[],protected:string[],manual:string[],
  observed:string[],revision:number,approval?:Approval,baseline?:BaselineRow[]
}
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0
export function demand(ok:unknown,code:string):asserts ok {if(!ok)throw new Error(code)}
export function operationId(binding:string,owner:string,contact:string,pairs:Pair[]) {
  return digest(['batch-v1',binding,owner,contact,pairs])
}

export function buildJobs(run:string,binding:string,targets:string[],
  members:{id:string,owner:string,contactId:string,campaignId:string,state:string}[]):Job[] {
  const allowed=new Set(targets)
  const groups=new Map<string,{owner:string,contact:string,pairs:Map<string,string[]>}>()
  for(const m of members) {
    if(!allowed.has(m.id))continue
    // Recheck all active memberships of the same pair, not merely one row.
    const siblings=members.filter(r=>r.campaignId===m.campaignId&&r.contactId===m.contactId&&r.state==='active')
    demand(siblings.every(r=>r.owner===m.owner&&allowed.has(r.id)),'PAIR_VETO')
    const g=JSON.stringify([m.owner,m.contactId])
    if(!groups.has(g))groups.set(g,{owner:m.owner,contact:m.contactId,pairs:new Map()})
    groups.get(g)!.pairs.set(m.campaignId,siblings.map(r=>r.id).sort())
  }
  const jobs:Job[]=[]
  for(const [,g] of [...groups].sort((a,b)=>cmp(a[0],b[0]))){
    const ordered=[...g.pairs].sort((a,b)=>cmp(a[0],b[0])).map(([campaign,members])=>({campaign,members}))
    for(let start=0;start<ordered.length;start+=50){
      const pairs=ordered.slice(start,start+50)
      const id=operationId(binding,g.owner,g.contact,pairs)
      jobs.push({id,run,owner:g.owner,contact:g.contact,pairs})
    }
  }
  demand(JSON.stringify(jobs.flatMap(j=>j.pairs.flatMap(p=>p.members)).sort())===JSON.stringify(targets),'INCOMPLETE_PLAN')
  return jobs
}
// Wire-shape check for a future transport. No network, no authentication, no raw tokens.
export function serializeStop(contactId:string,ids:string[]){
  const valid=(s:unknown)=>typeof s==='string'&&/^[a-fA-F0-9]{24}$/.test(s)
  demand(valid(contactId)&&Array.isArray(ids)&&ids.length>0&&ids.length<=50&&[...ids].every(valid),'INVALID_ID_OR_SIZE')
  const unique=ids.map(x=>x.toLowerCase())
  demand(new Set(unique).size===ids.length,'DUPLICATE_CAMPAIGN')
  return {method:'POST',path:'/business/campaigns/contacts/'+contactId.toLowerCase()+'/stop',body:{campaignIds:unique}}
}

export const labAlias = (v:unknown):v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(v)
export const labDigest = (v:unknown):v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const uniqueAliases = (v:unknown):v is string[] => Array.isArray(v) &&
  [...v].every(labAlias) && new Set(v).size === v.length
export const runKey = (a:Pick<Approval,'workspace'|'org'|'opportunity'>,revision:number) =>
  digest(['execution-v2',a.workspace,a.org,a.opportunity,revision])
export const approvalBinding = (run:string,review:Review,a:Approval) => digest([
  'approved-plan-v2',run,review.fingerprint,review.members,review.expires,
  a.reference,a.reviewer,a.action,a.workspace,a.org,a.opportunity,a.account,a.grantedAt
])

export function validJob(j:Job,binding:string) {
  if (!j || !labDigest(j.run) || !labAlias(j.owner) || !labAlias(j.contact) ||
      !Array.isArray(j.pairs) || !j.pairs.length || j.pairs.length > 50 ||
      ![...j.pairs].every(p => !!p && labAlias(p.campaign) && uniqueAliases(p.members) && p.members.length > 0))
    return false
  const ids = j.pairs.map(p => p.campaign)
  return new Set(ids).size === ids.length && ids.join('/') === [...ids].sort().join('/') &&
    j.pairs.every(p => p.members.join('/') === [...p.members].sort().join('/')) &&
    j.id === operationId(binding,j.owner,j.contact,j.pairs)
}

export function validatePlan(p:Plan) {
  const a = p.approval
  demand(!!a && a.action === 'SIMULATED_STOP' && a.reviewer === 'LAB_REVIEWER' &&
    [a.reference,a.workspace,a.org,a.opportunity,a.account].every(labAlias) &&
    Number.isSafeInteger(p.revision) && p.revision > 0 && p.run === runKey(a,p.revision),'INVALID_APPROVAL')
  demand(p.review?.kind === 'LAB_REVIEW' && labDigest(p.review.fingerprint) &&
    Number.isSafeInteger(a.grantedAt) && a.grantedAt >= 0 && Number.isSafeInteger(p.review.expires) &&
    p.review.expires > a.grantedAt && p.review.expires - a.grantedAt <= 120_000 &&
    p.binding === approvalBinding(p.run,p.review,a),'INVALID_BINDING')
  demand(uniqueAliases(p.targets) && uniqueAliases(p.protected) && uniqueAliases(p.manual) &&
    uniqueAliases(p.observed) && p.targets.length > 0 && uniqueAliases(p.review.members) &&
    JSON.stringify(p.targets) === JSON.stringify(p.review.members) &&
    JSON.stringify(p.targets) === JSON.stringify([...p.targets].sort()),'INVALID_REVIEW_SET')
  const partition = [...p.targets,...p.protected,...p.manual].sort()
  demand(JSON.stringify(partition) === JSON.stringify([...p.observed].sort()),'INCOMPLETE_PARTITION')
  demand(Array.isArray(p.jobs) && p.jobs.length > 0 && [...p.jobs].every(j => j.run === p.run && validJob(j,p.binding)) &&
    new Set(p.jobs.map(j => j.id)).size === p.jobs.length,'INVALID_OPERATIONS')
  const baseline=p.baseline
  demand(Array.isArray(baseline)&&[...baseline].every(m=>!!m&&[m.id,m.owner,m.campaignId,m.contactId].every(labAlias)&&
    ['active','stopped','completed'].includes(m.state))&&JSON.stringify(baseline.map(m=>m.id).sort())===JSON.stringify(partition),
    'INVALID_BASELINE')
  const byId=new Map(baseline.map(m=>[m.id,m]))
  demand(p.jobs.every(j=>j.pairs.every(pair=>pair.members.every(id=>{
    const m=byId.get(id)
    return m?.owner===j.owner&&m.contactId===j.contact&&m.campaignId===pair.campaign&&m.state==='active'
  }))), 'INVALID_TARGET_IDENTITIES')
  const pairs = p.jobs.flatMap(j => j.pairs.map(p => JSON.stringify([j.owner,j.contact,p.campaign])))
  demand(new Set(pairs).size === pairs.length &&
    JSON.stringify(p.jobs.flatMap(j => j.pairs.flatMap(p => p.members)).sort()) === JSON.stringify(p.targets),'INCOMPLETE_PLAN')
}
