import assert from 'node:assert/strict'
import {day8,seed} from '../../day-7-8/lab/scenario.ts'
import {crashDemo} from '../../day-5-6/lab/crash.ts'
import {get,pilotView,fixture,roster} from '../src/report.ts'
const fresh=day8()
assert.deepEqual(seed().members,roster())
assert.deepEqual(fresh,fixture())
const demo=JSON.parse(get('examples/evidence.json'))
assert.deepEqual(Object.values(fresh).map(pilotView).sort((a,b)=>a.requests-b.requests),
  ['baseline','afterRecheck','pendingApproval','lostAccess'].map((k,i)=>demo.pilot[[3,0,1,2][i]]).sort((a,b)=>a.requests-b.requests))
const crash=crashDemo('EFFECT')
assert.equal(crash.exit,86)
assert.equal(crash.firstBatchRequests,1)
assert.deepEqual(crash.after.verified,fresh.baseline.verified)
assert.deepEqual(crash.after.protected,fresh.baseline.protectedUnchanged)
assert.deepEqual(crash.after.manualReview,fresh.baseline.manual)
assert.ok(crash.before.unresolved.length>0)
console.log('PASS | Day 6 exit 86 and single first request, four fresh Day 8 cases and their dashboard projections.')
