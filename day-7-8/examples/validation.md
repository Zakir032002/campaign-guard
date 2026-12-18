# Reference verification | December 18, 2026

Offline starter validation using Node 24.24.0. No authenticated Fuse or Salesforce test was performed. User repository integration remains an assignment.

| Component | Runtime checks |
| --- | ---: |
| Original Day 1 and 2 starter | 29 |
| Original Day 3 and 4 starter | 32 |
| Original Day 5 and 6 starter | 44 |
| Day 7 and 8 starter | 65 |
| Total | 170 |

The new suite includes 24 budget and scheduling checks, four timing checks and 37 evidence checks. Two independent Node processes compete for one remaining SQLite permit. The three compatibility commands and deterministic replay check are separate from the runtime counts. Native TypeScript execution does not establish static type safety.

In two disposable copies, removing the local daily ceiling caused one failure. Ignoring approval-required rows caused two failures. The unchanged package passed the same suite. These negative controls cover the reference. Add the real transport-bypass test during integration.

The fixture results in offline-demo.json use isolated ledgers for each scenario. The bridge separately executes the earlier fake worker and validates the new evidence projection against its original targets. It does not connect admission to the earlier worker's internal calls. Do not present these outcomes as production throughput, customer demand or real cancellations.
