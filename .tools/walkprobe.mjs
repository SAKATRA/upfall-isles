// v3 dev probe: logs the walk across the river mouth frame by frame, used to
// verify the player is no longer trapped under the mirrored canopy.
import puppeteer from 'puppeteer-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => {
  GAME.start('bara');
  const p = GAME.player;
  p.pos.set(63.5, -2, 34);
  p.yaw = 0; p.gravUp = 1; p.vel.set(0, 0, 0);
  window.__log = [];
  setInterval(() => {
    window.__log.push([+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2), p.gravUp, GAME.state]);
  }, 250);
});
await page.keyboard.down('KeyW');
await new Promise((r) => setTimeout(r, 3500));
await page.keyboard.up('KeyW');
await new Promise((r) => setTimeout(r, 500));
console.log(JSON.stringify(await page.evaluate(() => ({
  log: window.__log,
  solidAt: (() => { const out = []; for (let z = 39; z <= 41; z++) for (let y = -3; y <= 0; y++) for (let x = 62; x <= 66; x++) if (GAME.world.solid(x, y, z)) out.push([x, y, z, GAME.world.getBlock(x, y, z)]); return out; })(),
  pos: GAME.player.pos.toArray(), g: GAME.player.gravUp
})), null, 1));
await browser.close();
