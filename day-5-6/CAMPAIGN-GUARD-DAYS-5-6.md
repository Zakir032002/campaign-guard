# Campaign Guard for Fuse AI
## Coding-agent assignment | Day 5 and Day 6

**Implement both days in the existing repository.** Turn the prior read-only preview into an explicitly reviewed set of simulated cancellation operations. Persist the operations before dispatch. Recover when the worker dies after the provider commits but before the receipt is saved. Show exactly which memberships are verified, still exposed, deliberately excluded or newly discovered.

The question for the demonstration is simple. **If the job runner disappears immediately after a stop, can a replacement distinguish a confirmed stop from an uncertain one without sending another request blindly?**

### Start here

Read the applicable repository instructions and the Day 1 through Day 4 briefs and actual results. Inspect working files before editing. Run the baseline, then implement the missing work in sections 2, 5, 8 and 10. The supplied tests demonstrate an isolated reference. Passing them alone does not complete the integration. Deliver working code, tests, reproducible evidence and a Day 6 decision. Stop before the Day 7 scheduler.

## 1. Scope and gates

The user has requested a new local project milestone. The earlier stop at Day 4 marked the end of that assignment. Preserve the earlier protections and prior work. Keep the parent files, test assertions and evidence intact.

| Earlier finding | How to proceed |
| --- | --- |
| UNKNOWN, missing or conflicting | Run the full offline exercise. Keep native behavior UNKNOWN. Document unresolved access or evidence. |
| BUILD | Exercise the proposed selective stop path in the local provider. Record what would still need validation in an authorized test workspace. |
| NARROW | Keep the actual product path read-only. Use the standalone lab for regression and investigation only. Do not connect an execution path to the product. |
| STOP | Preserve the verdict. Run the standalone checks if useful, document that feature integration is deferred and avoid building a competing live feature. |

The actual Day 4 status matters separately. A stale, missing, superseded, mismatched or held preview cannot release any operation. A fresh fixture may still demonstrate the behavior in an isolated test. Do not replace a missing real result with a synthetic success.

### Hard boundaries

- Only the local simulator may change membership state. Do not call a real stop endpoint, MCP action, campaign-wide stop, resume, send, approval, deletion or enrollment method. Do not modify real CRM records, credentials, visibility, rules or exclusions.
- GitHub access, a job ID, a preview hash and a test decision are insufficient authority for provider writes. Keep the prior preview's writeAllowed value false. Build a separate simulated execution decision. Never change that field to true as a shortcut.
- Use no API keys, external delivery, production records or real recipient data. Default CLI, tests and CI run offline. Do not introduce an environment switch that can enable external writes.
- No deployment, push, pull request or outreach unless separately authorized. Preserve unrelated work. No live writer is part of this assignment.
- Avoid broad changes. Keep the selected approach in the existing stack, with Node.js 24.12+ on the 24.x line, ES modules, erasable TypeScript and node:test for the supplied kit. SQLite is a local test mechanism. A PostgreSQL deployment or distributed queue migration is outside the core sprint.

### Finish line

Day 5 is complete when the existing preview leads to a deterministic, owner-specific plan through a separate review, all drift cases fail safely, and the synthetic effects match the approved scope. Day 6 is complete when intent and jobs commit atomically, a real worker exit is recoverable from disk, ambiguous outcomes use independent readback and the report retains every unresolved risk. No evidence here establishes demand, a native product gap or production readiness.

## 2. Baseline and implementation map

Extract the day-5-6 directory beside day-3-4 in the existing Campaign Guard repository. The earlier repository may already contain changes. Inspect them first. Run from the parent directory when those scripts exist.

```sh
git status --short
node --version
npm test
npm --prefix day-3-4 test
npm --prefix day-3-4 run bridge
npm --prefix day-5-6 test
npm --prefix day-5-6 run bridge
npm --prefix day-5-6 run demo
```

The unmodified prior starters include 29 and 32 runtime checks. The new package has 44 checks and a separate compatibility command. Report actual numbers. Run any additional existing checks before edits and distinguish pre-existing failures. The parent bridge imports the earlier sample and preview functions without a provider. A changed parent contract requires a deliberate adapter, not test deletion. If only the new folder is available, run its standalone tests, report the bridge as untested and keep the real integration status open.

### What is included and what remains

