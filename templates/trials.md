# Day 2 native trial ledger

Maintain separate ledger entries for the healthy test and the test of native access loss. Both require a sanctioned Salesforce test org, approved Fuse workspace, explicit permission, disposable records, two test owners, confirmed runtime actor and verified outbound block. Document the reviewed rule version, agreed UTC window and expected outcomes privately.

| Alias | Baseline membership and queue | Expected | Final membership and queue | Operator visibility | Evidence alias |
| --- | --- | --- | --- | --- | --- |
| M1 | Active, scheduled | Stop for A | | | |
| M2 | Active, scheduled | Stop for B, or proved denial in outage | | | |
| M3 | Active, awaiting approval | Stop for B, or proved denial in outage | | | |
| M4 | Active, scheduled | Preserve onboarding | | | |
| M5 | Active, scheduled | Preserve expansion | | | |
| M6 | Active, scheduled | Preserve unrelated contact | | | |
| M7 | Active, scheduled | Hold ambiguous contact for review | | | |
| M8 | Active, scheduled | Hold mixed campaign for review | | | |

Verify negative controls using an opportunity that stays open. Record late dispatch, evidence of attribution, independent queue and membership pagination, operator visibility, and the strongest competing explanation. For the access-loss test, prove that the restriction affected the native action. Record the exposure window, recovery and restoration privately.

## Import format

Use the structural examples under `examples/`. Enter real observations only in `private/healthy.json` and `private/outage.json`, with no customer identifiers or raw output. Keep three distinct alias types for the trial, event and execution. Use the respective T-, EV- and RUN- prefix followed by one to nine digits. Each alias must differ between the two trials. UTC timestamps use ISO 8601 with milliseconds and Z, or null for missing measurements. Keep each of M1–M8 exactly once. Use null for unknown booleans on queue observations. For `controlQueueChanged`, target rows M1–M3 use null and control rows M4–M8 use the independently observed change or null if unavailable.

`after: "blocked"` means independent permission-denial evidence for B on M2 or M3 in Trial O. Use `active` for a readback that still shows active membership without that denial evidence. Use `visible: "missing"` only when the ordinary operator view was completely inspected and omitted a relevant outcome. `negativeControl` accepts `unchanged`, `changed` or `unknown`. `recovery` accepts `automatic`, `operator_assisted` or `untested`. `restoration` accepts `confirmed` or `untested`. Healthy records use `untested` for recovery and restoration. Evidence source `AUTHORIZED_NATIVE` requires actual authorized native observations and human review. Editing a simulation’s source label cannot establish provenance.
