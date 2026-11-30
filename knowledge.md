# Project Knowledge

## What this is
UPFALL LEGENDS (`upfall-isles`) — a browser voxel MOBA in vanilla Three.js, entered in make.fun's
"Make Minecraft (with a twist!)" bounty (competition `make-minecraft-01`). Two mirrored floating
islands face each other across a glowing "sky river"; crossing it flips gravity, so you fall *upward*
onto the enemy island's underside and keep walking. Original names, art, characters and sound (Kiki,
Bara, Leto; Skyward vs Duskfall; VESKA; Cloud Drake / Skywhale; Heart Crystal cores).

v5 (current) is the complete playable 3-versus-3 match: three selectable heroes, three minion types,
six towers, two cores, five AI champions (two allies + three enemies), recall, two epic monsters with
buffs, a full MOBA HUD with a team kills/gold panel, an item shop (Physical / Magic / Tank lines),
hoverable skill tooltips, WebAudio sound, a pooled particle system, title screen, pause and end
screens. The map is connected across the river: the islands overlap at the banks (`BANK_Z` /
`oppositeZ`), so you can walk from the blue island, through the gravity line, onto the red island
without a gap. Stage 1 was the single-hero core, Stage 2 added the roster/AI/epics, v3 the joined
river + shop + tooltips, v5 the 3v3 lane AI.

## Layout
- `game/` — the whole game, plain static files, no build step.
  - `index.html` — canvas, HUD (score, kills, gold, CS, buffs, recall, items, death overlay),
    title/hero select with skill descriptions, item shop, pause and end screens; loads everything
    with classic `<script>` tags in this order:
    `vendor/three.min.js`, `js/textures.js`, `js/world.js`, `js/entities.js`, `js/game.js`.
  - `js/textures.js` — one code-painted canvas atlas (5x4 tiles: turf, soil, stone, wood, leaves,
    lanestone, crystal, cloud, stormstone, bonestone, moss); no image files.
  - `js/world.js` — voxel grid (`SX = 128`, `SZ = 80`), twin-island generation (red = blue mirrored
    through `MIRROR_Y`), epic lairs carved at `WORLD.EPIC_SPOTS`, chunk meshing, river particles,
    clouds. Exports all geometry constants on `UL.WORLD`.
  - `js/entities.js` — minions, towers, cores, the AI champion `AIHero` (one per lane per team;
    `UL.AI_HEROES` names VESKA / NUVARA / OBREN), `EpicMonster`, crystal `Pickup`, projectiles,
    health bars and all voxel model builders.
  - `js/game.js` — renderer, player, gravity flip, block mine/place, heroes and abilities, the
    `ITEMS` shop (`buyItem`/`openShop`/`renderShop`), skill tooltips (`bindSkillTips`), the hero
    roster (`heroRoster`/`spawnAISlot`), AI skills (`AI_SKILLS`/`aiCast`), team score and gold,
    recall, buffs, waves, HUD, minimap, match rules, `Sound`, `ParticleField`, and the scripted
    `?shot=` scenes. Exposes globals `UL.ITEMS`, `UL.SHOP_CATS` and `window.GAME` (which also
    carries `UL`) for the `.tools/` scripts.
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
- `serve.ts` — tiny static server for `game/` (Node stdlib only, binds 127.0.0.1).
- `.tools/` — headless check scripts on `puppeteer-core` + headless Edge, all pointed at
  `http://127.0.0.1:8123/index.html` and driving the page through the `GAME`/`UL` globals:
  - `play.mjs` — full playtest (hero select, VESKA, recall, abilities, epics, pickups, win/lose).
  - `shots-v3.mjs` — renders the four `screenshots/*.jpg` from the `?shot=cover|battle|epic|win`
    scenes; fails on blank images, page errors or oversized files.
  - `verify-v3.mjs` — the five v3 hand-in points: controls not inverted in both gravities, the river
    crossing connects the map, jungle + both lairs render, one item per shop category buys and
    changes stats, hero cards/HUD show skill text. Writes to `out/verify3/`.
  - `verify-v5.mjs` — the 3v3: five AI champions on their lanes, team kills/gold HUD, lane push,
    30% retreat, 12 s respawn, 120 s of AI fighting, plus a win (player attacks the core) and a loss
    (red champions raze the exposed core).
  - `verify-v2.mjs` — mouse/A-D directions in both gravities, river/jungle screenshots to
    `out/verify/`, one item bought per shop category (older stage-2 checks).
  - `smoke.mjs` — fast load check: no page/console errors, `GAME.start()` reaches the playing state.
  - `probe.mjs` — dumps gameplay state after scripted actions (movement, flip, combat).
  - `walkprobe.mjs` — logs player position/gravity while walking into the river and the flip.
  - `info.mjs` — one frame's `renderer.info` (triangles, draw calls, geometries, textures, chunks).
  - `fps.mjs` — measured frame rate and game-time advance over 2s of `requestAnimationFrame`.
  - `blocks.mjs` — dumps blocks around the river crossing plus `walkY`/block names.
  `shots-v3.mjs` is the current screenshot generator; `make-shots.mjs` referenced by older docs no
  longer exists.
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
- Playtest: `node .tools/play.mjs` — drives the game in headless Edge. Quick load/state check:
  `node .tools/smoke.mjs`.