| Supplied file | Reference behavior | Coding agent's integration work |
| --- | --- | --- |
| compat/day4/ | Frozen model, preview and ledger from the earlier starter | Use the actual parent reader, current ledger and policy for the project path. Keep the frozen copy isolated for offline comparisons. |
| src/plan.ts | Deterministic review binding, grouping and pure REST serializer | Implement a separate reviewed decision source and compare real parent outputs. Reject tampered rows, wrong actor and changed scope. |
| src/outbox.ts and src/sql.ts | SQLite event uniqueness, atomic jobs, audit records, claims and conditional updates | Integrate persistent session selection, explicit operator controls and a fresh clock at every boundary. |
| src/worker.ts | Local dispatch, responses and read-only recovery | Add a small provider interface, readback evidence, structured error parsing, concurrency cases and typed reasons. Keep the only write implementation local. |
| lab/fake-fuse.ts | Separate provider database, access controls and simulated effects | Add an injected request-level mock transport, evidence gaps and boundary faults without contacting Fuse. |
| lab/runtime.ts and lab/crash.ts | Disposable workspaces, process exits and deterministic recovery | Use independent process restarts, avoid reseeding a live test, and test delayed results and concurrent attempts. |
| src/report.ts and src/demo.ts | Synthetic traces with privileged audit separated | Produce human-readable and machine-readable reports. Remove every dependence on private lab truth from the application decision path. |
| checks/ | Planning, authorization, durability and compatibility tests | Add the independent integration tests in section 10. Preserve all baseline assertions. |

Choose equivalent names where the parent project already has appropriate modules. Useful additions are src/parent.ts, src/review.ts, src/transport.ts, src/session.ts, src/evidence.ts and checks/integration.test.mjs. Keep the parent dependency one-way. The simulator must never become a fallback when a real connection fails.

### Time budget

| Work block | Estimate | Deliverable |
| --- | --- | --- |
| Day 5, first hour | 1 hour | Run earlier tests, inspect evidence, map current interfaces |
| Day 5, morning | 2 hours | Review binding, owner checks, pair veto and batching |
| Day 5, afternoon | 3 hours | Fake request boundary, response mapping and regression cases |
| Day 5, final hour | 1 hour | Before/after evidence, discrepancies and target totals |
| Day 6, morning | 2 hours | Integrate the outbox, claims, fencing and invalidation |
| Day 6, afternoon | 3 hours | Child exits, delayed responses, recovery and concurrent workers |
| Day 6, final block | 2 hours | Negative controls, clean-run verification, reports and milestone verdict |

If time is constrained, prioritize preventing wrong stops and false confirmations. Cut visual polish, generic framework work and cloud infrastructure. Document any incomplete check. Do not claim 100% delivery because a demo succeeds once.

## 3. Day 5 morning | Translate a read-only preview into reviewed operations

### 3.1 Start from the same account

The synthetic win is in workspace lab and org ORG1, opportunity OP1, account ACME, revision 7. The transition is false to true. Two owners, A and B, have active enrollments. C1 and C2 are confirmed. C3 is ambiguous. C4 belongs to another account.

| Membership | Owner | Campaign | Contact | Reviewed result |
| --- | --- | --- | --- | --- |
| M1 | A | P1 | C1 | Eligible for a synthetic stop |
| M2 | B | P2 | C1 | Eligible for a synthetic stop |
| M3 | B | P2 | C2 | Eligible for a synthetic stop |
| M4 | A | O1 | C1 | Preserve onboarding |
| M5 | B | E2 | C2 | Preserve expansion |
| M6 | A | P1 | C4 | Preserve unrelated account |
| M7 | B | P2 | C3 | Manual review, no action |
| M8 | A | X1 | C1 | Manual review, mixed campaign |

Only P1 and P2 are reviewed prospecting campaigns. M3 represents a pending step that can be awaiting approval. The reference fake normalizes remaining scheduled and pending-approval work to one pending flag. The integration should test the two queue statuses separately.

### 3.2 Separate preview, decision and effect

Implement distinct stages. No API capability should be reachable from preview generation alone.

