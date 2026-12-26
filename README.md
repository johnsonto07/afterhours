# After Hours

A browser-based DJ simulator. Play a set into it and a room full of low-poly people listens, waits, dances, films, loses the beat and comes back.

After Hours hears one signal: your master mix. It estimates tempo, how evenly kicks are spaced, and when bass leaves and returns. It cannot identify tracks, see individual decks, find exact phrase boundaries or know what you meant to do. It works best on house and EDM with a clear kick. Broken beats, swing-heavy tracks, live drums and beatless music often show no tempo, and the crowd then reacts more softly.

## Run it

The site is plain static files. From the folder with `index.html`:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000 in a current browser. On Windows, use `py` in place of `python3`. No install, account or API key is needed.

## Audio

- **Mic or line in.** Put your laptop mic near a speaker, or pick an input that carries your master mix. A connected DDJ-FLX4 does not guarantee that the browser can see its master output. Keep headphone cue out of the signal. After Hours never plays your input back.
- **Audio file.** Play, pause, seek, change volume or swap files. Files stay on your computer.
- **Silent demo.** Simulated steady, drifting, breakdown and silent signals.

Live audio needs HTTPS or localhost. Nothing is recorded or uploaded. Set summaries and timelines are kept in this browser and can be exported or deleted from the dashboard.

Keys during a set: `H` hides the HUD, `F` is full screen, `B` bookmarks, `Esc` shows the controls.

## Development

Node 20 or newer is needed only for tests and tools.

| Task | Command |
| --- | --- |
| Install test and vendor tools | `npm ci` |
| Run the site | `npm start` |
| Unit tests | `npm test` |
| Browser checks (first run `npx playwright install chromium`) | `npm run test:browser` |
| Renderer statistics | `node scripts/profile.mjs auto`, or `HEADED=1` for your real GPU |
| Rebuild `vendor/three.js` after changing its version | `npm run vendor` |
| Score labeled blends | `npm run evaluate -- labels.json` |

There is no build step for the site. `vendor/three.js` is a committed bundle of the Three.js version pinned in `package.json`.

To deploy, serve the repository root over HTTPS. On GitHub Pages, publish the root of `main`. On Vercel, choose Other with no build command. Every URL is relative, so a project subpath works.

## How it fits together

Data moves one way. Nothing about the simulated crowd feeds back into the analysis.

1. `src/input.js` opens a mic, file or demo. `src/audio/worklet.js` measures fixed 10 ms windows with `src/audio/features.js`, using audio-clock time. Browsers without AudioWorklet use a ScriptProcessor fallback with the same code.
2. `src/analysis/` turns measurements into tempo, confidence, pulse regularity and sections.
3. `src/sim/crowd.js` steps each dancer at 30 Hz with seeded randomness.
4. `src/session/` owns a set: logging, goals, career, feedback and storage.
5. `src/render/` draws the room with interpolation, in 3D (`stage.js`) or 2D (`flat.js` with `src/warehouse.js`). `src/audio/crowd-sound.js` has its own output and never reaches the analyser.
6. `src/ui/` and `src/main.js` are the interface.
7. `src/eval/` and `docs/model-interface.md` cover transition evaluation.

`src/energy.js` is the first version's estimator. It stays as a tested baseline for the evaluation.

## Assets

People, rooms and textures are generated in code. Crowd murmur, cheers and whistles are synthesized in `src/audio/crowd-sound.js`, so there are no recordings to license. Three.js is under the MIT License, in `vendor/three.LICENSE`.

See [PROGRESS.md](PROGRESS.md) for test results and known limits.
