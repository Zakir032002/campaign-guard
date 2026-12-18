# Campaign Guard for Fuse AI
## Coding-agent assignment | Days 3 and 4

**Implement the next two days in the existing repository.** A Salesforce opportunity becoming won should produce a single current preview of exactly which cold outreach memberships would be stopped, which would stay active and which require a decision. If the deal reopens or the evidence changes, the old preview must lose its standing. Finish before any campaign cancellation.

> First inspect the real Day 1 and 2 implementation, evidence and repository instructions. Run the baseline. Extend the code and produce the missing artifacts in this brief. Run independent tests. Finish all permitted offline work even if credentials or native validation are unavailable. Report the remaining uncertainty. Do not return just an implementation plan or stop after the starting tests pass.

### What counts as success

- **Day 3** captures a genuine false-to-true win transition, rechecks the current opportunity, deduplicates redelivery, holds stale or conflicting work and handles reopenings. One eligible win creates one pending preview intent. A pending intent confers no permission to contact a provider.
- **Day 4** resolves explicitly reviewed identities and campaign policies. It produces an explainable membership-level preview and a separate list of incomplete owner coverage. Every decision carries a reason. No product action leaves the system.
- **The convincing demonstration** shows a duplicate win, one durable intent, the eight-row preview, a conflicting second enrollment, then a reopening that invalidates the old preview. Make each effect visible without a dashboard.

## 1. Read the previous result before choosing a path

This is the user's follow-on assignment after the prior Day 2 milestone. Its local scope supersedes the previous milestone's stopping point. Preserve all safety boundaries and any higher-priority repository instructions. Read the earlier brief, the relevant source and tests, the latest decision record and the evidence on which it depends. A default synthetic decision file is not a reviewed live decision. Do not infer the state from a passing test suite.

| Actual Day 2 evidence | Scope for Days 3 and 4 |
| --- | --- |
| UNKNOWN, absent, conflicting or unreviewed | Complete the offline implementation and prepare a connector boundary, fixture replay and test procedure. Keep the native decision UNKNOWN. Do not spend time deploying or provisioning. |
| BUILD with a documented execution gap | Implement the preview path. Use an approved, isolated read-only sandbox connection only if separately authorized and already available. Record remaining demand and feasibility assumptions. |
| NARROW with a reporting gap only | Reuse the read-only inputs to explain exposed memberships. Labels are recommendations or exceptions. Omit any path from the review report to cancellation. |
| STOP with conclusive native coverage | Preserve that decision. Run the safe local baseline as a regression sample and document why further feature integration is unnecessary. Do not start a competing live integration. |

Maintain separate fields for day2Decision, implementationStatus, salesforceEvidence, fuseEvidence and day5Recommendation. An observed Salesforce test cannot prove a gap in Fuse. A local demonstration cannot authenticate either provider.

## 2. Repository setup and time budget

Unpack the add-on as day-3-4/ beside the original repository's package.json. Preserve existing code, tests, ignored files, work in progress, local instructions and lockfiles. If the existing agent already added comparable functionality, adapt it behind the required interfaces. Avoid duplicate production implementations. If the parent folder differs, identify it from the fixtures and scripts before editing.

From the parent repository, begin with these commands.

```sh
git status --short
node --version
npm test
npm --prefix day-3-4 test
npm --prefix day-3-4 run bridge
npm --prefix day-3-4 run demo
```

Run the parent’s npm run check if defined. Capture old failures before making changes. The original starter had 29 checks. The current project may have additional checks. The new add-on has 32 runtime checks. The bridge compares the prior event, owners, contacts, campaign policy and memberships without invoking the earlier writer. If it fails, inspect the difference. Preserve the prior test fixture and adapt the mapping explicitly.

Use Node.js 24.12+ on the 24.x line, ES modules, erasable TypeScript and node:test. The starter has no external runtime packages. Node type stripping does not statically check TypeScript. Use the existing type checker if available or add a project-scoped strict typecheck with a reproducible lockfile. Report any unrun type check separately. The SQLite starter is a local mechanism for duplicate and ordering tests. The planned production outbox is later work.