1. Retrieve the latest pending Day 4 intent for the pilot key. Read the current Salesforce-shaped state from the configured source. Read owner inventory, active pair memberships, identity mappings, explicit exceptions and policy independently. In fixture mode use the local readers.
2. Recompute the preview from the actual current inputs. Compare the workspace, source org, opportunity, account, revision, won state, modification stamp, policy, mappings, expected owner coverage, exceptions, current active membership sets and review digest. Reject incomplete initial inventory. A later owner outage is handled separately.
3. Require an independently supplied lab decision that binds the event, scope fingerprint, exact member set, requested action, reviewer alias and expiry. No approval inferred from reading a preview. The starter helper reviewForLab generates a synthetic decision solely for fixtures. In the integrated path require a separate test action. Reject empty, repeated, unknown, protected, extra or missing members. This pilot accepts the complete eligible set only.
4. Use a deterministic event key and a separate plan binding. Persist the first accepted review and expiry. A delivery retry retrieves that binding. Regenerating a new expiry on each run must not mint a new operation. A materially different proposal for the same event is a conflict. Quarantine pending work and require fresh review rather than silently replacing it.
5. The reference decision lasts two simulated minutes and the earlier preview has a five-minute input age cap. Both are lab assumptions. Check the earlier cutoff, fresh source state and revocation before each dispatch. Do not extend the clock automatically when work is delayed.
6. After a reopening, invalidate outstanding unsent jobs. Never automatically resume previously stopped enrollments. Record any already committed effect. If the authorization changes while a request may have run, retain read-only recovery. Never turn the original outcome into a fake success or silently forget it.

The frozen Day 4 files exist to make this package runnable on its own. Recreating a pending intent from the old event whenever the worker starts would defeat the earlier reopen protection. Open the existing ledger on restart. Keep the simulated decision and the native product verdict independent.

### 3.3 Choose an explicit targeting strategy

The earlier direct experiment paired two contacts with both owners, including a potential no-match request for C2 in P1. It was useful for demonstrating snapshot risk. This pilot has **three** reviewed operations because only observed eligible pairs are included. That narrower policy is intentional. It cannot establish whole-account coverage.

| Request | Owner | Contact | Campaign IDs | Expected memberships |
| --- | --- | --- | --- | --- |
| 1 | A | C1 | P1 | M1 |
| 2 | B | C1 | P2 | M2 |
| 3 | B | C2 | P2 | M3 |

Keep these invariants in the integrated planner.

- Group by workspace, org, owner and underlying Fuse contact. Never use a campaign-membership ID as the contact ID. Never group by a domain or account name.
- Within a group, identify the atomic effect as one owner, contact and campaign. Gather every active enrollment sharing that effect. A protected or uncertain active sibling vetoes the whole pair. Exclude finished rows from the expected mutation count. Preserve unrelated pairs.
- Deduplicate campaign IDs, sort stably, split into batches of 1 through 50. Two eligible rows for the same pair are one request with two expected effects. Fifty-one distinct approved campaigns for one owner and contact require batches of 50 and 1.
- Never send the contact to every visible campaign. Confirm current ownership. Check that all active siblings still match the approved set immediately before attempting the request. If an extra active sibling appears, hold the affected batch and report PAIR_DRIFT. Do not silently shrink a reviewed order.
- A newly observed enrollment in a previously empty pair is unreviewed. Surface it separately for a fresh preview. Do not silently expand permission or report the entire account covered.
- If the owner roster was incomplete during review, block the initial plan in this conservative version. If B becomes unavailable after a valid approval, hold B and continue A. Known B targets remain in the denominator.

**Required counterexample.** Add an active M9 with the same owner, contact and campaign as M1. If both are eligible and reviewed, they share one operation. If M9 has a protection exception before review, M1 must be withheld too. M2 and M3 still qualify. If M9 appears after approval, the prior M1 batch is stale and must be held. The duplicate enrollment is a deliberate stress case. Its reachability in a particular live workspace is unproven.

## 4. Day 5 afternoon | Implement the provider boundary

Use a minimal read interface, a typed local stop transport and a separate operator evidence interface. No public network client should be reachable from project commands. The following is a contract example for a **mock** request, not an instruction to contact an external service.

```http
POST /business/campaigns/contacts/aaaaaaaaaaaaaaaaaaaaaaaa/stop
Content-Type: application/json

{"campaignIds":["bbbbbbbbbbbbbbbbbbbbbbbb"]}
```

Use synthetic 24-hex identifiers at the wire boundary. Keep the short C1 and P1 aliases inside the local model. A deterministic test-only bijection can translate aliases into invented 24-hex IDs. Reject collisions, malformed lengths, extra request fields, duplicates including case variants, empty arrays and arrays above 50. The body contains only campaignIds. Do not assume the provider supports an idempotency header or a per-membership success receipt.

