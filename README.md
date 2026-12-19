# Campaign Guard

**A simulation of what happens to scheduled outreach after a Salesforce win.** In the five-owner experiment, all 42 reviewed enrollments stopped. A 43rd enrollment arrived before dispatch and stayed active. The dashboard shows when a fresh lookup helps and when even that lookup is too early.

[**Open the interactive demo**](https://zakir032002.github.io/campaign-guard/) · [**Watch the 90-second walkthrough**](https://zakir032002.github.io/campaign-guard/walkthrough.mp4)

## Run the final demo

Use Node.js 24.12 or later on 24.x. Run this from the repository root.

```sh
npm --prefix day-9-10 run demo
```

Open `day-9-10/.local/operator.html` and choose **Tour · 90s**. The report runs offline with synthetic data. It needs no credentials.

- **Coverage test** compares four scenarios in a five-owner simulation where the scorer can see every enrollment.
- **Recovery replay** shows how the simulated loss of one owner’s access affects the verified count.
- **Pilot evidence** follows the integrated two-owner worker. Inspect the second sweep and pending approval cases. Total account coverage remains unknown.

[Demo details and checks](day-9-10/README.md) · [Release notes and limitations](day-9-10/templates/day-10-release.md)

## Verify the release

The verified release passed **288 runtime tests with zero failures or skips**, along with all four TypeScript checks and four integration bridges. [GitHub Actions release run](https://github.com/Zakir032002/campaign-guard/actions/runs/50482552733)

Run `bash scripts/verify-release.sh demo` to build the dashboard and compare two reports from the same capture. This check needs only Node and Bash. To run all five packages on Linux, install the locked development tools and use a working Chromium or Google Chrome executable.

```sh
npm --prefix day-3-4 ci --include=dev --ignore-scripts --no-audit --no-fund
bash scripts/verify-release.sh check
```

Run `bash scripts/verify-release.sh release` for the full check plus a 90-second walkthrough. This step also needs FFmpeg with libx264 and ffprobe. The movie and its manifest stay under `day-9-10/.local/`. The GitHub Actions workflow only publishes on a manual Pages request for an explicitly reviewed main commit.

## Days 1 and 2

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
