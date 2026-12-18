# Campaign Guard | Days 1 and 2

An offline engineering milestone for selective stops when a Salesforce opportunity is won. The simulator tests stop coverage and independent verification for two campaign owners. The native Fuse decision is **UNKNOWN** pending authorized observations.

Use Node.js 24.12 or later on the 24.x line. The project has no external dependencies.

```sh
npm run check
npm run demo
node src/demo.ts --json
```

The check runs the original 29 tests and the milestone tests, generates five files under `reports/`, and checks the default inventory, scenarios and decision. Use `npm run day1` and `npm run day2` to regenerate their reports separately. Default commands use synthetic and unexecuted evidence regardless of credential variables or private files.

For operator-reviewed evidence, `npm run day1 -- --reviewed` reads `private/capabilities.json`. `npm run day2 -- --reviewed` reads `private/healthy.json` and `private/outage.json`. These modes write under `reports/reviewed/`. Missing or invalid trial evidence exits nonzero and invalidates any prior reviewed decision. Never place real evidence, credentials or raw logs in the repository.

- [Day 1 findings](docs/day-1-capabilities.md)
- [Day 2 decision](docs/day-2-decision.md)
- [Capability template](templates/capabilities.md)
- [Trial format and preflight](templates/trials.md)

The CLI writer exists only in the in-memory lab. The default executor sessions are scoped to each provider object. Use `createSession()` for explicit replay tracking across calls in one process. Both retain uncertain outcomes and avoid repeated writes. The native trial validator checks reported evidence and prevents incomplete or simulated records from driving a positive decision. The operator remains responsible for provenance, containment and permission.

Generated reports and private evidence are ignored by Git. Node runs erasable TypeScript directly. Runtime tests are separate from static type checking.

## Days 3 and 4

The [read-only preview milestone](day-3-4/README.md) adds the scoped Salesforce boundary, durable local intent ledger and expiring membership preview. Run `npm --prefix day-3-4 run check` after installing the pinned development dependencies listed there.

## Days 5 and 6

The [isolated execution and recovery milestone](day-5-6/README.md) adds explicit synthetic review, owner-scoped stop planning, a durable outbox and read-only recovery. Run `npm --prefix day-5-6 run check` after installing the pinned Day 3 and Day 4 development dependencies.

## Days 7 and 8

The [quota, deadline and reconciliation milestone](day-7-8/README.md) meters the actual approved simulator worker and gathers two independent readback sweeps. Run `npm --prefix day-7-8 run check` with the pinned Day 3 and Day 4 development tools installed.

## Days 9 and 10

The [final operator milestone](day-9-10/README.md) shows the stale-snapshot counterexample, the separate recovery replay, and the actual two-owner evidence. Run `npm --prefix day-9-10 run demo` for the self-contained read-only dashboard. The native decision remains UNKNOWN.