Implement a capturing mock around the serializer. Verify the selected simulated principal independently from the requested owner and verify every campaign belongs to that principal before any mutation. Inject mixed and deleted IDs directly into the fake in tests. No partial changes are allowed when any campaign is invalid.

### 4.1 Response policy

| Observation | Worker action | Evidence rule |
| --- | --- | --- |
| 204 | Begin or continue a read-only check | Record accepted request separately. No individual verification until independent state is visible. |
| 404 CONTACT_NOT_IN_CAMPAIGN | Hold as NO_MATCH in this reviewed pilot | The baseline expected a member. Investigate removal or drift. Count zero verified for the missing target. |
| 404 CAMPAIGN_NOT_FOUND | Hold as INVALID_CAMPAIGN | Treat the whole request as unexecuted. Refresh scoped inventory once for evidence. Never split and resend the remaining IDs under the stale decision. |
| Unrecognized 404 | Hold with a distinct diagnostic | Do not guess the cause from HTTP status alone. |
| 401 or 403 | Isolate the affected owner and hold unstarted sibling work | Other authorized owners can continue. No credential borrowing, alternate keys or workspace-wide privilege changes. |
| 422 | Hold the invalid payload | Fix input and repeat review. No automatic retry. |
| 429 | Honor Retry-After and the owner budget before new calls | Retry only a known refusal, within the attempt cap, after revalidation. Use a bounded fallback if the header is missing. |
| Timeout, broken response or 5xx | Mark the result uncertain | Reconcile before considering any further action. A lost acknowledgment is not a failed stop. |
| Unexpected response shape | Preserve uncertainty and a sanitized error code | Never infer success or log raw bodies. |

The fake provider uses a deterministic six-second 429 delay. The reference worker permits at most two dispatch attempts per operation for a known 429 refusal. These are test parameters. Real REST campaign traffic shares the documented per-user group of 30 requests per minute and 1,000 per day. All keys for the same user share a pool. Do not build the complete deadline scheduler until Day 7.

### 4.2 Readback and evidence

Independent readback must cover each expected owner, contact, campaign and membership ID. In the real contract, lead IDs and contact IDs differ. A removed or missing lead is not a stopped lead. Read all relevant pages of lead status and queue buckets. Check scheduled and approval_required separately. A queue-history entry or a sent flag alone may represent a task marked done. Do not claim delivery without suitable evidence.

For the pilot, VERIFIED means an observed stopped state for every target in that batch and no remaining pending target steps. Keep the original request status distinct. A successful state observation after a crash cannot prove which actor caused the state. A batch with missing evidence remains unresolved. An integration may show confirmed individual members separately without declaring the entire batch complete.

A late dispatch remains visible even when future steps stop successfully. Do not attempt recall. Never infer protected rows stayed active from the absence of an error. Record either an independent observation or an explicit coverage gap.

The starter fake exposes a privileged fixture audit. A real provider cannot offer access to its internal tables. Use this only to score the local exercise. Do not import the fake's raw database, calls or truth functions into production decision code. The worker must consume only the declared provider interface.

## 5. Day 6 morning | Persist intent and outbox atomically

### 5.1 Define the boundary correctly

Day 3 already persisted a Salesforce event and preview intent. Day 6 persists a **new execution intent** and every reviewed batch for that decision in the same local transaction. Those two milestones occur at different times. Never claim one atomic transaction spans Salesforce, the earlier review ledger, the outbox and Fuse.

Use one persistent outbox per isolated test workspace. Use a separate provider database on a separate connection. The provider commit must survive even if the worker never saves a local receipt. Do not attach the fake database to the outbox transaction. Do not give the fake an operation-key deduplication shortcut. It should record every incoming request, including accidental repeats.

| State | Minimum contents and invariant |
| --- | --- |
| intents | Unique event-scoped run key, accepted plan binding, review reference, state and conflict or revocation reason |
| jobs | Operation key, intent reference, owner, contact, sorted campaigns, expected membership IDs, immutable reviewed payload, phase, lease generation, expiry, due time and attempt count |
| audit | Ordered, append-only transitions containing alias-only identifiers, time, prior/new state and typed reason |
| pauses | Owner and workspace scope, earliest allowed next request time and reason |
| observations | Read evidence or a replayable sanitized reference per batch and membership. Keep observation time distinct from attempt time. |