| Block | Budget | Concrete output |
| --- | --- | --- |
| Day 3, first hour | 1 hour | Baseline, decision and integration map |
| Day 3, source boundary | 2 hours | Signal mapper, current-state reader and controlled test recipe |
| Day 3, reliability | 3 hours | Persistent key handling, stale-event rules, restart and collision tests |
| Day 3, evidence | 1 hour | Reproducible trace and a list of unverified assumptions |
| Day 4, identity and policy | 2 hours | Explicit mapping and protection rules |
| Day 4, preview | 2 hours | Revalidation, reason codes, per-owner coverage and fingerprint |
| Day 4, failure tests | 2 hours | Mutated inputs, overlapping enrollments, stale reads and backward compatibility |
| Day 4, handoff | 1 hour | Two reports, clean run and next decision |

These are planning estimates. Prioritize a truthful reproducible preview if time is tight. Drop UI polish, cloud deployment, broad CRM sync and extra connectors.

### Starting components and remaining implementation

| Supplied inside day-3-4 | What the agent must add or verify |
| --- | --- |
| src/model.ts and src/salesforce.ts | Validate a separately sourced pilot identity. Build the adapter boundary, timestamp normalization, and approved input route. |
| src/ledger.ts | Integrate the persisted preview ledger with the existing event model. Test competing processes, session restart and stale asynchronous results. |
| src/preview.ts | Build owner-scoped scope assembly, link validation, incomplete coverage handling and immutable review reports. |
| src/samples.ts and src/demo.ts | Keep fixture mode offline. Add an end-to-end orchestrator and machine-readable reports for the actual repository. |
| fixtures/, checks/, examples/ and templates/ | Preserve the supplied assertions. Add a fresh set of integration cases and fill the evidence templates from observed output. |

Recommended new modules are src/source.ts, src/assemble.ts, src/orchestrate.ts, src/render.ts and checks/integration.test.mjs. Choose equivalent existing modules if the repository has them already. The important deliverables are the behaviors, evidence and commands below.

## 3. Day 3 morning | Capture the correct transition

### 3.1 Choose the smallest credible source design

Use one opportunity in a sanctioned Salesforce test org. Use a record-triggered Flow as the proposed source and an independent current-record read as the check. For this pilot, the suggested design keeps the signal inside the org so no public webhook or shared secret is needed. The app would read already-created test records through an approved integration. Offline mode replays their synthetic equivalents.

The standard Opportunity fields used here are Id, AccountId, IsWon and SystemModstamp. IsWon is the business fact. A human-readable stage label, probability, CloseDate or arrival time is insufficient. A timestamp is useful for observing changes but need not be a unique business revision.

**All fields and objects below ending in __c are proposed custom schema.** They are not built-in properties or a claim about an existing org. Treat this as a setup recipe for an authorized operator. Do not create fields, activate flows or edit records on your own. If the test org already provides an ordered revision and reliable prior state, map those instead and document their guarantees.

1. Restrict the pilot to one known org and one disposable opportunity. Use an operator-approved pilot filter. Confirm there are no unintended mail, campaign, task or integration side effects. If in doubt use offline fixtures.
2. Proposed before-save Flow on **updates only** to the selected Opportunity. Use Fast Field Updates. On an actual StageName or AccountId change, set a Number(12,0) field CG_Revision__c to the prior value plus one, treating an unset prior number as zero. Keep the field controlled. Run only once per relevant change. Validate the behavior against other org automation. Never increment from the receiving service’s clock.
3. Proposed after-save Flow on updates to the same opportunity, optimized for Actions and Related Records. Only when the pilot revision advances, create a test CG_Signal__c record containing the opportunity aliasable ID, prior and current AccountId, prior and current IsWon, and source revision. Use $Record__Prior and $Record. Include reopen and account changes. A win-only trigger would hide the transition needed to invalidate a queued preview.
4. Map the custom record's Salesforce Id to deliveryId. Proposed custom fields on that object are OpportunityRef__c, PriorAccountRef__c, AccountRef__c, PriorWon__c, Won__c and Revision__c. Use a stable reference representation, genuine booleans and a whole-number revision. Restrict object access. Do not copy descriptions, emails, names, message bodies or opportunity value.
5. After the transaction commits, an authorized reader retrieves the single test signal and separately retrieves the current Opportunity. For a two-day demo, an explicit pull of a known test record is enough. Do not claim continuous event delivery or a reliable production change feed.
6. Validate prior and current IsWon, including a reopened deal, in the actual org before relying on the design. Confirm the revision advances on every change relevant to stopping and never decreases or silently resets. If a stage reconfiguration, another writer, missing prior value or unsuitable Flow context breaks that guarantee, hold the input and mark the integration UNVERIFIED.

