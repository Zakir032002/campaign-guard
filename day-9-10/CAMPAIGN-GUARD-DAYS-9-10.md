# Campaign Guard for Fuse AI
## Coding-agent assignment | Day 9 and Day 10

**Finish the existing project.** Build a read-only operator view from the actual Day 8 evidence, challenge the reported coverage with a deliberately stale snapshot and prepare a reproducible 90-second engineering demonstration. Leave the repository owner with a small set of claims they can defend when a CTO challenges the work.

Start the demonstration with the hardest result. In the five-owner simulation, all 42 reviewed enrollments can be stopped while another eligible enrollment remains active. The team needs to know which population was checked, what happened afterward and what still needs review.

### Read this before editing

Read the applicable repository instructions, earlier briefs, implementation, actual test outcomes and the prior native-feature decision. Inspect the Day 6 uncertainty marker, Day 7 request gate and Day 8 evidence outputs. Continue past the previous milestone boundary. Keep prior files, tests, authorization controls and unrelated work intact.

The ZIP includes a complete, self-contained reference replay. Your work is to integrate the same reporting guarantees into the user's repository, write independent acceptance tests against its real local entry point, reconcile discrepancies and prepare the final handoff. A passing reference suite alone leaves that work unfinished.

## 1. Scope, prior decisions and ground rules

| Earlier finding | Action in this assignment |
| --- | --- |
| BUILD, with supporting evidence | Complete the simulated integration and prepared walkthrough. State the precise gap supported by that evidence. |
| NARROW | Focus on observation, exceptions and coverage. Keep the product read-only. Label the hypothetical stop strategies as isolated experiments. |
| UNKNOWN, missing or contradictory | Complete the offline work. Frame the walkthrough as a question about current practice. Keep customer demand and native capability unresolved. |
| STOP | Preserve the earlier verdict. Keep reproducible failure analysis if useful, defer competing product work and omit the feature pitch. |
| Day 8 HELD, incomplete or absent | Retain visible holds. Run the reference in isolation. Repair in-scope reporting and safety defects. Document the missing prerequisite. Do not invent a successful integration. |

- This assignment has no live provider step. Use synthetic aliases, a local simulator and offline testing. No external network calls, secrets, email, CRM changes, real contact stops, approvals, enrollment, MCP writes or deployment. No live switch or backend route that could issue them.
- The dashboard is a reader. A refresh, replay, filter, retry of a failed report load, state restoration, export or deep link must produce zero stop requests. A demo rerun belongs in the isolated CLI. A newly discovered enrollment requires a new policy and authorization decision.
- Preserve the original review, earlier event revision, ownership assumptions and Day 4 read-only flag. A dashboard selection, an eligible label, a quota permit or a test fixture never grants permission to expand scope.
- Prepare the walkthrough request as a draft only. Do not send it, open a PR, push to remote, publish the demo or contact anyone. Omit prior achievements, invented testimonials, compensation and hiring claims.
- Keep the existing frontend and database if present. A React repository should get a React view backed by the same report contract. The supplied HTML runs without external dependencies and serves as an offline fallback. Avoid a framework migration during the last two days.

### Definition of done

An independent reviewer can reproduce the result locally, identify the exact missed enrollment, trace an uncertain stop through recovery, distinguish a late observation from a current exposure, and explain why the two comparison plans fail under different conditions. The application must show which owners and enrollments were never verified. The final project must also say what remains unknown.

## 2. Baseline and implementation map