The starter stores a minimal audit and compact immutable job bodies. It uses the lab principal A or B as a pause key in a dedicated single-pilot file. Namespace the pause by workspace and actual token owner before sharing a database across pilots. Add missing review and observation records in the integrated version. Protect schema migrations and preserve existing user data.

### 5.2 Stable identity

Use canonical arrays or an unambiguous length-delimited representation before hashing. Suggested identity inputs are shown below.

```text
run       = hash(version, workspace, org, opportunity, business revision)
binding   = hash(version, run, preview digest, sorted target IDs, accepted expiry)
operation = hash(version, binding, owner, contact, sorted campaign and membership groups)
```

The same business event and approved decision must not generate a fresh batch because delivery order, worker ID, process ID, a transport retry or a timestamp changed. Preserve duplicate detection across restarts. Identical redelivery is a no-op. If the same run arrives with a new binding, record the conflict, fence outstanding unsent work and preserve any possibly committed work for checking. Do not create an alternative plan automatically.

Validate the entire planned set before inserting. Verify the expected membership partition is disjoint and complete. Reject tampered identifiers and impossible combinations. In the integrated path, recompute the operation identity before dispatch. A hash detects drift. It cannot establish a human’s authority.

### 5.3 Transaction sequence

1. Check the current review and construct the canonical operations. Make no provider writes here.
2. Start a short transaction. The reference uses SQLite BEGIN IMMEDIATE, write-ahead logging, foreign keys and full synchronous commits. An existing PostgreSQL implementation may retain its equivalent transaction semantics.
3. Atomically insert the unique execution intent, all job rows and the corresponding audit records. If any insertion fails, roll back the entire transaction.
4. Commit before allowing a worker to claim the jobs. Never hold the transaction open during provider I/O.
5. Force a failure after the first job insert. Reopen from a separate connection and verify zero committed intent rows, jobs and associated audit entries for the attempted run. Then retry the clean run.
6. Start two process-level enqueuers for the same decision. Exactly one complete set of jobs must exist. A database lock or temporary error must surface as such, never as confirmation.

## 6. Claiming, fencing and dispatch

### 6.1 State transitions

| Current phase | Permitted progression | Required protection |
| --- | --- | --- |
| READY | CLAIMED | One transaction selects eligible work, increments a generation and records lease expiry. |
| CLAIMED | CHECK, HELD or another CLAIMED after expiry | Recheck scope and ownership. Persist the uncertainty marker before invoking the provider. An expired worker may not change state. |
| CHECK | VERIFIED, HELD, another read-only CHECK or RETRY after a documented refusal | A replacement must observe the provider. It may not blindly write again. |
| RETRY | CLAIMED after the owner cooldown | Only a known 429 refusal qualifies in the starter. Recheck attempts, permission, scope and time. |
| HELD | Stay held, explicitly restore never-dispatched work, or request a read-only recheck | No automatic conversion of an ambiguous write into a new send. |
| VERIFIED | Terminal for this operation | Preserve evidence. A new event or new enrollment is a separate question. |

The CHECK marker means a request **may** have been attempted. The worker can die immediately after persisting it, before any external call. Consequently, dispatch markers and actual provider attempts are different counters. Report both in the fake. In any future real system, do not claim a provider count you cannot observe.

### 6.2 Claim algorithm

Use a database-enforced claim with a monotonically increasing generation. Final updates must match job ID, expected phase, immutable payload identity, current generation and unexpired lease. A stale worker that affects zero rows must stop. Check affected-row counts. Do not let it log a successful receipt or overwrite the recovery worker.

```text
claim one due job under a short transaction
if it was CHECK, perform a read-only observation and return
read current eligibility, approval, actor and pair scope
hold on revoked decision, expiry, drift or unknown access
recheck the lease and owner pause against the current clock
persist CHECK plus attempt marker and commit
issue exactly one attempt to the local provider
classify the result or preserve uncertainty
observe per-member state independently
store the observation using the current generation
```

The reference uses a five-second simulated lease and manually advanced integer timestamps. In the integrated path inject a clock and sample it again after asynchronous work. Use a shared clock for competing processes. Expired leases cannot be renewed by stale workers. Pause ownership must be rechecked immediately before dispatch even if another worker claimed the job earlier. A worker resuming after a long pause must not rely on its original observation.