- v5 verification: `node .tools/verify-v5.mjs` — the 3v3 sweep (roster, team HUD, lane AI,
  retreat, respawn, win and loss). Run `verify-v3.mjs` too: it is still the v3 regression sweep.
- Perf sanity: `node .tools/info.mjs` (draw calls/triangles) and `node .tools/fps.mjs` (frame rate) —
  both need the game served on 8123 first.
- Screenshots: with `game/` served on 8123, `node .tools/shots-v3.mjs` writes all four
  `screenshots/*.jpg` and fails on blank images, page errors or files over the 256 KiB cap.
- There is no test runner, linter or build: verification is the headless browser scripts above
  (start with `smoke.mjs`, then `verify-v3.mjs` / `play.mjs`; `shots-v3.mjs` when visuals change).

## Conventions & gotchas
- No network at runtime: every asset is code-generated, every sound synthesised. Keep it that way.
- The `.tools/` scripts hard-code the Edge path
  `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` and a 1280×720 viewport; they need
  that browser installed and the SwiftShader flags for headless WebGL.
- Coordinates: `SX = 128` (x 0–127 west–east), `SZ = 80` (z 0–79 south–north), y up. Blue island
  surface at `WALK_BLUE = -2`; red (mirrored) at `WALK_RED = 5`; gravity line `RIVER = 39.5` in z.
- **Unit orientation follows z, not team** (`Unit.flip` = `pos.z > WORLD.RIVER`), because the red
  island is mirrored. The player's own flip is driven by `gravUp` instead.
- Lanes are `LANES = [14, 64, 114]` (`LANE_HALF = 2`). Towers at `TOWER_Z = 19`; cores at
  `CORE_Z = 8`; hero spawn `SPAWN_Z = 13`; south island reaches the river at `BANK_Z = 40`.
- The player holds mid; `heroRoster()` gives the other two heroes top/bottom for blue and
  NUVARA/VESKA/OBREN to red. A hero's `slot` is its roster entry, which is what `spawnAISlot`
  rebuilds after the 12 s respawn. `GAME.rival` still points at VESKA.
- AI heroes stay within ±6 of their lane x while that lane's enemy tower stands; once it falls
  `laneGoal()` sends them to the enemy core and the clamp widens. They ignore epics (only the
  player may aggro them). They retreat at 30% HP and heal at their own core.
- Epic lairs: Cloud Drake at (30, 26), Skywhale at (98, 26) — `WORLD.EPIC_SPOTS`; `LAIR_R = 5.2`.
  The lairs are carved into the blue jungle and world decoration skips them.
- Epics are neutral and only heroes may aggro them (`nearestEnemy` filters them for minions/towers);
  buffs live in `GAME.buffs`, and reward logic is `Game.grantEpic`.
- Shop: `ITEMS` in `game.js` has three categories x three tiers (`SKYFANG BLADE`…`HEARTSTONE`).
  Buying requires standing in base (`inBase()`), costs gold, max 6 items. `P` opens/closes; while
  the shop is open the game state is `'shop'` and pointer lock is released. Physical → attack
  damage, Magic → ability damage (`ap` percent), Tank → health + armour.
- Adding a shop item: append to `ITEMS` with a unique `id`/`cat`, and stats the stat aggregation in
  `recomputeItems()` understands (`ad`, `ap`, `hp`, `armor`) so the HUD and combat pick it up.
- Keep new libraries under `game/vendor/` as `*.min.js`, loaded before the game JS.
- Scripts are classic globals, so ordering in `index.html` matters. Every game JS file extends the
  shared `window.UL` namespace (`UL.WORLD`, `UL.BLOCK`, `UL.BLOCK_INFO`, entity classes…); `game.js`
  also exposes `window.GAME` for the `.tools/` scripts.
- Node 22+ is required to run `serve.ts` / `main.ts` directly (no build); confirmed working on Node 26.
- `game/` is dossier "source" except `game/vendor/` and `*.min.js`; keep it small and free of stray
  files — the scorer caps file count, bytes and screenshot sizes.
- The entry is built only in Freebuff; sessions are recorded by `makefun`.
- Team score (`GAME.score`) counts champion kills only; team gold (`GAME.teamGold`) is fed by
  `awardGold(team, n)`, and blue's pool is also the player's purse (purchases subtract from it).
- `main.ts`'s header comment now says v5; the code and README are v5.