The agent can complete the entire local branch without configuring Salesforce. Record the first missing dependency, such as access to an existing isolated org or an operator-confirmed prior-value capture.

### 3.2 Implement a read-only boundary

Use these normalized interfaces or their repository equivalents. Keep the source identity outside the input payload.

```ts
interface Reader {
  readSignal(testSignalAlias: string): Promise<Signal>
  readCurrent(opportunityAlias: string): Promise<Current | null>
  readScope(accountAlias: string): Promise<Scope>
}
```

Implement a FixtureReader backed by fresh clones and a controlled ReplayReader backed by strictly validated, sanitized local records. The reviewed path, if built, reads only a fixed ignored private directory. No caller-selected URL or shell command. Use a separately configured alias table and validate the expected organization and user scope before assigning aliases. A caller passing the string ORG1 is not proof of account identity.

For an existing approved Salesforce connection, the adapter may issue only scoped reads to the verified test org, for example:

```text
GET /services/data/v{version}/sobjects/CG_Signal__c/{testSignalId}
GET /services/data/v{version}/sobjects/Opportunity/{testOpportunityId}
```

Select only the fields above. Use a supported version available in the approved org. Bind the configured instance and pilot IDs independently from the event. Read the actual response shape, select the allowlisted fields, convert recognized Salesforce timestamp offsets to canonical UTC with milliseconds, then call fromFlow and fromOpportunity on the alias-level projections. Reject invalid timestamps or ambiguous local times. Do not copy the whole provider response or its attributes into the normalized mapper.

No live account is required. Without separately authorized access, supply the port, simulated/error adapters, field map and operator procedure. No default network call, secret, webhook, OAuth app or token in source control. A reviewed file is a replay of previously captured evidence. Label it REVIEWED_REPLAY. Only an actual authorized read qualifies as SANDBOX_READ.

### 3.3 Normalize and validate

The existing signal and current fixture files have these exact shapes.

```json
{
  "workspaceId":"lab","orgId":"ORG1","opportunityId":"OP1","deliveryId":"E7",
  "revision":7,"previousWon":false,"won":true,
  "previousAccountId":"ACME","accountId":"ACME"
}
```

```json
{
  "orgId":"ORG1","opportunityId":"OP1","accountId":"ACME","revision":7,
  "won":true,"modstamp":"2026-12-18T09:00:00.000Z"
}
```

Use literal booleans, a positive safe integer revision, precise field names and bounded ASCII aliases. Reject unknown fields at the normalized boundary. Treat an absent account as a hold. Preserve the previous Day 1 and 2 event type through a deliberate mapper. Never fabricate an org, source revision or previous account for a real record just because a synthetic fixture has them. Only accept true update transitions with a known previous value. A record created already won is outside this pilot.

### 3.4 Transition and ordering rules

| Input or observation | Required behavior |
| --- | --- |
| Open to won, same non-null account and matching fresh read | Save one PENDING preview intent |
| Open to open | Record NOOP, no new intent |
| Won to won | No new intent. A higher revision invalidates the old preview in this conservative pilot. |
| Won to open | Record reopening and hold older work. Never automatically resume a campaign. |
| New valid win after a confirmed reopen | Separate revision and one new intent. Retain history. |
| Account changed during the transition, missing account or mismatching read | HELD with a specific reason. Never silently switch the target account. |
| Same opportunity revision and same semantic content, even with a different delivery ID | DUPLICATE, at most one intent, no reactivation of held records |
| Same key and contradictory content | BLOCKED. Record the conflict and quarantine any pending preview for this revision. |
| Older unseen revision | STALE. A redelivery of a previously observed old key can be DUPLICATE, but cannot become pending. |
| Failed or inconsistent current read | HELD. A later replay is not permission to release a hold. A new trusted transition or explicit future reconciliation is needed. |
| Malformed data or a different org, workspace or opportunity | BLOCKED before touching the eligible stream. No state changes from foreign input. |

