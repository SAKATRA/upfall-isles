# Project Knowledge

## What this is
UPFALL LEGENDS — a browser voxel MOBA (three.js) entered in make.fun's
"Make Minecraft (with a twist!)" bounty. Two mirrored floating islands face each
other across a glowing "sky river"; crossing it flips gravity, so you fall
*upward* onto the enemy island's underside and keep walking. Original names, art
and characters (Kiki the storm fox; Skyward vs Duskfall; Heart Crystal cores).

Stage 1 (current) is the playable core: one hero, three minion types, six towers,
two cores, HUD, win/lose. Deferred to stage 2: extra heroes, an enemy champion,
recall, a neutral boss, sound, particles and polish.

## Layout
- `game/` — the whole game, plain static files, no build step.
  - `index.html` — canvas, HUD, title/pause/end screens; loads everything with
    classic `<script>` tags.
  - `js/textures.js` — one code-painted canvas atlas; no image files.
  - `js/world.js` — voxel grid, twin-island generation (red = blue mirrored
    through `MIRROR_Y`), chunk meshing, river particles, clouds.
  - `js/entities.js` — minions, towers, cores, projectiles, health bars.
  - `js/game.js` — renderer, player, gravity flip, block mine/place, abilities,
    waves, HUD, match rules, scripted screenshot scenes.
  - `css/style.css` — all UI in CSS.
  - `vendor/three.min.js` — vendored Three.js UMD build (global `THREE`).
- `screenshots/` — the four hand-in screenshots (first by name is the cover).
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json`.
- `vendor/makefun-game.ts` — the kit's dossier library. Keep unchanged.
- `serve.ts` — tiny static server for local play.
- `.tools/` — local playtest/screenshot scripts (puppeteer-core + Edge).
  `.tools/node_modules/` is git-ignored.
- `.makefun/freshness.json`, `.freebuff/project-id` — tooling state; do not edit.

## Commands
- Play: `node serve.ts` then open http://localhost:8080
- Hand in / dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
  (Node 22+ runs the `.ts` files directly; writes `out/dossier.json`)
- Screenshots: serve `game/` on port 8123, then `node .tools/make-shots.mjs`
  (scenes are staged by `?shot=overview|battle|flip|win`)
- Playtest: `node .tools/play.mjs` (drives the game in headless Edge and checks
  the gravity flip, dash, orb, mining, waves, win/lose and restart)

## Conventions & gotchas
- No network at runtime: every asset is code-generated or a file under `game/`.
- Coordinates: x 0–95 west–east, z 0–63 south–north, y up. Blue island surface at
  y = -2, red (mirrored) at `MIRROR_Y + 3`; gravity line at z = 33.5.
- Lanes are x = 10, 48, 86. Towers at z = 19 / 44; cores at z = 8 / 55.
- Keep new libraries under `game/vendor/` as `*.min.js`.
- The entry is built only in Freebuff; sessions are recorded by `makefun`.
