// v3 dev probe: starts a match and dumps world, unit, marker and item state to
// confirm the page boots without page errors.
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
await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 1200));
console.log(JSON.stringify(await page.evaluate(() => {
  if (!window.GAME) return { noGame: true, err: document.getElementById('err').textContent };
  const G = GAME;
  const W = UL.WORLD;
  G.start('bara');
  return {
    state: G.state,
    dims: { SX: W.SX, SZ: W.SZ, RIVER: W.RIVER, WALK_RED: W.WALK_RED, BANK_Z: W.BANK_Z },
    player: G.player.pos.toArray(),
    core: G.blueCore.pos.toArray(),
    redCore: G.redCore.pos.toArray(),
    towers: G.towers.map((t) => [Math.round(t.pos.x), Math.round(t.pos.z), t.team]),
    epics: G.epics.map((e) => ({ type: e.type, pos: e.pos.toArray() })),
    markers: G.world.markers && G.world.markers.map((m) => m.id),
    riverMeshes: G.world.river && G.world.river.group.children.length,
    items: UL.ITEMS.length,
    err: document.getElementById('err').textContent
  };
}), null, 1));
console.log('errors:', errs.join('\n') || '(none)');
await browser.close();
