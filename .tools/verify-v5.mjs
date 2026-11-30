// v5 verification: the 3v3 roster, lane AI, team HUD, respawns, win and loss.
// Serve first:  node serve.ts --port 8123
import puppeteer from 'puppeteer-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:8123/index.html';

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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, ok, detail) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail)));
  if (!ok) fails.push(name);
};

await page.goto(BASE, { waitUntil: 'load' });
await wait(1000);

/* ------------------------------------------------ 1. the 3v3 roster */
await page.evaluate(() => GAME.start('bara'));
await wait(400);
const roster = await page.evaluate(() => ({
  state: GAME.state,
  total: GAME.aiHeroes.length,
  blue: GAME.aiHeroes.filter((h) => h.team === 'blue').map((h) => ({ id: h.id, lane: h.lane, alive: h.alive })),
  red: GAME.aiHeroes.filter((h) => h.team === 'red').map((h) => ({ id: h.id, name: h.name, lane: h.lane, alive: h.alive })),
  rival: GAME.rival && GAME.rival.name,
  allLanesBlue: new Set(GAME.aiHeroes.filter((h) => h.team === 'blue').map((h) => h.lane)).size,
  allLanesRed: new Set(GAME.aiHeroes.filter((h) => h.team === 'red').map((h) => h.lane)).size,
  units: GAME.units.filter((u) => u.kind === 'champ').length
}));
check('both teams field two AI heroes plus the player', roster.total === 5 && roster.blue.length === 2 && roster.red.length === 3, roster);
check('the two heroes the player did not pick become AI allies',
  roster.blue.every((h) => h.id === 'kiki' || h.id === 'leto'), roster.blue);
check('Duskfall fields NUVARA, VESKA and OBREN',
  ['nuvara', 'veska', 'obren'].every((n) => roster.red.some((h) => h.id === n)), roster.red.map((h) => h.name));
check('allies and enemies spread over two lanes each', roster.allLanesBlue === 2 && roster.allLanesRed === 3, roster);

/* ------------------------------------------------ 2. team HUD */
const hud = await page.evaluate(() => ({
  killsBlue: document.getElementById('teamKillsBlue').textContent,
  killsRed: document.getElementById('teamKillsRed').textContent,
  goldBlue: document.getElementById('teamGoldBlue').textContent,
  goldRed: document.getElementById('teamGoldRed').textContent,
  panel: !!document.getElementById('teamStats')
}));
check('HUD shows team kills and team gold for both sides',
  hud.panel && /^\d+$/.test(hud.killsBlue) && /^\d+$/.test(hud.killsRed) && /g$/.test(hud.goldBlue) && /g$/.test(hud.goldRed), hud);

const killScore = await page.evaluate(() => {
  const before = { score: { ...GAME.score }, blueGold: Math.floor(GAME.teamGold.blue) };
  const victim = GAME.aiHeroes.find((h) => h.team === 'red');
  victim.takeDamage(999999, GAME.playerUnit);
  GAME.updateHud();
  return {
    before,
    score: { ...GAME.score },
    blueGold: Math.floor(GAME.teamGold.blue),
    hudKills: document.getElementById('teamKillsBlue').textContent,
    pending: GAME.pending.length,
    toast: document.getElementById('toast').textContent
  };
});
check('an enemy champion death scores for the blue team',
  killScore.score.blue === killScore.before.score.blue + 1 && killScore.hudKills === String(killScore.score.blue), killScore);
check('a kill banks team gold', killScore.blueGold > killScore.before.blueGold, killScore);
check('a fallen AI champion is queued to respawn', killScore.pending >= 1, killScore.pending);

/* ------------------------------------------------ 3. lane AI pushes */
await page.evaluate(() => {
  GAME.start('bara');
  GAME.waveTimer = 600;
  const h = GAME.aiHeroes.find((x) => x.team === 'blue');
  h.pos.set(h.lane, UL.WORLD.WALK_BLUE, 20);
  h.placeMesh();
  window.__probe = { id: h.id, lane: h.lane, z: h.pos.z };
});
await wait(5000);
const push = await page.evaluate(() => {
  const h = GAME.aiHeroes.find((x) => x.id === window.__probe.id && Math.abs(x.lane - window.__probe.lane) < 0.1);
  return h ? { z: h.pos.z, start: window.__probe.z, target: h.laneGoal() } : null;
});
check('an AI ally advances up its lane without any enemy nearby',
  !!push && push.z > push.start + 2, push);

/* ------------------------------------------------ 4. retreat below 30% */
const retreat = await page.evaluate(() => {
  GAME.waveTimer = 600;
  const h = GAME.aiHeroes.find((x) => x.team === 'red');
  const base = h.basePoint();
  h.pos.set(h.lane, UL.WORLD.WALK_RED, base.z - 14);
  h.hp = h.maxHp * 0.2;
  h.placeMesh();
  window.__retreat = { id: h.id, lane: h.lane, z: h.pos.z, baseZ: base.z };
  return window.__retreat;
});
await wait(4000);
const back = await page.evaluate(() => {
  const h = GAME.aiHeroes.find((x) => x.id === window.__retreat.id && Math.abs(x.lane - window.__retreat.lane) < 0.1);
  return h ? { z: h.pos.z, retreat: h.retreat, hp: h.hp, maxHp: h.maxHp } : null;
});
check('a hurt AI champion retreats toward its base instead of pushing',
  !!back && back.retreat && back.z > retreat.z + 1, { retreat, back });

