import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const OUT = 'screenshots';
const scenes = [
  ['1-cover.jpg', 'overview'],
  ['2-lane.jpg', 'battle'],
  ['3-gravup.jpg', 'flip'],
  ['4-victory.jpg', 'win']
];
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

for (const [file, scene] of scenes) {
  await page.goto('http://127.0.0.1:8123/index.html?shot=' + scene, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 3500));
  await page.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 82 });
  const bytes = fs.statSync(OUT + '/' + file).size;
  console.log(file, scene, bytes + ' bytes');
}
console.log(errs.join('\n') || '(no page errors)');
await browser.close();