Audit the transition pairs when prior observations are available. Contradictory consecutive prior states or a gap in a supposedly complete revision stream need investigation. Only require a continuous sequence where the source guarantees it. A snapshot read is insufficient to reconstruct unknown history.

## 4. Day 3 afternoon | Make retries harmless

### 4.1 Keys and transaction

- Stream key is the ordered tuple of workspace, organization and opportunity. The event key appends the **source** revision.
- Use a stable semantic fingerprint of the key, previous/current won state and previous/current account IDs. Exclude delivery IDs, retry counts and local timestamps. Keep the original delivery reference as audit context outside the fingerprint if needed.
- Store the event, state transition, invalidation of earlier pending work and new preview intent in one short transaction. Use unique event keys and at most one pending intent per stream. Store the first receipt and any conflict separately. Never use check-then-insert across unprotected transactions.
- Never hold a database write lock while waiting for the network. Perform fresh reads first, then serialize the final state update. Handle a late result for an older win after a newer reopen. The new state must prevail.
- Persist the ledger under an ignored test path when demonstrating restart. The supplied CLI uses an in-memory database for reproducibility. The starter tests also use temporary SQLite files. Reuse one database per pilot session. Recreating the database for each delivery defeats deduplication.
- The earlier process-local session is useful for request coalescing. It cannot authorize a second intent after a restart. Keep a single authoritative record of intent for the new path.

### 4.2 Required end-to-end trace

1. Begin with OP1 open. Emit E7 for revision 7, false to true. Return one current intent.
2. Deliver identical content again under a different transport ID. Expect one event and one pending intent. Repeat after closing and reopening the database.
3. In a separate fresh test, change the account at revision 7. Expect a conflict and no pending intent.
4. Restore the clean original scenario. Process revision 8 as a reopen. Expect zero pending and one historical held intent.
5. Deliver revision 7 again and attempt to view its preview. Expect no reactivation.
6. Send a genuine open-to-won revision 9 with a matching fresh read. Expect one new intent independent of revision 7.
7. Force a transaction to fail between event and intent persistence in a disposable database. Verify rollback with a separate read. Run two independent workers against one duplicate event. Assert one pending intent.

**Day 3 deliverables.** Add the reader and orchestration boundary, a normalized trace, persistent replay command, integration tests, docs/day-3-source.md and a generated Day 3 evidence report. Distinguish SQLite durability from production worker crash recovery. External execution and its outbox remain later work.

## 5. Day 4 morning | Resolve people and protect the right work

### 5.1 Assemble a bounded scope

Obtain a fresh opportunity read before resolving any identity. Compare org, opportunity ID, current account, won state and revision. If there is no matching pending intent, return HELD with no candidate list. A source read failure must never fall back to an old cached win.

Build a Scope using the types in src/model.ts. Store exactly one workspace, source org, mappingVersion, policyVersion, observedAt, owner list, confirmed or uncertain identity links, campaign inventory, memberships and explicit exceptions. Use separate concepts for what the team expected to inspect and what the reader actually returned.

For the pilot, the expected owner set is A and B. An unavailable seller must not disappear because their API returned no rows. For each owner record expected campaigns, inventory completion, membership page completion and observation time. If an entire owner, a campaign or a page is missing, flag that gap. Preserve known-but-unconfirmed members in the review evidence. Never report missing evidence as a confirmed absence. If trusted owner-scoped snapshots are unavailable, stay in fixture mode.

In an authorized real adapter, use each authorized owner's own inventory and reviewable lead records. A team-visible campaign does not imply REST access. Follow the actual pagination contract to its end, deduplicate only identical repeated observations, and reject conflicting rows or a loop. Join on Fuse contactId for a person and the separate membership id for each enrollment. Validate owner plus campaign context. Do not use the campaign membership ID in place of the underlying contact ID.

