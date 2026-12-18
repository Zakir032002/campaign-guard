# Campaign Guard · Days 9 and 10

**The cached plan verified all 42 reviewed stops. L-NEW stayed active.** In this isolated five-owner test, the scorer knew there were 43 eligible enrollments. The actual two-owner operator report keeps its reviewed denominator and unreviewed discoveries separate. Native Fuse capability and customer demand remain UNKNOWN.

Use Node 24.12 or later on 24.x. From the repository root:

```sh
npm --prefix day-9-10 run demo
npm --prefix day-9-10 run day9
npm --prefix day-9-10 run day10
```

`demo` runs the isolated collection and builds `.local/operator.html` and `.local/operator.json`. `day9` only reads and validates that fixed capture. Missing, stale or inconsistent evidence replaces the report with a visible hold. Open the saved HTML in a browser with local-file access. Its filters, tour and full-report JSON export need no external resources and confer no provider permission. `day10` uses locally installed Chromium, FFmpeg and ffprobe to capture a captioned 90-second movie under `.local/`. Recording provenance links the video to the exact dashboard bytes.

```sh
npm run check
npm --prefix day-3-4 run check
npm --prefix day-5-6 run check
npm --prefix day-7-8 run check
npm --prefix day-9-10 run check
```

The static checks reuse the earlier pinned TypeScript installation. For the standalone example, use `reference` or `reference:check`. Run `reference:regenerate` only in a disposable copy. The supplied reference HTML and snapshot remain separate from the project output.

[Day 9 operator handoff](templates/day-9-report.md) · [Day 10 release handoff](templates/day-10-release.md) · [Walkthrough](demo/walkthrough.md) · [Unsent engineering note](demo/cto-note.md) · [File inventory](examples/changed-files.md)
