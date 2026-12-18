import { alias, aliases, canonical, exact, flag, requireInput } from './model.ts'
import type { Pilot, PilotIdentity, Reader, ScopeSnapshot } from './model.ts'
import { parseScope } from './assemble.ts'
import { fromFlow, fromOpportunity } from './salesforce.ts'

export function validPilot(pilot:Pilot) {
  const p = pilot.identity
  requireInput(exact(p,['workspaceId','orgId','opportunityId','actorId']) &&
    [p.workspaceId,p.orgId,p.opportunityId,p.actorId].every(alias) &&
    aliases(pilot.deliveryIds) && aliases(pilot.accounts) && flag(pilot.completeStream) &&
    Number.isSafeInteger(pilot.ttlMs) && pilot.ttlMs > 0 && Array.isArray(pilot.expectedOwners))
  const owners = pilot.expectedOwners.map(e => e.owner)
  requireInput(owners.length > 0 && aliases(owners) &&
    pilot.expectedOwners.every(e => aliases(e.campaignIds) && aliases(e.knownMemberIds)) &&
    aliases(pilot.expectedOwners.flatMap(e => e.campaignIds)) &&
    aliases(pilot.expectedOwners.flatMap(e => e.knownMemberIds)))
}

export function boundReader(pilot:Pilot, reader:Reader, deliveryId:string) {
  validPilot(pilot)
  requireInput(pilot.deliveryIds.includes(deliveryId) && canonical(pilot.identity) === canonical(reader.identity) &&
    (reader.source === 'SIMULATED' || reader.source === 'REVIEWED_REPLAY'))
}

type Capture = {signal:unknown,current:unknown,scope:unknown}

// Captures are always replay. The identity is supplied by the launch configuration.
class CapturedReader implements Reader {
  readonly identity:PilotIdentity
  readonly source:Reader['source']
  #signal
  #current
  #scope:ScopeSnapshot
  constructor(pilot:Pilot, raw:unknown, source:Reader['source']) {
    validPilot(pilot)
    requireInput(exact(raw,['signal','current','scope']))
    const signal = fromFlow(raw.signal)
    const {identity} = pilot
    requireInput(signal.workspaceId === identity.workspaceId && signal.orgId === identity.orgId &&
      signal.opportunityId === identity.opportunityId && pilot.deliveryIds.includes(signal.deliveryId) &&
      [signal.previousAccountId,signal.accountId].every(a => a === null || pilot.accounts.includes(a)))
    const current = raw.current === null ? null : fromOpportunity(raw.current)
    requireInput(!current || current.orgId === identity.orgId && current.opportunityId === identity.opportunityId &&
      (current.accountId === null || pilot.accounts.includes(current.accountId)))
    const scope = parseScope(raw.scope)
    requireInput(scope.workspaceId === identity.workspaceId && scope.orgId === identity.orgId &&
      pilot.accounts.includes(scope.accountId))
    this.identity = Object.freeze({...identity})
    this.source = source
    this.#signal = structuredClone(signal)
    this.#current = structuredClone(current)
    this.#scope = structuredClone(scope)
  }
  async readSignal(deliveryId:string) {
    requireInput(deliveryId === this.#signal.deliveryId)
    return structuredClone(this.#signal)
  }
  async readCurrent(opportunityId:string) {
    requireInput(opportunityId === this.identity.opportunityId)
    return structuredClone(this.#current)
  }
  async readScope(accountId:string) {
    requireInput(accountId === this.#scope.accountId)
    return structuredClone(this.#scope)
  }
}

export class FixtureReader extends CapturedReader {
  constructor(pilot:Pilot,capture:Capture) { super(pilot,capture,'SIMULATED') }
}
export class ReplayReader extends CapturedReader {
  constructor(pilot:Pilot,capture:unknown) { super(pilot,capture,'REVIEWED_REPLAY') }
}
