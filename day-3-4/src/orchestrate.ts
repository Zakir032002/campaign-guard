import type { Verdict } from '../../src/contracts.ts'
import { assemble, scopeFresh } from './assemble.ts'
import { Ledger } from './ledger.ts'
import type { Receipt } from './ledger.ts'
import { InvalidInput, requireInput } from './model.ts'
import type { Current, Pilot, Reader, Signal } from './model.ts'
import { preview } from './preview.ts'
import type { Preview } from './preview.ts'
import { fromFlow, fromOpportunity, matches } from './salesforce.ts'
import { boundReader } from './source.ts'

export function strategy(verdict:Verdict) {
  return {
    mode:verdict === 'STOP' ? 'REGRESSION_ONLY' : verdict === 'NARROW' ? 'EXCEPTIONS_ONLY' : 'PREVIEW_ONLY',
    day5Recommendation:verdict === 'STOP' ? 'DEFER_COMPETING_PATH' : verdict === 'NARROW' ? 'READ_ONLY_REVIEW' :
      verdict === 'BUILD' ? 'REVIEW_FEASIBILITY_AND_DEMAND' : 'HOLD_PENDING_AUTHORIZED_EVIDENCE',
    writeAllowed:false as const
  }
}

type Result = {
  status:'CURRENT'|'HELD'|'BLOCKED'|'DEFERRED',
  reason:string, readback:string, receipt:Receipt|null, preview:Preview|null, writeAllowed:false
}

export async function processSignal(config:{
  pilot:Pilot,reader:Reader,deliveryId:string,ledger:Ledger,clock:()=>number,day2Decision:Verdict
}):Promise<Result> {
  const {reader,deliveryId,ledger,clock,day2Decision} = config
  const outcome = (status:Result['status'],reason:string,readback:string,receipt:Receipt|null = null,
    report:Preview|null = null):Result => ({status,reason,readback,receipt,preview:report,writeAllowed:false})
  if (strategy(day2Decision).mode === 'REGRESSION_ONLY') return outcome('DEFERRED','DAY2_STOP','NOT_READ')
  let pilot:Pilot, signal:Signal
  try {
    pilot = structuredClone(config.pilot)
    boundReader(pilot,reader,deliveryId)
    signal = fromFlow(await reader.readSignal(deliveryId))
    const p = pilot.identity
    requireInput(signal.deliveryId === deliveryId && signal.orgId === p.orgId &&
      signal.workspaceId === p.workspaceId && signal.opportunityId === p.opportunityId &&
      [signal.previousAccountId,signal.accountId].every(a => a === null || pilot.accounts.includes(a)))
  } catch {
    return outcome('BLOCKED','INVALID_PILOT_OR_SIGNAL','NOT_READ')
  }
  async function current() {
    const raw = await reader.readCurrent(signal.opportunityId)
    return raw === null ? null : fromOpportunity(raw)
  }
  function inPilot(c:Current) {
    return c.orgId === pilot.identity.orgId && c.opportunityId === pilot.identity.opportunityId &&
      (c.accountId === null || pilot.accounts.includes(c.accountId))
  }
  function notFuture(c:Current, now:number) {
    return Number.isFinite(now) && Date.parse(c.modstamp) <= now
  }

  let first:Current|null = null, issue:string|null = null
  try {
    first = await current()
    if (!first) issue = 'CURRENT_NOT_FOUND'
    else if (!inPilot(first)) return outcome('BLOCKED','FOREIGN_CURRENT','MISMATCHED')
    else if (!matches(signal,first)) issue = 'CURRENT_MISMATCH'
    else if (!notFuture(first,clock())) issue = 'CURRENT_OUTSIDE_WINDOW'
  } catch {
    issue = 'CURRENT_UNAVAILABLE'
  }
  let receipt:Receipt
  try {
    receipt = ledger.accept(signal,first,issue,pilot.completeStream)
  } catch {
    return outcome('HELD','LEDGER_TRANSACTION_FAILED',issue ?? 'MATCHED')
  }
  if (!first || issue || !['ACCEPTED','DUPLICATE'].includes(receipt.classification)) {
    return outcome(receipt.classification === 'BLOCKED' ? 'BLOCKED' : 'HELD',
      receipt.classification === 'DUPLICATE' && issue ? issue : receipt.reason,issue ?? 'MATCHED',receipt)
  }

  let claim:ReturnType<Ledger['beginReview']>
  try {
    claim = ledger.beginReview(signal)
  } catch {
    return outcome('HELD','LEDGER_REVIEW_FAILED','MATCHED',receipt)
  }
  const {generation,reason} = claim
  if (generation === null) return outcome('HELD',reason,'MATCHED',receipt)
  function stop(reason:string, readback:string, holdIntent = false) {
    ledger.abandon(signal,generation!,reason,holdIntent)
    return outcome('HELD',reason,readback,receipt)
  }
  let second:Current|null
  try {
    requireInput(signal.accountId !== null)
    const initial = assemble(await reader.readScope(signal.accountId),pilot,signal.accountId)
    if (!scopeFresh(initial.scope,clock(),pilot.ttlMs)) return stop('SCOPE_OUTSIDE_WINDOW','MATCHED')
    const provisional = preview(initial,signal,first,reader.source,day2Decision)
    try {
      second = await current()
    } catch {
      return stop('FINAL_CURRENT_UNAVAILABLE','UNAVAILABLE',true)
    }
    if (!matches(signal,second)) return stop('FINAL_CURRENT_MISMATCH','MISMATCHED',true)
    if (second.modstamp !== first.modstamp) return stop('CURRENT_MODSTAMP_CHANGED','CHANGED')
    const latest = assemble(await reader.readScope(signal.accountId),pilot,signal.accountId)
    if (initial.contentHash !== latest.contentHash) return stop('SCOPE_CHANGED','MATCHED')
    const now = clock()
    if (!notFuture(second,now) || !scopeFresh(latest.scope,now,pilot.ttlMs))
      return stop('REVIEW_WINDOW_EXPIRED','MATCHED')
    const expires = pilot.ttlMs + Math.min(Date.parse(latest.scope.observedAt),
      ...latest.scope.coverage.flatMap(o => o.observedAt ? [Date.parse(o.observedAt)] : []))
    if (!ledger.publish(signal,generation,provisional,now,expires))
      return outcome('HELD','SUPERSEDED_BEFORE_PUBLICATION','MATCHED',receipt)
    return outcome('CURRENT','MATCHED_CURRENT_AND_SCOPE','MATCHED',receipt,provisional)
  } catch (error) {
    return stop(error instanceof InvalidInput ? 'INVALID_SCOPE' : 'PREVIEW_UNAVAILABLE','MATCHED')
  }
}