**Important limitation.** A local generation prevents stale database updates. It cannot revoke a request already in flight. The provider offers no demonstrated cross-system transaction or conditional membership-version check in this design. There is still a race between the last eligibility check and the remote effect. Make the race visible. Do not advertise exactly-once external execution, zero missed messages or guaranteed recall.

### 6.3 Recovery policy

- **Lost before marker.** The lease may expire and the replacement may claim the job, revalidate and perform the first attempt.
- **Lost after marker.** Recovery has read-only authority. If every intended membership is observed stopped and no target queue work remains, record the observed outcome. Otherwise hold the operation with a precise reason.
- **Still active.** A request might never have left, an earlier response might have been delayed, or a genuinely new enrollment may exist. Preserve uncertainty and require a fresh decision. Do not blindly repeat the stop.
- **Missing, inaccessible or partial observation.** Mark the affected batch unresolved. Once visibility returns, allow explicit read-only rechecking. A read failure never authorizes a new write.
- **Authentication recovered.** In the reference, only a held OWNER_UNAVAILABLE job with zero dispatch markers can be explicitly restored after all approval, owner and scope checks. A 401 or 403 after dispatch stays held for review. Never release every held job because a token was restored.
- **Deal reopens or decision is revoked.** Fence pending work durably. Retain read-only recovery for uncertain work. An already-stopped membership remains historical evidence. Do not resume it.

Although Fuse describes repeat calls for already stopped or completed leads as harmless, the group of matching active leads can change between attempts. A replay could affect a new enrollment that the operator never reviewed. This is the reason for the stricter read-first policy.

## 7. Day 6 afternoon | Demonstrate actual failures

Use real child processes and separately committed database files. The starter uses a deliberate process exit with a distinct code at each point. Treat each row as a clean experiment. Do not carry results across runs.

| Injected failure | First job at restart | Expected provider requests for first batch | Expected final observation |
| --- | --- | ---: | --- |
| Transaction failure after first outbox insert | No committed job | 0 before a deliberate clean retry | No partial plan |
| Exit 84 after claiming, before the marker | CLAIMED | 1 after reclaim | Revalidated and stopped |
| Exit 85 after the marker, before calling provider | CHECK | 0 | M1 held active or uncertain. M2 and M3 can proceed. |
| Exit 86 after provider commit, before receipt | CHECK | 1 across both processes | M1 verified by readback, no second POST |
| Response lost after simulated commit | CHECK | 1 | Delayed readback confirms the effect |
| 500 before any effect | CHECK | 1 | Still active, held for review |
| Successful response followed by missing reads | HELD | 1 | Explicit recheck may confirm. Never infer confirmation from 204. |
| Two workers racing for one operation | One valid claimed generation | At most one initial attempt | Stale completion rejected |

**The main demonstration.** Start the three-operation fixture. Exit the child after its first provider commit. Before restart show one simulated effect, zero durable confirmations and three unresolved memberships. Advance the injected clock past the lease. Read the uncertain result first, then finish the two untouched jobs. End with exactly three simulated requests overall, three observed stops and only one request for the first job.

Then run exit 85. It has the same initial local CHECK state but a different provider state. Show the hold rather than hiding it. This comparison explains the value and cost of conservative recovery more clearly than a normal success animation.

In another run, disconnect the synthetic B principal before dispatch. Expect A to complete while M2 and M3 stay exposed. Restore B, show that no job reactivates automatically, then explicitly review eligible never-dispatched jobs. Show what changed. In a separate run mark one earlier dispatch late. Even if three memberships later stop, report one late event and PARTIAL.

## 8. Agent implementation tasks beyond the starter

Work through these in order. Reuse existing parent modules when they provide the same guarantees.

