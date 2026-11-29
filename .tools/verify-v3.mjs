import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// UPFALL LEGENDS v3 headless verification — the five hand-in points:
//  1. controls are not inverted (A/D + mouse) in normal and flipped gravity
//  2. the map is connected through the sky river (walking north flips gravity
//     and lands you alive on the red island's underside)
//  3. the jungle and both epic lairs are visible (beacons + scenes render)
//  4. one physical, one magic and one tank item can be bought (and change stats)
//  5. every hero card and the HUD show skill descriptions
// Serve first:  node serve.ts --port 8123
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:8123/index.html';
const OUT = fileURLToPath(new URL('../out/verify3', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push('[console] ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, ok, detail) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail)));
  if (!ok) fails.push(name);
};
const num = (v) => +v.toFixed(2);

await page.goto(BASE, { waitUntil: 'load' });
await wait(1200);

/* ------------------------------------------------ 1. controls */
// normal gravity stands on the blue island (z < RIVER); flipped gravity
// must stand on the red island (z > RIVER) or it instantly flips back.
const reset = (g = 1) => page.evaluate((g) => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, g > 0 ? UL.WORLD.WALK_BLUE : 3.28, g > 0 ? 20 : 45);
  p.vel.set(0, 0, 0);
  p.yaw = 0;
  p.gravUp = g;
  GAME.syncCamera();
}, g);

await page.evaluate(() => GAME.start('bara'));
await wait(300);

const dirs = [];
for (const grav of [1, -1]) {
  await reset(grav);
  await wait(120);
  const startX = await page.evaluate(() => GAME.player.pos.x);
  const right = await page.evaluate(() => GAME.screenRight().toArray().map((v) => +v.toFixed(2)));

  await page.keyboard.down('KeyD');
  await wait(700);
  await page.keyboard.up('KeyD');
  await wait(200);
  const dX = await page.evaluate(() => GAME.player.pos.x);

  await reset(grav);
  await wait(120);
  await page.keyboard.down('KeyA');
  await wait(700);
  await page.keyboard.up('KeyA');
  await wait(200);
  const aX = await page.evaluate(() => GAME.player.pos.x);

  const mouse = await page.evaluate(() => {
    const p = GAME.player;
    p.yaw = 0;
    GAME.syncCamera();
    const right = GAME.screenRight();
    GAME.look(160, 0);
    const turn = GAME.lookDirection().dot(right);
    GAME.look(-160, 0);
    return +turn.toFixed(3);
  });
  const label = grav > 0 ? 'normal gravity' : 'flipped gravity';
  const dRight = (dX - startX) * (right[0] >= 0 ? 1 : -1) > 0.25;
  const aLeft = (aX - startX) * (right[0] >= 0 ? 1 : -1) < -0.25;
  check(label + ': D moves toward screen right', dRight, { startX: num(startX), endX: num(dX), right });
  check(label + ': A moves toward screen left', aLeft, { startX: num(startX), endX: num(aX), right });
  check(label + ': mouse right turns toward screen right', mouse > 0.1, { turn: mouse });
  dirs.push({ grav, right, startX, dX, aX });
}

/* ------------------------------------------------ 2. river crossing */
// walk north until the gravity flip has landed the player on the red island's
// underside (z >= 43), then stop so later jungle terrain does not skew it.
async function crossAt(x, untilZ = 43) {
  await page.evaluate((x) => {
    GAME.start('bara');
    const p = GAME.player;
    p.pos.set(x, UL.WORLD.WALK_BLUE, 33);
    p.vel.set(0, 0, 0);
    p.yaw = 0;
    p.gravUp = 1;
    GAME.time = 30;
  }, x);
  await wait(300);
  await page.keyboard.down('KeyW');
  let reached = false;
  for (let i = 0; i < 120 && !reached; i++) {
    await wait(100);
    reached = await page.evaluate((untilZ) => GAME.player.pos.z >= untilZ, untilZ);
  }
  await page.keyboard.up('KeyW');
  await wait(1200);
  return page.evaluate(() => ({
    g: GAME.player.gravUp,
    pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)),
    alive: GAME.player.alive,
    grounded: GAME.player.grounded,
    state: GAME.state,
    feetToCeiling: +(5 - (GAME.player.pos.y + 1.72)).toFixed(2)
  }));
}
const mid = await crossAt(63.5);
check('the crossing reached the red island', mid.pos[2] >= 43, mid);
check('crossing the river flips gravity', mid.g === -1, mid);
check('crossing the river lands alive on the red island underside',
  mid.alive && mid.state === 'playing' && mid.pos[2] > 39.5 && Math.abs(mid.pos[1] - 3.28) < 0.35,
  mid);
