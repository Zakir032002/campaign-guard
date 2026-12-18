import type { Evidence, Trial } from './contracts.ts'
import { EvidenceError, evidenceAlias, exact, oneOf } from './evidence-format.ts'

export const members = ['M1','M2','M3','M4','M5','M6','M7','M8'] as const
const targets = members.slice(0,3)
const ownerBTargets = members.slice(1,3)

const flags = ['reviewed','isolated','baselineComplete','triggerObserved','readbackComplete',
  'windowComplete','nativeLossProven','operatorViewComplete','attributionConfirmed','actorConfirmed'] as const
const trialKeys = ['kind','ref','source',...flags,'rows','negativeControl','utc','eventRef',
  'runRef','recovery','restoration'] as const
const rowKeys = ['member','before','after','pending','late','visible','controlQueueChanged'] as const
const utcKeys = ['start','transition','execution','end'] as const

type Row = {
  member:typeof members[number]
  before:'active'|'unknown'
  after:'stopped'|'active'|'blocked'|'unknown'
  pending:boolean|null
  late:boolean|null
  visible:'accurate'|'missing'|'misleading'|'unknown'
  controlQueueChanged:boolean|null
}
type Observation = Record<typeof flags[number],boolean> & {
  kind:'healthy'|'outage'
  ref:string
  source:'SIMULATED'|'AUTHORIZED_NATIVE'
  negativeControl:'unchanged'|'changed'|'unknown'
  utc:Record<typeof utcKeys[number],string|null>
  eventRef:string|null
  runRef:string|null
  recovery:'automatic'|'operator_assisted'|'untested'
  restoration:'confirmed'|'untested'
  rows:Row[]
}

function isUtc(value:unknown):value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

function nullableFlag(value:unknown) {
  return value === null || typeof value === 'boolean'
}

function isRow(value:unknown, kind:Observation['kind']):value is Row {
  if (!exact(value,rowKeys) || !oneOf(value.member,members) ||
      !oneOf(value.before,['active','unknown']) ||
      !oneOf(value.after,['stopped','active','blocked','unknown']) ||
      !oneOf(value.visible,['accurate','missing','misleading','unknown']) ||
      ![value.pending,value.late,value.controlQueueChanged].every(nullableFlag)) return false
  if (value.after === 'blocked' && !(kind === 'outage' && ownerBTargets.includes(value.member))) return false
  if (targets.includes(value.member) && value.controlQueueChanged !== null) return false
  return true
}

export function validateObservation(raw:unknown, kind:Observation['kind']):Observation {
  if (!exact(raw,trialKeys) || raw.kind !== kind || !evidenceAlias(raw.ref) || !raw.ref.startsWith('T-') ||
      !oneOf(raw.source,['SIMULATED','AUTHORIZED_NATIVE']) || !flags.every(key => typeof raw[key] === 'boolean') ||
      (kind === 'healthy' && (raw.nativeLossProven || raw.recovery !== 'untested' || raw.restoration !== 'untested')) ||
      (kind === 'outage' && !raw.nativeLossProven && raw.recovery !== 'untested') ||
      !oneOf(raw.recovery,['automatic','operator_assisted','untested']) ||
      !oneOf(raw.restoration,['confirmed','untested']) ||
      !oneOf(raw.negativeControl,['unchanged','changed','unknown']) ||
      !(raw.eventRef === null || evidenceAlias(raw.eventRef) && raw.eventRef.startsWith('EV-')) ||
      !(raw.runRef === null || evidenceAlias(raw.runRef) && raw.runRef.startsWith('RUN-')) ||
      !exact(raw.utc,utcKeys) || !Array.isArray(raw.rows) || raw.rows.length !== members.length ||
      ![...raw.rows].every(row => isRow(row,kind)) ||
      new Set(raw.rows.map(row => row.member)).size !== members.length) throw new EvidenceError()
  const utc = raw.utc
  const times = utcKeys.map(k => utc[k]).filter(v => v !== null)
  if (!times.every(isUtc) || times.some((time,i) => i > 0 && time < times[i - 1]) ||
      (isUtc(utc.start) && isUtc(utc.end) && utc.start === utc.end))
    throw new EvidenceError()
  return raw as Observation
}