Assemble snapshots only from the same approved workspace and source organization. The included scope fixture uses one observedAt for simplicity. If inputs were fetched at different times, use the oldest material observation for the age check. The sample maximum age is five minutes. This is a configurable demo assumption, not a Fuse guarantee. Inject a clock so tests can cover the boundary. Reject timestamps from the future, malformed dates and expired snapshots.

### 5.2 Identity resolution

The manually reviewed mapping for this controlled test is the authority. Do not use person names, account name similarity, domain, email matching alone or an LLM score to authorize suppression. No automatic enrichment or writeback.

| Salesforce alias | Fuse contact | Account | Mapping evidence | Expected result |
| --- | --- | --- | --- | --- |
| S1 | C1 | ACME | manual, unique | Eligible for approved prospecting only |
| S2 | C2 | ACME | manual, unique | Eligible for approved prospecting only |
| S3 | C3 | unknown | domain_only | Review without guessing |
| S4 | C4 | OTHER | manual, unique | Preserve unrelated account |

Require exactly one current, reviewed link for the person in both directions. If one Fuse contact maps to two Salesforce contacts, or the same Salesforce contact maps to two Fuse contacts, flag every affected ambiguous relationship for review. Missing, expired, merged or inconsistent links require review. Do not infer that a parent company win covers subsidiaries, a neighboring account or another product line.

### 5.3 Campaign policy and precedence

Run a pure classifier over all observed membership rows. The starter’s phase-specific policy keeps an unapproved prospecting row under review. The earlier simulator may classify it differently. Keep the new stricter semantics explicit and leave the old tests intact.

| Priority | Condition | Result |
| --- | --- | --- |
| 1 | Invalid workspace, duplicate critical ID, broken schema or stale input | Hold the entire malformed preview |
| 2 | Completed or already stopped membership | PRESERVE with reason TERMINAL |
| 3 | Explicit per-membership exception | PRESERVE with reason EXPLICIT_EXCEPTION |
| 4 | Unknown campaign or owner mismatch | REVIEW with reason CAMPAIGN_MISMATCH |
| 5 | Onboarding or expansion, even when accidentally marked approved | PRESERVE with reason PROTECTED_PURPOSE |
| 6 | Mixed, unknown or unapproved acquisition campaign | REVIEW with reason UNAPPROVED_CAMPAIGN |
| 7 | Owner coverage incomplete for an otherwise eligible enrollment | REVIEW with reason OWNER_GAP |
| 8 | Absent, conflicting or uncertain link | REVIEW with the specific identity reason |
| 9 | Confirmed contact at another account | PRESERVE with reason OTHER_ACCOUNT |
| 10 | Active, reviewed prospecting, correct owner, unique confirmed account mapping | Provisional STOP_CANDIDATE |

Protected is a policy choice. It is not evidence that a provider left an enrollment unchanged. Review requires no automatic write. A campaign-level purpose cannot override an explicit exception.

### 5.4 Check the actual cancellation boundary

The Fuse contact-stop operation acts on every lead of the selected contact in the selected campaigns. A visually tidy row-by-row preview can still propose an unsafe action. Group by workspace, owner, campaign and Fuse contact. When one active member in the group must be protected or reviewed, downgrade every other active candidate in that group to REVIEW with PAIR_CONFLICT. Preserve the explicit exemption. Keep unrelated campaigns unaffected. Never allow grouping or batching to remove an exception.

**Mandatory counterexample.** Duplicate M1 under a new membership ID M9 in P1 for C1 and add an explicit exception for M9. M1 and M9 share one potential contact-stop operation. M9 stays protected and M1 moves to review. M2 remains a candidate because it belongs to another campaign. M3 remains a candidate. Expected totals are 2 candidates, 4 preserved, 3 review and 9 observed.

This is a deliberate synthetic stress test. A real workspace might not permit two simultaneous memberships for the same pair. Record whether that state is reachable before describing it as a live issue. The general rule is to compare the proposed effect with the actual API's scope.

## 6. Day 4 afternoon | Produce a preview that can expire

### 6.1 Exact baseline and reason codes

Use the original two-owner fixture. Compare exact membership IDs, not just totals.

