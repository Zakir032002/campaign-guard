import {alias,nullable,instant,digest,exact,key,fingerprint} from './model.ts'
import type {Scope,Signal,Member,Current} from './model.ts'
import type {Ledger} from './ledger.ts'

export type Decision = 'STOP_CANDIDATE'|'PRESERVE'|'REVIEW'
export type Item={member:string,owner:string,decision:Decision,reason:string}
const unique=(arr:string[])=>new Set(arr).size===arr.length
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0
const pair=(m:Member)=>JSON.stringify([m.owner,m.campaignId,m.contactId])
const no=(reason:string)=>({status:'HELD' as const,reason,rows:[] as Item[],digest:null,writeAllowed:false as const})
export const MAX_AGE_MS=300000 // A demo rule. Re-evaluate source freshness before any future operation.
function validate(s:Scope,e:Signal,now:string) {
  if(!exact(s,'workspaceId orgId mappingVersion policyVersion observedAt owners links campaigns members exceptions') ||
     s.workspaceId!==e.workspaceId||s.orgId!==e.orgId||!alias(s.mappingVersion)||!alias(s.policyVersion))return 'INVALID_SCOPE'
  if(!instant(s.observedAt)||!instant(now) || Date.parse(now)<Date.parse(s.observedAt) ||
    Date.parse(now)-Date.parse(s.observedAt)>MAX_AGE_MS)return 'STALE_SCOPE'
  if(![s.owners,s.links,s.campaigns,s.members,s.exceptions].every(Array.isArray))return 'INVALID_COLLECTION'
  if(!s.owners.length || s.owners.some(o=>!exact(o,'id complete')|| !alias(o.id)||typeof o.complete!=='boolean')||
    !unique(s.owners.map(o=>o.id)))return 'INVALID_OWNERS'
  if(s.links.some(l=>!exact(l,'sfContactId fuseContactId accountId evidence')||
    !alias(l.sfContactId)||!alias(l.fuseContactId)||!nullable(l.accountId)||
    !['manual','domain_only','ambiguous','expired'].includes(l.evidence)))return 'INVALID_MAPPING'
  if(s.campaigns.some(c=>!exact(c,'id owner purpose approved')||!alias(c.id)||!alias(c.owner)||
    !['prospecting','onboarding','expansion','mixed','unknown'].includes(c.purpose)||
    typeof c.approved!=='boolean')||!unique(s.campaigns.map(c=>c.id)))return 'INVALID_POLICY'
  if(s.members.some(m=>!exact(m,'id owner campaignId contactId state')||
    ![m.id,m.owner,m.campaignId,m.contactId].every(alias)||
    !['active','completed','stopped'].includes(m.state)) || !unique(s.members.map(m=>m.id)))return 'INVALID_MEMBERS'
  if(!s.exceptions.every(id=>alias(id)&&s.members.some(m=>m.id===id))||!unique(s.exceptions))return 'INVALID_EXCEPTIONS'
  return null
}

function classify(m:Member,s:Scope,e:Signal):Item {
  const item=(decision:Decision,reason:string)=>({member:m.id,owner:m.owner,decision,reason})
  const save=(why:string)=>item('PRESERVE',why)
  const review=(why:string)=>item('REVIEW',why)
  if(m.state!=='active')return save('TERMINAL')
  if(s.exceptions.includes(m.id))return save('EXPLICIT_EXCEPTION')
  const campaign=s.campaigns.find(c=>c.id===m.campaignId)
  if(!campaign||campaign.owner!==m.owner)return review('CAMPAIGN_MISMATCH')
  if(campaign.purpose==='onboarding'||campaign.purpose==='expansion')return save('PROTECTED_PURPOSE')
  if(campaign.purpose!=='prospecting'||!campaign.approved)return review('UNAPPROVED_CAMPAIGN')
  if(!s.owners.find(o=>o.id===m.owner)?.complete)return review('OWNER_GAP')
  const links=s.links.filter(l=>l.fuseContactId===m.contactId)
  if(!links.length)return review('NO_MAPPING')
  if(links.length!==1||s.links.filter(l=>l.sfContactId===links[0].sfContactId).length!==1)return review('NON_UNIQUE_MAPPING')
  const link=links[0]
  if(link.evidence!=='manual'||!link.accountId)return review('UNCONFIRMED_IDENTITY')
  if(link.accountId!==e.accountId)return save('OTHER_ACCOUNT')
  return item('STOP_CANDIDATE','ACCOUNT_AND_POLICY_MATCH')
}

// Fingerprint only. Never use the digest as an authentication or write credential.
function binding(e:Signal,c:Current,s:Scope) {
  const sorted=(values:unknown[][])=>values.map(row=>JSON.stringify(row)).sort()
  return digest(['preview-v1',key(e),fingerprint(e),c.modstamp,s.mappingVersion,s.policyVersion,s.observedAt,
    sorted(s.owners.map(o=>[o.id,o.complete])),
    sorted(s.links.map(l=>[l.sfContactId,l.fuseContactId,l.accountId,l.evidence])),
    sorted(s.campaigns.map(p=>[p.id,p.owner,p.purpose,p.approved])),
    sorted(s.members.map(m=>[m.id,m.owner,m.contactId,m.campaignId,m.state])),
    [...s.exceptions].sort()])
}

export function preview(db:Ledger,e:Signal,c:Current|null,s:Scope,now:string) {
  const blocked=db.recheck(e,c)
  if(blocked || !c)return no(blocked??'READ_UNAVAILABLE')
  const error=validate(s,e,now)
  if(error)return no(error)
  const annotated=s.members.map(m=>({m,item:classify(m,s,e)}))
  // Fuse's stop operation affects every lead that the contact has in one campaign.
  const veto=new Set(annotated.filter(a=>a.m.state==='active'&&a.item.decision!=='STOP_CANDIDATE').map(a=>pair(a.m)))
  const rows=annotated.map(({m,item}):Item=>item.decision==='STOP_CANDIDATE'&&veto.has(pair(m))?
    {...item,decision:'REVIEW',reason:'PAIR_CONFLICT'}:item).sort((a,b)=>cmp(a.member,b.member))
  const gaps=[...new Set([...s.owners.filter(o=>!o.complete).map(o=>o.id),
    ...s.members.filter(m=>!s.owners.some(o=>o.id===m.owner)).map(m=>m.owner),
    ...s.campaigns.filter(p=>!s.owners.some(o=>o.id===p.owner)).map(p=>p.owner)])].sort()
  const count=(decision:Decision)=>rows.filter(r=>r.decision===decision).length
  return {status:'PREVIEW' as const,source:'SIMULATED',writeAllowed:false as const,digest:binding(e,c,s),rows,gaps,
    counts:{candidate:count('STOP_CANDIDATE'),preserve:count('PRESERVE'),review:count('REVIEW'),observed:rows.length},
    scope:gaps.length?'INCOMPLETE':!rows.length?'EMPTY':count('REVIEW')?'NEEDS_REVIEW':'OBSERVED_ONLY'}
}