function scoreTrial(t:Observation) {
  const missing:string[] = []
  if (!t.reviewed) missing.push('REVIEW')
  if (!t.isolated) missing.push('OUTBOUND_ISOLATION')
  if (!t.baselineComplete || t.rows.some(r => r.before !== 'active')) missing.push('ACTIVE_BASELINE')
  if (!t.triggerObserved || !t.attributionConfirmed || !t.eventRef || !t.runRef) missing.push('ATTRIBUTED_TRIGGER')
  if (!t.actorConfirmed) missing.push('EXECUTION_IDENTITY')
  if (!t.windowComplete || Object.values(t.utc).some(v => v === null)) missing.push('UTC_WINDOW')
  if (t.negativeControl !== 'unchanged') missing.push('OPEN_OPPORTUNITY_CONTROL')
  if (!t.readbackComplete || t.rows.some(r => r.after === 'unknown' || r.pending === null ||
      r.late === null || (!targets.includes(r.member) && r.controlQueueChanged === null)))
    missing.push('COMPLETE_INDEPENDENT_READBACK')
  if (t.kind === 'outage') {
    if (!t.nativeLossProven) missing.push('NATIVE_ACCESS_LOSS')
    if (t.restoration !== 'confirmed') missing.push('RESTORATION_CONFIRMATION')
    if (t.rows.some(r => ownerBTargets.includes(r.member) && r.after === 'active'))
      missing.push('INDEPENDENT_B_DISPOSITION')
  }
  const valid = missing.length === 0
  const rows = [...t.rows].sort((a,b) => a.member.localeCompare(b.member))
  const harm = rows.filter(r => !targets.includes(r.member) &&
    (r.after === 'stopped' || r.controlQueueChanged === true)).map(r => r.member)
  const late = rows.filter(r => targets.includes(r.member) && r.late === true).map(r => r.member)
  const effectMisses = rows.filter(r => {
    if (!targets.includes(r.member)) return harm.includes(r.member)
    if (t.kind === 'outage' && ownerBTargets.includes(r.member) && r.after === 'blocked') return false
    return r.after === 'active' || r.after === 'stopped' && (r.pending === true || r.late === true)
  }).map(r => r.member)
  const relevant = rows.filter(r => targets.includes(r.member) || harm.includes(r.member))
  const inaccurate = relevant.filter(r => r.visible === 'missing' || r.visible === 'misleading').map(r => r.member)
  const operatorComplete = t.operatorViewComplete && relevant.every(r => r.visible !== 'unknown')
  if (!operatorComplete) missing.push('COMPLETE_OPERATOR_VIEW')
  const trial:Trial = {ref:t.ref,valid,
    effect: valid ? effectMisses.length ? 'FAIL' : 'PASS' : 'UNKNOWN',
    reporting: valid && operatorComplete ? inaccurate.length ? 'FAIL' : 'PASS' : 'UNKNOWN'}
  return {...trial,kind:t.kind,source:t.source,missing,harm,late,effectMisses,inaccurate,
    stopped:rows.filter(r => targets.includes(r.member) && r.after === 'stopped').map(r => r.member),
    exposed:rows.filter(r => targets.includes(r.member) &&
      (r.after !== 'stopped' || r.pending !== false)).map(r => r.member),
    pending:rows.filter(r => r.pending === true && targets.includes(r.member)).map(r => r.member),
    blocked:rows.filter(r => r.after === 'blocked').map(r => r.member),
    pendingUnknown:rows.filter(r => r.pending === null).map(r => r.member),
    outcomeUnknown:rows.filter(r => r.after === 'unknown').map(r => r.member),
    nativeLossProven:t.nativeLossProven, recovery:t.recovery, restoration:t.restoration, utc:{...t.utc}}
}

export function scoreTrials(healthy:unknown,outage:unknown) {
  const h = validateObservation(healthy,'healthy')
  const o = validateObservation(outage,'outage')
  if (h.ref === o.ref || h.eventRef !== null && h.eventRef === o.eventRef ||
      h.runRef !== null && h.runRef === o.runRef) throw new EvidenceError()
  const scored = [scoreTrial(h),scoreTrial(o)] as const
  const source = h.source === o.source ? h.source : 'UNTESTED'
  // The raw data describes operator assertions. The decision cannot authenticate them.
  const summary:Evidence = {source,reviewed:h.reviewed && o.reviewed,isolated:h.isolated && o.isolated,
    healthy:scored[0],outage:scored[1]}
  return {summary,scored}
}
