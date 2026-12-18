# Day 9 operator evidence handoff

**SIMULATED.** Day 2 remains UNKNOWN. Day 8 was LOCAL_READY for the isolated worker. The operator application reads the actual Day 8 simulator capture and publishes a separate, local-only report. No report field gives permission to change an enrollment.

## Evidence path

`npm --prefix day-9-10 run demo` captures current pages and receipts through the actual worker and request gate. `run day9` rebuilds the report from the fixed local capture without opening SQLite or dispatching. The adapter binds OP1 revision 7, workspace lab, org ORG1, the approved plan fingerprint and both case-specific scan IDs. It independently regenerates the Day 4 preview from its scoped fixture, reconstructs paginated observations from their scopes and matching request permits, reuses the Day 8 evaluator, and compares the recalculated results with the reported aggregates. Reused rounds, wrong-scope reads, missing pages in a group marked done and contradictory aggregates are rejected. Valid incomplete evidence produces a scoped hold. Stale or invalid captures produce an empty held report.

| Two-owner evidence | Verified | Exception |
| --- | --- | --- |
| Healthy | 3 / 3 | Three controls stayed unchanged. M7 and M8 remain manual. The run used 57 requests including the worker. |
| Second sweep discovery | 3 / 3 | M9 is outside review. A/P1/S1 was seen in the first sweep and remains in history. Coverage is held. The run used 58 requests including the worker. |
| Pending approval on the last page | 2 / 3 | M1 remains unresolved when that page becomes clean on the second sweep. M2 is a different campaign. |
| Owner B unavailable | 1 / 3 | M2 and M3 stay unresolved. M5 and M7 lack complete observations. |
| Control drift | 3 / 3 | M4 changed and M7 was unobserved. The report puts the safety incident first. |

The dashboard separates scoped verification, historical late records, protected observations and ongoing manual decisions. Owner and disposition filters affect only the visible rows. The full export keeps its original scope, cutoff and audited request references. Historical sent records do not establish recipient delivery.

## Five-owner results kept separate

| Lab setup | Cached | Direct |
| --- | --- | --- |
| No change | 42 / 42 | 42 / 42 |
| L-NEW joins before dispatch | 42 / 43 | 43 / 43 |
| L-NEW joins after dispatch | 42 / 43 | 42 / 43 |
| Unreviewed protected sibling | 42 eligible stops and one unintended stop | 42 eligible stops and one unintended stop |

Each branch used a fresh Day 7 quota ledger. The control used 35 cached attempts and 70 direct attempts, including 28 direct no-matches. Inventory, preflight, retries and reconciliation costs are excluded. The scorer knows the test population. The actual pilot reports eligible population unknown.

The actual approved worker issued zero stop requests covering A/P1/C1 when an unexpected sibling appeared before preflight. A separate injection after preflight reproduced the residual race. The new sibling stopped and both sweeps kept the pair held. This is an isolated adverse observation.

The integrated verification rejected missing, duplicate and cross-owner targets, reused scans, pre-request reads, wrong-tenant pages, mismatched permit references, unknown response labels and unbound policy versions. A dropped final sent page preserved the earlier late record while holding M1. A dropped final approval page held M1 while M2 stayed verified. The reference and browser zero-target trials report `NO_TARGETS`, and the existing worker continues to require a nonempty separately approved execution plan. The protection and access states stay visible even when every reviewed target is verified.

## Changed paths

- Parent integration is additive in `day-7-8/lab/project-scenarios.ts`, `day-7-8/src/scan-store.ts` and `day-7-8/src/integrated-evidence.ts`. These expose sanitized packet evidence and leave default Day 8 outputs intact.
- The new project path is `day-9-10/src/{project-cli,project-report,report-source}.ts` with `web/project.{html,css,js}`. The reference source, UI and golden outputs remain available.
- `lab/experiment.mjs` accepts a per-branch quota meter. The new project harness, Chromium runner and declaration are in `lab/`. `checks/integrated.test.mjs` exercises the actual evidence path.
- The milestone adds its package configuration, README, two filled handoff reports and recording workflow. The root README links to the milestone. The bundled example movie and newly generated private artifacts are ignored by Git.
