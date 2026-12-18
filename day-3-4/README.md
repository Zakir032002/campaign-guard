# Campaign Guard | Days 3 and 4

The Day 2 native decision remains **UNKNOWN**. This package adds a read-only path from a scoped Salesforce-style update to an expiring membership preview. It imports the parent fixture contract and uses the parent decision policy. The earlier in-memory stop executor is outside this path.

The attached ZIP contained the Day 1 and Day 2 kit only. The Day 3 and Day 4 directory, implementation and tests were reconstructed from the attached brief's fallback. The 32 described starter tests were unavailable.

Run from the parent repository with Node 24.12+ on the 24.x line.

```sh
npm --prefix day-3-4 ci --ignore-scripts --no-audit --no-fund
npm run check
npm --prefix day-3-4 run check
npm --prefix day-3-4 run bridge
npm --prefix day-3-4 run demo
npm --prefix day-3-4 run replay
```

The install is for pinned development types and the TypeScript checker. Runtime commands have no external dependencies. `day3` and `day4` generate four artifacts under ignored `reports/`. The bridge compares the new normalization path with the parent fixture through a read-only check.

The explicit `npm --prefix day-3-4 run day4 -- --reviewed` mode reads only `day-3-4/private/session.json`, at most 64 KiB, and replaces reports under `reports/reviewed/`. It never contacts a provider. Invalid explicit input leaves a held reviewed result and exits nonzero. See the [capture template](templates/reviewed-replay.md) for the schema.

- [Day 3 source and ledger](docs/day-3-source.md)
- [Day 4 preview and decision](docs/day-4-preview.md)
