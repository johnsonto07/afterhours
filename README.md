# After Hours

A browser-based DJ practice room. Crowd motion and lighting respond to bass pulse regularity and silence. The energy meter is a visual estimate. It cannot identify tracks, judge phrasing or distinguish deliberate breakdowns from mistakes.

## Run locally

From the folder containing index.html, run `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000 in Chrome. On Windows you can use `py` instead of `python`. ES modules require a web server. No npm install, build step, API keys or backend required.

- **Visual demo** simulates steady, drifting and missing pulses silently.
- **Connect audio** uses a microphone near your speakers or an input carrying your master mix. If only the default device appears, grant permission, end the set and reopen the picker. Headphone cue audio should stay separate.
- **End set** releases the input. Analysis stays in the browser. No audio is stored or transmitted.

## Publish

Commit the extracted contents with index.html at the repository root. For GitHub Pages serve the root of your main branch. For Vercel use Other, no build command and the repository root as output. Use HTTPS for live audio.

## Code map

- index.html and src/style.css define layout and controls.
- src/main.js manages sessions, preview signals and the animation loop.
- src/input.js converts Web Audio samples into amplitude and low-frequency measurements.
- src/energy.js estimates energy from recent pulse intervals and silence.
- src/warehouse.js draws the room and crowd on a 2D canvas.

Run `node --test` with Node 20+ for the synthetic signal regression test. For a hardware check, connect a real master feed and compare a steady section, an intentional breakdown and a rough blend. Browser frame timing and microphone processing may affect results.
