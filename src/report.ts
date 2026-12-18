import { inventory, operatorQuestion } from './capabilities.ts'
import type { Evidence, Verdict } from './contracts.ts'
import { decide } from './decision.ts'
import type { Scenarios } from './scenarios.ts'
import type { scoreTrials } from './trials.ts'

const list = (ids:readonly string[]) => ids.length ? ids.join(', ') : 'None observed'
const next:Record<Verdict,string> = {
  UNKNOWN:'Confirm whether a native rule can act across owners, then run both isolated trials with independent readback.',
  BUILD:'Identify the specific failed safe action and confirm that an external workflow can improve it and that operators need it.',
  NARROW:'Investigate read-only exception reporting for the tested gap.',
  STOP:'Drop the proposed gap for the tested configuration.'
}

type Scored = ReturnType<typeof scoreTrials>['scored']

export function decisionRecord(evidence:Evidence, trials?:Scored) {
  const verdict = decide(evidence)
  const records = trials ?? (['healthy','outage'] as const).map(kind => ({
    kind,source:'UNTESTED',ref:null,valid:false,effect:'UNKNOWN',reporting:'UNKNOWN',
    missing:['AUTHORIZED_TEST_ORG','ISOLATED_WORKSPACE','OUTBOUND_BLOCK','EXECUTION_IDENTITY',
      'ACTIVE_BASELINE','ATTRIBUTED_TRIGGER','UTC_WINDOW','OPEN_OPPORTUNITY_CONTROL',
      'COMPLETE_INDEPENDENT_READBACK','COMPLETE_OPERATOR_VIEW',
      ...(kind === 'outage' ? ['NATIVE_ACCESS_LOSS','RESTORATION_CONFIRMATION'] : [])],
    harm:[],late:[],pending:[],blocked:[],pendingUnknown:['M1','M2','M3'],
    outcomeUnknown:['M1','M2','M3','M4','M5','M6','M7','M8'],
    recovery:'untested',restoration:'untested',utc:null
  }))
  return {implementation:'OFFLINE_MILESTONE_IMPLEMENTED',verdict,source:evidence.source,
    nextAction:next[verdict],trials:records,operatorQuestion}
}

export function renderDay1(data:ReturnType<typeof inventory>) {
  return [
    '# Day 1 capability inventory','',`Evidence source **${data.source}**`,'',
    'Public reference access during the project check: proxy denied. Workspace access: no authorized connector.','',
    '| Capability | Question | Public state | Workspace state | Reference aliases | Missing check |',
    '| --- | --- | --- | --- | --- | --- |',
    ...data.inventory.map(r => `| ${r.key} | ${r.question} | ${r.publicState} ${r.publicRef ?? ''} | ${r.workspaceState} ${r.workspaceRef ?? ''} | ${r.referenceAliases.join(', ')} | ${r.missingCheck} |`),
    '', '## Claims supplied in the brief', '',
    ...data.briefClaims.map(claim => `- ${claim.text} [${claim.refs.join(', ')}]`),
    '', '## Reference URLs', '',
    ...Object.entries(data.sources).map(([alias,url]) => `- [${alias}](${url})`),
    '', '## Fact that would change the recommendation', '',data.decisionCheck,''
  ].join('\n')
}

type TrialRecord = ReturnType<typeof decisionRecord>['trials'][number]

function renderTrial(t:TrialRecord) {
  return [
    `### ${t.kind} — ${t.ref ?? 'unexecuted'} (${t.source})`, '',
    ...(t.harm.length ? [`**Observed control changes — ${list(t.harm)}**`, ''] : []),
    `- Effect **${t.effect}** and operator reporting **${t.reporting}**.`,
    `- Missing evidence — ${list(t.missing)}.`,
    `- Permission-blocked targets — ${list(t.blocked)}. Unknown membership outcomes — ${list(t.outcomeUnknown)}.`,
    `- Pending targets — ${list(t.pending)}. Pending status unknown — ${list(t.pendingUnknown)}. Observed late targets — ${list(t.late)}.`,
    ...('stopped' in t ? [
      `- Targets observed stopped — ${t.stopped.length} / 3. Owner A exposures — ${list(t.exposed.filter(m => m === 'M1'))}. Owner B exposures — ${list(t.exposed.filter(m => m !== 'M1'))}.`,
      `- Effect misses — ${list(t.effectMisses)}. Operator reporting misses — ${list(t.inaccurate)}.`
    ] : []),
    `- Recovery ${t.recovery} and restoration ${t.restoration}.`,
    ...(t.utc ? [`- UTC start ${t.utc.start ?? 'unknown'}, transition ${t.utc.transition ?? 'unknown'}, execution ${t.utc.execution ?? 'unknown'} and end ${t.utc.end ?? 'unknown'}.`] : []),
    ''
  ]
}

export function renderDay2(data:ReturnType<typeof decisionRecord>, scenarios:Scenarios) {
  return [
    '# Day 2 decision', '',
    'Implementation status **Offline milestone implemented**',
    `Native decision **${data.verdict}**`,
    `Evidence source **${data.source}**`,
    `Next action — ${data.nextAction}`, '',
    '## Native trial records', '',
    ...(['healthy','outage'] as const).flatMap(kind => {
      const record = data.trials.find(t => t.kind === kind && t.source !== 'SIMULATED')
      return record ? renderTrial(record) : [`- ${kind} — unexecuted. No native record supplied.`, '']
    }),
    ...data.trials.some(t => t.source === 'SIMULATED') ? [
      '## Imported simulation evidence', '',
      ...data.trials.filter(t => t.source === 'SIMULATED').flatMap(renderTrial)
    ] : [],
    '## Offline counterexamples (SIMULATED)', '',
    '| Case | Status | Confirmed / known targets | Accepted / attempted writes | Owner gaps | Review | Controls without unchanged evidence | Control changes | Unintended stops | Pending steps | Late sends |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...[...scenarios.reports,scenarios.comparison.snapshot,...scenarios.controls].map(r =>
      `| ${r.scenario} | ${r.status} | ${r.verified.length} / ${r.proposed.length} | ${r.acceptedWrites} / ${r.stopRequests} | ${list(r.gaps)} | ${list(r.review)} | ${list(r.controlUnverified)} | ${list(r.controlChanged)} | ${list(r.unintended)} | ${list(r.pending)} | ${list(r.late)} |`),
    '', ...[...scenarios.reports,scenarios.comparison.snapshot,...scenarios.controls].map(r =>
      `- **${r.scenario}**. ${r.explanation}`),
    `- Snapshot-only coverage missed ${list(scenarios.comparison.missed)}. Both runs used separate labs and independent readback.`,
    `- Concurrent replay shared its result and used ${scenarios.replay.attempted} total write attempts.`,
    '', '## Limits', '',
    'The known target denominator does not cover unobservable enrollments. For a zero denominator, no targets were observed. The simulator verifies control membership state; it has no independent baseline queue snapshot for controls.',
    'Trial input reflects reviewer assertions. Native authority, delivery behavior and customer demand require separate evidence. A native rule may already have legitimate cross-owner authority.', '',
    data.operatorQuestion,''
  ].join('\n')
}
