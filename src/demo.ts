import { unknown } from '../lab/fake-fuse.mjs'
import { decide } from './decision.ts'
import { simulate } from './scenarios.ts'

const { reports } = await simulate()
const result = {source:'SIMULATED',nativeDecision:decide(unknown()),reports}
if (process.argv.includes('--json')) console.log(JSON.stringify(result,null,2))
else {
  console.log('SIMULATED | Native automation decision',result.nativeDecision)
  console.table(reports.map(r => ({scenario:r.scenario,status:r.status,verified:r.verified.length,
    known:r.proposed.length,unresolved:r.unresolved.length,late:r.late.length,
    unintended:r.unintended.length,stopRequests:r.stopRequests})))
}
