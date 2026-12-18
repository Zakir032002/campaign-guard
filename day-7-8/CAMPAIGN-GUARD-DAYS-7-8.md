# Campaign Guard for Fuse AI
## Coding-agent assignment | Day 7 and Day 8

**Build this milestone in the existing repository.** Keep the pilot on one Salesforce win, two simulated Fuse owners and synthetic contacts. Day 7 decides which authorized request should get the next available slot. Day 8 gathers independent evidence of which enrollments stopped and which risks remain.

The smallest convincing demonstration has two surprises. One owner has a request refused while the other continues working. Later, every reviewed target looks stopped, yet the second scan discovers an enrollment outside the original review. A useful report shows both facts together.

### Instructions to the coding agent

Read the repository instructions, the earlier briefs and their actual results. Run the previous tests. Inspect the real outbox, worker and transport before editing. Then implement the missing integration and independent tests in sections 2 through 9. Use the supplied offline package as a reference. Passing its tests alone leaves the integration unfinished. Deliver runnable changes, two evidence reports, the exact commands and a Day 8 decision. Stop before Day 9.

## 1. Boundaries and decisions

The new assignment continues past the earlier Day 6 stopping point. Preserve the original evidence, safety checks, test assertions and unrelated user work. Do not overwrite an existing folder of the same name. Inspect and merge deliberately.

| Earlier result | Permitted work for this milestone |
| --- | --- |
| Missing, conflicting or UNKNOWN | Complete the offline lab, including the simulated integration where possible. Keep the native capability question open. |
| BUILD | Implement the local pilot and list remaining validation needed in a separately authorized test workspace. |
| NARROW | Keep the project path read-only. Integrate reporting and evidence collection. Run simulated stop scheduling only in the isolated lab. |
| STOP | Preserve the decision, defer product integration and use the standalone regression cases only. |
| Missing Day 6 work, HELD or a broken safety check | Complete the independent reference and read-only checks. Repair in-scope prerequisites when safe. Keep dependent execution held until corresponding evidence passes. |

- Run offline. Use no real credentials, customer data, API traffic, MCP tools, sends, approvals, resumptions, enrollments or modifications to Salesforce or Fuse. Keep the only state-changing provider local. Do not introduce a live-mode toggle. Never collect tokens or message bodies for these tests.
- Keep the Day 4 preview read-only. Only an unexpired, current and separately reviewed synthetic Day 5 plan can reach the simulated dispatch path. A permit decides timing. It confers no ownership or authorization.
- No public push, deployment, PR, outreach or new vendor infrastructure belongs here. Keep the current stack. The reference uses Node 24.12 or later on 24.x, erasable TypeScript, built-in SQLite and node:test. If the existing project uses PostgreSQL, implement the same transaction semantics in its established store. No database migration is needed solely to run the reference.
- Defer the operator interface, 42-versus-43 comparison, full campaign index, recording and application materials to the next milestone. The two-owner example is the required scope here.

## 2. Establish the baseline and plan the changes

Place `day-7-8/` alongside `day-5-6/`. Run these commands from the project root. Report any missing folder or script accurately. With the new package alone, run its standalone checks and leave parent compatibility open.

```sh
git status --short
node --version
npm test
npm --prefix day-3-4 test
npm --prefix day-3-4 run bridge
npm --prefix day-5-6 test
npm --prefix day-5-6 run bridge
npm --prefix day-7-8 run check
npm --prefix day-7-8 run bridge
npm --prefix day-7-8 run day7
npm --prefix day-7-8 run day8
```

The unmodified reference sets contain 29, 32, 44 and 65 runtime checks respectively. The three bridge commands are separate. The last bridge compares the original Day 6 plan and lab effects against a scheduling projection and new synthetic evidence. It does not reroute the old worker. Report actual results from the checkout, including any skipped tests and existing failures.

Inspect the current event ledger, review binding, outbox claims, attempt counter, lease fencing, permission holds, clock injection and recovery paths. In the supplied Day 6 starter, `workOne` can preflight, attempt a stop and immediately inspect the result. **A single permit around that function would undercount requests.** Extract explicit provider operations and give every operation its own admission and receipt. Keep recovery compatible with records already in CHECK.