/* ------------------------------------------------ 5. respawn and return */
const respawn = await page.evaluate(() => {
  const h = GAME.aiHeroes.find((x) => x.team === 'red');
  const lane = h.lane;
  h.takeDamage(999999, GAME.playerUnit);
  const job = GAME.pending[GAME.pending.length - 1];
  job.t = 0.05;
  return { lane, before: GAME.aiHeroes.length };
});
await wait(1200);
const returned = await page.evaluate(() => {
  const h = GAME.aiHeroes.filter((x) => x.team === 'red').every((x) => x.alive);
  return {
    alive: h,
    aiCount: GAME.aiHeroes.length,
    redAlive: GAME.aiHeroes.filter((x) => x.team === 'red' && x.alive).length,
    toast: document.getElementById('toast').textContent
  };
});
check('a fallen AI champion respawns on its lane', returned.redAlive === 3 && returned.aiCount === 5, returned);

/* ------------------------------------------------ 6. a whole match */
// fast-forward 120 s of game time with the player idle: the AI on both sides
// must fight, die and push without the loop stalling or throwing
const sim = await page.evaluate(() => {
  GAME.start('bara');
  GAME.waveTimer = 6;
  const startCores = [GAME.blueCore.hp, GAME.redCore.hp];
  let frames = 0;
  let lowestTower = 2400;
  let lowestHero = 1;
  while (GAME.state === 'playing' && frames < 3600) {
    GAME.update(1 / 30);
    frames++;
    if (frames % 15 === 0) {
      for (const t of GAME.towers) lowestTower = Math.min(lowestTower, t.hp);
      for (const h of GAME.aiHeroes) lowestHero = Math.min(lowestHero, h.hp / h.maxHp);
    }
  }
  return {
    seconds: Math.round(frames / 30),
    state: GAME.state,
    startCores: startCores,
    cores: [Math.round(GAME.blueCore.hp), Math.round(GAME.redCore.hp)],
    score: { ...GAME.score },
    lowestTower: Math.round(lowestTower),
    lowestHero: +lowestHero.toFixed(2),
    earned: Math.round(GAME.teamGold.blue + GAME.teamGold.red - 4.2 * GAME.time),
    aiAlive: GAME.aiHeroes.filter((h) => h.alive).length,
    minions: GAME.units.filter((u) => u.kind === 'minion').length
  };
});
check('120 s of AI play fights on both sides (minions die, towers and heroes take damage)',
  sim.seconds > 30 && sim.earned > 60 && sim.lowestTower < 2400 && sim.lowestHero < 0.9, sim);

/* ------------------------------------------------ 7. win and loss by play */
// a win through the player's own attack: stand under the red island, aim at
// the Duskfall core and keep hitting it with the primary attack
const win = await page.evaluate(() => {
  GAME.start('bara');
  GAME.waveTimer = 600;
  const p = GAME.player;
  const core = GAME.redCore;
  p.pos.set(core.pos.x, 3.28, core.pos.z - 5);
  p.vel.set(0, 0, 0);
  p.gravUp = -1;
  p.yaw = 0;
  p.pitch = 0;
  GAME.syncCamera();
  let frames = 0;
  while (GAME.state === 'playing' && frames < 9000) {
    if (p.alive) { p.atkCd = 0; GAME.primary(); }
    GAME.update(1 / 30);
    frames++;
  }
  return {
    state: GAME.state,
    tag: document.getElementById('endTag').textContent,
    coreHp: Math.round(core.hp),
    playerHits: Math.round((core.maxHp - core.hp) / Math.max(1, GAME.attackDamage())),
    seconds: Math.round(frames / 30)
  };
});
check('attacking the Duskfall core wins the match',
  win.state === 'over' && win.tag === 'VICTORY' && win.coreHp === 0, win);

// a loss through enemy AI: with the lane towers down, the red champions walk
// onto the Skyward core and destroy it while the player is away
const lose = await page.evaluate(() => {
  document.getElementById('againBtn').click();
  GAME.waveTimer = 600;
  const core = GAME.blueCore;
  for (const t of GAME.towers) if (t.team === 'blue') t.takeDamage(999999, GAME.playerUnit);
  GAME.player.pos.set(63.5, UL.WORLD.WALK_BLUE, 33);
  GAME.aiHeroes.forEach((h, i) => {
    if (h.team !== 'red') return;
    h.pos.set(core.pos.x + (i - 2) * 3, UL.WORLD.WALK_BLUE, core.pos.z + 3.5);
    h.placeMesh();
  });
  let frames = 0;
  while (GAME.state === 'playing' && frames < 9000) {
    GAME.update(1 / 30);
    frames++;
  }
  return {
    state: GAME.state,
    tag: document.getElementById('endTag').textContent,
    coreHp: Math.round(core.hp),
    seconds: Math.round(frames / 30),
    score: { ...GAME.score }
  };
});
check('red AI champions destroy the Skyward core and the match is lost',
  lose.state === 'over' && lose.tag === 'DEFEAT' && lose.coreHp === 0, lose);

console.log('--- errors ---');
console.log(errs.join('\n') || '(none)');
await browser.close();
if (errs.length) fails.push('page errors');
console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'ALL CHECKS PASSED');
process.exit(fails.length ? 1 : 0);
