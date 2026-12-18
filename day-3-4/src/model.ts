import { createHash } from 'node:crypto'
import { exact, oneOf } from '../../src/evidence-format.ts'
export { exact, oneOf }

export class InvalidInput extends Error {
  constructor() { super('Invalid sanitized pilot input') }
}

export function requireInput(condition:unknown):asserts condition {
  if (!condition) throw new InvalidInput()
}

export const alias = (value:unknown):value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(value)
export const aliases = (values:unknown):values is string[] =>
  Array.isArray(values) && [...values].every(alias) && new Set(values).size === values.length
export const revision = (value:unknown):value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
export const flag = (value:unknown):value is boolean => typeof value === 'boolean'
export const nullableAlias = (value:unknown):value is string|null => value === null || alias(value)
export const compare = (a:string,b:string) => a < b ? -1 : a > b ? 1 : 0

export function canonical(value:unknown, sortArrays = false):string {
  if (Array.isArray(value)) {
    const items = value.map(item => canonical(item,sortArrays))
    return '[' + (sortArrays ? items.sort(compare) : items).join(',') + ']'
  }
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a],[b]) => compare(a,b)).map(([k,v]) =>
      JSON.stringify(k) + ':' + canonical(v,sortArrays)).join(',') + '}'
  }
  return JSON.stringify(value)
}
export const digest = (value:unknown, sortArrays = false) =>
  createHash('sha256').update(canonical(value,sortArrays)).digest('hex')

export type PilotIdentity = Readonly<{workspaceId:string,orgId:string,opportunityId:string,actorId:string}>
export type Signal = Omit<PilotIdentity,'actorId'> & {
  deliveryId:string, revision:number, previousWon:boolean, won:boolean,
  previousAccountId:string|null, accountId:string|null
}
export type Current = Pick<Signal,'orgId'|'opportunityId'|'accountId'|'revision'|'won'> & {modstamp:string}

export type ExpectedOwner = {owner:string,campaignIds:string[],knownMemberIds:string[]}
export type Pilot = {
  identity:PilotIdentity, deliveryIds:readonly string[], accounts:readonly string[],
  expectedOwners:readonly ExpectedOwner[], completeStream:boolean, ttlMs:number
}
export type Link = {
  salesforceId:string, contactId:string, accountId:string|null,
  authority:'manual'|'domain_only'|'unreviewed', status:'current'|'expired'|'merged'
}
export type Campaign = {
  id:string,owner:string,purpose:'prospecting'|'onboarding'|'expansion'|'mixed'|'unknown',approved:boolean
}
export type Member = {
  id:string, owner:string, campaignId:string, contactId:string, state:'active'|'completed'|'stopped'
}
export type Page = { token:string|null, next:string|null, members:Member[] }
export type OwnerSnapshot = {
  owner:string, observedAt:string, inventoryComplete:boolean, campaignIds:string[], pages:Page[]
}
export type ScopeSnapshot = {
  workspaceId:string, orgId:string, accountId:string, observedAt:string,
  mappingVersion:string, policyVersion:string, links:Link[], campaigns:Campaign[],
  exceptions:string[], owners:OwnerSnapshot[]
}
export type Coverage = {
  owner:string, expectedCampaigns:string[], observedCampaigns:string[], missingCampaigns:string[],
  knownExpected:string[], knownMissing:string[], observedAt:string|null, inventoryComplete:boolean, membershipComplete:boolean,
  gaps:string[]
}
export type Scope = Omit<ScopeSnapshot,'owners'> & {members:Member[], coverage:Coverage[]}

export type Reader = {
  identity:PilotIdentity, source:'SIMULATED'|'REVIEWED_REPLAY',
  readSignal(testSignalAlias:string):Promise<Signal>,
  readCurrent(opportunityAlias:string):Promise<Current|null>,
  readScope(accountAlias:string):Promise<ScopeSnapshot>
}
