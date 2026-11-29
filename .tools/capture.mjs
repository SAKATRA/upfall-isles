import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const OUT = process.argv[2] || 'shots-raw';
const scenes = process.argv.slice(3);
const list = scenes.length ? scenes : ['cover', 'battle', 'flip', 'win'];
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[err] ' + m.text()); });

for (const scene of list) {
  await page.goto('http://127.0.0.1:8123/index.html?shot=' + scene, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 3200));
  const info = await page.evaluate(() => {
    const g = window.GAME;
    return g ? {
      scene: g.state, units: g.units.length,
      minions: g.units.filter((u) => u.kind === 'minion').length,
      p: [+g.player.pos.x.toFixed(1), +g.player.pos.y.toFixed(1), +g.player.pos.z.toFixed(1)],
      err: (document.getElementById('err') || {}).textContent || ''
    } : { no: 'game' };
  });
  await page.screenshot({ path: OUT + '/' + scene + '.jpg', type: 'jpeg', quality: 80 });
  console.log(scene, JSON.stringify(info));
}
console.log(logs.slice(0, 20).join('\n'));
await browser.close();
