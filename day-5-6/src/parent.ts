// Reads the actual parent ledger and recomputes against its own policy.
import type { Ledger } from '../../day-3-4/src/ledger.ts'
import { semanticFingerprint } from '../../day-3-4/src/ledger.ts'
import { assemble, scopeFresh } from '../../day-3-4/src/assemble.ts'
import { canonical } from '../../day-3-4/src/model.ts'
import type { Pilot, Reader, Signal } from '../../day-3-4/src/model.ts'
import { preview } from '../../day-3-4/src/preview.ts'
import { fromFlow, fromOpportunity, matches } from '../../day-3-4/src/salesforce.ts'
import { boundReader } from '../../day-3-4/src/source.ts'
import { projectStatus } from '../../day-3-4/src/demo.ts'
import { demand } from './operations.ts'

export type ParentSource = {ledger:Ledger,pilot:Pilot,signal:Signal,reader:Reader,clock:()=>number}

export async function parentView(parent:ParentSource) {
  const {pilot,signal,reader,ledger,clock} = parent
  const {day2Decision} = projectStatus()
  demand(day2Decision === 'UNKNOWN' || day2Decision === 'BUILD','DAY2_EXECUTION_DEFERRED')
  boundReader(pilot,reader,signal.deliveryId)
  demand(reader.source === 'SIMULATED','NON_SIMULATED_SOURCE')
  const original = ledger.view(signal,clock())
  demand(original && original.source === 'SIMULATED' && original.writeAllowed === false &&
    original.mode === 'PREVIEW_ONLY','NO_CURRENT_PREVIEW')
  const received = fromFlow(await reader.readSignal(signal.deliveryId))
  demand(received.deliveryId === signal.deliveryId &&
    semanticFingerprint(received) === semanticFingerprint(signal),'EVENT_DRIFT')
  const before = await reader.readCurrent(signal.opportunityId)
  const current = before === null ? null : fromOpportunity(before)
  const at = clock()
  demand(matches(signal,current) && Date.parse(current.modstamp) <= at &&
    current.modstamp === original.currentModstamp,'OPPORTUNITY_DRIFT')
  demand(signal.accountId !== null && signal.won && !signal.previousWon &&
    signal.previousAccountId === signal.accountId,'NOT_A_WIN')
  const snapshot = assemble(await reader.readScope(signal.accountId),pilot,signal.accountId)
  const now = clock()
  demand(scopeFresh(snapshot.scope,now,pilot.ttlMs),'SCOPE_EXPIRED')
  const fresh = preview(snapshot,signal,current,'SIMULATED',day2Decision)
  demand(fresh.coverageStatus === 'COMPLETE_FOR_EXPECTED_SCOPE' && fresh.coverageGaps.length === 0,
    'INCOMPLETE_ROSTER')
  // Beyond the digest, compare the stored and computed rows and reason codes as well.
  demand(canonical(fresh) === canonical(original),'PREVIEW_DRIFT')
  demand(ledger.view(signal,now)?.fingerprint === original.fingerprint,'PREVIEW_SUPERSEDED')
  return {fresh,scope:snapshot.scope,now}
}
