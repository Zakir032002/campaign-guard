# Day 10 release handoff

**PUBLIC_READY for the synthetic demo.** Native Fuse capability and customer demand remain UNKNOWN. Salesforce and Fuse live validation remain UNTESTED. The sprint ends with evidence for a technical discussion. It confers no authority to act on campaigns.

[Interactive demo](https://zakir032002.github.io/campaign-guard/) · [90-second walkthrough](https://zakir032002.github.io/campaign-guard/walkthrough.mp4)

The deployment workflow downloaded both public files without authentication and matched their SHA-256 hashes to the reviewed build. An independent signed-out Chromium run checked filters, JSON export, the mobile layout, all 12 tour scenes, and video playback. [Deployment](https://github.com/Zakir032002/campaign-guard/actions/runs/50491024202) · [Browser verification](https://github.com/Zakir032002/campaign-guard/actions/runs/50491285199)

## Recovery and demonstration

The distinct five-owner replay follows one local worker exit, recovery from disk and loss of R5 access. The restart has 34 of 42 verified and all eight unresolved targets under R5. Recovery reaches 42 of 42 while retaining L51 and one manual identity decision. These are virtual replay times and simplified reads.

In the actual two-owner Day 6 path, exit 85 left CHECK, zero effects and zero first-batch calls. M1 remained unresolved. Exit 86 left CHECK after a simulated effect. Independent readback confirmed M1 and the first batch still had one call. This establishes the observed recovery behavior in these fixtures. It supplies no exactly-once external guarantee.

Run `npm --prefix day-9-10 run demo` and then `npm --prefix day-9-10 run day10`. The movie opens with the missed-row comparison. It moves through all four experiments, shows the separate recovery timeline and ends with the actual Day 8 discovery and pending approval. The viewer must opt in to the interactive tour. The movie is silent, captioned and bound to the dashboard hash in `.local/recording.json`.

## Release verification

The local checks exercised the supplied reference assertions and the actual project path. Headless Chromium checked desktop and phone widths, tabs, owner and disposition filters, the full JSON download, all 12 scenes, keyboard pause/resume, and Escape. An isolated loopback server served the saved HTML bytes because the managed browser blocks file navigation. That server supports no write routes. The HTML artifact is self-contained. No page requested an external origin.

| Suite | Passed | Failed or skipped |
| --- | ---: | ---: |
| Days 1–2 | 58 | 0 |
| Days 3–4 | 24 | 0 |
| Days 5–6 | 62 | 0 |
| Days 7–8 | 80 | 0 |
| Days 9–10, including seven release regressions | 64 | 0 |
| Total | 288 | 0 |

All four bridges and four TypeScript checks passed. The seven added tests reproduced failures in stop receipt timing, read receipt timing, stale and delayed requests, expired quota charges, and newly discovered campaign activity. All seven passed after the fixes. The clean release run used Node 24.22.3 and `bash scripts/verify-release.sh release` after installing the pinned development dependencies. GitHub Actions passed on the reviewed main commit, `221978cd2ff84da83c5dd8b50d8b0af5bc3142cd`. [Verified release run](https://github.com/Zakir032002/campaign-guard/actions/runs/50482552733)

| Deliberate regression in a disposable copy | Observed assertion failure |
| --- | --- |
| Replace the eligible population with the frozen count | Before-dispatch trial reported 42 where the oracle required 43 |
| Remove the persisted late-history guard | Removing a late record no longer raised `ERASED_LATE_HISTORY` |
| Allow a CHECK job to dispatch again | First-batch attempts across exits 84, 85 and 86 changed from `[1,0,1]` to `[1,1,2]` |

The reference checksum manifest verified both the checked-in evidence and HTML after regeneration in a disposable checkout. Two reports built from the same project capture produced identical JSON and HTML. The private project manifests bind those outputs and the separate movie. FFprobe confirmed 1600 × 900 at 24 fps, 2,160 frames, and a 90-second duration. FFmpeg successfully decoded the full output. Each of the 12 visual states was reviewed.

## Remaining risk and next justified action

A new member can appear after final validation, and an independent provider can finish an earlier request after the local lease expires. Two sweeps can reveal observed gaps. They cannot make the action atomic or prove permanent coverage. The benchmark assumes a trusted existing campaign list and reports attempted stops only. Neither late activity nor stopped status proves delivery or causation.

The project reader is scoped to the known simulator fixture. Local receipt hashes and checksum manifests detect binding and replay errors. They do not provide signatures or data-plane attestation against an operator who controls the capture. A crash between output writes can produce a transient mixed set of files, so verify the manifest when exchanging them. Firefox, Safari, live authorization, Salesforce delivery and Fuse request semantics were outside this release check.

Ask an authorized Fuse engineer to review the effect boundary and readback assumptions. In any separately approved read-only investigation, establish what owner-scoped evidence, queue history and enrollment discovery the real integration can expose. The draft request remains unsent. The public deployment contains only the synthetic dashboard and recording.