| Included reference | Work to implement in the project |
| --- | --- |
| `src/budget.ts` | Choose the authenticated principal, classify paths centrally, persist reservations alongside the worker, apply actual normalized response headers and test crash boundaries. |
| `src/scheduler.ts` | Map reviewed jobs and fresh queue hints to tasks, implement durable due times, tie priority to the actual claim, recheck authority and preserve read-only recovery. |
| `src/evidence.ts` | Adapt the parent simulator into paginated evidence sources. Store scan progress, time bounds, unresolved reasons and previous positive observations. |
| `lab/scenario.ts` | Use as an independent example. Build a second fixture from the real parent plan and trigger it through the real local entry point. |
| `checks/bridge.mjs` | Validate starter compatibility, then add an end-to-end test whose actual worker uses the new scheduler. Keep privileged lab state confined to test assertions. |
| `examples/offline-demo.json` | Compare a deterministic example. Generate independent project evidence from fresh runs. Never read the expected file to construct the application result. |
| `templates/` | Fill both reports with measurements, limitations, gate decisions and links to the relevant tests. |

Suggested new modules, if no equivalents exist, are `src/worker-adapter.ts`, `src/request-gate.ts`, `src/scan-store.ts` and `checks/integrated.test.mjs`. Keep the reference usable independently. Extend the real application path once. Avoid running two dispatchers against the same operation.

### Time budget

| Block | Estimate | Required checkpoint |
| --- | --- | --- |
| Day 7, first hour | 1 h | Baseline and a table mapping each provider call to principal, surface and authorization |
| Day 7, morning | 2 h | Durable minute and daily counters, header handling, concurrency and restart tests |
| Day 7, afternoon | 3 h | Real claim ordering, preflight and write permits, cooldowns and recovery |
| Day 7, close | 1 h | Last-slot comparison, 429 trace and report |
| Day 8, morning | 2 h | Paginated evidence adapter, owner inventory and scan checkpoints |
| Day 8, afternoon | 3 h | Two sweeps, joins, contradictory evidence, discoveries and preserved controls |
| Day 8, close | 2 h | End-to-end faults, negative controls, clean checkout and decision |

If the schedule slips, cut optional timeline enrichment and extra performance experiments first. Keep owner isolation, safe recovery, the second scan and honest unresolved counts.

## 3. Day 7 morning | Account for every request

### Identify the right budget

Use a canonical authenticated Fuse user identifier and an API surface. Multiple keys belonging to the same principal share the standard pool. Different owners progress independently. A Salesforce user, workspace alias, campaign ID or key string is insufficient to define a pool. Keep workspace, organization, run and review identifiers on work and evidence for authorization. Two tenant records for the same upstream principal must not multiply capacity.

| Surface | Default minute and day ceilings | Examples to classify before admission |
| --- | --- | --- |
| Campaign REST | 30 and 1,000 | Owner inventory, campaign details, leads, scheduled sends, contact stops, campaign templates and knowledge hubs |
| Contacts REST | 120 and 10,000 | Optional activity timeline and contact reads |
| Account and reference REST | 120 and 10,000 | Identity and account reference reads |

These are the documented standard pools. Reject an unknown route or unresolved identity. Keep explicit usage-plan overrides separate and require trusted configuration. Do not use MCP, another owner's key or another surface to bypass a refusal.

Account for each preflight request, stop, inventory page, leads page, queue status page, retry, validation and follow-up read. A page is a request even when empty. Local comparisons, sorting and cache lookups use no external budget. Allocate a new attempt ID for every distinct outgoing request, bound to the run, job, operation, page, round and attempt number. Persist a uniqueness constraint. A repeated attempt ID must never trigger a second call.

### Make admission atomic

Use one authoritative clock in UTC milliseconds. Each window begins when its first request counts after the previous window expires. Use 60,000 and 86,400,000 milliseconds. Do not reset at midnight. A denied local attempt cannot start a new window. In a local simulation, the reservation is the conservative proxy for the first request.

