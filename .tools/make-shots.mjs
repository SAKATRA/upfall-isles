// v3: legacy four-shot renderer for the ?shot= scenes; shots-v3.mjs is the
// current hand-in capture, this is kept for quick low-detail grabs.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Renders the four hand-in screenshots from the scripted ?shot= scenes.
// Serve the game first:  node serve.ts --port 8123
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const OUT = fileURLToPath(new URL('../screenshots', import.meta.url));
const scenes = [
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

for (const [file, scene] of scenes) {
  await page.goto('http://127.0.0.1:8123/index.html?shot=' + scene, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 3800));
  await page.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 84 });
  const bytes = fs.statSync(OUT + '/' + file).size;
  console.log(file, scene, bytes + ' bytes');
}

// fail loudly if a scene threw or a screenshot is blank/over the dossier cap
const bad = errs.filter((e) => e.includes('pageerror') || e.includes('UL.'));
for (const [file] of scenes) {
  const size = fs.statSync(OUT + '/' + file).size;
  if (size < 12000) bad.push(file + ' looks blank (' + size + ' bytes)');
  if (size > 262144) bad.push(file + ' is over the 256 KiB screenshot cap');
}
console.log(errs.join('\n') || '(no page errors)');
await browser.close();
if (bad.length) {
  console.error('FAILED:\n' + bad.join('\n'));
  process.exit(1);
}
