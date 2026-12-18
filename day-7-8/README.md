# Campaign Guard | Days 7 and 8

The integrated entry point is `src/project-cli.ts`. It drives the actual Day 5 and Day 6 approved outbox worker using `src/worker-adapter.ts`. A quota permit confers timing permission only. Preview, approval, authorization, fencing and recovery remain in the earlier modules.

Use Node 24.12+ on the 24.x line. Install the earlier locked development tools for static checks. Runtime commands use no external dependencies or network.

```sh
npm --prefix day-3-4 ci --offline --ignore-scripts --no-audit --no-fund
npm run check
npm --prefix day-3-4 run check
npm --prefix day-5-6 run check
npm --prefix day-7-8 run check
npm --prefix day-7-8 run demo
```

The separate `day7` and `day8` scripts generate Markdown and JSON in ignored `day-7-8/reports/`. The `reference` and `test:reference` scripts run the standalone demo and tests if the parent packages are unavailable. Both are explicitly SIMULATED. No command accepts live credentials or enables live writes.

The day-by-day notes describe the [request mapping and scheduling result](templates/day-7-scheduling.md) and the [reconciliation rules and Day 9 handoff](templates/day-8-reconciliation.md). Reports and isolated SQLite state are local artifacts. File-backed tests reopen the actual outbox, reservation ledger and scan checkpoints without reseeding the provider.