1. Start a short transaction. Lock the campaign budget row for this principal, or serialize writers through the existing SQLite store. Obtain a fresh clock value after contention. Reject clock rollback or stale leases.
2. Re-read the claim, job version, review status, authorization state, worker fence, eligible time and cooldown. If no longer eligible, release or hold without dispatch. A previously uncertain write remains evidence-only.
3. Expire each window independently. Calculate local capacity and any stricter unexpired provider cap. A routine background request must leave two slots in each window. Urgent stops and necessary recovery reads may use the reserve. This two-slot value is a local experiment.
4. If blocked, record the reason and the latest applicable release time. Park work without occupying a lease or sleeping in a transaction. Check other eligible owners. A daily limit can dominate a minute reset.
5. If allowed, create the unique permit, charge both counters and commit the claim transition. For a simulated stop, preserve the Day 6 durable uncertainty marker before I/O. Prefer a single transaction for permit and marker. With separate stores, reserve first, use the existing fenced marker next, and tolerate a wasted permit. A failed marker always prevents dispatch.
6. Issue one local request outside the lock. Persist its receipt once. A process that dies after a permit may waste capacity. A process that dies after the uncertainty marker must recover through reads. A permit record alone is insufficient proof that a request was sent.

An unused reservation or unknown response is charged conservatively in the reference. Fuse documents that a quota refusal costs nothing. Track observed refusals separately from local headroom. Do not blindly decrement a counter after an old reply. Exact refunds are optional and require matching permit, generation, unique receipt and positive evidence of refusal. Maintain a bounded retention strategy that outlives replay risk.

### Interpret the response correctly

Normalize case-insensitive response header names at the adapter. Parse whole decimal seconds. `RateLimit-Reset` is a relative delay. `RateLimit-Limit` identifies the binding window, which has fewer remaining calls or, on a tie, resets later. A move from 30 to 1,000 can reflect a different binding window. Keep both local counters.

- Apply only a matching limit, remaining and reset tuple. Reduce the matching window's effective available slots and keep the other window unchanged. Late headers must not increase capacity or shorten a known restriction. Avoid over-issuing against an outstanding reply by serializing the pilot's requests per owner and surface, or deducting unresolved reservations conservatively.
- Apply `Retry-After` on a confirmed 429. Hold that user and surface until all active constraints permit progress. With missing or malformed delay, use a five-second local fallback, log the reason and cap attempts. Do not shorten an explicit longer delay. Unknown limits warrant investigation. The sample briefly delays malformed tuples. The integrated worker must keep an unrecognized plan held until configuration is clarified.
- Keep the Day 6 two-attempt ceiling for a refused stop. A locally denied claim is not a provider attempt. Revalidate the review and membership scope before a permitted retry. Expired review, reopened deal or revoked access blocks unsent actions. A timeout, ambiguous 5xx or lost receipt goes to CHECK. Never turn an ambiguous write into an automatic retry.
- A 401 or 403 isolates the affected authorization. Require explicit local restoration and revalidation. A 404 remains unresolved. Distinguish an inaccessible campaign batch from a missing contact. An empty 204 starts evidence collection. No status code verifies an individual enrollment.
- Feed the same deadline to the old owner pause and the new request gate where both exist. Store a maximum absolute timestamp. Adding the two delays would make an identical refusal pause work twice.

## 4. Day 7 afternoon | Spend the next slot well

### Build tasks without changing scope

Use the immutable Day 5 job with its owner, contact and reviewed campaign pairs. Preserve the member IDs, ordering within each batch, binding, version and review expiry. Use one contact and 1–50 unique authorized campaigns per simulated stop. Never split or widen a batch merely to improve a timing result. Hold any pair whose current active siblings differ from the approved set.

Map a valid READY or explicitly refused RETRY job to its next required preflight or simulated STOP request. Map CHECK only to a read. A terminal HELD, revoked or stale job cannot be released by queue age. Do not treat a Day 6 legacy VERIFIED row as new Day 8 evidence. Preserve it in history and compute the new readback independently.

For each pair, gather positive scheduling hints from existing recent reads. Join on authorized run, owner, campaign and contact. The reference treats observations older than 30 seconds, observations from the future and mismatched rows as unusable. Preserve the earliest credible scheduled time, including overdue times. An optional contact activity read uses its own pool and cannot establish complete campaign coverage. Do not delay a safe stop for a full pre-scan.

Use a deterministic priority with a separate real deadline and sort value.

| Eligible work | Reference sort value |
| --- | --- |
| STOP or its immediate prerequisite | Earliest trusted scheduled timestamp across its pairs |
| Unknown, partial or approval-only timing | Earlier of a known due time and enqueue time plus 15 seconds. Leave the real due time null if unknown. |
| Recovery CHECK | Original enqueue time plus 20 seconds. Never change the operation into a stop. |
| Routine background refresh | After actionable stops and recovery work, subject to reserved capacity |

