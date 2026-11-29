# Project Knowledge

## What this is
UPFALL LEGENDS (`upfall-isles`) — a browser voxel MOBA in vanilla Three.js, entered in
make.fun's "Make Minecraft (with a twist!)" bounty. Two mirrored floating islands face each
other across a glowing "sky river"; crossing it flips gravity, so you fall *upward* onto the
enemy island's underside and keep walking. Original names, art, characters and sound (Kiki,
Bara, Leto; Skyward vs Duskfall; VESKA; Cloud Drake / Skywhale; Heart Crystal cores).

Stage 2 (current) is the complete playable match: three selectable heroes, three minion types,
six towers, two cores, an enemy AI champion, recall on a 3s channel, two epic monsters with
buffs and crystal pickups, a full MOBA HUD, WebAudio sound, a pooled particle system, title
screen, pause and end screens. Stage 1 was the single-hero core.

## Layout
- `game/` — the whole game, plain static files, no build step.
  - `index.html` — canvas, HUD (score, kills, gold, CS, buffs, recall, death overlay),
    title/hero select, pause and end screens; loads everything with classic `<script>` tags.
  - `js/textures.js` — one code-painted canvas atlas (5x4 tiles: turf, soil, stone, wood,
    leaves, lanestone, crystal, cloud, stormstone, bonestone, moss); no image files.
  - `js/world.js` — voxel grid, twin-island generation (red = blue mirrored through
    `MIRROR_Y`), epic lairs carved at `WORLD.EPIC_SPOTS`, chunk meshing, river particles, clouds.
  - `js/entities.js` — minions, towers, cores, the rival champion `RivalChamp` (VESKA),
    `EpicMonster`, crystal `Pickup`, projectiles, health bars and all voxel model builders.
  - `js/game.js` — renderer, player, gravity flip, block mine/place, heroes and abilities,
    AI bookkeeping, recall, buffs, waves, HUD, minimap, match rules, `Sound`, `ParticleField`,
    and the scripted `?shot=` scenes. Exposes the global `GAME` for the `.tools/` scripts.
  - `css/style.css` — all UI in CSS.
  - `vendor/three.min.js` — vendored Three.js UMD build (global `THREE`).
- `screenshots/` — the four hand-in screenshots, JPEG: `1-cover.jpg` (hero select),
  `2-lane.jpg`, `3-drake.jpg`, `4-victory.jpg`. The first by name is the cover.
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` into
  `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json`, enforcing the
  scorer's caps (4 screenshots ≤ 256 KiB each, ≤ 993 files / 48 MiB under `game/`,
  ≤ 1000-byte paths, ≤ 160 KiB dossier text). On refusal it prints every reason and exits 1.
- `vendor/makefun-game.ts` — the kit's dossier library. Keep unchanged.
- `serve.ts` — tiny static server for `game/` (Node stdlib only).
- `.tools/` — `play.mjs` (headless playtest) and `make-shots.mjs` (renders the four
  screenshots), both on `puppeteer-core` + headless Edge. `.tools/node_modules/` is
  git-ignored. These two scripts are the only tools kept.
- `.makefun/freshness.json`, `.freebuff/project-id` — tooling state; do not edit.

## Commands
- Play: `node serve.ts` (serves `game/` on http://localhost:8080; `--port N` to change).
  The playtest and screenshot tools expect port **8123**: `node serve.ts --port 8123`.
- Hand in / dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
  (Node 22+ runs the `.ts` files directly; writes `out/dossier.json`).
- Playtest: `node .tools/play.mjs` — drives the game in headless Edge and checks hero
  select, VESKA, recall (channel/cancel/complete), Gale Cut, both epics + buffs, crystal
  pickups, waves, HUD values, Leto's rocket, win/lose and restart.
- Screenshots: with `game/` served on 8123, `node .tools/make-shots.mjs` writes all four
  `screenshots/*.jpg` from the `?shot=cover|battle|epic|win` scenes and fails on blank
  images or page errors.
- There is no test runner, linter or build: verification is the two browser scripts above.

## Conventions & gotchas
- No network at runtime: every asset is code-generated, every sound synthesised.
- The `.tools/` scripts hard-code the Edge path
  `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` and a 1280×720 viewport;
  they need that browser installed and the SwiftShader flags for headless WebGL.
- Coordinates: x 0–95 west–east, z 0–63 south–north, y up. Blue island surface at
  y = -2, red (mirrored) at `MIRROR_Y + 3`; gravity line at z = 33.5.
- **Unit orientation follows z, not team** (`Unit.flip` = `pos.z > WORLD.RIVER`), because the
  red island is mirrored. The player's own flip is driven by `gravUp` instead.
- Lanes are x = 10, 48, 86. Towers at z = 19 / 44; cores at z = 8 / 55; hero spawn z = 13 / 50.
- Epic lairs: Cloud Drake at (16, 25), Skywhale at (80, 25) — `WORLD.EPIC_SPOTS`; the lairs
  are carved into the blue jungle and the world decoration skips them.
- Epics are neutral and only heroes may aggro them (`nearestEnemy` filters them for
  minions/towers); buffs live in `GAME.buffs`, and reward logic is `Game.grantEpic`.
- Keep new libraries under `game/vendor/` as `*.min.js`, loaded before the game JS.
- Scripts are classic globals (`THREE`, `GAME`), so ordering in `index.html` matters.
- The entry is built only in Freebuff; sessions are recorded by `makefun`.
