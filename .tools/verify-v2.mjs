import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// UPFALL LEGENDS v2 verification, kept as a v3 regression suite (its river
// crossing test is the original "cross and land on the red island" check):
//  1. mouse + A/D screen directions, in normal gravity and after the flip
//  2. screenshots from the river bank and the west jungle (islands joined, lairs marked)
//  3. one item bought from each category (stats change, gold drops)
// Serve first:  node serve.ts --port 8123
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:8123/index.html';
const OUT = fileURLToPath(new URL('../out/verify', import.meta.url));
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

await page.goto(BASE, { waitUntil: 'load' });
await wait(900);

// ---------------------------------------------------------------- controls
await page.evaluate(() => {
  GAME.start('bara');
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, UL.WORLD.WALK_BLUE, 20);
  p.vel.set(0, 0, 0);
  p.yaw = 0;
  p.gravUp = 1;
  GAME.syncCamera();
});
await wait(150);

const setup = await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, UL.WORLD.WALK_BLUE, 20);
  p.vel.set(0, 0, 0);
  p.yaw = 0;
  return { x: p.pos.x, right: GAME.screenRight().toArray() };
});
await page.keyboard.down('KeyD');
await wait(450);
await page.keyboard.up('KeyD');
await wait(150);
const dNorm = await page.evaluate(() => GAME.player.pos.x);
check('normal gravity: D moves toward screen right', dNorm < setup.x - 0.3, { from: setup.x, to: +dNorm.toFixed(2), right: setup.right });

await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, UL.WORLD.WALK_BLUE, 20); p.vel.set(0, 0, 0); p.yaw = 0;
});
await page.keyboard.down('KeyA');
await wait(450);
await page.keyboard.up('KeyA');
await wait(150);
const aNorm = await page.evaluate(() => GAME.player.pos.x);
check('normal gravity: A moves toward screen left', aNorm > setup.x + 0.3, { from: setup.x, to: +aNorm.toFixed(2) });

const mouseNorm = await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, UL.WORLD.WALK_BLUE, 20); p.yaw = 0; p.gravUp = 1;
  GAME.syncCamera();
  const right = GAME.screenRight();
  const before = GAME.lookDirection();
  GAME.look(120, 0);
  const after = GAME.lookDirection();
  GAME.look(-120, 0);
  return { turn: +after.dot(right).toFixed(3), yaw: p.yaw, dotBefore: +before.dot(right).toFixed(3) };
});
check('normal gravity: mouse right turns toward screen right', mouseNorm.turn > 0.1, mouseNorm);

// cross the river: walk north until the flip, then walk on the red ceiling
await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, UL.WORLD.WALK_BLUE, 34);
  p.vel.set(0, 0, 0);
  p.yaw = 0;
  p.gravUp = 1;
});
await page.keyboard.down('KeyW');
await wait(5000);
await page.keyboard.up('KeyW');
await wait(2200);
const flipped = await page.evaluate(() => ({
  g: GAME.player.gravUp,
  pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)),
  right: GAME.screenRight().toArray(),
  alive: GAME.player.alive
}));
check('crossing the river flips gravity and lands on the red island', flipped.g === -1 && flipped.alive && flipped.pos[2] > 39.5, flipped);

const setupUp = await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, 3.28, 45);
  p.vel.set(0, 0, 0);
  p.yaw = 0;
  p.gravUp = -1;
  GAME.syncCamera();
  return { x: p.pos.x, right: GAME.screenRight().toArray() };
});
await page.keyboard.down('KeyD');
await wait(450);
await page.keyboard.up('KeyD');
await wait(150);
const dUp = await page.evaluate(() => GAME.player.pos.x);
check('flipped gravity: D moves toward screen right', dUp > setupUp.x + 0.3, { from: setupUp.x, to: +dUp.toFixed(2), right: setupUp.right });

await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(UL.WORLD.CX, 3.28, 45); p.vel.set(0, 0, 0); p.yaw = 0; p.gravUp = -1;
});
await page.keyboard.down('KeyA');
await wait(450);
await page.keyboard.up('KeyA');
await wait(150);
const aUp = await page.evaluate(() => GAME.player.pos.x);
check('flipped gravity: A moves toward screen left', aUp < setupUp.x - 0.3, { from: setupUp.x, to: +aUp.toFixed(2) });

const mouseUp = await page.evaluate(() => {
  const p = GAME.player;
  p.yaw = 0; p.gravUp = -1;
  GAME.syncCamera();
  const right = GAME.screenRight();
  GAME.look(120, 0);
  const after = GAME.lookDirection();
  GAME.look(-120, 0);
  return { turn: +after.dot(right).toFixed(3), right: right.toArray() };
});
check('flipped gravity: mouse right turns toward screen right', mouseUp.turn > 0.1, mouseUp);