Break ties by original enqueue time, then stable attempt ID. Keep the original age across deferrals. Age improves priority without guaranteeing service during sustained overload. Report oldest waiting age and deadline misses. In the integrated pilot, prevent a long scan from monopolizing the queue by re-evaluating ready work after every page. Keep the permit and worker claim bound to the same chosen task. A separate first-in-first-out claim after sorting silently defeats the scheduler.

### Two deterministic experiments

**Last slot.** Preload 29 campaign requests for owner A at T minus 40 seconds. At T there is one slot left and the next minute starts at T plus 20 seconds. Queue a job due at plus 50 seconds first, then one due at plus 5 seconds. Run separate fresh ledgers for FIFO and earliest-deadline scheduling. Both get the same slots.

| Policy | T | T plus 20 seconds | Admissions at or after the due time |
| --- | --- | --- | --- |
| FIFO | Later job | Urgent job | 1 of 2 |
| Deadline order | Urgent job | Later job | 0 of 2 |

Use this comparison only for permission to begin a request. It measures no network latency, provider effect, delivery or email prevented. Repeat through the integrated worker with preflight costs included and report the actual result even if the improvement disappears.

**Owner isolation.** Start a separate ledger. At T, A receives a simulated 429 with a six-second retry delay and a five-second deadline. At T plus 1 ms, B gets a slot. At plus 5,999 ms, A is still blocked. At plus 6,000 ms, A can receive its second permit if all checks hold. Report A's missed deadline. Repeat with a review expiring during the wait and confirm zero second writes. Inject a 429 on a leads page and check that the same owner's stop also waits.

### Day 7 exit

Record per-principal and per-surface requests, local permits, blocked attempts and causes, remaining headroom, resumed time, missed known deadlines, unknown deadlines, oldest waiting job and unresolved actions. Compare the actual transport spy to the reservation log. Every request must link to exactly one permit. Explain unused permits. Include restart evidence and the two-process race for the last slot.

## 5. Day 8 morning | Read the outcome independently

### Define the evidence boundary

Freeze the review, event revision, expected owners, membership aliases, intended pairs, protected rows and manual rows before attempting an operation. A late scan never rewrites those definitions. Use the authoritative win time supplied by the fixture. Record event receipt separately. The sample win is at 09:00 UTC on 18 December 2026, with a simulated dispatch fence at 09:01 UTC. Real integration must record the event time source and any uncertainty.

For each attempted pair store a lower time boundary for usable observations. On an acknowledged action, collect new reads after the response. On a lost receipt, retain uncertainty, the last known dispatch time, the possibility of a still-running request and the recovery epoch. An earlier cached page cannot confirm recovery. Use a conservative observation horizon and hold if an in-flight outcome remains unknown.

The reconciler receives a frozen scope and sanitized observations. Keep the stop response, Day 6 inspect shortcut, private database rows, expected result files and hidden fixture truth outside its inputs. A simulator may implement the same read interface a real transport would implement. Its test oracle is used only to compare measured outcomes afterward.

### Collect two sweeps

1. Enumerate each authorized owner's campaigns afresh, including all pages. Compare inventory against the earlier scope. Query known campaigns if a partial inventory allows safe reads. Retain the inventory gap. Stop further requests to any principal whose access is denied.
2. For each distinct owner and campaign, collect leads, scheduled items, approval-required items and sent history. Share the resulting pages among matching enrollments. Repeating every call per contact wastes capacity. Fully scan the small pilot, including preserved and manual controls.
3. Meter every page through the Day 7 gate. Prioritize affected campaigns and recovery before broad discovery under pressure. Coalesce identical read tasks only within the same workspace, owner, campaign, bucket, page, run and observation round. Never reuse the first sweep to satisfy the second.
4. Persist each valid page and next-page checkpoint atomically. On timeout or deferral, mark the group incomplete. Resume only against compatible metadata. On mismatched totals, overlapping IDs, page drift or a stale scan horizon, retain observations and restart with a fresh scan identifier within a bounded budget. A failed page cannot be turned into an empty array.
5. Collect a second, later sweep from fresh inventory, including newly visible campaigns and their leads. The deterministic reference uses five and ten seconds after the fence. These are synthetic clock advances, with no sleep or provider consistency guarantee. Preserve positive risks across observations. Never let a clean second read overwrite evidence of an earlier late event.
6. Record start and finish times, read failures, inaccessible owners, unexamined surfaces and observation cutoff. Two stable paginated reads can still miss concurrent activity. Avoid promises about permanent suppression or the whole account beyond the observed scope.