| ID | Owner | Campaign | Contact | Decision | Reason |
| --- | --- | --- | --- | --- | --- |
| M1 | A | P1 | C1 | STOP_CANDIDATE | ACCOUNT_AND_POLICY_MATCH |
| M2 | B | P2 | C1 | STOP_CANDIDATE | ACCOUNT_AND_POLICY_MATCH |
| M3 | B | P2 | C2 | STOP_CANDIDATE | ACCOUNT_AND_POLICY_MATCH |
| M4 | A | O1 | C1 | PRESERVE | PROTECTED_PURPOSE |
| M5 | B | E2 | C2 | PRESERVE | PROTECTED_PURPOSE |
| M6 | A | P1 | C4 | PRESERVE | OTHER_ACCOUNT |
| M7 | B | P2 | C3 | REVIEW | UNCONFIRMED_IDENTITY |
| M8 | A | X1 | C1 | REVIEW | UNAPPROVED_CAMPAIGN |

Assert a complete, disjoint partition of observed membership IDs. Output three separate lists, per-owner counts, unresolved coverage, observation times and reason codes. Separate the count of people from the count of memberships. In the baseline, three candidate memberships concern only two unique people. Empty observations never imply perfect coverage.

**New fault case.** Mark B’s snapshot incomplete while keeping the known rows. Only M1 remains a candidate. M2 and M3 go to review. M5 stays protected as a policy decision. M7 still needs review. The incomplete owner must remain visible. Report 1 candidate, 3 protected, 4 review, 8 observed and one coverage gap. If the B rows themselves are missing, show a reduced observed denominator and a separate list of known missing aliases. Never recreate missing rows as if the provider returned them.

### 6.2 Orchestration and race handling

Implement one orchestrator independent of the CLI. Keep provider reads outside the SQLite transaction. Use an injected clock, a configured pilot identity, a read-only reader and the local ledger. The orchestration should behave like the following pseudocode.

```text
validate the configured source, requested signal alias and actor
normalize the signal and independently retrieve current opportunity A
persist or deduplicate the transition and hold superseded intent
if there is no matching pending preview, return the typed reason
retrieve reviewed identity links, policy, owner inventory and memberships
build a provisional preview in memory
read the current opportunity B again before publishing
recheck the ledger, revision, account, won state and source fingerprint
recheck mapping, policy and snapshot freshness against current versions
if any input drifted, suppress the provisional rows and report a hold
atomically publish the versioned review report with writeAllowed false
```

If the deal reopens between reads, the older arrival cannot overwrite newer state. If only SystemModstamp changes, hold the stale draft and require a new read and recomputation. Do not infer a fresh win from the changed timestamp. If versions are unavailable, compare canonical content or label the read unverified. A double read reduces the race window. It cannot eliminate changes after publication.

Calculate the preview fingerprint deterministically over the scoped event, business revision, current record observation, reviewed mapping and policy versions and content, sorted memberships, coverage flags, observation time and exceptions. The supplied SHA-256 digest is for accidental drift detection. It is neither approval nor an authorization mechanism. The same data in a different input order must produce identical output. Changing any meaningful input must invalidate the old preview. Bind extra evidence or new policy flags added by the agent as well.

Avoid a stale positive report. Write a fresh temporary file and atomically replace the intended report, or use versioned artifacts with a single current pointer. A failed run must produce a visible hold or invalidate the earlier current pointer. Do not label historic artifacts current. Group reviewed evidence separately from synthetic runs.

### 6.3 Explicit constraints for future work

This preview is observation-based. Absence of a membership from one snapshot cannot prove it is absent when a later stop executes. Day 5 must decide how to handle enrollments that arrived after the preview and recheck approval, scope and exceptions at execution time. Neither this module nor its generated JSON can authorize a stop. Never hand provisional rows to the earlier runScenario executor or use its simulate mode as live verification.

## 7. Reports and command contract

Keep the parent package intact or integrate its commands additively. All paths in this section are relative to day-3-4/. Extend the existing scripts without breaking npm run demo or npm test. Baseline scripts print JSON. Add report generation and integration assertions as part of this assignment.

