# Jingle Jam (Tatweer Misr Christmas 2026) — agent notes

4-lane rhythm game: snowflakes fall, press the lane button on the ring, in time with a full recording of Jingle Bells. The song always plays by itself; buttons only score. **Landscape 1920x1080** (stage scales to fit). Offline, no backend, no Firebase.

## Stack
SvelteKit 3 + Svelte 5 runes + Tailwind 4 + Vite 8, adapter-static (`ssr=false`, `prerender=true`). No `svelte.config.js` (config in `vite.config.ts`). Relative imports, no `$lib`.

## Run / build / test
- `npx -y pnpm@12.15.0 install` (pnpm 12 installed this repo)
- `npm run dev` · `npm run build` · `npm run preview` (http://localhost:4174). **Restart preview after every build**: it keeps serving the old file list, new hashed chunks 404 and the page stays blank.
- `npm test` (node --test, pure rules in `src/lib/logic.js`) · `npm run check` (svelte-check, 0/0)

## Structure
- `src/lib/logic.js` — song (public-domain Jingle Bells, Pierpont 1857, as note/beat text), chords, lanes (melody contour), chart (gold flakes on long notes, answer notes in 4-beat gaps, two-button notes in the chorus, loops for timers over 60 s), judge/expire, scoring, rush meter, rating, DEFAULTS. Pure + tested in `tests/logic.test.js`.
- `src/lib/audio.js` — plays the recording; its clock (smoothed, corrected for speaker delay) is the game clock. Falls back to the page clock and silence if there is no audio device. Presses must never make or change sound during a game.
- `tools/make-song.py` — renders `static/audio/jingle-bells.mp3` from the same notes as the chart. Re-run it after changing SONG, CHORDS, BPM or INTRO_BEATS. Tune public domain, instrument samples FluidR3 (MIT).
- `src/lib/stage.js` — canvas: lanes, flakes, rings, particles, snow. Geometry in `GAME` / `DEMO`, colours in `C`. The emblem in a flake never rotates (brand rule), only the arms do.
- `src/lib/store.js` — localStorage: `jj.config` (admin settings), `jj.plays` (play count).
- `src/lib/Admin.svelte` — password gate, key mapping, all settings.
- `src/routes/+page.svelte` — attract → how (try all four buttons, or `howSec`) → count → game → thanks. QA hook: `window.__jj()`.
- **Skin (approved design v3):** colours in `:root` in `src/app.css` and `C` in `stage.js`; images in `static/skin/`, cut from the event print files. Font Montserrat stands in for Fieldwork (see top of `app.css`).

## Game rules
- Perfect ±55 ms 100, Good ±130 ms 50, up to x2 at 50 combo. Gold flake x3. Rush meter full = 8 s Jingle Rush, everything x2.
- Stars: 85 % accuracy = 3, 55 % = 2. "Score to beat" is an admin option, off by default, memory only.

## Loading and offline (web)
- `src/app.html` holds a splash with a progress bar that shows before any script. `src/lib/preload` loads every picture and font listed by the build, then removes it. New files in `static/` are picked up by themselves.
- `src/service-worker.js` saves the whole game on the first visit, so the site then works offline. Off in the Windows app and in dev. `static/manifest.webmanifest` lets phones add it to the home screen.

## Conventions
- Touch or mouse works too: tapping a lane is the same as pressing its button (`press()` handles both).
- Keys use `KeyboardEvent.code` (layout independent, works with Arabic layout active). Default D F J K. PageDown/Escape can't be mapped.
- Admin: **PageDown**, backups Ctrl+Shift+A and 3 s long-press top-left corner. Esc = save & close.
- Hit timing: song time from `ctx.currentTime`, corrected by `e.timeStamp` queue delay and admin `offsetMs`.
- Idle (no key for `idleSec`, default 20) during play → attract. Thank-you returns after `thanksSec` (any key after 3 s).
- Saved admin settings override new DEFAULTS on a device: use Admin → Restore defaults → Save after retuning defaults.

## Windows app (Tauri 2)
- `src-tauri/`: full screen, no window frame, sound without a first click, WebView2 is not bundled: Windows 11 and updated Windows 10 already have it, and the installer downloads it only if it is missing. Close with Alt+F4.
- `.github/workflows/windows.yml` builds on every push to `master` (not for .md-only changes) or by hand from the Actions tab. Caches: compiled Rust crates (`rust-cache`), pnpm store, NSIS + WiX downloads. Keep `src-tauri/Cargo.lock` committed: changing it rebuilds the crates.
- The installers (`.exe` per user, `.msi` for all users; use one, not both) are in the run's artifact, `jingle-jam-windows`. Optional repository secret `ADMIN_PASSWORD` sets the admin PIN; without it the default is used.
- On a Windows PC: `npm run app`.

## Env / secrets
`.env` (gitignored) → `PUBLIC_ADMIN_PASSWORD` (default 2013), declared in `src/env.ts`. Static build inlines it in the JS (accepted for an offline kiosk).

## Hardware
Arduino Leonardo sketch + wiring: `../arduino/jingle-jam-buttons/`.