### Translate the wire data once

| Source | Use | Reject or hold |
| --- | --- | --- |
| Owner inventory | Authenticated owner, campaign identity and normalized campaign state | Missing owner, ownership changes, incomplete pagination or a campaign-wide terminal state that obscures selective cancellation |
| Campaign leads | Membership `id`, underlying `contactId` and lead status | Missing ID, wrong contact, removed enrollment, unsupported status, completed or still active |
| Scheduled sends and pending approvals | Campaign ID, send ID, contact's `id` and status, plus scheduled time for prioritization | Wrong bucket, missing identity, pending matching row or incomplete response |
| Sent history | Send ID, campaign, contact and `sentAt` | Unknown timestamp, impossible future timestamp, contradictory identity or incomplete read |
| Pagination | Validate the requested `pageNum` and `limit` against returned page, page size, total and total pages | Missing page, inconsistent metadata, unexpected row count, repeated ID or exceeded cap |

Membership ID and contact ID mean different things. Join an enrollment using workspace, run, owner, campaign, contact and membership. Join queue rows using workspace, run, owner, campaign and contact. A pending item can apply to several reviewed siblings. Hold all affected siblings. Do not propagate it to another campaign just because the contact matches. Count a single sent item once across siblings and sweeps.

The sample reader uses aliases, normalized status values and UTC milliseconds. Its single empty-page representation, exact virtual read times, two-row page size, 100-page guard and fixed owners are lab conventions. Raw responses require an adapter. Validate ISO timestamps and page fields. For the integrated worker, store actual request and observation bounds rather than requiring pages fetched over time to share an instant. Strip names, addresses, message text, subjects, tokens, raw errors and provider payloads before persistence. Allowlist structured reasons.

### Account for scan cost

In the untouched example, A has three campaigns and B has two. With a page size of two, A's inventory takes two requests, B's takes one. Five campaigns each require a leads bucket and three queue buckets. P2 needs an additional leads page. That makes 24 requests per sweep and 48 across two. A takes 28 and B takes 20. The second-pass M9 discovery adds a page in P1, producing 49 total.

These counts use fresh, independent ledgers for the standalone scenarios. In the real local integration, preflight, stops and reads compete for the same principal's budget. A second scan may need to wait. Report the wait or gap. Never clear the ledger between phases of a single integrated run to reproduce the reference totals.

## 6. Day 8 afternoon | Decide each result

Build one row for each original membership. Store its owner, group, observed status, evidence timestamps and typed reasons. Maintain distinct fields for observed stop state, historical risk, review coverage and manual work.

| Condition | Required output |
| --- | --- |
| Both sweeps show the exact stopped lead under an active campaign, complete required pages and no matching scheduled or pending item | Verified for this reviewed membership through the stated observation time |
| Only 204, missing lead, completed lead, changed identity, failed page, non-active campaign or contradicting current evidence | Unresolved, with one or more reasons. Do not retry a write to make the report look cleaner. |
| A post-win sent row exists for a reviewed pair | Retain one late record by owner, campaign and send ID. A subsequently stopped lead may still verify. |
| Timestamp equals the win time or is missing | Put the item in timing uncertainty and flag it for attention. Do not infer strict ordering. |
| A pre-win row exists | Keep it out of the late count. A sent status can represent a manually completed action. Never claim recipient delivery from this data. |
| Protected or manual lead changed or disappeared | Report changed or unobserved separately. An untouched manual item remains open for review. |
| New membership or campaign | Add it to unreviewed discoveries, preserve the original denominator and hold the overall coverage claim. A new sibling on an approved pair also invalidates that pair's verification. |
| Zero reviewed targets | Report NO_TARGETS. Do not display a percentage. |

A visible late row is a lower bound on observed risk. The reference counts historical events only for original target pairs. In the integration, classify discoveries separately and report newly observed post-win activity on potentially eligible pairs for review. Do not attribute a shared send to a unique membership without evidence. Keep unsupported or conflicting events open. Never say the system caused a particular stop simply because a stopped status was observed.

### Required acceptance fixture

