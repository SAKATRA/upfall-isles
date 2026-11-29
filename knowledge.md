# Project Knowledge

## What this is
UPFALL LEGENDS (`upfall-isles`) — a browser voxel MOBA in vanilla Three.js, entered in make.fun's
"Make Minecraft (with a twist!)" bounty (competition `make-minecraft-01`). Two mirrored floating
islands face each other across a glowing "sky river"; crossing it flips gravity, so you fall *upward*
onto the enemy island's underside and keep walking. Original names, art, characters and sound (Kiki,
Bara, Leto; Skyward vs Duskfall; VESKA; Cloud Drake / Skywhale; Heart Crystal cores).

Stage 2 (current) is the complete playable match: three selectable heroes, three minion types, six
towers, two cores, an enemy AI champion, recall on a 3s channel, two epic monsters with buffs and
crystal pickups, a full MOBA HUD, WebAudio sound, a pooled particle system, title screen, pause and
end screens. Stage 1 was the single-hero core.

## Layout
- `game/` — the whole game, plain static files, no build step.
  - `index.html` — canvas, HUD (score, kills, gold, CS, buffs, recall, death overlay), title/hero
    select, pause and end screens; loads everything with classic `<script>` tags in this order:
    `vendor/three.min.js`, `js/textures.js`, `js/world.js`, `js/entities.js`, `js/game.js`.
  - `js/textures.js` — one code-painted canvas atlas (5x4 tiles: turf, soil, stone, wood, leaves,
    lanestone, crystal, cloud, stormstone, bonestone, moss); no image files.
  - `js/world.js` — voxel grid, twin-island generation (red = blue mirrored through `MIRROR_Y`),
    epic lairs carved at `WORLD.EPIC_SPOTS`, chunk meshing, river particles, clouds.
  - `js/entities.js` — minions, towers, cores, the rival champion `RivalChamp` (VESKA),
    `EpicMonster`, crystal `Pickup`, projectiles, health bars and all voxel model builders.
  - `js/game.js` — renderer, player, gravity flip, block mine/place, heroes and abilities, AI
    bookkeeping, recall, buffs, waves, HUD, minimap, match rules, `Sound`, `ParticleField`, and the
    scripted `?shot=` scenes. Exposes the global `GAME` for the `.tools/` scripts.
  - `css/style.css` — all UI in CSS.
  - `vendor/three.min.js` — vendored Three.js UMD build (global `THREE`).
- `screenshots/` — the four hand-in screenshots, JPEG: `1-cover.jpg` (hero select), `2-lane.jpg`,
  `3-drake.jpg`, `4-victory.jpg`. The first by name is the cover.
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` into `$MAKEFUN_OUTPUT_DIR`
  (default `/output`) and writes `dossier.json`, enforcing the scorer's caps (4 screenshots ≤ 256 KiB
  each, ≤ 993 files / 48 MiB under `game/`, ≤ 1000-byte paths, ≤ 160 KiB dossier text). On refusal it
  prints every reason and exits 1.
- `vendor/makefun-game.ts` — the kit's dossier library. Keep unchanged; it is the same file the
  scorer runs, and `dossier.json` must equal what it writes.
- `serve.ts` — tiny static server for `game/` (Node stdlib only).
- `.tools/` — headless check scripts on `puppeteer-core` + headless Edge, all pointed at
  `http://127.0.0.1:8123/index.html` and driving the page through the `GAME`/`UL` globals:
  - `play.mjs` — the full playtest (hero select, VESKA, recall, abilities, epics, pickups, win/lose).
  - `make-shots.mjs` — renders the four `screenshots/*.jpg` from the `?shot=` scenes.
  - `smoke.mjs` — fast load check: no page/console errors, `GAME.start()` reaches the playing state.
  - `probe.mjs` — dumps gameplay state after scripted actions (movement, flip, combat).
  - `walkprobe.mjs` — logs player position/gravity while walking into the river and the flip.
  - `verify-v2.mjs` — mouse/A-D directions in both gravities, river/jungle screenshots to `out/verify/`,
    and one item bought per shop category.
  - `info.mjs` — one frame's `renderer.info` (triangles, draw calls, geometries, textures, chunks).
  - `fps.mjs` — measured frame rate and game-time advance over 2s of `requestAnimationFrame`.
  - `blocks.mjs` — dumps blocks around the river crossing plus `walkY`/block names.
  No `package.json` here: only `package-lock.json` and the git-ignored `node_modules/`
  (install with `npm ci` in `.tools/` if missing).