await page.screenshot({ path: OUT + '/crossed-red-island.jpg', type: 'jpeg', quality: 86 });
const west = await crossAt(44);
check('the crossing also works west of mid lane',
  west.g === -1 && west.alive && west.pos[2] >= 43 && Math.abs(west.pos[1] - 3.28) < 0.35 && west.state === 'playing', west);
const east = await crossAt(83);
check('the crossing also works east of mid lane',
  east.g === -1 && east.alive && east.pos[2] >= 43 && Math.abs(east.pos[1] - 3.28) < 0.35 && east.state === 'playing', east);

// walk back south from where the east crossing landed: gravity must flip
// down again and set the player back on the blue island.
await page.evaluate(() => { GAME.player.yaw = Math.PI; });
await page.keyboard.down('KeyW');
let backDown = false;
for (let i = 0; i < 120 && !backDown; i++) {
  await wait(100);
  backDown = await page.evaluate(() => GAME.player.pos.z < 37 && GAME.player.gravUp === 1);
}
await page.keyboard.up('KeyW');
await wait(1200);
const back = await page.evaluate(() => ({
  g: GAME.player.gravUp, pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)),
  alive: GAME.player.alive, state: GAME.state
}));
check('walking back across the river flips gravity down and lands on blue',
  back.g === 1 && back.alive && back.pos[2] < 39.5 && Math.abs(back.pos[1] + 2) < 0.35, back);

/* ------------------------------------------------ 3. jungle + lairs */
async function shot(scene, file) {
  await page.goto(BASE + '?shot=' + scene, { waitUntil: 'load' });
  await wait(4200);
  await page.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 86 });
  const bytes = fs.statSync(OUT + '/' + file).size;
  const view = await page.evaluate(() => {
    const cam = GAME.camera;
    const project = (v) => {
      const p = v.clone().project(cam);
      return [Math.round((p.x * 0.5 + 0.5) * 1280), Math.round((-p.y * 0.5 + 0.5) * 720), +p.z.toFixed(3)];
    };
    return {
      state: GAME.state,
      pos: GAME.player.pos.toArray().map((v) => +v.toFixed(1)),
      grav: GAME.player.gravUp,
      markers: (GAME.world.markers || []).length,
      onScreen: (GAME.world.markers || []).map((m) => ({
        id: m.id,
        core: project(m.core.position),
        ring: project(m.ring.position),
        beam: project(m.beam.position)
      })),
      river: GAME.world.river && GAME.world.river.group ? GAME.world.river.group.children.length : 0,
      epics: GAME.epics.filter((e) => e.alive).length,
      epicTag: (document.getElementById('epicTag') || {}).textContent || ''
    };
  });
  check(scene + ' scene rendered (' + file + ')', bytes > 15000, bytes + ' bytes');
  return view;
}
const riverView = await shot('river', 'river-bank.jpg');
const jungleView = await shot('jungle', 'west-jungle.jpg');
const lairView = await shot('lair', 'drake-lair.jpg');
const coverView = await shot('cover', 'hero-select.jpg');

check('river scene looks across the water band from the south bank',
  riverView.pos[2] < 40 && riverView.river >= 6, { pos: riverView.pos, river: riverView.river });
check('both lair beacons exist in the world', jungleView.markers === 2, jungleView.markers);
const onScreen = (p) => p[0] > 0 && p[0] < 1280 && p[1] > 0 && p[1] < 720 && p[2] < 1;
check('west-jungle camera shows both lair rings on screen',
  jungleView.onScreen.every((m) => onScreen(m.ring)), jungleView.onScreen);
check('west-jungle HUD marks the Cloud Drake lair as an epic',
  jungleView.epicTag.includes('CLOUD DRAKE'), jungleView.epicTag);
check('drake lair has a live drake and both lair beacons', lairView.epics === 2 && lairView.markers === 2, { epics: lairView.epics, markers: lairView.markers });
check('hero select scene is the title screen', coverView.state === 'title', coverView.state);