| Command | Target behavior after the agent finishes |
| --- | --- |
| npm run day3 | Run the canonical source and replay trace, including a second open of the file ledger. Generate reports/day-3.json and reports/day-3.md. |
| npm run day4 | Create the current, pair-conflict, owner-gap and invalidated examples. Generate reports/day-4.json and reports/day-4.md. |
| npm run replay | Consume validated synthetic records in a reproducible session. Show original, duplicate, conflict, reopen, stale and new-win cases with a scenario label. |
| npm run bridge | Compare the existing project fixture and the normalization layer. Keep this read-only. |
| npm run check | Run all local tests, generate reports and verify invariants. Include compatibility checks when the parent fixture is available. Explicitly report a missing parent. |
| npm run demo | Print the synthetic demo without requiring a service, credential or running database server. |

Use npm --prefix day-3-4 run check from the previous project root. Keep the test command independent of live environment variables. If a separate reviewed-input command is added, use an explicit flag, a fixed ignored directory, bounded JSON size and a strict schema. Never treat arbitrary imported JSON as verified native evidence. Reject invalid explicit input with a nonzero exit code. A valid run with an expected hold can exit zero if the reason is reported and no misleading preview survives.

### Required report fields

- Source label, prior native verdict and evidence alias, implementation status, exact scope and remaining unknowns.
- Event receipt classification, business revision, fresh-read result, pending count and any superseded reference. Keep counts for duplicated, held, stale and conflicted events separate.
- Owner coverage, versioned mapping and policy aliases, fingerprint, membership rows with reason codes, per-owner totals, observed versus missing rows, and the distinct-person denominator.
- Absolute prohibition on automatic execution expressed as writeAllowed false. Count attempted external effects using an independent spy or adapter boundary. A hard-coded zero in sample JSON is not a test.
- Any access limitation, evidence source and next recommended action. A blocked or incomplete run must flag any previous output as superseded.

Only aggregate counts and synthetic aliases may be committed. Ignore databases and their journals, tokens, private evidence, imported CRM records and generated reports. Do not include names, email addresses, API IDs, raw provider errors, credentials or message text in logs. Use the supplied report templates as a starting point.

## 8. Additional acceptance tests for the coding agent

Keep the 32 supplied assertions intact. Add integration tests that exercise the actual modules rather than manually constructing the expected report. Use a disposable working copy for negative controls.

1. Feed validated synthetic Flow rows through both normalizers, the ledger and the preview, then compare the resulting sets to the parent fixture. The original tests must still pass.
2. Confirm an org mismatch or unauthorized pilot alias fails before data from a different tenant can be read. Reject unknown raw fields at the sanitized boundary and redact an injected dummy secret.
3. Start two independent processes with the same event and the same test SQLite file. Assert a single committed event and pending intent. The supplied two-connection test alone is insufficient.
4. Fail inside the transaction after inserting the event but before inserting the intent. Verify there is neither a partial receipt nor a stranded intent. Retry on a clean connection.
5. Deliver the same semantic event under different delivery IDs, then a different account at the same revision. Confirm exactly one original intent, one conflict and no active intent after quarantine.
6. Delay an old reader, record a newer reopen, then release the old read. Assert it cannot publish the old preview. Repeat after a process restart.
7. Read the same deal while it is still won twice. No second rising edge. A proven later open-to-won transition has a distinct revision and may create a fresh preview.
8. Remove one owner entirely from the returned data while retaining the expected owner roster. A zero-row owner response and an incomplete owner response must be distinguishable.
9. Simulate pagination with one missing last page, a repeated page token and a conflicting membership ID. Never report full coverage.
10. Inject one-to-many and many-to-one identity links. Reorder the links and relabel the people. Ambiguity must remain withheld. No domain alone can select a contact.
11. Protect a second lead in the same owner/campaign/contact tuple. Check that the other lead in that tuple is held, while a different campaign with the same person remains eligible.
12. Change the policy and mapping versions independently while the preview is being computed. Drop every stale candidate set. A new digest must be required after recomputation.
13. Check timestamp offset conversion, invalid dates, a future snapshot, exact TTL boundary and expiry during the second source read. Use an injected clock.
14. Prove no stop, resume, send, approve, customer webhook or other external write occurs. Use a throwing spy and a network-denied test harness. Never import the legacy writer into the preview route.
15. Run the normal report, then a broken reviewed input. An older healthy preview must never remain labeled as the current successful result.
16. Exercise UNKNOWN, NARROW, BUILD and STOP with synthetic decision inputs. A fixture cannot turn into genuine workspace evidence. No branch can enable live execution.
17. Check deterministic local output twice in a clean checkout and inspect git status. Verify that the repository contains no generated database, temporary outputs or secrets.