| Alias | Owner and scope | Expected handling |
| --- | --- | --- |
| M1 | A, P1, C1 | Reviewed stop |
| M2 and M3 | B, P2, C1 and C2 | Reviewed stops |
| M4 and M5 | A onboarding and B expansion | Preserve active state |
| M6 | A, P1, unrelated C4 | Preserve active state |
| M7 and M8 | B uncertain link and A mixed campaign | Keep active and visible for review |
| M9 | A, P1, C2 first appears on sweep two | New unreviewed row. No automatic write. |

Run each fault from a fresh, deterministic initial state. The primary discovery scenario places a post-win sent record on A/P1/C1 in sweep one, omits that record from sweep two and adds M9. The expected report reads **3 of 3 reviewed stops verified, 1 unreviewed enrollment, 1 late sent record, 3 protected unchanged and 2 manual cases open. Coverage held.** Do not change this to four authorized targets or claim every eligible enrollment stopped. M9's first observation establishes discovery time. It does not establish enrollment time.

With an approval for A/P1/C1, only M1 is unresolved. With owner B unavailable, M1 verifies and M2 and M3 remain unresolved. With an added sibling on A/P1/C1, M1 loses verification. With a clean baseline, all three targets verify and both manual cases remain. Do not collapse the entire report to one green indicator.

## 7. Connect the two days

Drive the application from the actual prior synthetic Salesforce event and reviewed preview. Reuse the existing ingestion, review, plan and outbox. Route every local provider operation through a single audited admission boundary. Replacing a job's state with a printed demonstration is insufficient.

```text
ingest and review the synthetic event once
while eligible work exists within the configured horizon
    load tasks and choose the next eligible request
    recheck principal, lease, review and current deal where applicable
    establish one permit and the required durable transition
    perform one operation in the local transport
    persist the response, restrictions and next eligible work
    on ambiguity or acknowledgement, schedule read-only evidence
    on capacity loss, defer this task and consider another owner
persist partial results if there is no eligible work
resume with fresh observations after an appropriate wait
reconcile the original scope with two independently collected sweeps
```

Use deterministic virtual time for tests. When no work can run, advance to the next known due time or stop with a visible hold. Enforce maximum work and time bounds. Never spin on an empty owner or a terminal duplicate permit. Use a fresh attempt ID only for a legitimate new read or explicitly authorized retry. Reject stale worker commits. A previously dispatched request can outlive a lease. Preserve that uncertainty when gathering evidence.

For a complete run, write sanitized JSON and concise Markdown under the project's existing local evidence convention. Use separate records for run metadata, review digest, job and request attempt, quota history, owner access, observation rounds, member outcomes, distinct late records, new enrollments, incomplete groups and action items. Include a simulation label, clock units, scope, start and cutoff. Keep temporary SQLite files and raw traces out of version control. Relate each report claim to a repeatable command or test.

## 8. Add independent tests and try to break the integration

Keep the supplied checks. Add project tests against the real worker and a transport spy. Avoid implementing both the expected answer and the application with the same helper. At minimum cover these cases.

1. Replay the original win twice. Confirm one plan and one set of work. No duplicate outbound attempts after replay.
2. Race two independent workers for one slot and one job. Verify one grant, at most one dispatch and no stale commit. Restart both with the same budget and outbox.
3. Crash after reservation before the uncertainty marker, after the marker before the request and after provider effect before the receipt. Count calls, wasted permits and recovery reads. Recover the ambiguous cases without issuing another write.
4. Check minute and day boundaries, both exhausted, a midnight crossing, two keys for the same owner, an independently available owner and different surfaces. Inject stale and reordered headers and changed binding windows.
5. Force a refusal between a sibling claim and dispatch. No new request starts during the cooldown. Preserve an older, longer delay. Confirm an already in-flight request is recorded separately.
6. Repeat the refusal after the retry. Enforce the earlier attempt cap. Then simulate an expired authorization or deal reopening while work waits. Verify that reads may recover prior attempts but unsent writes stay fenced.
7. Include one page per queue bucket, a second leads page and a page retry. Reconcile actual transport counts with permits by owner, surface and operation. A missing permit must fail the test.
8. Feed an active, missing, completed, mismatched or inaccessible enrollment after a 204. Each remains unresolved. Reuse an earlier read from the wrong run or owner and require rejection.
9. Put a pending approval only on the final page and then remove it in sweep two. Verify the earlier contradiction remains visible. Add a second reviewed sibling and prove the pending item applies to both. Preserve the unaffected campaign.
10. Move a row between pages, repeat a page, change totals or interrupt a sweep after page one. Restart with durable checkpoints. Keep the gap and avoid a false negative for historical risk.
11. Distinguish pre-win, equality, post-win, null and inconsistent timestamps. Count a repeated late event once even when both sweeps see it. Treat a manually completed action as a record, without asserting delivery.
12. Introduce M9 in the second pass, then repeat with an unexpected sibling on an approved pair. Discover a new campaign in fresh inventory. No new action may be issued without fresh review.
13. Change a protected membership and lose access to a manual row. Prevent an unchanged count for either. Report per-owner missing evidence and the original denominator.
14. Exhaust quota halfway through reconciliation. Allow the other owner to finish. Resume read-only from disk without double counting or modifying the original stop plan.
15. Deny external networking, use dummy sensitive fields and fail if application code queries a privileged lab oracle. Search logs, evidence and snapshots for the dummy values. Verify zero credentials and zero external calls.

