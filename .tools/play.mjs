// v3: the broad end-to-end playtest (heroes, VESKA, recall, epics, waves,
// shop and win/lose/restart); run it to catch regressions outside the 5 checks.
import puppeteer from 'puppeteer-core';

// UPFALL LEGENDS stage-2 playtest: hero select, rival champion, recall,
// epics + buffs, crystal pickups, waves, win/lose and restart.
// Serve the game first:  node serve.ts --port 8123
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:8123/index.html';

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push('[console] ' + m.text()); });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(BASE, { waitUntil: 'load' });
await wait(900);

const out = {};
out.title = await page.evaluate(() => ({
  state: GAME.state,
  cards: document.querySelectorAll('.card').length,
  champs: Object.keys(UL.CHAMPS),
  startEnabled: !document.getElementById('startBtn').disabled
}));

// ---- hero select: Bara ----
await page.evaluate(() => {
  document.querySelector('.card[data-champ="bara"]').click();
  GAME.start('bara');
});
await wait(400);
out.start = await page.evaluate(() => ({
  state: GAME.state,
  champ: GAME.player.champId,
  champLabel: document.getElementById('champName').textContent,
  rival: !!GAME.rival,
  rivalName: GAME.rival && GAME.rival.name,
  epics: GAME.epics.map((e) => e.type),
  ability: GAME.player.champ.abilityName,
  hudVisible: !document.getElementById('hud').classList.contains('hidden')
}));

// ---- recall: channel, cancel on movement, then complete ----
out.recallStart = await page.evaluate(() => {
  GAME.player.pos.set(30, UL.WORLD.WALK_BLUE, 20);
  GAME.recall();
  return { t: +GAME.player.recallT.toFixed(2), shown: document.getElementById('recall').classList.contains('show') };
});
await wait(350);
await page.keyboard.down('KeyW');
await wait(200);
await page.keyboard.up('KeyW');
out.recallCancel = await page.evaluate(() => ({ t: GAME.player.recallT, toast: document.getElementById('toast').textContent }));

out.recallDone = await page.evaluate(async () => {
  GAME.hurtPlayer(0);
  GAME.player.hp = 120;
  GAME.recall();
  return { t: GAME.player.recallT };
});
await wait(9000); // headless SwiftShader runs the clock slower than real time
out.recallAfter = await page.evaluate(() => ({
  t: GAME.player.recallT,
  z: +GAME.player.pos.z.toFixed(1),
  hp: Math.round(GAME.player.hp)
}));

// ---- Bara's Gale Cut hits the rival (both stood on the blue bank) ----
out.gale = await page.evaluate(() => {
  const r = GAME.rival;
  r.pos.set(30, UL.WORLD.WALK_BLUE, 20);
  r.placeMesh();
  GAME.player.pos.set(30, UL.WORLD.WALK_BLUE, 17);
  GAME.player.yaw = 0;
  GAME.player.abilityCd = 0;
  const before = r.hp;
  GAME.useAbility();
  return { before: Math.round(before), after: Math.round(r.hp), cd: +GAME.player.abilityCd.toFixed(1) };
});

// ---- epic rewards: Skywhale buff + crystal pickup ----
out.whale = await page.evaluate(() => {
  const whale = GAME.epics.find((e) => e.type === 'whale');
  whale.takeDamage(999999, GAME.playerUnit);
  return {
    whaleAlive: whale.alive,
    whaleT: Math.round(GAME.buffs.whaleT),
    pickups: GAME.pickups.length,
    gold: Math.floor(GAME.gold)
  };
});
out.crystal = await page.evaluate(() => {
  const pk = GAME.pickups[0];
  const before = Math.floor(GAME.gold);
  GAME.player.pos.set(pk.pos.x, UL.WORLD.WALK_BLUE, pk.pos.z);
  GAME.player.hp = 200;
  pk.update(0.016);
  return { before, after: Math.floor(GAME.gold), hp: Math.round(GAME.player.hp), left: GAME.pickups.length };
});

// ---- Cloud Drake permanent buff ----
out.drake = await page.evaluate(() => {
  const drake = GAME.epics.find((e) => e.type === 'drake');
  drake.takeDamage(999999, GAME.playerUnit);
  return { drakeAlive: drake.alive, buff: GAME.buffs.drake, mul: GAME.damageMul() };
});

// ---- rival death schedules a respawn ----
out.rivalDeath = await page.evaluate(() => {
  GAME.rival.takeDamage(999999, GAME.playerUnit);
  return {
    alive: GAME.rival.alive,
    pending: GAME.pending.length,
    kills: GAME.kills,
    score: GAME.score,
    gold: Math.floor(GAME.gold)
  };
});

// ---- waves fight on their own ----
out.wave = await page.evaluate(() => {
  GAME.waveTimer = 0.1;
  return { units: GAME.units.length };
});
await wait(9000);
out.combat = await page.evaluate(() => {
  const mins = GAME.units.filter((u) => u.kind === 'minion');
  return {
    minions: mins.length,
    hurt: mins.filter((m) => m.hp < m.maxHp).length,
    coreHp: [Math.round(GAME.blueCore.hp), Math.round(GAME.redCore.hp)]
  };
});
await wait(6000);
out.combat2 = await page.evaluate(() => {
  const mins = GAME.units.filter((u) => u.kind === 'minion');
  return {
    minions: mins.length,
    hurt: mins.filter((m) => m.hp < m.maxHp).length,
    deadMinions: GAME.cs,
    hud: {
      timer: document.getElementById('timer').textContent,
      gold: document.getElementById('gold').textContent,
      cs: document.getElementById('cs').textContent,
      score: document.getElementById('scoreText').textContent
    }
  };
});

// ---- Leto's rocket fires and splashes ----
await page.evaluate(() => GAME.start('leto'));
await wait(300);
out.leto = await page.evaluate(() => {
  GAME.player.abilityCd = 0;
  const before = GAME.projectiles.length;
  GAME.useAbility();
  return {
    champ: GAME.player.champId,
    projectile: GAME.projectiles.length > before,
    splash: GAME.projectiles[GAME.projectiles.length - 1].splash,
    headline: document.getElementById('cdQ').textContent
  };
});

// ---- defeat -> restart -> victory ----
out.end = await page.evaluate(() => {
  GAME.blueCore.takeDamage(99999, GAME.playerUnit);
  return {
    state: GAME.state,
    tag: document.getElementById('endTag').textContent,
    shown: !document.getElementById('ending').classList.contains('hidden')
  };
});
out.restart = await page.evaluate(() => {
  document.getElementById('againBtn').click();
  return {
    state: GAME.state,
    hp: Math.round(GAME.player.hp),
    core: Math.round(GAME.blueCore.hp),
    rival: !!GAME.rival,
    epics: GAME.epics.length,
    drakeBuff: GAME.buffs.drake
  };
});
out.victory = await page.evaluate(() => {
  GAME.redCore.takeDamage(99999, GAME.playerUnit);
  return { state: GAME.state, tag: document.getElementById('endTag').textContent };
});

console.log(JSON.stringify(out, null, 1));
console.log('--- errors ---');
console.log(errs.join('\n') || '(none)');
await browser.close();
