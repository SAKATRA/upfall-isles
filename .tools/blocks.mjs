// v3 dev probe: dumps the block grid around the river mouth — the tool used to
// find the mirrored leaves that used to block the crossing.
import puppeteer from 'puppeteer-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 900));
console.log(JSON.stringify(await page.evaluate(() => {
  GAME.start('bara');
  const w = GAME.world;
  const rows = [];
  for (let z = 37; z <= 42; z++) {
    for (let x = 62; x <= 65; x++) {
      for (let y = -3; y <= 6; y++) {
        const b = w.getBlock(x, y, z);
        if (b) rows.push([x, y, z, b, UL.BLOCK_INFO[b] && UL.BLOCK_INFO[b].name]);
      }
    }
  }
  return { rows, walk: w.walkY(40), names: UL.BLOCK };
}), null, 1));
await browser.close();
