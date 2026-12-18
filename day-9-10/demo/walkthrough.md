# Campaign Guard · 90-second engineering walkthrough

All scenes are local simulation. The coverage comparison, five-owner recovery fixture and actual two-owner Day 8 run appear separately. The app derives captions from the same normalized evidence it displays. The cue times come from `cues.json`.

| Time | Scene | What to point out |
| --- | --- | --- |
| 00–08 | The missing enrollment | Cached 42 reviewed stops with 43 eligible in the lab scorer. L-NEW stays active. |
| 08–16 | Control run | Both stop the same reviewed population. 35 and 70 are attempted stops. |
| 16–24 | Change one fact | An arrival before dispatch changes the result for direct batching. |
| 24–31 | Move the timing | Both miss the same enrollment after dispatch. |
| 31–39 | Test the downside | Both unguarded branches stop a protected sibling. The actual worker vetoes the pair before dispatch. |
| 39–47 | Separate recovery run | Show the five-owner frozen review and preserved controls. |
| 47–54 | Crash after effect | An effect has occurred in the simulator, with no durable receipt. |
| 54–61 | Recover from disk | R5 accounts for the eight unresolved targets. |
| 61–68 | Keep the incident | L51 appears in the replay during the access gap. |
| 68–75 | Restore access | The historic record and open manual decision survive full target verification. |
| 75–83 | Two-owner pilot | Actual Day 8 verifies three reviewed rows while M9 is unreviewed. |
| 83–90 | Question for Fuse | Which current workflow exposes a pending approval after a win? |

Generate fresh project output with `npm --prefix day-9-10 run demo`. Rebuild from the existing capture with `run day9`, then record with `run day10`. The saved report is self-contained and has no outbound request capability. The capture runner uses a fresh headless profile, exclusively local loopback navigation, and 1600 × 900 at 24 fps. It verifies the dashboard hash before and after capture and decodes all frames with FFmpeg. The private output folder holds the movie and its recording manifest. These scenes do not measure live latency or prove delivery.