1. **Parent integration.** Add a read-only adapter for the actual earlier ledger, current source and versioned preview. Run a clean compatibility check and a reopened-deal rejection. Do not reconstruct the current state from an old JSON file. Keep standalone examples usable.
2. **Review boundary.** Add separate explicit synthetic review and revocation commands, bound to a fixed ignored test-session directory. Retain the original decision across restart. Validate alias-only input with strict schemas. Do not accept an arbitrary mode, URL, actor or digest as approval.
3. **Transport contract.** Exercise the wire serializer through an injected in-memory request capture. Validate method, relative path, principal, content type, JSON fields, 1 to 50 identifiers and error envelopes. Preserve structured codes and sanitized correlation aliases. Never log the original response body. Reject unknown modes.
4. **Durability.** Persist the plan binding, approval reference, attempts, observations and recovery decisions. Demonstrate that the transaction and unique constraint are effective from separate processes. Add a controlled shutdown and restart route that never reseeds existing work.
5. **Revalidation and pacing.** Refresh eligibility immediately before dispatch. Add a second lease and owner-pause check after slow reads. Validate Retry-After with a bounded fallback and no tight loop. Reserve comprehensive deadline and quota scheduling for Day 7.
6. **Evidence.** Split simulated internal truth from observable application outcomes. Show when a protected row has not been independently read. Show job, membership and unique-person denominators separately. Report missing pages, pending approvals, late dispatches, unplanned enrollments and accidental effects independently.
7. **Polish.** Complete the two evidence templates with actual local output. Add CLI help, repeatable commands, clean artifacts and tests of the new code. Make the package runnable in a clean checkout without a live service.

## 9. CLI and report requirements

Execute these from day-5-6/ or use npm --prefix day-5-6 from the root. The existing starter prints JSON. Extend the commands to create the reports below in an ignored directory. Keep standalone default commands deterministic. Never read private inputs or credentials implicitly.

| Command | Expected output after the coding agent finishes |
| --- | --- |
| npm test | All baseline and new independent assertions |
| npm run bridge | Compare earlier artifacts, current eligibility and reopened rejection. Skip explicitly if the parent is absent. |
| npm run day5 | reports/day-5.json and reports/day-5.md with batching, response classifications and exception cases |
| npm run day6 | reports/day-6.json and reports/day-6.md with durable traces, before and after counts, exit codes and limitations |
| npm run demo | Clearly labeled simulation with review, first stop, exit, recovery and the contrasting no-effect case |
| npm run session -- review | New command. Record a decision for a designated synthetic session after a valid parent preview. No automatic dispatch. |
| npm run session -- run | New command. Drain eligible lab jobs once. Preserve work across process restarts. |
| npm run session -- status | New command. Read-only status with attempts, unresolved jobs, last observation and overdue holds |
| npm run session -- revoke | New command. Persist the revocation and prevent further new dispatches. |
| npm run check | All local checks and report invariants. Run compatibility when the parent exists and state whether it ran. |

Use a fixed ignored directory, restrictive file permissions and synthetic records. Do not print credentials, original provider IDs, emails, prospect data or message content. Never let a failed run leave a previous successful report labeled current. Use atomic replacement or immutable runs plus a current pointer. Label all evidence SIMULATED, REVIEWED_REPLAY or UNTESTED as appropriate. An invented fixture is always SIMULATED.

**Report totals.** Include planned operations, owner count, distinct contacts, reviewed memberships, provider attempts when observable, durable dispatch markers, accepted requests, verified memberships, unresolved membership IDs, protected and manual-review counts, missing coverage, unplanned rows, unintended stops and late dispatches. Show attempts and effects separately. Preserve the reason and observation timestamp for every unresolved item. A VERIFIED_SCOPE summary refers only to the approved observed targets. Never claim whole-account safety.

## 10. Independent acceptance tests to add

The 44 starting checks cover the basic engine. Add the following integration tests or stronger equivalents. Do not weaken assertions to obtain a passing run.

1. The actual Day 4 pending preview produces the expected membership set without modifying writeAllowed. Reopening the actual earlier ledger blocks it.
2. A preview alone, forged review field, altered digest, expired decision and wrong tenant or actor produce no attempts.
3. Simultaneous deliveries under different transport IDs, including independent enqueuing processes, create one intent and one set of jobs.
4. A conflicting binding after one job has entered CHECK invalidates unsent work but preserves read-only recovery of the uncertain job.
5. A failure mid-transaction leaves no partial jobs, event receipt or misleading audit success after reopening a separate connection.
6. Sort order changes and 1, 49, 50, 51 and 101 IDs produce stable grouping, no duplicate campaign IDs and no owner mixing.
7. The in-memory wire transport rejects invalid IDs, unauthorized campaigns and additional fields. An invalid ID in a multi-ID request changes no provider rows.
8. Approval-time protection, a protected sibling appearing just before dispatch and a new enrollment in a previously empty pair produce different visible outcomes.
9. Change owner identity, campaign ownership, account, policy, mappings or deal state after enqueue. Recheck the operation before its next write.
10. A 401 or 403 pauses eligible work for the affected owner only. Restored access cannot resurrect a revoked, expired or possibly attempted operation.
11. A 429 arriving after a sibling claim prevents that sibling dispatch until the shared cooldown ends. Test malformed or absent Retry-After, maximum attempts and expiry while waiting.
12. Run the three crash points in actual child processes. Assert request counts and stored state from separate connections. Mock exceptions alone are insufficient.
13. Pause a worker past lease expiry during a slow preflight. Its attempted late mark or receipt must affect zero rows. Demonstrate what happens if its provider request was already in flight.
14. Inject a lost response after commit and a failure with no effect. The worker checks first. A later enrollment cannot be included automatically.
15. A partial page, missing membership, stale queue, pending approval or wrong contact ID cannot produce a verified result. A late dispatch remains visible even after the stop.
16. A batch with two verified members and one ambiguous member must not be reported as completely verified. Preserve the expected denominator and explain any conservative batch-level hold.
17. Add a provider spy that fails if test-only truth is read by the worker or an external transport is touched. Run with external network denied. Check logs and output against dummy sensitive values.
18. Verify repeated clean runs produce stable summaries, preserve parent files, exclude local databases and keep generated evidence out of version control.

