# Day 8 reconciliation evidence

**SIMULATED.** Two independent sweeps join the immutable reviewed membership scope to owner inventory, campaign lead IDs and three separately paginated queue buckets. Accepted stop responses and Day 6 worker confirmations are not proof in this report. An acknowledgment supplies only the earliest usable read time. An uncertain request supplies a conservative lower horizon and remains exposed while its effect may still be in flight.

| Case | Scoped result |
| --- | --- |
| Healthy | 3 of 3 verified, 3 preserved controls unchanged, 2 manual cases open |
| Lost B access | M1 verified. M2 and M3 unresolved. B's controls lack complete evidence. |
| Pending approval | M1 unresolved even when the second scan is clean. M2 and M3 verified. |
| Lost receipt | 3 of 3 independently verified after recovery, without an extra stop |
| New enrollment | 3 of 3 reviewed stops verified. M9 unreviewed, one original-pair late record retained, two manual cases open. Coverage held. |
| Quota exhaustion | B completes. A remains unresolved at the bounded cutoff. The disk-resume test continues A read-only without refetching its committed pages. |
| Control drift | M4 changed and M7 lacks a matching lead. The original target denominator remains three. |

The scan checkpoint stores the page number, generation, claim version, pagination shape, request time and finish time. Retries resume from the uncommitted page. A broken shape, overlapping row or wrong-scope response cannot become an empty success. A restarted group retains earlier trusted positive observations and can still carry a drift hold. Each page uses the same campaign quota that dispatched stops. The healthy integrated run used 57 requests, including 9 worker requests and 48 scan pages. The M9 discovery used 58. These totals describe local attempts only.

## Day 9 handoff

Use the generated JSON fields `scope`, `reviewDigest`, `receivedAt`, `cutoff`, `jobs`, `audit`, and `results`. Member rows in `results.details` carry owner, campaign, contact, classification, per-round observations and reasons. `verified` uses the original reviewed denominator. Show `unreviewed`, `newCampaigns`, `sightings`, `gaps`, `owners`, `lateSentRecords`, `unreviewedActivity` and `uncertainSentTime` separately. Display the UTC evidence cutoff and use labels such as “observed stopped through cutoff,” “unresolved,” “unreviewed enrollment,” “late sent record” and “manual review open.” A historical send could represent a manually completed action. It is not proof of recipient delivery.

Two paginated scans do not provide a transactional snapshot or remove the race between the last observation and the next provider change. The simulated quota can be stricter than an upstream allowance because unused and ambiguous reservations remain charged. The ledger is retained for the finite replay session. Eviction and distributed clock coordination would need separate design before production. Native capability and customer demand remain UNKNOWN. Day 9 interface work is outside this milestone.