- `submit-upfall-v1.ps1` — Windows helper that submits v1: reads `git rev-parse HEAD`, parses the
  Freebuff version, then calls the external kit's `makefun.mjs submit` with the recording id, repo
  URL, keypair and harness flags. Hard-codes `E:\` paths and a recording UUID; edit for a new entry.
- `out/` — local hand-in output from `main.ts` (git-ignored).
- `.makefun/freshness.json`, `.freebuff/project-id` — tooling state; do not edit.

## Commands
- Play: `node serve.ts` (serves `game/` on http://localhost:8080; `--port N` to change).
  The playtest and screenshot tools expect port **8123**: `node serve.ts --port 8123`.
- Hand in / dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
  (Node 22+ runs the `.ts` files directly; writes `out/dossier.json`).
- Playtest: `node .tools/play.mjs` — drives the game in headless Edge and checks hero select, VESKA,
  recall (channel/cancel/complete), Gale Cut, both epics + buffs, crystal pickups, waves, HUD values,
  Leto's rocket, win/lose and restart. Quick load/state check: `node .tools/smoke.mjs`.
- Perf sanity: `node .tools/info.mjs` (draw calls/triangles) and `node .tools/fps.mjs` (frame rate) —
  both need the game served on 8123 first.
- Screenshots: with `game/` served on 8123, `node .tools/make-shots.mjs` writes all four
  `screenshots/*.jpg` from the `?shot=cover|battle|epic|win` scenes and fails on blank images or page
  errors.
- There is no test runner, linter or build: verification is the headless browser scripts above
  (start with `smoke.mjs`, then `play.mjs`; `make-shots.mjs` when the visuals change).

## Conventions & gotchas
- No network at runtime: every asset is code-generated, every sound synthesised.
- The `.tools/` scripts hard-code the Edge path
  `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` and a 1280×720 viewport; they need
  that browser installed and the SwiftShader flags for headless WebGL.
- Coordinates: x 0–95 west–east, z 0–63 south–north, y up. Blue island surface at y = -2, red
  (mirrored) at `MIRROR_Y + 3`; gravity line at z = 33.5.
- **Unit orientation follows z, not team** (`Unit.flip` = `pos.z > WORLD.RIVER`), because the red
  island is mirrored. The player's own flip is driven by `gravUp` instead.
- Lanes are x = 10, 48, 86. Towers at z = 19 / 44; cores at z = 8 / 55; hero spawn z = 13 / 50.
- Epic lairs: Cloud Drake at (16, 25), Skywhale at (80, 25) — `WORLD.EPIC_SPOTS`; the lairs are
  carved into the blue jungle and world decoration skips them.
- Epics are neutral and only heroes may aggro them (`nearestEnemy` filters them for minions/towers);
  buffs live in `GAME.buffs`, and reward logic is `Game.grantEpic`.
- Keep new libraries under `game/vendor/` as `*.min.js`, loaded before the game JS.
- Scripts are classic globals, so ordering in `index.html` matters. Every game JS file extends the
  shared `window.UL` namespace (`UL.WORLD`, `UL.BLOCK`, `UL.BLOCK_INFO`, entity classes…); `game.js`
  also exposes `window.GAME` for the `.tools/` scripts.
- Node 22+ is required to run `serve.ts` / `main.ts` directly (no build); confirmed working on Node 26.
- `game/` is dossier "source" except `game/vendor/` and `*.min.js`; keep it small and free of stray
  files — the scorer caps file count, bytes and screenshot sizes.
- The entry is built only in Freebuff; sessions are recorded by `makefun`.
