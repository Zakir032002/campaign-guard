# Day 2 decision

Implementation status **Offline milestone implemented**
Native decision **UNKNOWN**
Evidence source **UNTESTED** for native behavior
Next action — Confirm the native action path and prepare two operator-controlled trials.

| Trial | Status | Effect | Operator reporting |
| --- | --- | --- | --- |
| H, both owners available | Unexecuted | UNKNOWN | UNKNOWN |
| O, native access loss | Unexecuted | UNKNOWN | UNKNOWN |

Both trials need an authorized Salesforce test org, an isolated Fuse workspace, two disposable test owners, an identified runtime actor, a reviewed rule, an outbound block and an agreed observation window. Missing observations include eight independent active baselines, a correlated win and execution in UTC, a still-open negative control, complete independent member and queue reads and a complete ordinary operator view. Trial O additionally needs a reversible access restriction on the actual native path, independent evidence that the restriction took effect and confirmation of restoration. There are no native timestamps or run aliases.

## Synthetic evidence

| Case | Verified / known targets | Accepted / attempted writes | Outcome |
| --- | --- | --- | --- |
| Healthy | 3 / 3 | 3 / 4 | One no-match for C2 in P1. Controls retained their membership states. |
| B unavailable | 1 / 3 | 1 / 2 | M2 and M3 unresolved. B had no writes. |
| A unreadable | 2 / 3 | 3 / 4 | Accepted request for A with M1 unverified. |
| Stale snapshot, direct | 4 / 4 | 4 / 4 | M9 found through independent post-state. |
| Stale snapshot, baseline matches only | 3 / 4 | 3 / 3 | M9 remained active in a fresh lab with the same extra enrollment. |
| Late dispatch | 3 / 3 | 3 / 4 | Q-M2 still visible after its enrollment stopped. |
| Injected collateral stop | 3 / 3 | 3 / 4 | Observed stop of M4 caused UNSAFE. |

The strongest competing explanation is that Fuse already has an appropriately authorized cross-owner native path with adequate exception reporting. Creator identity, team visibility and REST ownership restrictions do not settle that question. Customer demand remains unknown.

First confirm the native graph inputs and runtime actor in the approved environment. If the graph and delivery isolation are confirmed, run H with the eight disposable memberships and an open-opportunity control. Then repeat with fresh equivalent records for O and a proved native restriction on B. Stop if isolation, attribution, observation access or permission to use the restriction cannot be established. Keep reviewer readback separate from the normal operator view.

## Local implementation limits

The process-local replay store retains completed outcomes, including partial results, and only holds newer state within the session. It has no cross-process durability or eviction. A newer revision can prevent subsequent writes from an older run, while an already invoked write can finish. The simulator provides aggregated reads, fixed aliases and deterministic interleaving. Real pagination, latency, identity joins, rate limiting, authorization and delivery evidence are untested. Local control verification covers observed membership state because the simulator input lacks a baseline queue snapshot for controls. Reviewed JSON records carry operator assertions and need independent provenance review. No production or delivery-system action occurred.

When a Salesforce opportunity closes, can one native rule stop existing prospecting across two owners, preserve onboarding, and identify the contacts still exposed if one owner loses access?
