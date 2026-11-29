// v3 dev probe: checks controls, the gravity flip, shop purchases and a walk
// across the river; the informal predecessor of verify-v3.mjs.
import puppeteer from 'puppeteer-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console] ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'load' });
await wait(800);

const out = {};
out.normal = await page.evaluate(() => {
  const G = GAME;
  G.start('bara');
  const p = G.player;
  p.pos.set(63.5, UL.WORLD.WALK_BLUE, 20);
  p.gravUp = 1; p.yaw = 0; p.vel.set(0, 0, 0);
  G.syncCamera();
  const r = G.screenRight();
  G.look(100, 0);
  const f = G.lookDirection();
  const turnedRight = f.dot(new THREE.Vector3().copy(r));
  G.look(-100, 0);
  return { startX: p.pos.x, right: r.toArray(), turnedRight };
});
await page.keyboard.down('KeyD');
await wait(500);
await page.keyboard.up('KeyD');
await wait(200);
out.afterD = await page.evaluate(() => ({ x: +GAME.player.pos.x.toFixed(2), z: +GAME.player.pos.z.toFixed(2) }));

out.resetA = await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(63.5, UL.WORLD.WALK_BLUE, 20); p.vel.set(0, 0, 0); p.yaw = 0;
  return p.pos.x;
});
await page.keyboard.down('KeyA');
await wait(500);
await page.keyboard.up('KeyA');
await wait(200);
out.afterA = await page.evaluate(() => ({ x: +GAME.player.pos.x.toFixed(2), z: +GAME.player.pos.z.toFixed(2) }));

// flip
out.flip = await page.evaluate(() => {
  const p = GAME.player;
  p.pos.set(63.5, UL.WORLD.WALK_BLUE, 39.95);
  p.vel.set(0, 0, 0); p.yaw = 0; p.gravUp = 1;
  return { z: p.pos.z, g: p.gravUp };
});
await wait(1600);
out.flipped = await page.evaluate(() => ({
  g: GAME.player.gravUp,
  pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)),
  right: GAME.screenRight().toArray(),
  state: GAME.state
}));
await page.keyboard.down('KeyD');
await wait(500);
await page.keyboard.up('KeyD');
await wait(200);
out.flippedD = await page.evaluate(() => ({ x: +GAME.player.pos.x.toFixed(2), pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)) }));

// shop
out.shop = await page.evaluate(() => {
  const G = GAME;
  G.start('bara');
  G.player.pos.set(G.blueCore.pos.x, UL.WORLD.WALK_BLUE, G.blueCore.pos.z + 2);
  G.gold = 10000;
  G.updateHud();
  const before = { ad: G.attackDamage(), ap: G.player.ap, hp: G.player.maxHp, armor: G.player.armor, gold: Math.floor(G.gold) };
  const ok = [G.buyItem('skyfang'), G.buyItem('ember'), G.buyItem('bulwark')];
  return {
    before,
    ok,
    after: { ad: G.attackDamage(), ap: G.player.ap, hp: G.player.maxHp, armor: G.player.armor, gold: Math.floor(G.gold) },
    items: G.player.items,
    slots: document.querySelectorAll('#itemSlots .islot.on').length,
    hudGold: document.getElementById('gold').textContent
  };
});

// open shop via key and click one card
await page.evaluate(() => {
  GAME.player.pos.set(GAME.blueCore.pos.x, UL.WORLD.WALK_BLUE, GAME.blueCore.pos.z + 2);
  GAME.gold = 3000;
  GAME.updateHud();
});
await page.keyboard.press('KeyP');
await wait(300);
out.shopUI = await page.evaluate(() => ({
  state: GAME.state,
  open: !document.getElementById('shop').classList.contains('hidden'),
  cards: document.querySelectorAll('.shopitem').length
}));
await page.click('.shopitem');
out.shopClick = await page.evaluate(() => ({
  items: GAME.player.items.length,
  gold: Math.floor(GAME.gold),
  slots: document.querySelectorAll('#itemSlots .islot.on').length
}));
await page.keyboard.press('KeyP');
await wait(300);
out.shopClosed = await page.evaluate(() => ({ state: GAME.state, hidden: document.getElementById('shop').classList.contains('hidden') }));

// river crossing walk (from base to red island)
await page.evaluate(() => {
  GAME.start('bara');
  GAME.player.pos.set(63.5, UL.WORLD.WALK_BLUE, 34);
  GAME.player.yaw = 0;
  GAME.player.gravUp = 1;
});
await page.keyboard.down('KeyW');
await wait(3500);
await page.keyboard.up('KeyW');
out.crossed = await page.evaluate(() => ({
  pos: GAME.player.pos.toArray().map((v) => +v.toFixed(2)),
  g: GAME.player.gravUp,
  alive: GAME.player.alive,
  state: GAME.state
}));

console.log(JSON.stringify(out, null, 1));
console.log('errors:', errs.join('\n') || '(none)');
await browser.close();
