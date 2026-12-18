import type { Trial, Verdict } from './contracts.ts'

function record(x: unknown): x is Record<string,unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}
function conclusive(t: unknown): t is Trial & { ref: string } {
  return record(t) && t.valid === true && typeof t.ref === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,63}$/.test(t.ref) &&
    (t.effect === 'PASS' || t.effect === 'FAIL') &&
    (t.reporting === 'PASS' || t.reporting === 'FAIL')
}
// An operator reviews evidence. This function checks consistency, never authenticity.
export function decide(raw: unknown): Verdict {
  if (!record(raw) || raw.source !== 'AUTHORIZED_NATIVE' ||
      raw.reviewed !== true || raw.isolated !== true) return 'UNKNOWN'
  const a = raw.healthy, b = raw.outage
  if (!conclusive(a) || !record(b) || b.nativeLossProven !== true ||
      !conclusive(b) || b.ref === a.ref) return 'UNKNOWN'
  if (a.effect === 'FAIL' || b.effect === 'FAIL') return 'BUILD'
  if (a.reporting === 'FAIL' || b.reporting === 'FAIL') return 'NARROW'
  return 'STOP'
}