// ---------------------------------------------------------------- river + jungle shots
async function shot(scene, file) {
  await page.goto(BASE + '?shot=' + scene, { waitUntil: 'load' });
  await wait(3200);
  await page.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 86 });
  const bytes = fs.statSync(OUT + '/' + file).size;
  check(scene + ' screenshot rendered (' + file + ')', bytes > 15000, bytes + ' bytes');
  return page.evaluate(() => ({
    state: GAME.state,
    pos: GAME.player.pos.toArray().map((v) => +v.toFixed(1)),
    grav: GAME.player.gravUp,
    markers: (GAME.world.markers || []).length,
    river: GAME.world.river ? GAME.world.river.group.children.length : 0,
    epics: GAME.epics.filter((e) => e.alive).length
  }));
}
const riverView = await shot('river', 'river-bank.jpg');
const jungleView = await shot('jungle', 'west-jungle.jpg');
const lairView = await shot('lair', 'drake-lair.jpg');
const coverView = await shot('cover', 'hero-select.jpg');
check('hero select renders with skill descriptions', coverView.state === 'title', coverView.state);
check('river scene stands on the south bank facing the water band', riverView.pos[2] < 40 && riverView.river >= 6, riverView);
check('jungle scene sees both lair beacons', jungleView.markers === 2, jungleView);
check('lair scene shows a live drake and its ring beacon', lairView.epics === 2 && lairView.markers === 2, lairView);

// ---------------------------------------------------------------- shop
await page.goto(BASE, { waitUntil: 'load' });
await wait(700);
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
check('buy one item per category', shop.bought.every(Boolean) && shop.slots === 3, shop.items);
check('physical item raises attack damage', shop.after.ad > shop.before.ad, { before: shop.before.ad, after: shop.after.ad });
check('magic item raises ability power', shop.after.ap > shop.before.ap, { before: shop.before.ap, after: shop.after.ap });
check('tank item raises health and armour', shop.after.hp > shop.before.hp && shop.after.armor > shop.before.armor, { hp: [shop.before.hp, shop.after.hp], armor: [shop.before.armor, shop.after.armor] });
check('gold is spent and the HUD gold matches', shop.after.gold === shop.before.gold - 2650 && shop.hudGold === String(shop.after.gold), { before: shop.before.gold, after: shop.after.gold, hud: shop.hudGold });

// the shop overlay opens and closes with P, and its buttons buy
await page.evaluate(() => {
  GAME.player.pos.set(GAME.blueCore.pos.x, UL.WORLD.WALK_BLUE, GAME.blueCore.pos.z + 2);
  GAME.gold = 8000;
  GAME.updateHud();
});
await page.keyboard.press('KeyP');
await wait(250);
const opened = await page.evaluate(() => ({ state: GAME.state, open: !document.getElementById('shop').classList.contains('hidden'), cards: document.querySelectorAll('.shopitem').length }));
check('P opens the shop with all 9 items', opened.open && opened.cards === 9, opened);
await page.screenshot({ path: OUT + '/item-shop.jpg', type: 'jpeg', quality: 86 });
await page.click('.shopitem[data-item="bulwark"]');
await wait(200);
const clicked = await page.evaluate(() => ({ items: GAME.player.items.length, gold: Math.floor(GAME.gold), armor: GAME.player.armor }));
check('shop button buys the item', clicked.items === 4 && clicked.armor === 20, clicked);
await page.keyboard.press('KeyP');
await wait(250);
const closed = await page.evaluate(() => ({ state: GAME.state, hidden: document.getElementById('shop').classList.contains('hidden') }));
check('P closes the shop and play resumes', closed.hidden && closed.state === 'playing', closed);

// ---------------------------------------------------------------- skill descriptions
const skill = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('.card .cskill')).map((e) => e.textContent.trim());
  const q = document.getElementById('skillQ');
  q.dispatchEvent(new MouseEvent('mouseenter'));
  const tip = document.getElementById('skillTip');
  const shown = tip.classList.contains('show') ? tip.textContent : '';
  return { cards, shown, qcd: GAME.player.champ.abilityCd };
});
check('hero select shows a skill description for all three heroes', skill.cards.length === 3 && skill.cards.every((t) => /Q .*—.*cooldown/.test(t)), skill.cards.length);
check('HUD skill button shows a tooltip with effect and cooldown', /GALE CUT/.test(skill.shown) && /5\.2s/.test(skill.shown), skill.shown);

console.log('--- errors ---');
console.log(errs.join('\n') || '(none)');
await browser.close();
if (errs.length) fails.push('page errors');
console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'ALL CHECKS PASSED');
process.exit(fails.length ? 1 : 0);
