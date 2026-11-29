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
await new Promise((r) => setTimeout(r, 800));
const out = {};
out.title = await page.evaluate(() => ({ state: GAME.state, btn: document.getElementById('startBtn').textContent, disabled: document.getElementById('startBtn').disabled, cards: document.querySelectorAll('.card').length }));

await page.evaluate(() => GAME.start('kiki'));
out.started = await page.evaluate(() => ({ state: GAME.state, towers: GAME.towers.length, cores: [GAME.blueCore.alive, GAME.redCore.alive], rival: !!GAME.rival }));

// walk north across the sky river
await page.keyboard.down('KeyW');
await new Promise((r) => setTimeout(r, 3400));
out.beforeFlip = await page.evaluate(() => ({ z: +GAME.player.pos.z.toFixed(1), y: +GAME.player.pos.y.toFixed(1), grav: GAME.player.gravUp, label: document.getElementById('gravText').textContent }));
await new Promise((r) => setTimeout(r, 2600));
out.afterFlip = await page.evaluate(() => ({ z: +GAME.player.pos.z.toFixed(1), y: +GAME.player.pos.y.toFixed(1), grav: GAME.player.gravUp, label: document.getElementById('gravText').textContent, onRed: GAME.player.pos.z > 34.6 }));
await page.keyboard.up('KeyW');

// dash
await page.keyboard.down('ShiftLeft');
await new Promise((r) => setTimeout(r, 120));
out.dash = await page.evaluate(() => ({ cd: +GAME.player.dashCd.toFixed(2), t: +GAME.player.dashT.toFixed(2) }));
await page.keyboard.up('ShiftLeft');

// storm orb
out.orb = await page.evaluate(() => {
  const before = GAME.projectiles.length;
  GAME.player.abilityCd = 0;
  GAME.useAbility();
  return { before, after: GAME.projectiles.length, cd: +GAME.player.abilityCd.toFixed(2) };
});

// mine a block and place one
out.blocks = await page.evaluate(() => {
  GAME.player.pitch = -1.4;
  GAME.player.atkCd = 0;
  const b0 = GAME.blockScore;
  GAME.primary();
  const b1 = GAME.blockScore;
  GAME.secondary();
  const b2 = GAME.blockScore;
  return { mined: b1 - b0, placed: b2 - b1 };
});

// let a wave spawn and fight
out.wave = await page.evaluate(() => {
  GAME.waveTimer = 0.1;
  return { units: GAME.units.length };
});
await new Promise((r) => setTimeout(r, 9000));
out.combat = await page.evaluate(() => {
  const mins = GAME.units.filter((u) => u.kind === 'minion');
  return {
    minions: mins.length,
    hurt: mins.filter((m) => m.hp < m.maxHp).length,
    dead: GAME.kills,
    coreHp: [Math.round(GAME.blueCore.hp), Math.round(GAME.redCore.hp)]
  };
});
await new Promise((r) => setTimeout(r, 6000));
out.combat2 = await page.evaluate(() => {
  const mins = GAME.units.filter((u) => u.kind === 'minion');
  return { minions: mins.length, hurt: mins.filter((m) => m.hp < m.maxHp).length, kills: GAME.kills, gold: GAME.gold };
});

// defeat -> restart
out.end = await page.evaluate(() => {
  GAME.blueCore.takeDamage(99999, GAME.playerUnit);
  return { state: GAME.state, tag: document.getElementById('endTag').textContent, title: document.getElementById('endTitle').textContent, endedVisible: !document.getElementById('ending').classList.contains('hidden') };
});
out.restart = await page.evaluate(() => {
  document.getElementById('againBtn').click();
  return { state: GAME.state, hp: Math.round(GAME.player.hp), core: Math.round(GAME.blueCore.hp), units: GAME.units.length };
});

// victory path
out.victory = await page.evaluate(() => {
  GAME.redCore.takeDamage(99999, GAME.playerUnit);
  return { state: GAME.state, tag: document.getElementById('endTag').textContent };
});

console.log(JSON.stringify(out, null, 1));
console.log('--- errors ---');
console.log(errs.filter((e) => !e.includes('404')).join('\n') || '(none)');
await browser.close();
