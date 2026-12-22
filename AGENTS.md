# Jingle Jam (Tatweer Misr Christmas 2026) — agent notes

4-lane Piano-Tiles-style rhythm game: snowflakes fall, press the lane button on the hit line, each hit plays the next Jingle Bells note over a synth backing. Portrait 1080x1920 (stage scales to fit). Offline, no backend, no Firebase.

## Stack
SvelteKit 3 + Svelte 5 runes + Tailwind 4 + Vite 8, adapter-static (`ssr=false`, `prerender=true`). No `svelte.config.js` (config in `vite.config.ts`). Relative imports, no `$lib`.

## Run / build / test
- `npx -y pnpm@12.15.0 install` (pnpm 12 installed this repo)
- `npm run dev` · `npm run build` · `npm run preview` (http://localhost:4174). **Restart preview after every build**: it keeps serving the old file list, new hashed chunks 404 and the page stays blank.
- `npm test` (node --test, pure rules in `src/lib/logic.js`) · `npm run check` (svelte-check, 0/0)

## Structure
- `src/lib/logic.js` — song (public-domain Jingle Bells, Pierpont 1857, as note/beat text), chords, lane mapping (melody contour), chart, judge/expire, scoring, DEFAULTS. All pure + tested in `tests/logic.test.js`.
- `src/lib/audio.js` — AudioContext = game clock; `bell()` melody note on hit, look-ahead `schedule()` for bass/pad/sleigh-bell backing. Synthesised (shortcut; swap for samples if rejected).
- `src/lib/store.js` — localStorage: `jj.config` (admin settings), `jj.plays` (play count).
- `src/lib/Admin.svelte` — password gate, key mapping ("press to map", live lane tester), timer, windows, speed, offset, idle, thank-you seconds, volume, play count.
- `src/routes/+page.svelte` — screens attract → count → game → thanks, input, game loop.
- **Skin:** layout + colours follow `../design/DESIGN.md` (playfield 90/340 900x1220, hit line y 1420, lane buttons y 1640); colours in `:root` at the top of `src/app.css`; images in `static/skin/` (`logo.svg`, `flake-0..3.svg`, `icon-0..3.svg`, from Designer's `../design/assets` + `../../shared-assets`). Reskin = swap those files/vars, no code change. Font Outfit in `static/fonts/`.

## Conventions
- Keys use `KeyboardEvent.code` (layout independent, works with Arabic layout active). Default D F J K. PageDown/Escape can't be mapped.
- Admin: **PageDown**, backups Ctrl+Shift+A and 3 s long-press top-left corner. Esc = save & close.
- Hit timing: song time from `ctx.currentTime`, corrected by `e.timeStamp` queue delay and admin `offsetMs`.
- Idle (no key for `idleSec`, default 20) during play → attract. Thank-you returns after `thanksSec` (any key after 3 s).
- Saved admin settings override new DEFAULTS on a device: use Admin → Restore defaults → Save after retuning defaults.

## Env / secrets
`.env` (gitignored) → `PUBLIC_ADMIN_PASSWORD` (default 2013), declared in `src/env.ts`. Static build inlines it in the JS (accepted for an offline kiosk).

## Hardware
Arduino Leonardo sketch + wiring: `../arduino/jingle-jam-buttons/`.