/* ------------------------------------------------ 4. items */
await page.goto(BASE, { waitUntil: 'load' });
await wait(1000);
const shop = await page.evaluate(() => {
  const G = GAME;
  G.start('bara');
  G.player.pos.set(G.blueCore.pos.x, UL.WORLD.WALK_BLUE, G.blueCore.pos.z + 2);
  G.gold = 9000;
  G.updateHud();
  const before = {
    ad: G.attackDamage(), ap: G.player.ap, hp: G.player.maxHp,
    armor: G.player.armor, gold: Math.floor(G.gold)
  };
  const bought = [G.buyItem('skyfang'), G.buyItem('ember'), G.buyItem('bulwark')];
  const after = {
    ad: G.attackDamage(), ap: G.player.ap, hp: G.player.maxHp,
    armor: G.player.armor, gold: Math.floor(G.gold)
  };
  return {
    before, bought, after, items: G.player.items,
    slots: document.querySelectorAll('#itemSlots .islot.on').length,
    hudGold: document.getElementById('gold').textContent
  };
});
check('physical, magic and tank items all buy', shop.bought.every(Boolean) && shop.slots === 3, shop.items);
check('physical item raises attack damage', shop.after.ad > shop.before.ad, { before: shop.before.ad, after: shop.after.ad });
check('magic item raises ability power', shop.after.ap > shop.before.ap, { before: shop.before.ap, after: shop.after.ap });
check('tank item raises health and armour', shop.after.hp > shop.before.hp && shop.after.armor > shop.before.armor,
  { hp: [shop.before.hp, shop.after.hp], armor: [shop.before.armor, shop.after.armor] });
check('gold is spent and the HUD matches', shop.after.gold === shop.before.gold - 2650 && shop.hudGold === String(shop.after.gold),
  { before: shop.before.gold, after: shop.after.gold, hud: shop.hudGold });

await page.evaluate(() => {
  GAME.player.pos.set(GAME.blueCore.pos.x, UL.WORLD.WALK_BLUE, GAME.blueCore.pos.z + 2);
  GAME.gold = 8000;
  GAME.updateHud();
});
await page.keyboard.press('KeyP');
await wait(500);
const opened = await page.evaluate(() => ({
  state: GAME.state,
  open: !document.getElementById('shop').classList.contains('hidden'),
  cards: document.querySelectorAll('.shopitem').length,
  categories: [...new Set(Array.from(document.querySelectorAll('.shopitem')).map((e) => e.dataset.cat || ''))].length
}));
check('P opens the shop with all 9 items', opened.open && opened.cards === 9, opened);
await page.screenshot({ path: OUT + '/item-shop.jpg', type: 'jpeg', quality: 86 });
await page.click('.shopitem[data-item="bulwark"]');
await wait(300);
const clicked = await page.evaluate(() => ({ items: GAME.player.items.length, gold: Math.floor(GAME.gold), armor: GAME.player.armor }));
check('a shop button buys the tank item', clicked.items === 4 && clicked.armor === 20, clicked);
await page.keyboard.press('KeyP');
await wait(400);
const closed = await page.evaluate(() => ({ state: GAME.state, hidden: document.getElementById('shop').classList.contains('hidden') }));
check('P closes the shop and play resumes', closed.hidden && closed.state === 'playing', closed);

/* ------------------------------------------------ 5. skill descriptions */
const skill = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('.card .cskill')).map((e) => e.textContent.trim());
  const q = document.getElementById('skillQ');
  q.dispatchEvent(new MouseEvent('mouseenter'));
  const tip = document.getElementById('skillTip');
  const shown = tip.classList.contains('show') ? tip.textContent : '';
  const shift = document.getElementById('skillShift');
  shift.dispatchEvent(new MouseEvent('mouseenter'));
  const dash = tip.classList.contains('show') ? tip.textContent : '';
  return { cards, shown, dash };
});
check('all three hero cards show a skill description',
  skill.cards.length === 3 && skill.cards.every((t) => /Q .*—.*cooldown/.test(t)), skill.cards.length);
check('HUD ability button shows a tooltip with effect and cooldown',
  /GALE CUT/.test(skill.shown) && /5\.2s/.test(skill.shown), skill.shown);
check('HUD dash button shows its own tooltip', /DASH/.test(skill.dash) && /1\.8s/.test(skill.dash), skill.dash);

console.log('--- errors ---');
console.log(errs.join('\n') || '(none)');
await browser.close();
if (errs.length) fails.push('page errors');
console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'ALL CHECKS PASSED');
process.exit(fails.length ? 1 : 0);
