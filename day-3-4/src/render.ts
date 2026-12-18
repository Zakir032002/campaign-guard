import type { previewCases, projectStatus, sampleRun, trace } from './demo.ts'

function heading(day:number,source:string,status:ReturnType<typeof projectStatus>) {
  return [`# Day ${day} engineering evidence`,'',
    `Source **${source}**`, '',
    `Day 2 decision **${status.day2Decision}** from ${status.day2EvidenceAlias}.`, '',
    `Implementation status **${status.implementationStatus}**`, '',
    `Salesforce **${status.salesforceEvidence}**. Fuse **${status.fuseEvidence}**.`, '',
    `Day 5 recommendation **${status.day5Recommendation}**`, '',
    'Automatic execution is disabled. **writeAllowed false**.', '']
}
const list = (items:readonly string[]) => items.length ? items.join(', ') : 'None'

export function renderDay3(run:Awaited<ReturnType<typeof trace>>) {
  return [...heading(3,run.source,run),
    'Scope is one synthetic opportunity (OP1), org ORG1 and workspace lab. The opening read showed an open deal.',
    '', '| Scenario | Receipt | Revision | First/final read result | Pending | Superseded | Preview |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...run.steps.map(({label,result,state}) =>
      `| ${label} | ${result.receipt?.classification} | ${result.receipt?.revision} | ${result.readback} | ${state.pending} | ${result.receipt?.superseded ?? 'None'} | ${result.status} |`),
    '', `Duplicates ${run.counts.duplicates}. Held receipts ${run.counts.held}. Stale receipts ${run.counts.stale}. Preview holds ${run.counts.previewHolds}.`,
    `The separate conflicting delivery was ${run.conflict.conflict.result.receipt?.reason}, with ${run.conflict.conflict.state.conflicts} recorded conflict and ${run.conflict.conflict.state.pending} pending intents.`,
    `The failed intent insert left ${run.rollback.persisted.events} events, ${run.rollback.persisted.streams} streams and ${run.rollback.persisted.intents} intents. A fresh connection retried and created one pending intent.`,
    `Attempted effects observed across adapters **${[...run.steps,run.conflict.first,run.conflict.conflict,run.rollback.failed,run.rollback.retry].reduce((n,r) => n + r.externalEffectAttempts,0)}**.`,
    '', 'Next action is to validate prior-state capture, independent current reads and revision behavior in an authorized isolated Salesforce org. Delivery guarantees and the native Fuse outcome remain untested.', ''
  ].join('\n')
}

function show(label:string, run:Awaited<ReturnType<typeof sampleRun>>) {
  const {result,state} = run
  const p = result.preview
  return [`## ${label}`,'',
    `Preview standing **${result.status}** (${result.reason}). Revision ${result.receipt?.revision ?? 'unknown'}. Pending intents ${state.pending}.`, '',
    ...p ? [
      `Scope ${p.workspaceId}/${p.orgId}/${p.opportunityId}/${p.accountId}. Observation ${p.observedAt}. Opportunity timestamp ${p.currentModstamp}.`, '',
      `Mapping ${p.mappingVersion}, policy ${p.policyVersion}. Fingerprint \`${p.fingerprint}\`.`, '',
      `Observed ${p.totals.observed} memberships for ${p.totals.people} people. Candidates ${p.totals.candidates} for ${p.totals.candidatePeople} people. Preserved ${p.totals.preserved}. Review ${p.totals.review}. Coverage ${p.coverageStatus}.`, '',
      '| Owner | Observed time | Observed / candidate / preserve / review | Missing campaigns | Known missing members | Gaps |',
      '| --- | --- | --- | --- | --- | --- |',
      ...p.owners.map(o => `| ${o.owner} | ${o.observedAt ?? 'Unknown'} | ${o.observed} / ${o.candidates} / ${o.preserved} / ${o.review} | ${list(o.missingCampaigns)} | ${list(o.knownMissing)} | ${list(o.gaps)} |`),
      '', '| Membership | Owner | Campaign | Contact | Decision | Reason |',
      '| --- | --- | --- | --- | --- | --- |',
      ...p.rows.map(r => `| ${r.id} | ${r.owner} | ${r.campaignId} | ${r.contactId} | ${r.decision} | ${r.reason} |`), ''
    ] : ['No current candidate rows.', '']
  ]
}

export function renderDay4(run:Awaited<ReturnType<typeof previewCases>>) {
  return [...heading(4,run.source,run),
    ...show('Baseline (current within fixture)',run.current),
    ...show('Shared contact and campaign with an exception',run.pairConflict),
    ...show('Incomplete owner pagination',run.ownerGap),
    ...show('Superseded by reopen',run.invalidated.reopen),
    `Revision ${run.invalidated.supersededRevision} no longer has a viewable preview. Attempted effects observed across adapters **${run.externalEffectAttempts}**.`,
    '', 'Coverage applies to the expected, observed scope. A live system can change immediately after the final read. Whether two simultaneous memberships for a pair can exist in Fuse is untested.',
    'Next action is to verify owner-scoped coverage, membership identity and the effect boundary in an authorized read-only sandbox.', ''
  ].join('\n')
}

export function renderReviewed(status:ReturnType<typeof projectStatus>, run:Awaited<ReturnType<typeof sampleRun>>) {
  return [...heading(4,'REVIEWED_REPLAY',status), ...show('Captured inputs replayed offline',run),
    'This replay evaluates earlier observations at the supplied replay time. Native access and freshness in a connected workspace remain untested.',
    `Attempted effects observed **${run.externalEffectAttempts}**.`, ''].join('\n')
}
