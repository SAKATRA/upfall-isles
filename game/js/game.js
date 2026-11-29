/* ============================================================
   game.js — player, camera, gravity flip, waves, HUD and rules.
   ============================================================ */
(function (UL) {
  'use strict';

  const W = UL.WORLD;
  const B = UL.BLOCK;

  const CHAMPS = {
    kiki: {
      name: 'KIKI', title: 'STORM FOX', color: 0x8b6bff, accent: 0xd9ccff,
      hp: 620, speed: 6.6, dmg: 20, range: 8.5, ability: 'orb',
      abilityName: 'STORM ORB', abilityCd: 4.5
    }
  };

  const Sound = {
    ctx: null,
    init() {
      if (this.ctx) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      } catch (e) { this.ctx = null; }
    },
    tone(freq, dur, type, gain) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), t + dur);
      g.gain.setValueAtTime(gain || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    hit() { this.tone(220, 0.09, 'square', 0.05); },
    break_() { this.tone(150, 0.1, 'sawtooth', 0.05); },
    place() { this.tone(320, 0.08, 'square', 0.04); },
    flip() { this.tone(600, 0.45, 'sine', 0.09); },
    win() { this.tone(520, 0.7, 'triangle', 0.1); },
    lose() { this.tone(150, 0.9, 'sawtooth', 0.1); }
  };

  /* player as a targetable pseudo-unit */
  class PlayerUnit {
    constructor(game) {
      this.game = game;
      this.team = 'blue';
      this.kind = 'champ';
      this.type = 'player';
      this.radius = 0.45;
      this.alive = true;
      this.isPlayer = true;
    }
    get pos() { return this.game.player.pos; }
    get hp() { return this.game.player.hp; }
    get maxHp() { return this.game.player.maxHp; }
    takeDamage(n) { this.game.hurtPlayer(n); }
    update() {}
    updateBar() {}
    distTo(o) { return Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z); }
  }

  class Game {
    constructor() {
      this.canvas = document.getElementById('view');
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (THREE.SRGBColorSpace) this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 600);
      this.clock = new THREE.Clock();

      this.state = 'title';
      this.time = 0;
      this.units = [];
      this.projectiles = [];
      this.effects = [];
      this.keys = Object.create(null);
      this.selectedChamp = null;
      this.hotbar = 0;
      this.gold = 0;
      this.kills = 0;
      this.blockScore = 0;
      this.waveNo = 0;
      this.waveTimer = 8;
      this.flipAnim = 0;
      this.flipAxis = new THREE.Vector3(0, 0, 1);
      this.hudDirty = true;
      this.overlay = false;

      this.buildSky();
      this.world = new UL.World(this.scene);
      this.world.buildClouds();
      this.buildLights();
      this.cacheDom();
      this.buildHotbar();
      this.bindInput();
      this.player = this.makePlayer('kiki');
      this.playerUnit = new PlayerUnit(this);
      this.titleCam();
      this.selectChamp('kiki');

      document.getElementById('title').classList.remove('hidden');
      this.updateHotbar();
      this.animate();
    }

    /* ---------------- setup ---------------- */
    buildSky() {
      const c = document.createElement('canvas');
      c.width = 8; c.height = 256;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.00, '#0a1b3a');
      grad.addColorStop(0.28, '#2b5f9e');
      grad.addColorStop(0.52, '#77b4e8');
      grad.addColorStop(0.70, '#bfe4ff');
      grad.addColorStop(0.86, '#ffe4c4');
      grad.addColorStop(1.00, '#ffb37a');
      g.fillStyle = grad;
      g.fillRect(0, 0, 8, 256);
      const tex = new THREE.CanvasTexture(c);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(420, 24, 16),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
      );
      this.scene.add(dome);
      this.scene.fog = new THREE.Fog(0xc3dcf2, 150, 480);

      // a warm sun disc far away
      const sun = new THREE.Mesh(
        new THREE.SphereGeometry(12, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false })
      );
      sun.position.set(-160, 150, 260);
      this.scene.add(sun);
    }

    buildLights() {
      this.scene.add(new THREE.HemisphereLight(0xe4f3ff, 0x9fb6c8, 0.72));
      const sun = new THREE.DirectionalLight(0xfff3d6, 0.95);
      sun.position.set(70, 120, 60);
      this.scene.add(sun);
      // the inverted island is lit by a second sun rising from below
      const fill = new THREE.DirectionalLight(0xcfe2ff, 0.55);
      fill.position.set(-50, -110, 30);
      this.scene.add(fill);
      this.scene.add(new THREE.AmbientLight(0xffffff, 0.24));
    }

    cacheDom() {
      const $ = (id) => document.getElementById(id);
      this.dom = {
        hud: $('hud'), title: $('title'), pause: $('pause'), ending: $('ending'),
        timer: $('timer'), waveLabel: $('waveLabel'),
        coreBlue: $('coreBlue'), coreRed: $('coreRed'),
        kills: $('kills'), gold: $('gold'), blocks: $('blocks'),
        selfHp: $('selfHp'), selfHpTxt: $('selfHpTxt'), champName: $('champName'),
        grav: $('grav'), gravArrow: $('gravArrow'), gravText: $('gravText'),
        cdQ: $('cdQ'), cdDash: $('cdDash'), skillQ: $('skillQ'), skillDash: $('skillShift'),
        toast: $('toast'), minimap: $('minimap'),
        endTag: $('endTag'), endTitle: $('endTitle'), endSub: $('endSub'),
        endTime: $('endTime'), endKills: $('endKills'), endGold: $('endGold'), endBlocks: $('endBlocks')
      };
      this.mm = this.dom.minimap.getContext('2d');
      this.dom.timer.parentElement.style.opacity = 1;
    }

    buildHotbar() {
      const hb = document.getElementById('hotbar');
      hb.innerHTML = '';
      UL.PLACEABLE.forEach((id, i) => {
        const d = document.createElement('div');
        d.className = 'slot' + (i === this.hotbar ? ' on' : '');
        d.dataset.i = String(i);
        d.innerHTML = '<em>' + (i + 1) + '</em><img alt="' + UL.BLOCK_INFO[id].name + '" src="' + UL.blockIcon(id) + '">';
        d.addEventListener('mousedown', (e) => { e.stopPropagation(); this.selectSlot(i); });
        hb.appendChild(d);
      });
    }

    selectSlot(i) {
      this.hotbar = i;
      this.updateHotbar();
    }

    selectChamp(id) {
      this.selectedChamp = id;
      document.querySelectorAll('.card').forEach((c) => c.classList.toggle('sel', c.dataset.champ === id));
      const btn = document.getElementById('startBtn');
      btn.disabled = false;
      btn.textContent = 'ENTER THE SKY RIVER';
    }

    updateHotbar() {
      const slots = document.querySelectorAll('#hotbar .slot');
      slots.forEach((s, i) => s.classList.toggle('on', i === this.hotbar));
    }

    toast(msg) {
      const t = this.dom.toast;
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(this._toastT);
      this._toastT = setTimeout(() => t.classList.remove('show'), 1600);
    }

    /* ---------------- input ---------------- */
    bindInput() {
      window.addEventListener('resize', () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
      });

      document.getElementById('startBtn').addEventListener('click', () => {
        if (!this.selectedChamp) return;
        this.start(this.selectedChamp);
      });

      document.querySelectorAll('.card').forEach((card) => {
        card.addEventListener('click', () => this.selectChamp(card.dataset.champ));
      });

      document.getElementById('againBtn').addEventListener('click', () => {
        document.getElementById('ending').classList.add('hidden');
        this.start(this.selectedChamp || 'kiki');
      });

      document.getElementById('resumeBtn').addEventListener('click', () => this.resume());
      document.getElementById('quitBtn').addEventListener('click', () => {
        document.getElementById('pause').classList.add('hidden');
        this.toTitle();
      });

      window.addEventListener('keydown', (e) => {
        this.keys[e.code] = true;
        if (e.code === 'Escape') {
          if (this.state === 'playing') this.pauseGame();
          else if (this.state === 'paused') this.resume();
        }
        if (this.state !== 'playing') return;
        if (e.code.startsWith('Digit')) {
          const n = parseInt(e.code.slice(5), 10);
          if (n >= 1 && n <= 8) this.selectSlot(n - 1);
        }
        if (e.code === 'KeyQ') this.useAbility();
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dash();
        if (e.code === 'Space') e.preventDefault();
      });
      window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

      this.canvas.addEventListener('mousedown', (e) => {
        if (this.state !== 'playing') return;
        if (!document.pointerLockElement) { this.lockPointer(); return; }
        if (e.button === 0) this.primary();
        if (e.button === 2) this.secondary();
      });
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      document.addEventListener('mousemove', (e) => {
        if (this.state !== 'playing' || !document.pointerLockElement) return;
        const p = this.player;
        const s = 0.0022;
        p.yaw += e.movementX * s * p.gravUp;
        p.pitch -= e.movementY * s;
        p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
      });

      document.addEventListener('pointerlockchange', () => {
        if (!document.pointerLockElement && this.state === 'playing' && this.allowLock) {
          this.pauseGame();
        }
      });

      this.canvas.addEventListener('wheel', (e) => {
        if (this.state !== 'playing') return;
        this.selectSlot((this.hotbar + (e.deltaY > 0 ? 1 : 7)) % 8);
      });
    }

    lockPointer() {
      if (this.suppressLock) return;
      try {
        const r = this.canvas.requestPointerLock();
        if (r && r.catch) r.catch(() => {});
      } catch (e) { /* headless / iframe */ }
    }

    /* ---------------- match flow ---------------- */
    makePlayer(champId) {
      const c = CHAMPS[champId] || CHAMPS.kiki;
      return {
        team: 'blue', champId: champId, champ: c,
        pos: new THREE.Vector3(48, W.WALK_BLUE, 13),
        vel: new THREE.Vector3(),
        yaw: 0, pitch: -0.05,
        hp: c.hp, maxHp: c.hp,
        gravUp: 1, grounded: true, alive: true,
        radius: 0.32, height: 1.72, eye: 1.56,
        abilityCd: 0, dashCd: 0, atkCd: 0, recallT: 0,
        respawn: 0, flipT: 0, damaged: 0,
        dashT: 0, dashVX: 0, dashVZ: 0
      };
    }

    start(champId) {
      Sound.init();
      this.selectedChamp = champId;
      // clear the battlefield
      for (const u of this.units) {
        if (u.mesh) this.scene.remove(u.mesh);
        if (u.bar) u.bar.dispose(this.scene);
      }
      this.units = [];
      for (const p of this.projectiles) p.kill();
      this.projectiles = [];
      for (const e of this.effects) { this.scene.remove(e.mesh); }
      this.effects = [];

      this.player = this.makePlayer(champId);
      this.playerUnit = new PlayerUnit(this);
      this.units.push(this.playerUnit);

      this.blueCore = new UL.Core(this, 'blue');
      this.redCore = new UL.Core(this, 'red');
      this.units.push(this.blueCore, this.redCore);

      this.towers = [];
      for (const lane of W.LANES) {
        const t1 = new UL.Tower(this, 'blue', lane, W.TOWER_Z);
        const t2 = new UL.Tower(this, 'red', lane, 63 - W.TOWER_Z);
        this.towers.push(t1, t2);
        this.units.push(t1, t2);
      }

      this.gold = 0; this.kills = 0; this.blockScore = 0;
      this.time = 0; this.waveNo = 0; this.waveTimer = 6;
      this.flipAnim = 0;
      this.overlay = false;
      this.state = 'playing';
      this.allowLock = true;

      const p = this.player;
      this.dom.champName.textContent = p.champ.name + ' · ' + p.champ.title;
      document.getElementById('cdQ').textContent = p.champ.abilityName;
      document.getElementById('title').classList.add('hidden');
      document.getElementById('ending').classList.add('hidden');
      this.dom.hud.classList.remove('hidden');
      this.scene.fog.near = 90;
      this.scene.fog.far = 300;
      this.syncCamera();
      this.lockPointer();
      this.toast('DESTROY THE DUSKFALL CORE');
    }

    toTitle() {
      this.state = 'title';
      this.dom.hud.classList.add('hidden');
      document.getElementById('title').classList.remove('hidden');
      document.getElementById('pause').classList.add('hidden');
      this.allowLock = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.titleCam();
    }

    pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      document.getElementById('pause').classList.remove('hidden');
      if (document.pointerLockElement) document.exitPointerLock();
      this.allowLock = false;
    }

    resume() {
      if (this.state !== 'paused') return;
      document.getElementById('pause').classList.add('hidden');
      this.state = 'playing';
      this.allowLock = true;
      this.lockPointer();
      this.clock.getDelta();
    }

    endGame(win, reason) {
      if (this.state === 'over') return;
      this.state = 'over';
      this.allowLock = false;
      if (document.pointerLockElement) document.exitPointerLock();
      const d = this.dom;
      d.ending.classList.remove('hidden');
      d.ending.classList.toggle('lost', !win);
      d.endTag.textContent = win ? 'VICTORY' : 'DEFEAT';
      d.endTitle.textContent = win ? 'DUSKFALL CORE SHATTERED' : reason;
      d.endSub.textContent = win
        ? 'The sky river runs quiet. The far island falls dark.'
        : 'The Skyward Core is lost — or the void took you.';
      d.endTime.textContent = this.clockText();
      d.endKills.textContent = String(this.kills);
      d.endGold.textContent = String(this.gold);
      d.endBlocks.textContent = String(this.blockScore);
      if (win) Sound.win(); else Sound.lose();
    }

    clockText() {
      const t = Math.floor(this.time);
      return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    }

    /* ---------------- camera ---------------- */
    titleCam() {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(-58, 9, 33);
      this.camera.lookAt(48, 9, 33);
    }

    cameraUpVector() {
      const p = this.player;
      const v = new THREE.Vector3(0, p.gravUp, 0);
      if (this.flipAnim > 0) {
        const k = this.flipAnim / 0.5;      // 1 -> 0
        v.applyAxisAngle(this.flipAxis, Math.PI * k);
      }
      return v;
    }

    lookDirection() {
      const p = this.player;
      const cp = Math.cos(p.pitch);
      return new THREE.Vector3(
        Math.sin(p.yaw) * cp,
        p.gravUp * Math.sin(p.pitch),
        Math.cos(p.yaw) * cp
      ).normalize();
    }

    /* the camera sits at the head end of the body, which flips with gravity */
    eyePos() {
      const p = this.player;
      const y = p.gravUp > 0 ? p.pos.y + p.eye : p.pos.y + p.height - p.eye;
      return new THREE.Vector3(p.pos.x, y, p.pos.z);
    }

    syncCamera() {
      const eye = this.eyePos();
      this.camera.position.copy(eye);
      this.camera.up.copy(this.cameraUpVector());
      const dir = this.lookDirection();
      this.camera.lookAt(eye.x + dir.x, eye.y + dir.y, eye.z + dir.z);
      this.camera.fov = 74;
      this.camera.updateProjectionMatrix();
    }

    /* ---------------- player ---------------- */
    hurtPlayer(n) {
      const p = this.player;
      if (!p.alive || this.state !== 'playing') return;
      p.hp -= n;
      p.damaged = 0.6;
      if (p.hp <= 0) {
        p.hp = 0;
        this.killPlayer();
      }
    }

    killPlayer() {
      const p = this.player;
      p.alive = false;
      p.respawn = 7;
      this.playerUnit.alive = false;
      p.recallT = 0;
      this.toast('YOU FELL — RESPAWNING AT THE CORE');
      Sound.hit();
    }

    respawnPlayer() {
      const p = this.player;
      p.alive = true;
      p.hp = p.maxHp;
      p.vel.set(0, 0, 0);
      p.pos.set(48, W.WALK_BLUE, 11);
      p.gravUp = 1;
      p.yaw = 0;
      this.playerUnit.alive = true;
      this.flipAnim = 0;
      this.syncCamera();
      this.toast('BACK IN THE FIGHT');
    }

    flipGravity(up) {
      const p = this.player;
      p.gravUp = up;
      p.vel.y = up * 4;
      this.flipAxis.copy(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw))).normalize();
      this.flipAnim = 0.5;
      this.dom.grav.classList.remove('flash');
      void this.dom.grav.offsetWidth;
      this.dom.grav.classList.add('flash');
      Sound.flip();
    }

    updatePlayer(dt) {
      const p = this.player;
      if (!p.alive) {
        p.respawn -= dt;
        if (p.respawn <= 0) this.respawnPlayer();
        return;
      }

      if (this.flipAnim > 0) this.flipAnim = Math.max(0, this.flipAnim - dt);

      const up = p.gravUp;
      const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      const right = new THREE.Vector3(up * Math.cos(p.yaw), 0, -up * Math.sin(p.yaw));

      let mx = 0, mz = 0;
      if (this.keys.KeyW) { mx += fwd.x; mz += fwd.z; }
      if (this.keys.KeyS) { mx -= fwd.x; mz -= fwd.z; }
      if (this.keys.KeyD) { mx += right.x; mz += right.z; }
      if (this.keys.KeyA) { mx -= right.x; mz -= right.z; }
      const ml = Math.hypot(mx, mz);
      if (ml > 0) { mx /= ml; mz /= ml; }

      const speed = p.champ.speed * (p.recallT > 0 ? 0 : 1);
      const targetX = mx * speed, targetZ = mz * speed;
      const accel = Math.min(1, dt * 14);
      p.vel.x += (targetX - p.vel.x) * accel;
      p.vel.z += (targetZ - p.vel.z) * accel;

      // a short burst from the dash overrides normal acceleration
      if (p.dashT > 0) {
        p.dashT = Math.max(0, p.dashT - dt);
        p.vel.x = p.dashVX;
        p.vel.z = p.dashVZ;
      }

      // gravity
      const g = -up * 30;
      p.vel.y += g * dt;
      if (this.keys.Space && p.grounded) {
        p.vel.y = up * 9.6;
        p.grounded = false;
        Sound.tone(300, 0.08, 'sine', 0.03);
      }
      if (Math.abs(p.vel.y) > 34) p.vel.y = Math.sign(p.vel.y) * 34;

      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(p.vel.y), Math.hypot(p.vel.x, p.vel.z)) * dt / 0.22));
      const sdt = dt / steps;
      p.grounded = false;
      for (let i = 0; i < steps; i++) {
        this.moveAxis(p, 'y', p.vel.y * sdt);
        this.moveAxis(p, 'x', p.vel.x * sdt);
        this.moveAxis(p, 'z', p.vel.z * sdt);
      }

      // timers
      p.abilityCd = Math.max(0, p.abilityCd - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.atkCd = Math.max(0, p.atkCd - dt);
      if (p.damaged > 0) p.damaged -= dt;

      if (p.recallT > 0) {
        p.recallT -= dt;
        if (p.recallT <= 0) {
          p.pos.set(48, W.WALK_BLUE, 11);
          p.vel.set(0, 0, 0);
          p.gravUp = 1;
          this.flipAnim = 0;
          p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.45);
          this.toast('RECALLED TO THE CORE');
        }
      }

      // heal near your own core
      const core = this.blueCore;
      if (core && core.alive && p.pos.distanceTo(core.pos) < 9) {
        p.hp = Math.min(p.maxHp, p.hp + dt * 55);
      }

      // the sky river flips gravity
      if (up === 1 && p.pos.z > W.RIVER_UP) this.flipGravity(-1);
      else if (up === -1 && p.pos.z < W.RIVER_DOWN) this.flipGravity(1);

      // the void
      if (p.pos.y < -34 || p.pos.y > 44) {
        this.endGame(false, 'LOST TO THE VOID');
        return;
      }

      this.playerUnit.alive = true;
      this.syncCamera();
    }

    moveAxis(p, axis, d) {
      if (d === 0) return;
      const r = p.radius, h = p.height;
      if (axis === 'y') p.pos.y += d; else if (axis === 'x') p.pos.x += d; else p.pos.z += d;

      const x0 = Math.floor(p.pos.x - r), x1 = Math.floor(p.pos.x + r);
      const y0 = Math.floor(p.pos.y + 0.0001), y1 = Math.floor(p.pos.y + h - 0.0001);
      const z0 = Math.floor(p.pos.z - r), z1 = Math.floor(p.pos.z + r);

      let hit = false;
      let ext = d > 0 ? Infinity : -Infinity;
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          for (let z = z0; z <= z1; z++) {
            if (!this.world.solid(x, y, z)) continue;
            hit = true;
            if (axis === 'y') {
              ext = d > 0 ? Math.min(ext, y) : Math.max(ext, y);
            } else if (axis === 'x') {
              ext = d > 0 ? Math.min(ext, x) : Math.max(ext, x);
            } else {
              ext = d > 0 ? Math.min(ext, z) : Math.max(ext, z);
            }
          }
        }
      }
      if (!hit) return;

      if (axis === 'y') {
        p.pos.y = d > 0 ? ext - h : ext + 1;
        p.vel.y = 0;
        if (d * p.gravUp < 0) p.grounded = true;
      } else if (axis === 'x') {
        p.pos.x = d > 0 ? ext - r : ext + 1 + r;
        p.vel.x = 0;
      } else {
        p.pos.z = d > 0 ? ext - r : ext + 1 + r;
        p.vel.z = 0;
      }
    }

    /* ---------------- block interaction ---------------- */
    rayBlocks(maxDist) {
      const eye = this.eyePos();
      const dir = this.lookDirection();
      const step = 0.06;
      let last = { x: Math.floor(eye.x), y: Math.floor(eye.y), z: Math.floor(eye.z) };
      for (let t = 0; t < maxDist; t += step) {
        const x = Math.floor(eye.x + dir.x * t);
        const y = Math.floor(eye.y + dir.y * t);
        const z = Math.floor(eye.z + dir.z * t);
        if (this.world.solid(x, y, z)) {
          return { x, y, z, nx: last.x, ny: last.y, nz: last.z, dist: t };
        }
        last = { x, y, z };
      }
      return null;
    }

    primary() {
      const p = this.player;
      if (!p.alive || p.atkCd > 0) return;
      p.atkCd = 0.42;

      const target = this.attackTarget();
      if (target) {
        p.recallT = 0;
        const dmg = p.champ.dmg;
        if (p.champ.range > 5) {
          this.launchProjectile({
            from: this.eyePos(),
            target: target, speed: p.champ.range > 8 ? 40 : 30,
            dmg: dmg, team: 'blue', color: p.champ.accent, radius: 0.16
          });
        } else {
          target.takeDamage(dmg, this.playerUnit);
          this.impact(new THREE.Vector3(target.pos.x, target.pos.y + 1, target.pos.z), 'blue');
          Sound.hit();
        }
        this.gold += 2;
        return;
      }

      const hit = this.rayBlocks(6.2);
      if (hit) {
        const id = this.world.getBlock(hit.x, hit.y, hit.z);
        this.world.setBlock(hit.x, hit.y, hit.z, 0);
        this.blocksMined = (this.blocksMined || 0) + 1;
        this.blockScore += 1;
        this.gold += 1;
        this.impact(new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5), id === B.CRYSTAL ? 'crystal' : 'stone');
        Sound.break_();
      }
    }

    secondary() {
      const hit = this.rayBlocks(6.2);
      if (!hit) return;
      const id = UL.PLACEABLE[this.hotbar];
      const x = hit.nx, y = hit.ny, z = hit.nz;
      if (this.world.solid(x, y, z)) return;
      // do not seal the player inside a block
      const p = this.player;
      const r = p.radius;
      if (x + 1 > p.pos.x - r && x < p.pos.x + r &&
          z + 1 > p.pos.z - r && z < p.pos.z + r &&
          y + 1 > p.pos.y && y < p.pos.y + p.height) return;
      if (this.world.setBlock(x, y, z, id)) {
        this.blockScore += 1;
        Sound.place();
      }
    }

    attackTarget() {
      const p = this.player;
      const eye = this.eyePos();
      const dir = this.lookDirection();
      let best = null, bestD = Infinity;
      for (const u of this.units) {
        if (!u.alive || u.team === p.team) continue;
        const dx = u.pos.x - p.pos.x, dz = u.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > p.champ.range + u.radius) continue;
        const to = new THREE.Vector3(u.pos.x - eye.x, (u.pos.y + 0.9) - eye.y, u.pos.z - eye.z).normalize();
        if (to.dot(dir) < 0.55) continue;
        if (d < bestD) { bestD = d; best = u; }
      }
      return best;
    }

    dash() {
      const p = this.player;
      if (!p.alive || p.dashCd > 0) return;
      p.dashCd = 1.8;
      p.dashT = 0.17;
      let dx = 0, dz = 0;
      if (this.keys.KeyW) dz += 1;
      if (this.keys.KeyS) dz -= 1;
      if (this.keys.KeyD) dx += 1;
      if (this.keys.KeyA) dx -= 1;
      const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      const dir = new THREE.Vector3(fwd.x * dz + right.x * dx, 0, fwd.z * dz + right.z * dx);
      if (dir.lengthSq() < 0.01) dir.copy(fwd);
      dir.normalize();
      p.dashVX = dir.x * 21;
      p.dashVZ = dir.z * 21;
      Sound.tone(520, 0.12, 'triangle', 0.05);
    }

    useAbility() {
      const p = this.player;
      if (!p.alive || p.abilityCd > 0) return;
      const c = p.champ;
      p.abilityCd = c.abilityCd;
      p.recallT = 0;
      const dir = this.lookDirection();
      const eye = this.eyePos();

      if (c.ability === 'orb') {
        this.launchProjectile({
          from: eye.clone().addScaledVector(dir, 0.8), dir: dir,
          speed: 30, dmg: 70, team: 'blue', color: 0xc9b4ff, radius: 0.42, ttl: 1.6
        });
        Sound.tone(700, 0.22, 'triangle', 0.06);
        this.toast('STORM ORB');
      } else if (c.ability === 'dash') {
        const far = eye.clone().addScaledVector(dir, 7);
        for (const u of this.units) {
          if (!u.alive || u.team === 'blue') continue;
          if (Math.hypot(u.pos.x - far.x, u.pos.z - far.z) < 3.4) {
            u.takeDamage(85, this.playerUnit);
            this.impact(new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z), 'wind');
          }
        }
        p.pos.addScaledVector(dir, 5.2);
        p.vel.set(dir.x * 6, p.gravUp * 2, dir.z * 6);
        Sound.tone(480, 0.2, 'sawtooth', 0.05);
        this.toast('GALE STEP');
      } else {
        this.launchProjectile({
          from: eye.clone().addScaledVector(dir, 0.8), dir: dir,
          speed: 18, dmg: 45, team: 'blue', color: 0xffcf6b, radius: 0.34, ttl: 1.8, splash: 4
        });
        Sound.tone(260, 0.25, 'square', 0.05);
        this.toast('BOOM ROCKET');
      }
    }

    recall() {
      const p = this.player;
      if (!p.alive || p.recallT > 0) return;
      p.recallT = 2.5;
      this.toast('RECALLING IN 2.5s');
    }

    /* ---------------- combat plumbing ---------------- */
    launchProjectile(o) {
      const pr = new UL.Projectile(this, o);
      this.projectiles.push(pr);
      return pr;
    }

    impact(pos, team) {
      const color = team === 'crystal' ? 0x9fe9ff : (team === 'wind' ? 0xb6fff0 : (team === 'blue' ? 0x9fdcff : 0xffb08f));
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 8, 6),
        new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.75 })
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.effects.push({ mesh: mesh, life: 0.28, max: 0.28 });
    }

    attack(src, tgt) {
      const ranged = src.kind === 'champ' || (src.kind === 'minion' && src.type === 'caster');
      if (ranged) {
        this.launchProjectile({
          from: new THREE.Vector3(src.pos.x, src.pos.y + 1.1, src.pos.z),
          target: tgt, speed: src.kind === 'champ' ? 34 : 26,
          dmg: src.dmg, team: src.team,
          color: src.team === 'blue' ? 0xaee6ff : 0xffc0a4, radius: 0.16
        });
      } else {
        tgt.takeDamage(src.dmg, src);
        this.impact(new THREE.Vector3(tgt.pos.x, tgt.pos.y + 0.9, tgt.pos.z), src.team);
      }
      if (src.kind === 'champ') Sound.hit();
    }

    nearestEnemy(unit, range, preferMinion) {
      let best = null, bestScore = Infinity;
      const py = unit.pos ? unit.pos.y : 0;
      for (const u of this.units) {
        if (!u.alive || u.team === unit.team) continue;
        if (u === this.playerUnit && !this.player.alive) continue;
        const dx = u.pos.x - unit.pos.x, dz = u.pos.z - unit.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > range || Math.abs(u.pos.y - py) > 14) continue;
        let score = d;
        if (preferMinion) score += { minion: 0, champ: 3, tower: 6, core: 9 }[u.kind] || 0;
        if (score < bestScore) { bestScore = score; best = u; }
      }
      return best;
    }

    onUnitDeath(u, killer) {
      const idx = this.units.indexOf(u);
      if (idx >= 0) this.units.splice(idx, 1);
      if (u.kind === 'minion') {
        this.gold += u.gold || 10;
        if (killer && killer.team === 'blue') this.kills += 1;
      } else if (u.kind === 'champ') {
        this.gold += 120;
        this.kills += 1;
      } else if (u.kind === 'tower') {
        this.gold += 180;
        this.kills += 1;
        this.toast('TOWER DESTROYED');
      } else if (u.kind === 'core') {
        this.endGame(u.team === 'red', 'THE SKYWARD CORE HAS FALLEN');
      }
      this.impact(new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z), u.team === 'blue' ? 'blue' : 'red');
    }

    /* ---------------- waves ---------------- */
    spawnWave() {
      this.waveNo += 1;
      const types = ['melee', 'melee', 'melee', 'caster'];
      if (this.waveNo % 3 === 0) types.push('siege');
      for (const lane of W.LANES) {
        for (const type of types) {
          for (const team of ['blue', 'red']) {
            if (this.units.filter((u) => u.kind === 'minion').length > 86) continue;
            this.units.push(new UL.Minion(this, team, lane, type));
          }
        }
      }
      if (this.waveNo === 1) this.toast('MINIONS HAVE SPAWNED');
    }

    updateWaves(dt) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.spawnWave();
        this.waveTimer = 26;
      }
    }

    /* ---------------- HUD ---------------- */
    updateHud() {
      const d = this.dom;
      const p = this.player;
      d.timer.textContent = this.clockText();
      const next = Math.max(0, Math.ceil(this.waveTimer));
      d.waveLabel.textContent = 'WAVE ' + (this.waveNo + 1) + ' IN ' + next + 's';

      const bc = this.blueCore, rc = this.redCore;
      if (bc) d.coreBlue.style.width = Math.max(0, (bc.hp / bc.maxHp) * 100).toFixed(1) + '%';
      if (rc) d.coreRed.style.width = Math.max(0, (rc.hp / rc.maxHp) * 100).toFixed(1) + '%';

      d.kills.textContent = String(this.kills);
      d.gold.textContent = String(this.gold);
      d.blocks.textContent = String(this.blockScore);

      d.selfHp.style.width = Math.max(0, (p.hp / p.maxHp) * 100).toFixed(1) + '%';
      d.selfHpTxt.textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;

      const upSide = p.gravUp < 0;
      d.grav.classList.toggle('up', upSide);
      d.gravArrow.textContent = upSide ? '▲' : '▼';
      d.gravText.textContent = upSide ? 'GRAVITY UP' : 'GRAVITY DOWN';

      d.cdQ.textContent = p.abilityCd > 0 ? p.abilityCd.toFixed(1) + 's' : p.champ.abilityName;
      d.skillQ.classList.toggle('cool', p.abilityCd > 0);
      d.cdDash.textContent = p.dashCd > 0 ? p.dashCd.toFixed(1) + 's' : 'DASH';
      d.skillDash.classList.toggle('cool', p.dashCd > 0);

      this.drawMinimap();
    }

    drawMinimap() {
      const g = this.mm;
      const sx = 192 / 96, sz = 128 / 64;
      g.clearRect(0, 0, 192, 128);
      g.fillStyle = 'rgba(6,14,26,0.9)';
      g.fillRect(0, 0, 192, 128);

      // islands
      g.fillStyle = 'rgba(40,90,150,0.35)';
      g.fillRect(4 * sx, 3 * sz, 89 * sx, 27 * sz);
      g.fillStyle = 'rgba(150,60,45,0.35)';
      g.fillRect(4 * sx, 34 * sz, 89 * sx, 27 * sz);

      // river
      g.fillStyle = 'rgba(150,220,255,0.28)';
      g.fillRect(0, 30.6 * sz, 192, 3.6 * sz);

      // lanes
      g.strokeStyle = 'rgba(190,215,240,0.6)';
      g.lineWidth = 1.5;
      for (const lane of W.LANES) {
        g.beginPath();
        g.moveTo(lane * sx, 3 * sz);
        g.lineTo(lane * sx, 61 * sz);
        g.stroke();
      }

      // towers
      for (const t of this.towers || []) {
        if (!t.alive) continue;
        g.fillStyle = t.team === 'blue' ? '#4fc3ff' : '#ff6a4d';
        g.fillRect(t.pos.x * sx - 2, t.pos.z * sz - 2, 5, 5);
      }
      // cores
      for (const c of [this.blueCore, this.redCore]) {
        if (!c || !c.alive) continue;
        g.fillStyle = c.team === 'blue' ? '#9fe9ff' : '#ffd0a8';
        g.beginPath();
        g.arc(c.pos.x * sx, c.pos.z * sz, 4, 0, Math.PI * 2);
        g.fill();
      }
      // units
      for (const u of this.units) {
        if (!u.alive || u.kind !== 'minion') continue;
        g.fillStyle = u.team === 'blue' ? '#6fc6ff' : '#ff8a6a';
        g.fillRect(u.pos.x * sx - 1, u.pos.z * sz - 1, 2.4, 2.4);
      }
      const p = this.player;
      if (p.alive) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(p.pos.x * sx, p.pos.z * sz, 3.2, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = p.gravUp > 0 ? '#4fc3ff' : '#ff6a4d';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p.pos.x * sx, p.pos.z * sz, 6, 0, Math.PI * 2);
        g.stroke();
      }
    }

    /* ---------------- loop ---------------- */
    animate() {
      requestAnimationFrame(() => this.animate());
      const dt = Math.min(0.05, this.clock.getDelta());
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    }

    update(dt) {
      if (this.state === 'title') {
        this.titleTime = (this.titleTime || 0) + dt;
        const a = this.titleTime * 0.14 + 2.0;
        this.camera.position.set(-58 + Math.sin(a) * 7, 9 + Math.sin(this.titleTime * 0.4) * 2, 33 + Math.cos(a) * 8);
        this.camera.lookAt(48, 9, 33);
        this.world.flushDirty();
        this.world.updateRiver(dt);
        return;
      }

      if (this.state === 'paused' || this.state === 'over') {
        this.world.flushDirty();
        return;
      }

      this.time += dt;
      this.updatePlayer(dt);
      this.updateWaves(dt);

      for (let i = this.units.length - 1; i >= 0; i--) {
        const u = this.units[i];
        if (!u.alive) continue;
        u.update(dt);
      }
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.update(dt);
        if (pr.dead) this.projectiles.splice(i, 1);
      }
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const e = this.effects[i];
        e.life -= dt;
        const k = 1 - e.life / e.max;
        e.mesh.scale.setScalar(1 + k * 3.4);
        e.mesh.material.opacity = Math.max(0, 0.75 * (1 - k));
        if (e.life <= 0) {
          this.scene.remove(e.mesh);
          e.mesh.geometry.dispose();
          e.mesh.material.dispose();
          this.effects.splice(i, 1);
        }
      }
      this.world.flushDirty();
      this.world.updateRiver(dt);
      this.updateHud();
    }

    /* ---------------- scripted screenshot scenes ---------------- */
    shot(name) {
      if (name === 'cover') {
        this.state = 'title';
        document.getElementById('title').classList.remove('hidden');
        this.allowLock = false;
        this.selectChamp('kiki');
        this.titleTime = 14;
        return;
      }
      this.suppressLock = true;
      this.start('kiki');
      this.suppressLock = false;

      if (name === 'overview') {
        // a spectator frame: the whole twin-island map and the sky river between them
        this.state = 'paused';
        this.camera.up.set(0, 1, 0);
        this.camera.position.set(-26, 16, 12);
        this.camera.lookAt(48, 7, 36);
        this.gold = 1280; this.kills = 5; this.blockScore = 34;
        this.time = 254;
        this.spawnWave();
        this.updateHud();
      } else if (name === 'battle') {
        this.player.pos.set(48, W.WALK_BLUE, 26);
        this.player.yaw = 0;
        this.player.pitch = 0.02;
        const types = ['melee', 'melee', 'caster'];
        for (let i = 0; i < 3; i++) {
          const b = new UL.Minion(this, 'blue', 48 + (i - 1) * 1.5, types[i]);
          b.pos.set(48 + (i - 1) * 1.5, W.WALK_BLUE, 29 + i * 0.6);
          b.updateBar();
          this.units.push(b);
          const r = new UL.Minion(this, 'red', 48 + (i - 1) * 1.5, types[i]);
          r.pos.set(48 + (i - 1) * 1.5, W.WALK_BLUE, 32 + i * 0.7);
          r.updateBar();
          this.units.push(r);
        }
        this.waveTimer = 16;
        this.gold = 480; this.kills = 3; this.blockScore = 27;
        this.time = 187;
        this.syncCamera();
      } else if (name === 'flip') {
        this.player.pos.set(48, W.WALK_RED - 1.6, 40);
        this.player.gravUp = -1;
        this.player.yaw = Math.PI;
        this.player.pitch = 0.16;
        this.flipAnim = 0;
        for (let i = 0; i < 3; i++) {
          const m = new UL.Minion(this, 'blue', 48, i === 2 ? 'caster' : 'melee');
          m.pos.set(40 + i * 7, W.WALK_BLUE, 27 + i);
          m.updateBar();
          this.units.push(m);
        }
        this.waveTimer = 22;
        this.gold = 960; this.kills = 6; this.blockScore = 41;
        this.time = 341;
        this.syncCamera();
      } else if (name === 'win') {
        this.player.pos.set(48, W.WALK_BLUE, 21);
        this.player.gravUp = 1;
        this.player.yaw = 0;
        this.player.pitch = 0.06;
        this.syncCamera();
        this.gold = 2140; this.kills = 11; this.blockScore = 96;
        this.time = 512;
        if (this.redCore) this.redCore.takeDamage(99999, this.playerUnit);
      }
    }
  }

  UL.Game = Game;
  UL.CHAMPS = CHAMPS;
  UL.Sound = Sound;

  window.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('error', (e) => {
      const box = document.getElementById('err');
      if (!box) return;
      box.style.display = 'block';
      box.textContent += (e.message || 'error') + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno + '\n';
    });

    try {
      const game = new UL.Game();
      window.GAME = game;
      const params = new URLSearchParams(location.search);
      const shot = params.get('shot');
      if (shot) game.shot(shot);
      if (params.get('autoplay')) {
        game.suppressLock = true;
        if (game.state !== 'playing') game.start(params.get('champ') || 'kiki');
      }
    } catch (err) {
      const box = document.getElementById('err');
      if (box) { box.style.display = 'block'; box.textContent = String(err && err.stack || err); }
      console.error(err);
    }
  });
})(window.UL = window.UL || {});