### Negative control

Use a disposable copy. Introduce a defect that converts an expired CHECK into a new dispatch, or treats a 204 as proof even when readback is unavailable. The appropriate check must fail because of incorrect behavior. Restore the correct code, rerun and record both outcomes. Never modify user work for a destructive experiment.

## 11. Final response and Day 6 decision

Run the old and new tests, both bridge checks where applicable, the demo, git diff --check and git status --short. Inspect changed paths. Report exactly what happened.

- Existing versus newly implemented features, repository integration and any missing dependencies.
- Prior verdict, active gate, simulated authorization and which actions were withheld.
- Commands, runtime test totals, type-check status and the failed negative control followed by a clean pass.
- A trace comparing exit 85 and exit 86, including the initial local phase, first-batch request count, readback and final unresolved members.
- Limitations, strongest remaining race condition and one concrete prerequisite for Day 7.

Choose LOCAL_READY when the required implementation and offline checks pass. Use HELD when an essential safety check fails. Use DEFERRED for a prior STOP or an incompatible feature direction. Report native and live integration status separately. A LOCAL_READY result under UNKNOWN authorizes no real-world action.

**Stop before Day 7.** Future work includes deadline scheduling, full rate-budget accounting, broader reconciliation, operator UX and any separately approved sandbox procedure. Do not hide an unresolved case to produce a cleaner demo.

## 12. Official contracts and assumptions

Verify these official pages before adapting an API field or response. If a direct page moves, use the [Fuse API index](https://docs.fuseai.com/api-reference). The local lease, two-attempt ceiling, approval window, aliases, recovery holds and fixture faults are project choices. They are not provider promises.

| Reference | Contract relevant to the work |
| --- | --- |
| [Stop a contact across campaigns](https://docs.fuseai.com/api-reference/campaigns/stop-a-contact-across-campaigns) | Contact-wide effect inside selected campaigns, token ownership, repeat behavior, ID validation, 404 distinctions and empty success |
| [Owner campaign inventory](https://docs.fuseai.com/api-reference/campaigns/list-the-token-owners-campaigns-with-headline-analytics) | Shared and delegated campaigns do not appear in the REST owner's list |
| [Acting identity](https://docs.fuseai.com/api-reference/account/get-the-token-owners-identity) | Distinguish principals from campaign visibility |
| [Lead status](https://docs.fuseai.com/api-reference/campaigns/the-campaigns-leads-with-their-per-step-state) | Membership ID, contact ID, terminal states and removed entries |
| [Scheduled sends](https://docs.fuseai.com/api-reference/scheduled-sends/the-campaigns-send-queue-by-status) | Queued, approval-required and historical statuses |
| [Rate limits](https://docs.fuseai.com/concepts/rate-limits) | Shared owner windows, HTTP 429 and Retry-After |
| [SQLite transactions](https://www.sqlite.org/lang_transaction.html) | Transaction boundary and database lock semantics |
| [SQLite write-ahead logging](https://www.sqlite.org/wal.html) | Local concurrency, commits and checkpoint behavior |

If only this brief was provided, use the prior repository as the baseline and reconstruct the planner, provider, outbox, worker, crash harness and tests from sections 3 through 10. The starting test counts apply to the supplied ZIP only. Record what actually ran.
