# Campaign Guard | Days 5 and 6

The local execution path uses the actual Day 4 ledger and preview. The Day 2 product verdict remains **UNKNOWN**. The integrated path operates only on an isolated SQLite provider. A Day 4 preview alone releases no jobs.

Use Node 24.12+ on the 24.x line. The runtime has no external dependencies. Static checking uses the pinned tools from Day 3 and Day 4.

```sh
npm --prefix day-3-4 ci --ignore-scripts --no-audit --no-fund
npm run check
npm --prefix day-3-4 run check
npm --prefix day-5-6 run check
npm --prefix day-5-6 run demo
```

The Day 5 and Day 6 commands write JSON and Markdown in the ignored `day-5-6/reports/` directory. Clean repeated runs reproduce the artifacts. The separate `test:reference` and `reference` scripts run the standalone kit in isolation. The bridge explicitly reports a missing parent.

## Persistent synthetic session

```sh
npm --prefix day-5-6 run session -- status
npm --prefix day-5-6 run session -- review
npm --prefix day-5-6 run session -- run
npm --prefix day-5-6 run session -- revoke
```

The fixed lab session uses only the three configured synthetic membership aliases. Review initializes a disposable parent ledger if the session is new, performs a separate review action, and commits the approval and jobs without dispatch. The same review keeps its original expiration. Run opens the existing databases, drains eligible work once, and never reseeds. Status uses a read-only snapshot of the outbox. Revocation fences unsent work across restarts. It preserves independent observation for a request that may already have begun. The two-minute lab approval advances across invocations.

The session is under ignored `private/lab-session`, with owner-only directory and file permissions. Session commands accept no arbitrary paths, digests, modes, credentials, URLs or customer records. A partially initialized session stays held. The drill uses independent process exits and temporary directories, separate from the persistent command session.

- [Day 5 batches and safety cases](templates/day-5-batches.md)
- [Day 6 recovery and database design](templates/day-6-recovery.md)
