// The aliases and timestamps describe a synthetic pilot. This is an internal DTO, not a Salesforce schema.
import {createHash} from 'node:crypto'

export type ScopeKey = {workspaceId:string, orgId:string, opportunityId:string}
export type Signal = ScopeKey & {
  deliveryId:string, revision:number, previousWon:boolean, won:boolean,
  previousAccountId:string|null, accountId:string|null
}
export type Current = {
  orgId:string, opportunityId:string, revision:number, accountId:string|null,
  won:boolean, modstamp:string
}
export type Owner = {id:string, complete:boolean}
export type Link = {
  sfContactId:string, fuseContactId:string, accountId:string|null,
  evidence:'manual'|'domain_only'|'ambiguous'|'expired'
}
export type Campaign = {
  id:string, owner:string, purpose:'prospecting'|'onboarding'|'expansion'|'mixed'|'unknown',
  approved:boolean
}
export type Member = {
  id:string, owner:string, campaignId:string, contactId:string, state:'active'|'stopped'|'completed'
}
export type Scope = {
  workspaceId:string,orgId:string,mappingVersion:string,policyVersion:string,observedAt:string,
  owners:Owner[],links:Link[],campaigns:Campaign[],members:Member[],exceptions:string[]
}
export const PILOT:Readonly<ScopeKey>=Object.freeze({workspaceId:'lab',orgId:'ORG1',opportunityId:'OP1'})
export const DEMO_NOW='2026-12-18T09:01:00.000Z'
export const alias=(v:unknown):v is string=>typeof v==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)
export const nullable=(v:unknown)=>v===null || alias(v)
export const version=(v:unknown)=>Number.isSafeInteger(v) && Number(v)>0
export const instant=(v:unknown):v is string=>typeof v==='string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString()===v
export const exact=(v:unknown,keys:string)=>!!v && typeof v==='object' &&
  !Array.isArray(v) && Object.keys(v).sort().join(' ')===keys.split(' ').sort().join(' ') &&
  Object.keys(v).length===keys.split(' ').length
export function digest(v:unknown):string {
  return createHash('sha256').update(JSON.stringify(v)).digest('hex')
}
export function validSignal(e:Signal):boolean {
  return exact(e,'deliveryId workspaceId orgId opportunityId accountId previousAccountId revision previousWon won') &&
    [e.deliveryId,e.workspaceId,e.orgId,e.opportunityId].every(alias) &&
    nullable(e.previousAccountId) && nullable(e.accountId) && version(e.revision) &&
    typeof e.won==='boolean' && typeof e.previousWon==='boolean'
}
export function validCurrent(s:Current|null):s is Current {
  return !!s && exact(s,'orgId opportunityId revision accountId won modstamp') &&
    alias(s.orgId) && alias(s.opportunityId) && nullable(s.accountId) &&
    version(s.revision) && typeof s.won==='boolean' && instant(s.modstamp)
}
export function inPilot(e:Signal,p:ScopeKey):boolean {
  return e.orgId===p.orgId && e.workspaceId===p.workspaceId && e.opportunityId===p.opportunityId
}
export const stream=(e:ScopeKey)=>JSON.stringify([e.workspaceId,e.orgId,e.opportunityId])
export const key=(e:Signal)=>JSON.stringify([e.workspaceId,e.orgId,e.opportunityId,e.revision])
// A changed transport delivery ID alone is a redelivery.
export const fingerprint=(e:Signal)=>digest([key(e),e.previousWon,e.won,e.previousAccountId,e.accountId])
export function checkSource(e:Signal,s:Current|null):string|null {
  if(!validCurrent(s))return 'READ_UNAVAILABLE'
  if(s.orgId!==e.orgId || s.opportunityId!==e.opportunityId)return 'RECORD_MISMATCH'
  if(s.revision!==e.revision)return 'REVISION_DRIFT'
  if(!s.won)return 'NO_LONGER_WON'
  if(!s.accountId || s.accountId!==e.accountId)return 'ACCOUNT_DRIFT'
  return null
}
