# Progress

Last updated December 26, 2026.

## Implemented

- **V2, listening and flow.** Mic or line input, local files, silent demo, setup with signal check, performance HUD, recap, dashboard, diagnostics, local storage with export and delete.
- **V3, crowd.** Seeded agents with friends, taste, patience, trust, fatigue and reaction delay. Eleven states, blended poses, exits through aisles, five regulars, synthesized crowd sound.
- **V4, rooms.** Five 3D rooms, jointed people near the booth, shader-driven crowd behind them, intro, adaptive resolution, 2D fallback.
- **V5, dashboard, practice and career.** Trends, filters, clickable timeline, replay from the original file, three exercises, six gigs with reputation and a separate reset.
- **V6, evaluation.** Labeling lab, feature windows, leave-one-pair-out scoring, two heuristic baselines, a model interface. Training and validation are pending. There is no trained model.

## Evidence

Run in a Linux container with Node 22 and headless Chromium 159. No GPU, controller or real music was available.

| Check | Result |
| --- | --- |
| Unit tests | 40 of 40 pass, including the original regression test |
| Browser checks | 47 of 47 pass, served from a project subpath |
| Tempo at 100, 124 and 140 BPM after 12 s | Within 2 BPM, from synthetic measurements and synthetic audio with a bassline |
| Tempo from a WAV file and a simulated mic after 12 s | 124 for a 124 BPM source |
| 30 and 60 FPS with the same input | Identical samples and events |
| Synthetic blends, current heuristic | Missed 0 of 18 rough. False alarms on 0 of 18 clean and 0 of 36 intentional |
| Synthetic blends, first version's heuristic | Missed 5 of 18 rough. False alarms on 0 of 18 clean and 36 of 36 intentional |

The synthetic blends were also used while tuning, so they show consistency, not real-world accuracy.

Rendering during a drop at 1280 x 800, automatic quality:

| Room | Draw calls | Triangles | People drawn |
| --- | --- | --- | --- |
| House party | 27 | 27k | 35 |
| Underground club | 29 | 71k | 162 |
| In the round | 29 | 108k | 400 |
| Warehouse | 30 | 173k | 1,980 |
| Outdoor festival | 31 | 678k | 19,950 |

Geometry counts were the same on a second visit to every room. One crowd step takes about 0.1 ms.

## Not met or not verified

- **Frame rate.** The 60 FPS laptop and 30 FPS low-setting targets are unmeasured. This machine draws in software at 90 to 390 ms a frame. Run `HEADED=1 node scripts/profile.mjs auto` and `low` on a real laptop.
- **Hardware and music.** Nothing has been tested with a DDJ-FLX4, Rekordbox, a real room mic or commercial tracks.
- **Browsers.** Only Chromium was tested. Safari and Firefox are untested.
- **Capacity.** The house party draws 35 of its 50 target and the underground club 162 of 250. Aisles, walls and furniture limit the space.

## Known limits

- Two kicks less than about 90 ms apart merge into one, so a tight flam reads as steady.
- Two tracks offset by exactly half a beat can look like ordinary eighth-note rhythm.
- Tempo needs 5 to 6 seconds of kicks, and longer after a seek.
- Half and double tempo stay ambiguous near 87 and 174 BPM. Diagnostics shows the alternative.
- The booth view holds still, so people behind the decks in the round are seen mostly in the intro.

## Next

1. The real-world test: record one clean and one rough version of the same blend, then an intentional breakdown, and play all three. The room should answer each differently.
2. Measure frame rate on a laptop.
3. Label at least 10 matched pairs and 10 intentional moments before considering a model.
