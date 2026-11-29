import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Renders the four hand-in screenshots from the scripted ?shot= scenes:
//  1-cover.jpg   hero select / title
//  2-lane.jpg    mid-lane teamfight
//  3-drake.jpg   Cloud Drake lair
//  4-victory.jpg shattered Duskfall Core
// Serve first:  node serve.ts --port 8123
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:8123/index.html';
const OUT = fileURLToPath(new URL('../screenshots', import.meta.url));
const SCENES = [
  ['1-cover.jpg', 'cover'],
  ['2-lane.jpg', 'battle'],
  ['3-drake.jpg', 'epic'],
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

const problems = [];
for (const [file, scene] of SCENES) {
  await page.goto(BASE + '?shot=' + scene, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 4200));
  await page.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 84 });
  const bytes = fs.statSync(OUT + '/' + file).size;
  console.log(file, '·', scene, '·', bytes + ' bytes');
  if (bytes < 12000) problems.push(file + ' looks blank (' + bytes + ' bytes)');
  if (bytes > 262144) problems.push(file + ' is over the 256 KiB screenshot cap (' + bytes + ' bytes)');
}

console.log(errs.join('\n') || '(no page errors)');
await browser.close();
if (errs.length) problems.push('page errors');
if (problems.length) {
  console.error('FAILED:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('SCREENSHOTS OK');
