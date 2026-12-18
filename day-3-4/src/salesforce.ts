import type { Input } from '../../src/contracts.ts'
import { alias, exact, flag, nullableAlias, requireInput, revision } from './model.ts'
import type { Current, PilotIdentity, Signal } from './model.ts'

export function utc(value:unknown):string {
  requireInput(typeof value === 'string')
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?(Z|[+-]\d\d:?\d\d)$/.exec(value)
  requireInput(match)
  const [,date,ms = '',offset] = match
  const wall = date + '.' + ms.padEnd(3,'0') + 'Z'
  const wallTime = new Date(wall)
  requireInput(Number.isFinite(wallTime.getTime()) && wallTime.toISOString() === wall)
  if (offset === 'Z') return wall
  const digits = offset.slice(1).replace(':','')
  const hours = Number(digits.slice(0,2)), minutes = Number(digits.slice(2))
  requireInput(hours < 24 && minutes < 60 && !(offset[0] === '-' && hours === 0 && minutes === 0))
  const sign = offset[0] === '+' ? 1 : -1
  const normalized = new Date(wallTime.getTime() - sign * (hours * 60 + minutes) * 60_000).toISOString()
  requireInput(normalized.length === 24)
  return normalized
}

export function fromFlow(raw:unknown):Signal {
  requireInput(exact(raw,['workspaceId','orgId','opportunityId','deliveryId','revision','previousWon',
    'won','previousAccountId','accountId']))
  const {workspaceId,orgId,opportunityId,deliveryId,previousWon,won,previousAccountId,accountId} = raw
  requireInput(alias(workspaceId) && alias(orgId) && alias(opportunityId) && alias(deliveryId) &&
    revision(raw.revision) && flag(previousWon) && flag(won) &&
    nullableAlias(previousAccountId) && nullableAlias(accountId))
  return {workspaceId,orgId,opportunityId,deliveryId,revision:raw.revision,previousWon,won,previousAccountId,accountId}
}

export function fromOpportunity(raw:unknown):Current {
  requireInput(exact(raw,['orgId','opportunityId','accountId','revision','won','modstamp']))
  const {orgId,opportunityId,accountId,won} = raw
  requireInput(alias(orgId) && alias(opportunityId) && nullableAlias(accountId) &&
    revision(raw.revision) && flag(won))
  return {orgId,opportunityId,accountId,revision:raw.revision,won,modstamp:utc(raw.modstamp)}
}

export function priorEvent(s:Signal):Input['event'] {
  requireInput(s.accountId !== null)
  return {workspaceId:s.workspaceId,opportunityId:s.opportunityId,accountId:s.accountId,
    revision:s.revision,previousWon:s.previousWon,won:s.won}
}

export const matches = (s:Signal,c:Current|null):c is Current =>
  c !== null && c.orgId === s.orgId && c.opportunityId === s.opportunityId && c.accountId === s.accountId &&
  c.revision === s.revision && c.won === s.won

// An adapter would obtain these bindings outside the record, from the approved connection.
type Actor = {providerOrgId:string,providerActorId:string}
export type Bindings = {
  actor:Actor, identity:PilotIdentity, opportunityProviderId:string,
  signalAliases:ReadonlyMap<string,string>, accountAliases:ReadonlyMap<string,string>
}

function account(value:unknown, bindings:Bindings) {
  if (value === null) return null
  requireInput(typeof value === 'string')
  const known = bindings.accountAliases.get(value)
  requireInput(known)
  return known
}

function bind(actor:Actor, bindings:Bindings) {
  requireInput(!!actor.providerOrgId && !!actor.providerActorId &&
    actor.providerOrgId === bindings.actor.providerOrgId && actor.providerActorId === bindings.actor.providerActorId)
  return bindings.identity
}

// Call only with the selected field projection. Raw provider payloads are outside this boundary.
export function projectSignal(actor:Actor, bindings:Bindings, row:unknown):Signal {
  const {workspaceId,orgId,opportunityId} = bind(actor,bindings)
  requireInput(exact(row,['Id','OpportunityRef__c','PriorAccountRef__c','AccountRef__c',
    'PriorWon__c','Won__c','Revision__c']))
  requireInput(row.OpportunityRef__c === bindings.opportunityProviderId && typeof row.Id === 'string')
  return fromFlow({workspaceId,orgId,opportunityId,deliveryId:bindings.signalAliases.get(row.Id),
    previousAccountId:account(row.PriorAccountRef__c,bindings),accountId:account(row.AccountRef__c,bindings),
    previousWon:row.PriorWon__c,won:row.Won__c,revision:row.Revision__c})
}

export function projectOpportunity(actor:Actor, bindings:Bindings, row:unknown):Current {
  const {orgId,opportunityId} = bind(actor,bindings)
  requireInput(exact(row,['Id','AccountId','IsWon','CG_Revision__c','SystemModstamp']) &&
    row.Id === bindings.opportunityProviderId)
  return fromOpportunity({orgId,opportunityId,accountId:account(row.AccountId,bindings),
    revision:row.CG_Revision__c,won:row.IsWon,modstamp:row.SystemModstamp})
}