Place `day-9-10/` beside `day-7-8/` at the repository root. If a path already exists, inspect and merge it deliberately. Use the repository's established tooling. The provided package uses Node 24.12 or later on 24.x, npm, built-in SQLite and erasable TypeScript. No npm installation step is required for the reference.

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
npm --prefix day-9-10 run check
npm --prefix day-9-10 run bridge
npm --prefix day-9-10 run day9
npm --prefix day-9-10 run day10
```

The original reference counts are 29, 32, 44, 65 and 45 runtime tests. The four compatibility commands run separately. Record actual results and existing regressions. If only the new package is present, run its checks and demo, identify missing parent dependencies and leave the integration decision open.

`npm --prefix day-9-10 run demo` regenerates the reference evidence, HTML and checksum manifest in that directory. Inspect the current files before overwriting any changes. Use a clean disposable copy for regeneration. Run `check` before regeneration so a changed fixture cannot silently bless its own result.

| Supplied path | What it does | Your integration work |
| --- | --- | --- |
| `src/model.ts` | Checks pilot partitions, control rows, coverage status and five-owner timeline invariants | Adapt the actual immutable review and evidence schema. Bind receipts to the exact workspace, event, run, policy, owner and scan. |
| `src/report.ts` and `src/cli.ts` | Builds a deterministic local report and self-contained HTML | Add a read-only project entry point that consumes sanitized local outputs and reports stale or invalid evidence. |
| `fixtures/` | Contains a frozen Day 8 replay and roster for standalone use | In the project view, use a fresh run from the actual application. Never substitute this fixture on loading failure. |
| `lab/experiment.mjs` and `lab/scale/` | Executes a controlled five-owner comparison and SQLite child-process crash | Reproduce the scenarios separately. Keep the simulator's private scoring data out of application decisions. |
| `web/` | Renders three views, owner and outcome filters, a JSON export and a guided replay | Build the project view, empty and partial states, accessible navigation, and browser-level checks against actual repository output. |
| `checks/` | Exercises scope, recovery, comparisons, controller behavior and earlier starter compatibility | Add independent integration and browser tests. Verify zero provider calls while viewing results. |
| `demo/` | Holds the tour, captioned video, recording guide and unsent outreach draft | Prepare the final recording from verified outputs. Adapt the wording to the actual result and verdict. |
| `templates/` | Provides two handoff forms | Complete both with commands, measurements, omissions and decisions. |

### Two-day schedule

| Block | Time | Exit requirement |
| --- | --- | --- |
| Day 9, first hour | 1 h | Reproduce the baseline and identify the authoritative evidence path |
| Day 9, morning | 2 h | Build the report adapter, invariants and per-owner summaries |
| Day 9, afternoon | 3 h | Connect the operator view, filters, exceptions and counterexamples |
| Day 9, close | 1 h | Prove the denominator, owner totals, unchanged controls and no-write guarantee |
| Day 10, morning | 2 h | Run independent fault cases and challenge the claims |
| Day 10, middle | 2 h | Rehearse and capture the 90-second walkthrough |
| Day 10, afternoon | 2 h | Validate a clean checkout, docs, recording and evidence package |
| Day 10, close | 1 h | Write the final decision, technical caveats and appropriate unsent draft |

If time gets tight, cut styling extras, additional scenarios and recording effects. Retain the scope distinction, adverse evidence, a clean reproducible command, the safety checks and the strongest counterexample.

## 3. Day 9 morning | Establish a trustworthy report

### Keep three evidence sources distinct

**Pilot evidence.** Use the two-owner Day 8 run for the project's actual evidence semantics. Freeze OP1 revision 7 in the sample. Three target memberships, three preserved controls and two manual decisions form the original set. An observation that appears later never silently changes the reviewed denominator.

**Recovery replay.** The five-owner stress fixture uses synthetic Arcwell deal O7 revision 18. It deliberately exits a local worker process after a simulated effect. The worker and SQLite file are real. The provider, timeline, membership reads and late dispatch are synthetic. This fixture simplifies lead readback and does not reproduce the full queue or deadline system. Never describe its 42 outcomes as 42 completed Day 8 audits.

**Coverage experiment.** The separate five-owner benchmark creates a second world with one changed enrollment. It can inspect the mock database after work completes. That privileged test scorer supplies the known population of 43. An operator without full inventory generally cannot know that number. Show “eligible population unknown” whenever the integrated report cannot establish it.

Do not join the pilot, recovery and comparison by contact aliases. They have different scopes. Keep every view labeled with the source, event, run, observation time and visibility boundaries. In the standalone replay, the application code reads embedded immutable examples. In the integrated path, data comes from the actual local run.

### Build a single report interface

Add an adapter near the existing evidence layer. Useful names are `report-source.ts`, `report-model.ts` and `operator-view`. Avoid a second policy engine in the browser. Derive displayed numbers from normalized immutable rows and compare them with any stored aggregates. Produce a held report when those disagree.

| Section | Required information |
| --- | --- |
| Identity | Schema version, synthetic mode, workspace, organization, deal revision, run ID, review digest, policy and mapping versions |
| Time | Win time and source, collection window, last successful read, per-owner cutoff, current report age and any timing uncertainty |
| Scope | Expected owners, accessible owners, frozen membership aliases by group, approved campaigns, missing inventory and newly observed records |
| Outcome | Owner, campaign, contact and membership aliases, original group, current evidence status, typed reasons, request or page references and next action |
| History | Unique late sent records, uncertain timestamps, previously seen contradictions, discovery time and observation provenance |
| Execution | Authenticated principal alias, request type, admission and cooldown, attempt number, response class, uncertainty marker, readback and elapsed time |
| Visibility | Missing pages, denied reads, unobserved controls, unreviewed discoveries and what the report cannot claim |

Keep raw tokens, credentials, names, email addresses, message bodies, external identifiers, raw errors and endpoint payloads out of browser input, exports, snapshots and recordings. Use an explicit field allowlist and bounded enum values. Escape every untrusted value. Disallow external requests and active HTML in imported text. The reference is for bundled, trusted fixtures. It is not an arbitrary file importer.

Validate the schema before display. Reject a wrong workspace, conflicting revision, reused scan ID, mismatched owner, unknown synthetic/live label, missing plan binding or inconsistent totals. Show a reason and preserve the last valid result only if clearly labeled with its old origin and time. Never display stale values as a fresh success.

### Arithmetic that must survive a skeptical review

1. Freeze the three disjoint groups of targets, protected controls and manual cases. They must cover the original roster exactly once. A contact may hold multiple memberships. Count enrollments in the headline, with distinct contacts explicitly labeled if shown.
2. Verified and unresolved must be disjoint and their union must equal the original targets. Unknown, pending, denied and missing evidence always remain unresolved. A missing page cannot remove a row from the denominator.
3. The per-owner counts must sum exactly to the global counts. Keep inaccessible owners visible even when no fresh rows return. Show their expected count, reason and last observed time.
4. Give each protected and manual row one observation outcome. Distinguish unchanged, changed and unobserved. Keep the manual disposition open even if the row remains active. A known protection violation takes priority over a green target count.
5. Keep unique post-win send records separate from current exposure. Deduplicate across sweeps and siblings by scoped send identity. Count a historical risk even if the enrollment now reads stopped. A sent-bucket item can reflect a manually completed step. Never claim recipient delivery.
6. Fresh discoveries are separate from the frozen denominator. Record discovery time without assuming enrollment time. For the same contact and campaign, recheck every active sibling. Preserve the Day 8 hold if the pair has drifted.
7. With zero targets, show NO_TARGETS. With missing evidence, display an explicit held state. Never create a 100 percent badge by dividing zero by zero or dropping missing owners.

### Suggested status handling

Keep outcome, coverage and remaining attention separate. For example, a target can be verified while historical risk remains. A report can have complete scoped evidence and still need manual review. Avoid a single global success color.

| Observation | Application interpretation | Operator next action |
| --- | --- | --- |
| Control changed unexpectedly | Safety incident | Freeze further local releases and investigate the affected pair |
| Missing owner, stale inventory, unknown response, incomplete pages | Evidence held | Restore authorized read access or obtain fresh pages |
| New candidate outside the snapshot | New review required | Confirm identity, campaign policy and current deal revision |
| Verified enrollment with an earlier sent record | Stop verified, incident retained | Inspect the event time and available channel evidence |
| Active manual case | Open decision | Review identity or campaign purpose without applying a bulk action |

## 4. Day 9 afternoon | Build the operator experience

Lead with one decision the operator can act on. Show the scope, source and cutoff before the counters. Make missing owners, new enrollments and historical risk discoverable in one action. Keep the first screen readable at laptop width. Use the supplied HTML as an interaction reference.

### View A • Challenge the coverage claim

Show the reviewed denominator and the test scorer's known population side by side. Group cells by owner. Use an explicit text label and symbol for the missed or protected row. Use separate labels for stop attempts, observed effects and unintended effects. Keep cost exclusions next to the chart.

Support four choices. Put the pre-dispatch change first because it best demonstrates the problem. Reset databases and quota windows separately for every branch. Hold the seven confirmed contacts, five owners, 100 approved prospecting campaigns per owner and frozen plan constant. Keep 15 protected rows and the manual identity out of the original targets.

| Independent lab case | Cached memberships | Direct approved campaigns | Why the result matters |
| --- | --- | --- | --- |
| No enrollment changes | 42 of 42 eligible stopped | 42 of 42 | Control with identical scope |
| C1 joins known R1-033 after the snapshot, before dispatch | 42 of 43 | 43 of 43 | A cached plan misses a new enrollment |
| Same enrollment arrives after both plans dispatch | 42 of 43 | 42 of 43 | Timing defeats both strategies |
| One conflicting protected sibling joins an approved pair | 42 eligible stopped and one unintended stop | Same unintended stop | Unchecked bulk scope can cause harm |

The last case intentionally disables the protection in two disposable simulation branches. The correct integrated behavior is to compare active siblings with the reviewed set, veto the affected pair and issue zero requests covering it until re-reviewed. Do not copy the unguarded benchmark path into the product. The reference displays the guard's disposition separately from the unguarded outcomes. Verify enforcement with your own worker spy.

### Cost accounting

In the synthetic control, each of five owners has seven contacts with reviewed enrollments. Grouping the cached pairs needs 35 stop requests. Direct batching considers 100 approved campaigns per owner in two batches of at most 50. Seven contacts times five owners times two batches gives 70 attempts. The sample includes 28 no-match responses on the direct branch. Do not call all 70 successful stops.

This comparison counts only attempted stops. The benchmark assumes an existing approved campaign list and contact mapping. A cold index, fresh inventory, preflight, retries and evidence scans cost additional requests. Report them separately if measured. Avoid claiming a 50 percent end-to-end improvement. Keep each campaign request under the existing Day 7 admission gate in the integrated version. An owner-specific stop scope cannot be widened to improve the experiment.

A useful challenge is to ask why a complete cached report can be wrong. The readback covered the rows the planner already knew about. An independent scan needs a discovery path outside that list. If the operator can only enumerate part of the account, the application must expose that visibility boundary.

### View B • Explain a crash without hiding uncertainty

Run the provided stress replay in a private temporary directory. Save the event and outbox, execute the first mock effect in a child process, terminate it with code 86 and reopen the SQLite database. Preserve the uncertain record and check before repeating anything. Replaying the deal must create zero duplicate jobs. Instrument the actual prior worker independently through its own local adapter.

| Virtual time | Stage | Verified | Open targets | Late records | Evidence to display |
| --- | --- | ---: | ---: | ---: | --- |
| T + 0 s | Preview | 0 | 42 | 0 | 15 protected and one manual decision |
| T + 1 s | Worker exit | 0 | 42 | 0 | One effect committed in the mock, receipt missing |
| T + 8 s | Restart | 34 | 8 | 0 | R5 unavailable, other owners independently accounted for |
| T + 17 s | Late record | 34 | 8 | 1 | L51 on R5-004, simulated dispatch at T + 16 s |
| T + 22 s | Access restored | 42 | 0 | 1 | Historical record and manual review remain visible |

Show the first four owners with 9, 9, 8 and 8 reviewed targets. R5 has eight. Filter to R5 and unresolved at restart. Expect eight matching rows, while the original global count remains 34 of 42. Restore access in the simulated replay. Filter to late records and retain L51 even though its current decision is verified. Confirm there is no second dispatch for the uncertain operation.

Separate the simulated timeline from actual processing time. The 22-second end point does not measure service performance. This scale fixture's recovery check uses simplified reads. Its 35 stop attempts and 42 membership reads cannot be compared directly with full Day 8 scan costs.

### View C • Make actual evidence inspectable

Connect the current repository's read-only Day 8 output. For the supplied pilot, collect two pass-specific observations with exact scope binding. Show the known eight baseline memberships and list discoveries outside that table. Use the reason codes from the evidence, with a one-sentence explanation and a next action. Surface the cutoff and missing groups. Do not expose a one-click stop or credential prompt.

| Two-owner example | Expected target result | Other information that must stay visible |
| --- | --- | --- |
| Baseline | 3 verified, 0 unresolved | 3 protected unchanged, 2 manual, 48 page requests in the standalone fixture |
| Second scan adds M9 | 3 verified, 0 unresolved | Coverage HELD, M9 discovered, one earlier sent record retained, 49 page requests |
| Approval on A/P1/C1 | 2 verified, 1 unresolved | Only M1 is affected. M2 shares a contact but belongs to another campaign. |
| Owner B inaccessible | 1 verified, 2 unresolved | M2 and M3 stay open, B's controls remain unconfirmed |

The pilot cases are independent. Do not add their counts together. Do not add M9 to the five-owner experiment. A fresh account scan can reveal another candidate while leaving the reviewed target result unchanged. The dashboard must show why the result is held.

### UI behavior to verify

- Implement clear loading, invalid, stale, partial, empty and usable states. The static starter contains known valid snapshots. Add the missing dynamic states to the real project path.
- Provide keyboard-operable controls, visible focus, descriptive labels, adequate contrast, text equivalents for color, clear zero-result messages and phone-width layout. Tables may scroll within their own container. The page itself must fit.
- Allow filtering by owner and disposition. Show selected rows versus the full count. The summary stays global unless explicitly labeled as a filtered subset. Reset filters on scenario changes or keep them clearly visible.
- Expose a redacted JSON export with schema, evidence origin, cutoff and audit references. Exclude raw payloads. Exercise an export after filtering and document whether it covers all or only visible rows. The supplied dashboard saves the entire synthetic report.
- Make the 90-second tour opt-in, pausable, restartable and escapable. A paused scene must stay paused. Avoid automatic motion on initial page load. When switching scenarios, reset the presentation clock separately from event time.
- For a dynamic report, generate explanations from the selected evidence. The reference's editorial headings and cue text are specific to its locked fixtures. Never show them over a different run. Invalidate old captions and the recording if the evidence changes.

## 5. Day 9 exit | Red-team the totals

Use a transport spy at the provider boundary and an independent expectation file or test oracle. Keep private database access inside the fixture harness. Do not let both the application and expected result depend on the same aggregation helper.

1. Remove a target from the input while leaving the official denominator unchanged. The adapter must reject the report or visibly hold that target.
2. Duplicate a verified row, put a row in both verified and unresolved, and reassign an owner without changing the total. Reject each mutation.
3. Supply a stale, mixed-workspace or wrong-revision page. Ensure the integrated report never selects it as fresh. Use two intentionally similar contact aliases in different tenants.
4. Drop the final page after a partial observation. Keep the gap and the earlier positive late record. Repeat with a pending approval on the last page.
5. Change one protected control. The safety incident must outrank complete target coverage. Hide another control behind a denied read. Count it as unobserved.
6. Try a zero-target trial, an empty filter and a missing owner. Require distinct messages and no invented percentages.
7. Run the four coverage experiments. Change only the enrollment timing between the two timing trials. Score true effects independently and explain what the normal operator cannot see.
8. Admit an unexpected active sibling after planning. The integrated preflight must stop the affected operation from reaching the provider. If it appears after the last read, record the residual race and demonstrate post-action reconciliation.
9. Run the actual Day 6 after-effect crash and a separate pre-call uncertainty case. Verify one first-batch call for the former. The latter may have no effect. Never infer successful cancellation solely from an uncertainty marker.
10. Open, filter, export, close, replay and refresh the report. The outbound stop count must remain constant. Compare the exported scope with the original input.
11. Insert harmless sentinel text into excluded fields and markup-like text into a test label. Verify that no private sentinel reaches an export, browser, recording, log or committed file. Reject or safely render labels as text.
12. Exercise the view at desktop and mobile sizes. Check every tab, the 12 tour scenes, pause, resume, exit, filter reset, and keyboard-only use. Include a real browser test when available. The reference controller checks use a minimal DOM double.

For each failed safety check, record the smallest reproducer, observed discrepancy, proposed repair, regression assertion and clean rerun. If a critical invariant still fails, stop the presentation from claiming readiness. Preserve working independent deliverables.

## 6. Day 10 morning | Prepare a defensible demo

### Rehearse the 90-second story

Use `demo/cues.json` as the source of cue times and `demo/walkthrough.md` for narration. Run `npm --prefix day-9-10 run day10` for the recording plan. First rehearse without a live terminal. Keep the full offline run and relevant command ready for a technical follow-up.

| Time | On screen | What the reviewer should learn |
| --- | --- | --- |
| 00–08 | Missed enrollment | A perfect reviewed count can hide an active row |
| 08–16 | Unchanged control | 35 and 70 are simulated stop attempts |
| 16–24 | Before dispatch | Direct inclusion catches the new row in this timing case |
| 24–31 | After dispatch | Both plans fail when the row arrives later |
| 31–39 | Protected sibling | An automatic wider action can harm a protected row |
| 39–47 | Separate deal replay | Scope includes five owners, 42 targets and 15 protected |
| 47–54 | Worker exit | A committed effect without a receipt remains uncertain |
| 54–61 | Restart | Owner R5 accounts for all eight unresolved targets |
| 61–68 | Late incident | The simulation injects a queued dispatch during the outage |
| 68–75 | Restored | The final readback does not erase the incident |
| 75–83 | Two-owner evidence | A new row on sweep two holds coverage despite 3 of 3 |
| 83–90 | Pending approval | Ask how the existing workflow handles this condition |

Do not splice these as if one account simultaneously experienced every fault. Keep the separate experiment names and simulation label visible. Use neutral synthetic aliases. Avoid polished claims that the demo cannot prove.

### Capture and validate

1. Use a clean local profile with no unrelated tabs, notifications, account data or credentials visible. Open the local HTML or actual local project view. Start the guided tour manually.
2. Choose a readable landscape viewport. The reference uses 1600 × 900 at 24 frames per second. Leave captions clear of important counts. The bundled video is silent and captioned. A short optional voice track can follow the supplied script.
3. If recording the actual project, capture real application states. When the original stress example is separate, label it as a fixture. Do not invent progress or silently replace a failed run with screenshots from another environment.
4. If the live repository differs from the reference, regenerate the report and revise the captions first. Preserve the adverse result. A changed outcome is valuable evidence.
5. Watch the entire export. Check the opening contrast, case switches, identity and access labels, persistent late record, final question and readability at laptop size. Verify the duration and actual encoded frames. Ensure the video can be viewed without a server or external assets.
6. Keep the final recording in a private handoff folder. Avoid committing raw recordings, solver databases or personal files. The supplied local reference MP4 is an example and can stay outside the project's tracked sources.

## 7. Day 10 afternoon | Independent release check

Use a clean checkout or extract the five original packages into a new temporary directory. Preserve the working repository. The supplied ZIP adds a single sibling directory. Build the actual repository's release candidate separately if it has changed.

- Run the baseline commands, prior bridges, all new integration cases, the actual frontend build, linting and type checking supported by the project. Report any unavailable check. Node executing TypeScript does not constitute static analysis.
- Run `npm --prefix day-9-10 run check` against the original expected evidence. In a disposable copy, regenerate the report. Compare evidence and HTML bytes with the baseline. Verify `examples/SHA256SUMS` from inside the new package. A checksum shows reproducibility only.
- Confirm `git diff --check`, inspect changed paths and ensure no secrets, raw IDs, temporary databases, browser profiles or logs appear. Ensure opening the HTML offline and using its controls requires no network or installation.
- Run three independent negative controls on temporary copies. Replace eligible population with the frozen denominator, disable the check that retains late history, then allow a checking job to dispatch again. Each should fail a specific behavioral test. Restore a known clean copy and rerun.
- Document how long a reviewer needs to reproduce the result, with their required runtime version. Avoid timing claims based on a virtual clock. Keep the first README screen focused on the missed row, the command and the limitations.

### Decide what you can honestly say

| Supported statement in the reference | Unsupported extension |
| --- | --- |
| The simulator reproduced one stale-snapshot miss | Fuse has a production defect or confirmed customer demand |
| A broader plan helped in one controlled timing window | Direct batching is universally safer |
| The scale experiment used 35 versus 70 attempted stops | End-to-end API usage, cost or latency fell by half |
| The child exited after the mock effect and recovery avoided an extra dispatch in this run | Exactly-once execution across remote systems |
| The pilot retained a late sent record | Recipient delivery was proved or an actual email was prevented |
| Two observed sweeps revealed a previously unreviewed membership | The account is guaranteed clean indefinitely |

The strongest residual race is the interval between the final visibility check and a remote action. An enrollment can change inside that gap. An external provider may process a request after the client loses its lease. Readback helps investigate outcomes. It cannot create an atomic boundary between independent systems.

## 8. Final handoff

Return one concise report to the repository owner, with the following artifacts and evidence.

- Local run command, report link, recording, source locations and exact scope. Include the actual repository entry point, which components were already present and which were added.
- Per-suite results, four compatibility outcomes, repository integration results, browser checks, type-check status, negative controls and reproducibility evidence. List unrun items honestly.
- The three separate case summaries, owner-level exceptions, ongoing manual decisions, any unsafe outcome and the next justified action.
- The native-feature decision and product recommendation. A prior STOP means no feature pitch. A NARROW decision should lead with operational reporting. Under UNKNOWN, ask for a technical review of the assumptions.
- One short, unsent note asking for a 15-minute engineering walkthrough if appropriate. Use the draft in `demo/cto-note.md`. Do not claim interest, sponsorship or a guaranteed interview.

Report **LOCAL_READY** only when the actual integrated offline path satisfies the required acceptance checks. Use **HELD** when a safety assertion fails, required integration is absent or the evidence cannot support a claim. Use **DEFERRED** when an earlier decision excludes product work. A coverage case can correctly remain held in a locally ready build. Keep real-provider validation, native capability and demand as separate fields.

**End the 10-day sprint here.** Do not add another CRM, a production worker, a public deployment or autonomous messaging. The useful next step depends on what an authorized product owner or engineer can confirm about the specific gap.

## 9. Contracts to consult before adapting fields

- [Contact stops](https://docs.fuseai.com/api-reference/campaigns/stop-a-contact-across-campaigns) covers the effect on multiple enrollments, owner restrictions, the 50-ID limit and the distinct 404 causes.
- [Campaign leads](https://docs.fuseai.com/api-reference/campaigns/the-campaigns-leads-with-their-per-step-state) distinguishes membership and contact identity.
- [Campaign queue](https://docs.fuseai.com/api-reference/scheduled-sends/the-campaigns-send-queue-by-status) describes status buckets, pagination and sent-record semantics.
- [Rate limits](https://docs.fuseai.com/concepts/rate-limits) defines shared principal and surface limits, time windows and cooldown behavior.

The observed numbers, time offsets, coverage experiments, identity aliases and replay labels come from local project fixtures. They are not vendor performance measurements. If only this Markdown file was supplied, use the tables and acceptance cases above to reconstruct the missing fixtures and capabilities. Report the tests you actually ran.