**Negative control.** In a disposable copy disable the pair-conflict downgrade or skip the fresh-read comparison. Confirm that the matching independent test fails for the intended reason. Restore the correct version, rerun and record results. Never weaken the production guard to make a test pass.

## 9. Finish and hand off

Run the parent tests and the new check, bridge and demo scripts. Inspect git diff --check, git status --short and the actual changed paths. Preserve user work. Do not push, open a pull request, deploy, send messages, change CRM state or mutate Fuse on the strength of this assignment alone.

Return the following in plain language.

1. The real Day 2 decision, the source consulted and which follow-on scope was chosen.
2. Supplied versus newly implemented code, relevant paths, runtime and static-check results, exact commands and negative-control outcome.
3. A table separating simulated evidence, any reviewed replay, actual Salesforce sandbox observations and actual Fuse observations. Mark unrun work UNTESTED.
4. The original membership partition, owner-gap result, overlapping-pair result, duplicate count, re-open hold and any discrepancy.
5. What could still go wrong, whether any external side effect occurred, and the smallest next experiment.

Use LOCAL_READY only if the offline checks, trace and report pass. A missing sandbox can coexist with LOCAL_READY and a native decision of UNKNOWN. Use SANDBOX_OBSERVED only for an actual separately authorized test. Use HELD for incomplete or unsafe evidence and DEFERRED if the earlier STOP decision applies.

**Stop before Day 5.** No REST cancellation adapter, automatic approval, full membership index, multi-CRM support, production scheduler, transactional delivery worker or operator dashboard belongs in this assignment.

## 10. Official references and design assumptions

Recheck the linked source if an org, field or API differs. The custom pilot revision, example five-minute TTL, two-flow recipe, SQLite ledger and reason codes are project design choices. The starter supplies no live org, credentials, installed Flow or evidence of customer demand.

| Reference | Use |
| --- | --- |
| [Salesforce record-triggered Flow](https://trailhead.salesforce.com/content/learn/modules/record-triggered-flows/build-a-record-triggered-flow) | Update conditions and before-save versus after-save behavior |
| [Prior record values](https://help.salesforce.com/s/articleView?id=release-notes.rn_forcecom_flow_fbuilder_prior_values_flow.htm&language=en_US&release=230&type=5) | Previous values on updates |
| [Opportunity field reference](https://developer.salesforce.com/docs/platform/field-reference/references/field-reference/salesforce-field-reference-opportunity.html) | Id, AccountId, IsWon and SystemModstamp |
| [Retrieve Salesforce record fields](https://developer.salesforce.com/docs/platform/api-rest/guide/dome-get-field-values.html) | Independent current-state read |
| [Fuse owner campaign inventory](https://docs.fuseai.com/api-reference/campaigns/list-the-token-owners-campaigns-with-headline-analytics) | Owner boundary and incompleteness |
| [Fuse membership progress](https://docs.fuseai.com/api-reference/campaigns/the-campaigns-leads-with-their-per-step-state) | Contact IDs, membership IDs and terminal states |
| [Fuse contact stop semantics](https://docs.fuseai.com/api-reference/campaigns/stop-a-contact-across-campaigns) | Contact and campaign effect scope. Reference only. No writes. |
| [Fuse rate limits](https://docs.fuseai.com/concepts/rate-limits) | Bound any authorized reads and avoid speculative scans |

If the separate starter is unavailable, reproduce the synthetic data from sections 3, 5 and 6. Use A as owner of P1, O1 and X1, B as owner of P2 and E2, and only P1 and P2 as approved prospecting campaigns. Both owners start complete. All eight members start active. Mapping version MAP1, policy version POL1, no exceptions and the demonstration time one minute after the current sample modstamp give the baseline. Report the actual reconstructed test count instead of assuming the supplied baseline ran.
