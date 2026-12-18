import type { Input, Membership } from './contracts.ts'
export const id = (v:unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v)
const ids = (values:string[]) => [...values].every(id) && new Set(values).size === values.length

export function validInput(x:Input): boolean {
  if (!x || !['simulate','preview'].includes(x.mode)) return false
  const e=x.event
  if (!e || e.workspaceId !== 'lab' || !id(e.opportunityId) || !id(e.accountId) ||
      !Number.isSafeInteger(e.revision) || e.revision < 0 ||
      typeof e.won !== 'boolean' || typeof e.previousWon !== 'boolean') return false
  if (!Array.isArray(x.owners) || !x.owners.length || !ids(x.owners)) return false
  if (![x.contacts,x.policy,x.baseline].every(rows=>Array.isArray(rows) &&
      [...rows].every(r=>r && typeof r === 'object') && ids(rows.map(r=>r.id)))) return false
  if (x.contacts.some(c=>!['confirmed','ambiguous'].includes(c.match) ||
      !(id(c.accountId) || (c.accountId === null && c.match === 'ambiguous')))) return false
  if (x.policy.some(c=>!x.owners.includes(c.owner) || typeof c.approved!=='boolean' ||
      !['prospecting','onboarding','expansion','mixed'].includes(c.purpose))) return false
  return x.baseline.every(m=>known(m,x)) && uniquePairs(x.baseline)
}

export function known(m:Membership,x:Input): boolean {
  return !!m && id(m.id) && ['active','completed','stopped'].includes(m.state) &&
    x.contacts.some(c=>c.id===m.contactId) &&
    x.policy.some(c=>c.id===m.campaignId && c.owner===m.owner)
}
export function classify(m:Membership,x:Input): 'target'|'protected'|'review' {
  const c=x.contacts.find(c=>c.id===m.contactId)
  const p=x.policy.find(p=>p.id===m.campaignId && p.owner===m.owner)
  if (!c || !p || c.match!=='confirmed' || p.purpose==='mixed') return 'review'
  if (c.accountId!==x.event.accountId || p.purpose!=='prospecting' || !p.approved ||
      m.state!=='active') return 'protected'
  return 'target'
}

export const membershipPair = (m:Pick<Membership,'contactId'|'campaignId'>) =>
  m.contactId + '/' + m.campaignId

export function uniquePairs(rows:Membership[]):boolean {
  return new Set(rows.map(membershipPair)).size === rows.length
}
