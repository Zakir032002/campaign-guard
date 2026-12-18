# Day 6 recovery evidence

**LOCAL_READY** for the isolated simulator. Day 2 native decision **UNKNOWN**. Salesforce and Fuse **UNTESTED**. Day 7 execution **HELD** pending separate authorized evidence.

| Crash point | Local phase at restart | First-batch requests across both processes | Final unresolved |
| --- | --- | --- | --- |
| Exit 84 after claim | CLAIMED | 1 | None |
| Exit 85 after marker | CHECK | 0 | M1, observed active |
| Exit 86 after provider commit | CHECK | 1 | None |

Exit 86 left one independently committed effect, zero verified memberships and three unresolved members before restart. The replacement read A before advancing two untouched B jobs. It ended with three total requests, three observed stops, and no second request for M1. Only two acceptances were recorded locally. Exit 85 started with the same CHECK state but no provider effect. Recovery held M1 and let the two B jobs finish. A verification read can show a stop without identifying the actor who caused it.

A forced failure after the first job insertion left zero execution intents, jobs and audit entries when reopened. Independent enqueuers under different delivery aliases produced one intent and three jobs. A conflicting approval with a job in CHECK withheld the unstarted jobs and preserved read-only observation. Delayed preflight claims could not mark after expiry. A request already handed off could commit late while the old receipt was rejected. Explicit recheck then confirmed the observed state without sending again.

## Schema and transaction boundaries

| Data | Guarantee |
| --- | --- |
| Intents | Unique run key per workspace, organization, opportunity and source revision. First review and plan binding are retained. Conflicts and revocation fence new dispatch. |
| Jobs | Unique operation hash over the binding and owner/contact/campaign/member pairs. Immutable body, phase, lease expiry, generation and attempt count. |
| Attempts and observations | Dispatch markers, sanitized accepted or refused replies, and separately timed per-member read evidence. A missing receipt records uncertainty. |
| Audit and pauses | Append-only transitions with previous and next phases. Cooldowns are namespaced by workspace, organization and acting owner. |

Outbox writes run in short BEGIN IMMEDIATE transactions with SQLite WAL, foreign keys and FULL synchronous commits. Approval acceptance writes the execution intent, jobs and audit together. Claim and dispatch marking are independent transactions. The worker samples the injected clock after acquiring the write lock and on receipt, and checks phase, generation, payload and lease. The known refusal and owner cooldown commit together. Provider reads and effects occur outside the outbox transaction, on a separate simulator connection and database. No transaction spans the Day 4 ledger and the provider.

## Remaining limitations

The final app-side validation cannot lock external membership state. The remaining window includes authorization changes, new enrollments or lease expiry while a request is in flight. There is no demonstrated provider-side conditional write or idempotency key. Recovery deliberately holds a possibly unattempted request after an ambiguous marker. SQLite and wall-clock leases were tested on one machine. Distributed crash recovery, complete rate-budget scheduling, live authorization and delivery remain untested.

Before Day 7 execution work, obtain separate authorization and verify per-owner identity, pagination, queue freshness and the contact-wide effect boundary in a read-only sandbox. Keep owner scheduling separate from evidence that the product gap exists.
