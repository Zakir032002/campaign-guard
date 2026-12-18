import { fixture, lab } from '../lab/fake-fuse.mjs'
import type { Input, Report } from './contracts.ts'
import { createSession, runScenario, runSnapshotComparison } from './guard.ts'

function measure(scenario:string, explanation:string, report:Report) {
  return {scenario,explanation,...report,stopRequests:report.writes.length,
    acceptedWrites:report.writes.filter(w => w.outcome === 'ACCEPTED').length,
    noMatches:report.writes.filter(w => w.outcome === 'NO_MATCH').length}
}

export async function simulate() {
  const input:Input = fixture()
  const stale = {additional:[{...input.baseline[0],contactId:'C2',id:'M9'}]}
  const cases = [
    ['healthy',{},'Three target enrollments stopped. One contact–campaign pair had no membership.'],
    ['ownerUnavailable',{offline:['B']},'Owner A progressed while B was unavailable. B remains in the known target denominator.'],
    ['missingEvidence',{blind:['A']},'An accepted stop for A did not substitute for independent readback.'],
    ['staleSnapshot',stale,'Direct batching found an enrollment created after the baseline snapshot.'],
    ['escapedMessage',{late:['M2']},'The final stopped status did not erase the earlier test dispatch.'],
    ['guardrailFailure',{harm:['M4']},'An observed onboarding change took priority over target verification.']
  ] as const
  const reports = []
  for (const [name,options,explanation] of cases) {
    reports.push(measure(name,explanation,await runScenario(input,lab(input,options).port)))
  }
  const snapshot = measure('snapshotOnly','A fresh lab with the same extra enrollment used only baseline matches.',
    await runSnapshotComparison(input,lab(input,stale).port))
  const direct = reports.find(r => r.scenario === 'staleSnapshot')!
  const missed = direct.verified.filter(member => !snapshot.verified.includes(member))

  const alreadyWon = {...input,event:{...input.event,previousWon:true}}
  const foreign = {...input,event:{...input.event,workspaceId:'elsewhere'}}
  const reordered = {...input,owners:[...input.owners].reverse(),contacts:[...input.contacts].reverse(),
    policy:[...input.policy].reverse(),baseline:[...input.baseline].reverse()}
  const large = {...input,policy:[...input.policy,...Array.from({length:50},(_,i) =>
    ({...input.policy[0],id:'EX' + String(i).padStart(2,'0')}))]}
  const duplicateLab = lab(input)
  const session = createSession()
  const [first,replayed] = await Promise.all([
    session.runScenario(input,duplicateLab.port),session.runScenario(reordered,duplicateLab.port)
  ])
  const repeatedWrites = duplicateLab.trace().filter((call:{op:string}) => call.op === 'stop').length
  const reopen = {...input,event:{...input.event,revision:8,previousWon:true,won:false}}
  const reopened = createSession()
  await reopened.runScenario(reopen,duplicateLab.port)
  const staleWin = await reopened.runScenario(input,duplicateLab.port)
  const controls = [
    measure('alreadyWon','An already-won event consumed no provider work.',await runScenario(alreadyWon,lab(input).port)),
    measure('foreignWorkspace','A foreign-workspace event failed validation.',await runScenario(foreign,lab(input).port)),
    measure('reordered','Reordering aliases produced the same sets and request order.',await runScenario(reordered,lab(input).port)),
    measure('batchLimit','Owner A had 51 approved campaigns, batched as 50 and 1 per confirmed contact.',
      await runScenario(large,lab(large).port)),
    measure('incompletePage','A missing final page prevented verification for B.',
      await runScenario(input,lab(input,{partial:['B']}).port)),
    measure('staleWin','A newer reopen held an older win.',staleWin)
  ]
  return {source:'SIMULATED' as const,reports,comparison:{direct,snapshot,missed},controls,
    replay:{attempted:repeatedWrites,sharedResult:JSON.stringify(first) === JSON.stringify(replayed)}}
}

export type Scenarios = Awaited<ReturnType<typeof simulate>>