### Negative controls

In disposable copies, disable daily enforcement, then independently ignore the approval bucket. Confirm a specific assertion fails for the intended reason in each copy. A parser failure or missing import is insufficient. Run the healthy suite again in a clean directory. For the integrated worker, add one more deliberate failure by bypassing admission for a single page. The transport spy must detect it. Do not weaken assertions, alter user data or change the expected snapshot as a workaround.

## 9. Review, report and stop

Run all baseline commands again, the integrated scenarios, any existing type checker and linter, `git diff --check` and `git status --short`. Verify the clean extraction procedure. The supplied Node commands execute TypeScript through native stripping. Report static type checking separately. List unrun checks and why.

Return these items to the repository owner.

- Files changed and the actual entry point that uses the new scheduler. Separate existing starter behavior from newly integrated code.
- Previous gate, Day 7 result and Day 8 result. Record actual counts for runtime checks, compatibility checks and new integration cases. Include negative-control failures and the clean rerun.
- A time-ordered trace showing the refusal, B's next request, A's first allowed retry and any missed deadline. Include reads and unused permits.
- A result table for the healthy case, lost access, pending approval, lost receipt, new enrollment, quota exhaustion and preserved-control drift. Keep every unresolved reason.
- One practical limitation and the strongest remaining race. In particular, a new enrollment or outgoing action can occur between the final read and the next change. A pair of scans cannot eliminate that interval.
- A Day 9 handoff containing the report schema, evidence cutoff and truthful display labels. Stop before implementing the interface.

Use **LOCAL_READY** only when the integrated offline worker and the required tests pass. A correctly detected adverse scenario can still have coverage HELD. Use **HELD** for a broken safety invariant or incomplete required integration, and **DEFERRED** for a product path excluded by the earlier decision. Report native capability, customer demand and live validation independently. A successful fixture establishes none of them.

## 10. Official contracts and project choices

Use the [Fuse API index](https://docs.fuseai.com/api-reference) if a page moves. Check the relevant contract before changing field names or response semantics.

| Official source | What to check |
| --- | --- |
| [Rate limits](https://docs.fuseai.com/concepts/rate-limits) | Principal and surface, two windows, binding headers, cooldowns and default ceilings |
| [Owner campaign inventory](https://docs.fuseai.com/api-reference/campaigns/list-the-token-owners-campaigns-with-headline-analytics) | Boundaries of what an owner can enumerate |
| [Contact stop](https://docs.fuseai.com/api-reference/campaigns/stop-a-contact-across-campaigns) | One contact, accessible campaign IDs, batch semantics, empty response and error cases |
| [Campaign leads](https://docs.fuseai.com/api-reference/campaigns/the-campaigns-leads-with-their-per-step-state) | Membership identity, contact identity, missing entries and campaign-wide effects |
| [Campaign queue by status](https://docs.fuseai.com/api-reference/scheduled-sends/the-campaigns-send-queue-by-status) | Filtered buckets, paging, send identity, timestamps and the meaning of sent |
| [Contact activity timeline](https://docs.fuseai.com/api-reference/contacts/a-contacts-activity-timeline) | Optional positive scheduling hints and distinct cursor pagination |

The local reserves, fallback, two-read rule, age priorities, aliases, observation horizons, simulated fault responses and conservative holds are project choices. If only this brief is provided, construct the reference behavior from sections 3 through 8, preserve the parent architecture and record actual results. Do not invent the starter test counts for a different implementation.
