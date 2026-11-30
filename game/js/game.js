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
      abilityName: 'STORM ORB', abilityCd: 4.5,
      abilityDesc: 'Hurls a storm orb that deals 70 magic damage to the first enemy it touches.',
      abilityEffect: '70 MAGIC DAMAGE · 4.5s COOLDOWN · SCALES WITH MAGIC ITEMS',
      blurb: 'Ranged mage. Hurls a storm orb, dashes on a gust, and breaks the sky river\'s rule.'
    },
    bara: {
      name: 'BARA', title: 'WIND SWORD', color: 0x2fbf9f, accent: 0xc6fff2,
      hp: 780, speed: 7.1, dmg: 36, range: 3.6, ability: 'gale',
      abilityName: 'GALE CUT', abilityCd: 5.2,
      abilityDesc: 'Sweeps a wide wind arc in front of her, dealing 96 damage to every enemy it catches.',
      abilityEffect: '96 DAMAGE · WIDE ARC · LUNGES 1.6 BLOCKS · 5.2s COOLDOWN',
      blurb: 'Melee duelist. Carves a wide wind arc through everything in front of her and rides the gust forward.'
    },
    leto: {
      name: 'LETO', title: 'POWDER KID', color: 0xff8f3a, accent: 0xffe2c1,
      hp: 560, speed: 6.2, dmg: 26, range: 9.2, ability: 'bomb',
      abilityName: 'BOOM ROCKET', abilityCd: 6.0,
      abilityDesc: 'Fires a powder rocket that bursts for 82 damage across a 4.4-block radius, clearing a minion wave.',
      abilityEffect: '82 DAMAGE · 4.4 SPLASH · 6.0s COOLDOWN · SCALES WITH MAGIC ITEMS',
      blurb: 'Ranged marksman. Fires a powder rocket that bursts for splash damage across a whole minion wave.'
    }
  };

  /* Every AI champion casts one named skill on its own cooldown. The two ally
     skills reuse the player's effects, so the whole roster reads as one set. */
  const AI_SKILLS = {
    veska: { name: 'DUSK LANCE', cd: 6.5, dmg: 64, kind: 'bolt', color: 0xffb08f, radius: 0.3 },
    nuvara: { name: 'SHADE VOLLEY', cd: 5.5, dmg: 46, kind: 'fan', color: 0xffc9a0, radius: 0.2 },
    obren: { name: 'EMBER SLAM', cd: 7.5, dmg: 86, kind: 'slam', color: 0xffa060, radius: 0.4 },
    kiki: { name: 'STORM ORB', cd: 6.0, dmg: 62, kind: 'bolt', color: 0xc9b4ff, radius: 0.36 },
    bara: { name: 'GALE CUT', cd: 6.0, dmg: 84, kind: 'arc', color: 0xc6fff2, radius: 0.3 },
    leto: { name: 'BOOM ROCKET', cd: 7.0, dmg: 78, kind: 'rocket', color: 0xffb066, radius: 0.34 }
  };

  /* ---------------- item shop ---------------- */
  /* Three lines, three items each: Physical buys attack damage, Magic buys
     ability power, Tank buys health and armour. Bought in base with gold. */
  const ITEMS = [
    { id: 'skyfang', cat: 'Physical', name: 'SKYFANG BLADE', cost: 900, ad: 18, desc: '+18 attack damage' },
    { id: 'stormsteel', cat: 'Physical', name: 'STORMSTEEL SABER', cost: 1650, ad: 36, desc: '+36 attack damage' },
    { id: 'voidsplitter', cat: 'Physical', name: 'VOIDSPLITTER', cost: 2700, ad: 62, desc: '+62 attack damage' },
    { id: 'ember', cat: 'Magic', name: 'EMBER CODEX', cost: 850, ap: 20, desc: '+20% ability damage' },
    { id: 'stormglass', cat: 'Magic', name: 'STORMGLASS TOME', cost: 1550, ap: 40, desc: '+40% ability damage' },
    { id: 'grimoire', cat: 'Magic', name: 'SKYFALL GRIMOIRE', cost: 2600, ap: 70, desc: '+70% ability damage' },
    { id: 'bulwark', cat: 'Tank', name: 'BULWARK PLATE', cost: 900, hp: 160, armor: 10, desc: '+160 health, +10 armour' },
    { id: 'aegis', cat: 'Tank', name: 'SKYIRON AEGIS', cost: 1600, hp: 300, armor: 22, desc: '+300 health, +22 armour' },
    { id: 'heartstone', cat: 'Tank', name: 'HEARTSTONE', cost: 2500, hp: 520, armor: 40, desc: '+520 health, +40 armour' }
  ];
  const SHOP_CATS = ['Physical', 'Magic', 'Tank'];
  const MAX_ITEMS = 6;

  /* ---------------- particles ---------------- */
  /* One pooled Points cloud: every impact, flip, buff and pickup feeds it. */
  class ParticleField {
    constructor(game, max) {
      this.max = max || 460;
      this.pos = new Float32Array(this.max * 3);
      this.col = new Float32Array(this.max * 3);
      this.vel = new Float32Array(this.max * 3);
      this.life = new Float32Array(this.max);
      this.total = new Float32Array(this.max);
      this.cursor = 0;
      for (let i = 0; i < this.max; i++) this.pos[i * 3 + 1] = -999;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
      this.points = new THREE.Points(geo, new THREE.PointsMaterial({
        size: 0.19, vertexColors: true, transparent: true, opacity: 0.92,
        depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
      }));
      this.points.frustumCulled = false;
      game.scene.add(this.points);
    }

    burst(pos, color, count, opts) {
      opts = opts || {};
      const spread = opts.spread === undefined ? 5.5 : opts.spread;
      const up = opts.up === undefined ? 2.4 : opts.up;
      const life = opts.life === undefined ? 0.55 : opts.life;
      const size = opts.size === undefined ? 1 : opts.size;
      const r = ((color >> 16) & 255) / 255;
      const g = ((color >> 8) & 255) / 255;
      const b = (color & 255) / 255;
      for (let n = 0; n < count; n++) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.max;
        const a = Math.random() * Math.PI * 2;
        const v = spread * (0.35 + Math.random() * 0.65) * size;
        this.pos[i * 3] = pos.x + (Math.random() - 0.5) * 0.5;
        this.pos[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.5;
        this.pos[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.5;
        this.vel[i * 3] = Math.cos(a) * v;
        this.vel[i * 3 + 1] = up * (0.4 + Math.random() * 0.9);
        this.vel[i * 3 + 2] = Math.sin(a) * v;
        this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
        this.life[i] = this.total[i] = life * (0.65 + Math.random() * 0.6);
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }

    update(dt) {
      let live = false;
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) continue;
        live = true;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
        this.vel[i * 3 + 1] -= 7.5 * dt;
        this.pos[i * 3] += this.vel[i * 3] * dt;
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
        const k = this.life[i] / this.total[i];
        this.col[i * 3] *= 0.985;
        this.col[i * 3 + 1] *= 0.985;
        this.col[i * 3 + 2] *= 0.985;
        if (k < 0.35) {
          this.col[i * 3] *= 0.97;
          this.col[i * 3 + 1] *= 0.97;
          this.col[i * 3 + 2] *= 0.97;
        }
      }
      if (live) {
        this.points.geometry.attributes.position.needsUpdate = true;
        this.points.geometry.attributes.color.needsUpdate = true;
      }
    }
  }

  /* Everything is synthesised: no audio files anywhere. */
  const Sound = {
    ctx: null,
    master: null,
    muted: false,
    ambientNodes: null,
    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },
    setMuted(m) {
      this.muted = m;
      if (this.master) this.master.gain.value = m ? 0 : 0.9;
    },
    dest() { return this.master || this.ctx.destination; },
    tone(freq, dur, type, gain, slideTo) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo || freq * 0.55), t + dur);
      g.gain.setValueAtTime(gain || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.dest());
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise(dur, gain, freq, type) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type || 'bandpass';
      filter.frequency.value = freq || 900;
      filter.Q.value = 0.8;
      const g = this.ctx.createGain();
      g.gain.value = gain || 0.12;
      src.connect(filter); filter.connect(g); g.connect(this.dest());
      src.start(t);
    },
    chord(freqs, dur, gain, type) {
      for (let i = 0; i < freqs.length; i++) this.tone(freqs[i], dur, type, (gain || 0.06) / freqs.length, freqs[i] * 0.98);
    },
    ambient(on) {
      if (!this.ctx) return;
      if (on && !this.ambientNodes) {
        const t = this.ctx.currentTime;
        const g = this.ctx.createGain();
        g.gain.value = 0.0001;
        g.gain.exponentialRampToValueAtTime(0.05, t + 3);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        const oscs = [110, 164.81, 220].map((f, i) => {
          const o = this.ctx.createOscillator();
          o.type = i === 2 ? 'triangle' : 'sine';
          o.frequency.value = f;
          o.detune.value = (i - 1) * 7;
          const og = this.ctx.createGain();
          og.gain.value = 0.34;
          o.connect(og); og.connect(filter);
          o.start(t);
          return o;
        });
        const lfo = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lfo.frequency.value = 0.07;
        lg.gain.value = 120;
        lfo.connect(lg); lg.connect(filter.frequency);
        lfo.start(t);
        filter.connect(g); g.connect(this.dest());
        this.ambientNodes = { oscs, g, lfo };
      } else if (!on && this.ambientNodes) {
        const a = this.ambientNodes;
        this.ambientNodes = null;
        const t = this.ctx.currentTime;
        a.g.gain.cancelScheduledValues(t);
        a.g.gain.setValueAtTime(a.g.gain.value || 0.05, t);
        a.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        a.oscs.forEach((o) => { try { o.stop(t + 0.7); } catch (e) {} });
        try { a.lfo.stop(t + 0.7); } catch (e) {}
      }
    },
    hit() { this.tone(220, 0.09, 'square', 0.05); },
    break_() { this.noise(0.16, 0.1, 700, 'bandpass'); },
    place() { this.tone(320, 0.08, 'square', 0.04); },
    flip() { this.tone(300, 0.5, 'sine', 0.1, 900); this.noise(0.5, 0.06, 1400, 'highpass'); },
    cast() { this.tone(620, 0.26, 'triangle', 0.07, 260); },
    slash() { this.noise(0.22, 0.13, 2400, 'highpass'); this.tone(760, 0.18, 'sawtooth', 0.04, 320); },
    boom() { this.noise(0.45, 0.2, 380, 'lowpass'); this.tone(130, 0.35, 'sawtooth', 0.09, 60); },
    coin() { this.tone(880, 0.1, 'triangle', 0.06); setTimeout(() => this.tone(1320, 0.16, 'triangle', 0.05), 70); },
    recall() { this.tone(420, 1.2, 'sine', 0.05, 780); },
    roar() { this.noise(0.9, 0.18, 220, 'lowpass'); this.tone(70, 0.9, 'sawtooth', 0.09, 46); },
    buff() { this.chord([392, 494, 587, 784], 1.1, 0.11, 'triangle'); },
    death() { this.tone(90, 1.0, 'sawtooth', 0.1, 42); this.noise(0.8, 0.1, 300, 'lowpass'); },
    win() { this.chord([523, 659, 784, 1046], 1.3, 0.12, 'triangle'); },
    lose() { this.tone(150, 1.2, 'sawtooth', 0.1, 55); }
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

      // stage 2 state: hero buffs, team score, epics, pickups and UX
      this.buffs = { drake: false, whaleT: 0 };
      this.score = { blue: 0, red: 0 };
      this.teamGold = { blue: 0, red: 0 };
      this.cs = 0;
      this.pickups = [];
      this.pending = [];
      this.epics = [];
      this.aiHeroes = [];
      this.roster = [];
      this.rival = null;
      this.muted = false;
      this.shopOpen = false;
      this._buffSig = '';
      this._itemSig = '';
      this.particles = new ParticleField(this);

      this.buildSky();
      this.world = new UL.World(this.scene);
      this.world.buildClouds();
      this.buildLights();
      this.cacheDom();
      this.buildHotbar();
      this.bindInput();
      this.bindSkillTips();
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
        endTime: $('endTime'), endKills: $('endKills'), endGold: $('endGold'), endBlocks: $('endBlocks'),
        scoreText: $('scoreText'), cs: $('cs'), buffs: $('buffs'), endCs: $('endCs'),
        recall: $('recall'), recallFill: $('recallFill'), recallText: $('recallText'),
        dead: $('dead'), deadTimer: $('deadTimer'), muteTag: $('muteTag'),
        epicTag: $('epicTag'), shop: $('shop'), shopGold: $('shopGold'),
        shopCats: $('shopCats'), shopHint: $('shopHint'), itemSlots: $('itemSlots'),
        skillTip: $('skillTip'), adStat: $('adStat'), apStat: $('apStat'), armorStat: $('armorStat'),
        teamKillsBlue: $('teamKillsBlue'), teamKillsRed: $('teamKillsRed'),
        teamGoldBlue: $('teamGoldBlue'), teamGoldRed: $('teamGoldRed')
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
      const shopClose = document.getElementById('shopCloseBtn');
      if (shopClose) shopClose.addEventListener('click', () => this.closeShop());
      document.getElementById('quitBtn').addEventListener('click', () => {
        document.getElementById('pause').classList.add('hidden');
        this.toTitle();
      });

      window.addEventListener('keydown', (e) => {
        this.keys[e.code] = true;
        if (e.code === 'Escape') {
          if (this.state === 'shop') { this.closeShop(); return; }
          if (this.state === 'playing') this.pauseGame();
          else if (this.state === 'paused') this.resume();
        }
        if (e.code === 'KeyP') {
          if (this.state === 'shop') this.closeShop();
          else if (this.state === 'playing') this.openShop();
          return;
        }
        if (this.state !== 'playing') return;
        if (e.code.startsWith('Digit')) {
          const n = parseInt(e.code.slice(5), 10);
          if (n >= 1 && n <= 8) this.selectSlot(n - 1);
        }
        if (e.code === 'KeyQ') this.useAbility();
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dash();
        if (e.code === 'KeyB') this.recall();
        if (e.code === 'KeyM') this.toggleMute();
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
        this.look(e.movementX, e.movementY);
      });

      document.addEventListener('pointerlockchange', () => {
        if (!document.pointerLockElement && this.state === 'playing' && this.allowLock && !this.shopOpen) {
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

    /* The camera's own right-hand axis, so a mouse or A/D input always maps
       to what the player sees left and right — in either gravity. */
    screenRight() {
      const p = this.player;
      return new THREE.Vector3(-p.gravUp * Math.cos(p.yaw), 0, p.gravUp * Math.sin(p.yaw));
    }

    look(dx, dy) {
      const p = this.player;
      const s = 0.0022;
      p.yaw -= dx * s * p.gravUp;
      p.pitch -= dy * s;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
    }

    /* hover tooltips for the skill buttons: what Q/Shift/B do, with cooldowns */
    bindSkillTips() {
      const tip = this.dom.skillTip;
      if (!tip) return;
      const bind = (id, text) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('mouseenter', () => {
          tip.innerHTML = text();
          tip.classList.add('show');
        });
        el.addEventListener('mouseleave', () => tip.classList.remove('show'));
      };
      bind('skillQ', () => {
        const c = this.player.champ;
        return '<b>' + c.abilityName + '</b> <em>' + c.abilityCd.toFixed(1) + 's</em><br>' + c.abilityDesc;
      });
      bind('skillShift', () => '<b>DASH</b> <em>1.8s</em><br>A short burst in the direction you are moving. Dodge or close the gap.');
      bind('skillB', () => '<b>RECALL</b> <em>3s channel</em><br>Returns you and your items to the Skyward Core. Moving, jumping or taking damage cancels it.');
    }

    /* ---------------- match flow ---------------- */
    makePlayer(champId) {
      const c = CHAMPS[champId] || CHAMPS.kiki;
      return {
        team: 'blue', champId: champId, champ: c,
        pos: new THREE.Vector3(W.CX, W.WALK_BLUE, 13),
        vel: new THREE.Vector3(),
        yaw: 0, pitch: -0.05,
        hp: c.hp, maxHp: c.hp,
        gravUp: 1, grounded: true, alive: true,
        radius: 0.32, height: 1.72, eye: 1.56,
        abilityCd: 0, dashCd: 0, atkCd: 0, recallT: 0,
        respawn: 0, flipT: 0, damaged: 0,
        dashT: 0, dashVX: 0, dashVZ: 0,
        // item stats: flat attack damage, ability power (%), health, armour
        items: [], bonusAd: 0, ap: 0, armor: 0, bonusHp: 0
      };
    }

    /* where a team's champions regroup: their own core, on that lane */
    basePoint(team, lane) {
      return { x: lane, z: team === 'blue' ? W.SPAWN_Z + 2 : W.oppositeZ(W.SPAWN_Z + 2) };
    }

    /* the three heroes of each side. The player holds mid; the two heroes the
       player did not pick defend top and bottom. Duskfall fields NUVARA in the
       top lane, VESKA in the middle and OBREN in the bottom lane. */
    heroRoster(champId) {
      const allies = ['kiki', 'bara', 'leto'].filter((id) => id !== champId);
      const allySlot = (id, lane) => {
        const c = CHAMPS[id];
        return {
          id: id, team: 'blue', lane: lane, key: 'blue-' + lane,
          stats: {
            name: c.name, title: c.title, skill: c.abilityName,
            hp: Math.round(c.hp * 1.08), dmg: c.dmg, range: c.range,
            speed: c.speed, atkInterval: 1.1, bounty: 190
          }
        };
      };
      return [
        allySlot(allies[0], W.LANES[0]),
        allySlot(allies[1], W.LANES[2]),
        { id: 'nuvara', team: 'red', lane: W.LANES[0], key: 'red-top', stats: UL.AI_HEROES.nuvara },
        { id: 'veska', team: 'red', lane: W.CX, key: 'red-mid', stats: UL.AI_HEROES.veska },
        { id: 'obren', team: 'red', lane: W.LANES[2], key: 'red-bot', stats: UL.AI_HEROES.obren }
      ];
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
      for (const pk of this.pickups) pk.kill();
      this.pickups = [];
      this.pending = [];
      this.rival = null;
      this.aiHeroes = [];
      this.epics = [];
      this.buffs = { drake: false, whaleT: 0 };
      this.score = { blue: 0, red: 0 };
      this.teamGold = { blue: 0, red: 0 };
      this.cs = 0;
      this._buffSig = '';
      this._itemSig = '';
      this.dom.shop.classList.add('hidden');
      this.shopOpen = false;

      this.player = this.makePlayer(champId);
      this.playerUnit = new PlayerUnit(this);
      this.units.push(this.playerUnit);

      this.blueCore = new UL.Core(this, 'blue');
      this.redCore = new UL.Core(this, 'red');
      this.units.push(this.blueCore, this.redCore);

      this.towers = [];
      for (const lane of W.LANES) {
        const t1 = new UL.Tower(this, 'blue', lane, W.TOWER_Z);
        const t2 = new UL.Tower(this, 'red', lane, W.oppositeZ(W.TOWER_Z));
        this.towers.push(t1, t2);
        this.units.push(t1, t2);
      }

      // 3 versus 3: two AI allies and three Duskfall champions, one per lane
      this.roster = this.heroRoster(champId);
      for (const slot of this.roster) {
        const hero = new UL.AIHero(this, slot);
        this.aiHeroes.push(hero);
        this.units.push(hero);
        if (slot.team === 'red' && slot.lane === W.CX) this.rival = hero;
      }
      for (const spot of W.EPIC_SPOTS) {
        const epic = new UL.EpicMonster(this, spot);
        this.epics.push(epic);
        this.units.push(epic);
      }

      this.gold = 0; this.kills = 0; this.blockScore = 0;
      this.cs = 0; this.score = { blue: 0, red: 0 };
      this.time = 0; this.waveNo = 0; this.waveTimer = 6;
      this.flipAnim = 0;
      this.overlay = false;
      this.state = 'playing';
      this.allowLock = true;
      Sound.ambient(true);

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
      Sound.ambient(false);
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
      Sound.ambient(false);
      document.getElementById('pause').classList.remove('hidden');
      if (document.pointerLockElement) document.exitPointerLock();
      this.allowLock = false;
    }

    resume() {
      if (this.state !== 'paused') return;
      document.getElementById('pause').classList.add('hidden');
      this.state = 'playing';
      Sound.init();
      Sound.ambient(true);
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
      if (d.endCs) d.endCs.textContent = String(this.cs);
      Sound.ambient(false);
      if (win) Sound.win(); else Sound.lose();
    }

    clockText() {
      const t = Math.floor(this.time);
      return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    }

    /* ---------------- camera ---------------- */
    titleCam() {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(-30, 12, W.RIVER);
      this.camera.lookAt(W.CX, 9, W.RIVER);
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
      // armour trades health for a percentage reduction
      p.hp -= Math.max(1, n * 100 / (100 + p.armor));
      p.damaged = 0.6;
      if (p.recallT > 0) this.cancelRecall('RECALL INTERRUPTED');
      this.particles.burst(this.eyePos(), 0xff6a4d, 5, { spread: 2.2, up: 1.2, life: 0.35 });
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
      this.score.red += 1;
      this.awardGold('red', 190);
      this.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0xffb08f, 26, { spread: 6, up: 3.5, life: 0.8 });
      this.toast('YOU FELL — RESPAWNING AT THE CORE');
      Sound.death();
    }

    respawnPlayer() {
      const p = this.player;
      p.alive = true;
      p.hp = p.maxHp;
      p.vel.set(0, 0, 0);
      p.pos.set(W.CX, W.WALK_BLUE, 11);
      p.gravUp = 1;
      p.yaw = 0;
      this.playerUnit.alive = true;
      this.flipAnim = 0;
      this.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0x9fe9ff, 24, { spread: 3.5, up: 3, life: 0.6 });
      this.syncCamera();
      this.toast('BACK IN THE FIGHT');
    }

    flipGravity(up) {
      const p = this.player;
      p.gravUp = up;
      // carry the player toward the new ground: -up is the pull of gravity
      p.vel.y = -up * 4;
      this.flipAxis.copy(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw))).normalize();
      this.flipAnim = 0.5;
      this.dom.grav.classList.remove('flash');
      void this.dom.grav.offsetWidth;
      this.dom.grav.classList.add('flash');
      this.particles.burst(this.eyePos(), 0xdff6ff, 30, { spread: 7, up: 2.5, life: 0.8, size: 1.3 });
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
      const right = this.screenRight();

      let mx = 0, mz = 0;
      if (this.keys.KeyW) { mx += fwd.x; mz += fwd.z; }
      if (this.keys.KeyS) { mx -= fwd.x; mz -= fwd.z; }
      if (this.keys.KeyD) { mx += right.x; mz += right.z; }
      if (this.keys.KeyA) { mx -= right.x; mz -= right.z; }
      const ml = Math.hypot(mx, mz);
      if (ml > 0) { mx /= ml; mz /= ml; }
      if (p.recallT > 0 && (ml > 0 || this.keys.Space)) this.cancelRecall('RECALL INTERRUPTED');

      const speed = p.champ.speed * (p.recallT > 0 ? 0 : 1) * (this.buffs.drake ? 1.08 : 1);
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
        p.recallT = Math.max(0, p.recallT - dt);
        p.recallFx = (p.recallFx || 0) + dt;
        if (p.recallFx > 0.16) {
          p.recallFx = 0;
          this.particles.burst(new THREE.Vector3(p.pos.x + (Math.random() - 0.5) * 1.4, p.pos.y + Math.random() * 1.6, p.pos.z + (Math.random() - 0.5) * 1.4), 0xffe6a6, 2, { spread: 0.6, up: 2.6, life: 0.55 });
        }
        if (p.recallT <= 0) {
          p.pos.set(W.CX, W.WALK_BLUE, 11);
          p.vel.set(0, 0, 0);
          p.gravUp = 1;
          this.flipAnim = 0;
          p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.55);
          this.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0xffe6a6, 30, { spread: 4.5, up: 4, life: 0.7 });
          this.toast('RECALLED TO THE CORE');
          Sound.tone(660, 0.3, 'triangle', 0.07);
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
        const dmg = this.attackDamage();
        if (p.champ.range > 5) {
          this.launchProjectile({
            from: this.eyePos(),
            target: target, speed: p.champ.range > 8 ? 40 : 30,
            dmg: dmg, team: 'blue', color: p.champ.accent, radius: p.champ.ability === 'bomb' ? 0.2 : 0.16
          });
        } else {
          target.takeDamage(dmg, this.playerUnit);
          this.impact(new THREE.Vector3(target.pos.x, target.pos.y + 1, target.pos.z), 'blue');
          this.particles.burst(new THREE.Vector3(target.pos.x, target.pos.y + 1, target.pos.z), p.champ.accent, 8, { spread: 2.6, up: 1.6, life: 0.35 });
          Sound.hit();
        }
        return;
      }

      const hit = this.rayBlocks(6.2);
      if (hit) {
        const id = this.world.getBlock(hit.x, hit.y, hit.z);
        this.world.setBlock(hit.x, hit.y, hit.z, 0);
        this.blocksMined = (this.blocksMined || 0) + 1;
        this.blockScore += 1;
        this.particles.burst(new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5), id === B.CRYSTAL ? 0x9fe9ff : 0xb9c3d2, 9, { spread: 2.4, up: 1.8, life: 0.4 });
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
        this.particles.burst(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), 0xd9e6f5, 7, { spread: 1.6, up: 1.2, life: 0.3 });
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
      const right = this.screenRight();
      const dir = new THREE.Vector3(fwd.x * dz + right.x * dx, 0, fwd.z * dz + right.z * dx);
      if (dir.lengthSq() < 0.01) dir.copy(fwd);
      dir.normalize();
      p.dashVX = dir.x * 21;
      p.dashVZ = dir.z * 21;
      this.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0xb6fff0, 12, { spread: 3, up: 0.8, life: 0.35 });
      Sound.tone(520, 0.12, 'triangle', 0.05);
    }

    /* Drake's Stormcharge: a permanent boost to every hit the hero lands. */
    damageMul() {
      return this.buffs.drake ? 1.25 : 1;
    }

    /* basic attacks scale with Physical items, abilities with Magic items */
    attackDamage() {
      const p = this.player;
      return Math.round((p.champ.dmg + p.bonusAd) * this.damageMul());
    }

    abilityDamage(base) {
      const p = this.player;
      return Math.round(base * (1 + p.ap / 100) * this.damageMul());
    }

    playerDamage(base) {
      return Math.round(base * this.damageMul());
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
          speed: 30, dmg: this.abilityDamage(70), team: 'blue', color: 0xc9b4ff, radius: 0.42, ttl: 1.6
        });
        this.particles.burst(eye.clone().addScaledVector(dir, 0.9), 0xc9b4ff, 12, { spread: 2, up: 1.5, life: 0.4 });
        Sound.cast();
        this.toast('STORM ORB');
      } else if (c.ability === 'gale') {
        // a wide arc of wind: everything in front of Bara takes the cut
        const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)).normalize();
        let hits = 0;
        for (const u of this.units.slice()) {
          if (!u.alive || u.team === 'blue' || u === this.playerUnit) continue;
          const dx = u.pos.x - p.pos.x, dz = u.pos.z - p.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 6.2 || Math.abs(u.pos.y - p.pos.y) > 9) continue;
          if (d > 0.1 && (dx * fwd.x + dz * fwd.z) / d < 0.2) continue;
          u.takeDamage(this.abilityDamage(96), this.playerUnit);
          this.particles.burst(new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z), 0xb6fff0, 10, { spread: 3, up: 2, life: 0.45 });
          hits++;
        }
        for (let i = 0; i < 9; i++) {
          const a = p.yaw + (i / 8 - 0.5) * 1.7;
          this.particles.burst(new THREE.Vector3(p.pos.x + Math.sin(a) * (2 + i * 0.35), p.pos.y + 1.1, p.pos.z + Math.cos(a) * (2 + i * 0.35)), 0xc6fff2, 4, { spread: 1.6, up: 0.7, life: 0.5 });
        }
        p.pos.addScaledVector(fwd, 1.6);
        p.vel.x += fwd.x * 4; p.vel.z += fwd.z * 4;
        Sound.slash();
        this.toast(hits > 0 ? 'GALE CUT · ' + hits + ' HIT' : 'GALE CUT');
      } else {
        this.launchProjectile({
          from: eye.clone().addScaledVector(dir, 0.8), dir: dir,
          speed: 24, dmg: this.abilityDamage(82), team: 'blue', color: 0xffb066, radius: 0.38, ttl: 1.7, splash: 4.4
        });
        this.particles.burst(eye.clone().addScaledVector(dir, 0.9), 0xffd9a0, 14, { spread: 2.4, up: 1.2, life: 0.4 });
        Sound.tone(180, 0.28, 'square', 0.07, 90);
        this.toast('BOOM ROCKET');
      }
    }

    recall() {
      const p = this.player;
      if (!p.alive || p.recallT > 0) return;
      p.recallT = 3.0;
      p.recallFx = 0;
      this.toast('RECALLING — 3s · DO NOT MOVE');
      Sound.recall();
    }

    cancelRecall(msg) {
      const p = this.player;
      if (p.recallT <= 0) return;
      p.recallT = 0;
      if (msg) this.toast(msg);
    }

    toggleMute() {
      this.muted = !this.muted;
      Sound.setMuted(this.muted);
      this.toast(this.muted ? 'SOUND OFF' : 'SOUND ON');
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
      const ranged = src.kind === 'champ' || src.kind === 'epic' || (src.kind === 'minion' && src.type === 'caster');
      const color = src.team === 'blue' ? 0xaee6ff : (src.team === 'neutral' ? 0xffe6a6 : 0xffc0a4);
      if (ranged) {
        this.launchProjectile({
          from: new THREE.Vector3(src.pos.x, src.pos.y + (src.kind === 'epic' ? 2.2 : 1.1), src.pos.z),
          target: tgt, speed: src.kind === 'champ' || src.kind === 'epic' ? 34 : 26,
          dmg: src.dmg, team: src.team,
          color: color, radius: src.kind === 'epic' ? 0.34 : 0.16
        });
      } else {
        tgt.takeDamage(src.dmg, src);
        this.impact(new THREE.Vector3(tgt.pos.x, tgt.pos.y + 0.9, tgt.pos.z), src.team);
      }
      if (src.kind === 'champ') Sound.hit();
    }

    /* an AI champion's one named skill: a bolt, a fan of arrows, a wind arc
       or a close-range slam, all aimed at the foe it is already fighting */
    aiCast(src, foe) {
      const kit = AI_SKILLS[src.id];
      if (!kit) return 6;
      const from = new THREE.Vector3(src.pos.x, src.pos.y + 1.2, src.pos.z);
      const aim = Math.atan2(foe.pos.x - src.pos.x, foe.pos.z - src.pos.z);

      if (kit.kind === 'slam' || kit.kind === 'arc') {
        const reach = kit.kind === 'slam' ? 4.6 : 6.2;
        for (const u of this.units.slice()) {
          if (!u.alive || u.team === src.team) continue;
          const dx = u.pos.x - src.pos.x, dz = u.pos.z - src.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > reach || Math.abs(u.pos.y - src.pos.y) > 9) continue;
          if (kit.kind === 'arc' && d > 0.1 && (dx * Math.sin(aim) + dz * Math.cos(aim)) / d < 0.2) continue;
          u.takeDamage(kit.dmg, src);
          this.particles.burst(new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z), kit.color, 9, { spread: 2.6, up: 2, life: 0.45 });
        }
        for (let i = 0; i < 8; i++) {
          const a = aim + (i / 7 - 0.5) * (kit.kind === 'slam' ? 6.28 : 1.7);
          this.particles.burst(new THREE.Vector3(
            src.pos.x + Math.sin(a) * (1.2 + i * 0.28), src.pos.y + 0.9,
            src.pos.z + Math.cos(a) * (1.2 + i * 0.28)
          ), kit.color, 4, { spread: 1.4, up: 0.8, life: 0.5 });
        }
        this.impact(new THREE.Vector3(src.pos.x, src.pos.y + 1, src.pos.z), src.team);
        Sound.cast();
        return kit.cd;
      }

      if (kit.kind === 'fan') {
        for (let i = -1; i <= 1; i++) {
          const a = aim + i * 0.17;
          this.launchProjectile({
            from: from.clone(), dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)),
            speed: 30, dmg: kit.dmg, team: src.team, color: kit.color, radius: kit.radius, ttl: 1.5
          });
        }
      } else {
        this.launchProjectile({
          from: from.clone(), target: foe, speed: 30, dmg: kit.dmg, team: src.team,
          color: kit.color, radius: kit.radius, splash: kit.kind === 'rocket' ? 3.8 : 0
        });
      }
      this.particles.burst(from, kit.color, 10, { spread: 2, up: 1.2, life: 0.4 });
      Sound.cast();
      return kit.cd;
    }

    nearestEnemy(unit, range, preferMinion) {
      let best = null, bestScore = Infinity;
      const py = unit.pos ? unit.pos.y : 0;
      for (const u of this.units) {
        if (!u.alive || u.team === unit.team) continue;
        if (u === this.playerUnit && !this.player.alive) continue;
        // epics are the player's business: minions, towers and AI heroes keep to the lanes
        if (u.kind === 'epic' && (unit.kind !== 'champ' || unit.type === 'ai')) continue;
        const dx = u.pos.x - unit.pos.x, dz = u.pos.z - unit.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > range || Math.abs(u.pos.y - py) > 14) continue;
        let score = d;
        if (preferMinion) score += { minion: 0, champ: 3, tower: 6, core: 9 }[u.kind] || 0;
        if (score < bestScore) { bestScore = score; best = u; }
      }
      return best;
    }

    /* team gold: the blue pool is the player's purse plus what the allies earn */
    awardGold(team, n) {
      if (!n) return;
      this.teamGold[team] += n;
      if (team === 'blue') this.gold += n;
    }

    onUnitDeath(u, killer) {
      const idx = this.units.indexOf(u);
      if (idx >= 0) this.units.splice(idx, 1);
      const pos = new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z);
      const killerTeam = killer && killer.team;

      if (u.kind === 'epic') {
        this.grantEpic(u.type, pos);
        this.kills += 1;
        this.awardGold(killerTeam === 'red' ? 'red' : 'blue', 250);
        this.particles.burst(pos, u.type === 'drake' ? 0x9fe9ff : 0xfff0c0, 44, { spread: 8, up: 4.5, life: 1.1, size: 1.4 });
        this.impact(pos, 'crystal');
        return;
      }

      if (u.kind === 'minion') {
        // the lane that lands the last hit banks the gold
        this.awardGold(killerTeam === 'red' ? 'red' : 'blue', u.gold || 10);
        if (killerTeam === 'blue') this.cs += 1;
        this.particles.burst(pos, u.team === 'blue' ? 0x6fc6ff : 0xff8a6a, 8, { spread: 2.4, up: 1.6, life: 0.4 });
      } else if (u.kind === 'champ') {
        // a fallen champion scores for the other side and its gold goes there
        const winner = u.team === 'blue' ? 'red' : 'blue';
        const bounty = u.gold || 180;
        this.score[winner] += 1;
        this.awardGold(winner, bounty);
        if (winner === 'blue') this.kills += 1;
        this.particles.burst(pos, 0xffb08f, 30, { spread: 5, up: 3.4, life: 0.9 });
        if (u.slot) {
          const ai = this.aiHeroes.indexOf(u);
          if (ai >= 0) this.aiHeroes.splice(ai, 1);
          this.pending.push({ t: 12, fn: () => this.spawnAISlot(u.slot) });
          this.toast(u.name + ' FELL · BACK IN 12s');
        }
      } else if (u.kind === 'tower') {
        this.kills += 1;
        this.awardGold(killerTeam === 'red' ? 'red' : 'blue', 180);
        this.particles.burst(pos, 0xffd27a, 30, { spread: 5, up: 3, life: 0.9 });
        this.toast('TOWER DESTROYED');
      } else if (u.kind === 'core') {
        this.endGame(u.team === 'red', 'THE SKYWARD CORE HAS FALLEN');
      }
      this.impact(pos, u.team === 'blue' ? 'blue' : 'red');
    }

    /* ---------------- epic rewards ---------------- */
    grantEpic(type, pos) {
      if (type === 'drake') {
        this.buffs.drake = true;
        this.toast('STORMCHARGE · +25% DAMAGE, PERMANENT');
        this.pickups.push(new UL.Pickup(this, pos, 0x9fe9ff));
        Sound.buff();
      } else {
        this.buffs.whaleT = 90;
        for (const u of this.units) if (u.kind === 'minion' && u.team === 'blue') this.applyWhale(u);
        this.toast('SKYWHALE ROAR · MINIONS RALLIED 90s');
        this.pickups.push(new UL.Pickup(this, pos, 0xfff0c0));
        Sound.buff();
      }
      Sound.roar();
      this.particles.burst(pos, type === 'drake' ? 0xc9f2ff : 0xffe6a6, 24, { spread: 5, up: 5, life: 1.0 });
    }

    applyWhale(m) {
      if (m.whaled) return;
      m.whaled = true;
      m.maxHp = Math.round(m.maxHp * 1.6);
      m.hp = m.maxHp;
      m.dmg = Math.round(m.dmg * 1.5);
      m.updateBar();
    }

    collectCrystal(pickup) {
      if (pickup.dead) return;
      pickup.kill();
      const p = this.player;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.4);
      if (pickup.color === 0xfff0c0) this.buffs.whaleT = Math.max(this.buffs.whaleT, 30);
      this.awardGold('blue', 175);
      this.particles.burst(pickup.pos, pickup.color, 22, { spread: 3.6, up: 3, life: 0.7 });
      this.toast('SKY SHARD · +175 GOLD · HEALED');
      Sound.coin();
    }

    /* ---------------- item shop ---------------- */
    inBase() {
      const p = this.player;
      const core = this.blueCore;
      return !!core && Math.hypot(p.pos.x - core.pos.x, p.pos.z - core.pos.z) < 18;
    }

    item(id) {
      for (let i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i];
      return null;
    }

    /* every purchase recomputes the hero's derived stats */
    recalcStats() {
      const p = this.player;
      let ad = 0, ap = 0, armor = 0, hp = 0;
      for (const id of p.items) {
        const it = this.item(id);
        if (!it) continue;
        ad += it.ad || 0;
        ap += it.ap || 0;
        armor += it.armor || 0;
        hp += it.hp || 0;
      }
      const before = p.maxHp;
      p.bonusAd = ad;
      p.ap = ap;
      p.armor = armor;
      p.bonusHp = hp;
      p.maxHp = p.champ.hp + hp;
      p.hp = Math.min(p.maxHp, p.hp + Math.max(0, p.maxHp - before));
      this._itemSig = '';
    }

    buyItem(id) {
      const p = this.player;
      const it = this.item(id);
      if (!it) return false;
      if (this.state !== 'playing' && this.state !== 'shop') return false;
      if (!p.alive) { this.toast('YOU ARE DOWN — RESPAWN FIRST'); return false; }
      if (!this.inBase()) { this.toast('THE SHOP IS AT YOUR BASE — RECALL FIRST'); return false; }
      if (p.items.length >= MAX_ITEMS) { this.toast('ITEM SLOTS FULL (6)'); return false; }
      if (this.gold < it.cost) { this.toast('NOT ENOUGH GOLD FOR ' + it.name); return false; }
      this.gold -= it.cost;
      this.teamGold.blue = Math.max(0, this.teamGold.blue - it.cost);
      p.items.push(it.id);
      this.recalcStats();
      this.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0xffe6a6, 18, { spread: 3, up: 2.6, life: 0.6 });
      Sound.coin();
      this.toast(it.name + ' · ' + it.desc);
      if (this.shopOpen) this.renderShop();
      this.updateHud();
      return true;
    }

    renderShop() {
      const wrap = this.dom.shopCats;
      if (!wrap) return;
      wrap.innerHTML = '';
      for (const cat of SHOP_CATS) {
        const col = document.createElement('div');
        col.className = 'shopcat';
        const h = document.createElement('h4');
        h.textContent = cat;
        col.appendChild(h);
        for (const it of ITEMS) {
          if (it.cat !== cat) continue;
          const b = document.createElement('button');
          b.className = 'shopitem' + (this.gold >= it.cost ? '' : ' poor');
          b.dataset.item = it.id;
          b.innerHTML = '<span class="nm">' + it.name + '</span><span class="ef">' + it.desc + '</span><span class="pr">' + it.cost + 'g</span>';
          b.addEventListener('click', () => this.buyItem(it.id));
          col.appendChild(b);
        }
        wrap.appendChild(col);
      }
      this.dom.shopGold.textContent = String(Math.floor(this.gold));
      const here = this.inBase();
      this.dom.shopHint.textContent = here ? 'AT THE CORE — BUYING ENABLED' : 'RETURN TO YOUR BASE TO BUY';
      this.dom.shopHint.classList.toggle('bad', !here);
    }

    openShop() {
      if (this.state !== 'playing') return;
      this.shopOpen = true;
      this.state = 'shop';
      this.allowLock = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.dom.shop.classList.remove('hidden');
      this.renderShop();
    }

    closeShop() {
      if (this.state !== 'shop') return;
      this.shopOpen = false;
      this.dom.shop.classList.add('hidden');
      this.state = 'playing';
      this.allowLock = true;
      this.lockPointer();
      this.clock.getDelta();
    }

    renderItems() {
      const wrap = this.dom.itemSlots;
      if (!wrap) return;
      const p = this.player;
      let html = '';
      for (let i = 0; i < MAX_ITEMS; i++) {
        const it = p.items[i] ? this.item(p.items[i]) : null;
        if (it) {
          const tag = it.cat === 'Physical' ? 'AD' : (it.cat === 'Magic' ? 'AP' : 'HP');
          const num = it.ad || it.ap || it.hp || '';
          html += '<div class="islot on ' + it.cat.toLowerCase() + '" title="' + it.name + ' — ' + it.desc + '"><b>' + tag + '</b><em>' + num + '</em></div>';
        } else {
          html += '<div class="islot"></div>';
        }
      }
      wrap.innerHTML = html;
      if (this.dom.adStat) this.dom.adStat.textContent = '+' + p.bonusAd;
      if (this.dom.apStat) this.dom.apStat.textContent = '+' + p.ap + '%';
      if (this.dom.armorStat) this.dom.armorStat.textContent = '+' + p.armor;
    }

    /* bring a fallen AI champion back on the lane it owns */
    spawnAISlot(slot) {
      if (this.state !== 'playing' || !slot) return;
      const hero = new UL.AIHero(this, slot);
      this.aiHeroes.push(hero);
      this.units.push(hero);
      if (slot.team === 'red' && slot.lane === W.CX) this.rival = hero;
      const laneName = slot.lane === W.CX ? 'MID' : (slot.lane < W.CX ? 'TOP' : 'BOTTOM');
      this.toast(hero.name + ' IS BACK ON ' + laneName);
    }

    /* per-frame work for buffs, epics' shards and respawn timers */
    updateField(dt) {
      this.awardGold('blue', dt * 2.2);
      this.awardGold('red', dt * 2.0);
      if (this.buffs.whaleT > 0) {
        this.buffs.whaleT = Math.max(0, this.buffs.whaleT - dt);
        if (this.buffs.whaleT === 0) this.toast('SKYWHALE ROAR FADED');
      }
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.update(dt);
        if (pk.dead) this.pickups.splice(i, 1);
      }
      for (let i = this.pending.length - 1; i >= 0; i--) {
        const job = this.pending[i];
        job.t -= dt;
        if (job.t <= 0) {
          this.pending.splice(i, 1);
          job.fn();
        }
      }
      this.particles.update(dt);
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
            const m = new UL.Minion(this, team, lane, type);
            if (team === 'blue' && this.buffs.whaleT > 0) this.applyWhale(m);
            this.units.push(m);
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
      d.scoreText.textContent = this.score.blue + ' — ' + this.score.red;
      // 3v3 team panel: champion kills and pooled gold for both sides
      d.teamKillsBlue.textContent = String(this.score.blue);
      d.teamKillsRed.textContent = String(this.score.red);
      d.teamGoldBlue.textContent = Math.floor(this.teamGold.blue) + 'g';
      d.teamGoldRed.textContent = Math.floor(this.teamGold.red) + 'g';

      const bc = this.blueCore, rc = this.redCore;
      if (bc) d.coreBlue.style.width = Math.max(0, (bc.hp / bc.maxHp) * 100).toFixed(1) + '%';
      if (rc) d.coreRed.style.width = Math.max(0, (rc.hp / rc.maxHp) * 100).toFixed(1) + '%';

      d.kills.textContent = String(this.kills);
      d.gold.textContent = String(Math.floor(this.gold));
      d.cs.textContent = String(this.cs);
      d.blocks.textContent = String(this.blockScore);

      // item slots and the three bought stats
      const itemSig = p.items.join(',') + '|' + Math.floor(this.gold);
      if (itemSig !== this._itemSig) {
        this._itemSig = itemSig;
        this.renderItems();
        if (this.shopOpen) this.renderShop();
      }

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

      // buff chips: only rebuilt when their text changes
      const whale = Math.ceil(this.buffs.whaleT);
      const sig = (this.buffs.drake ? 'd' : '') + ':' + whale;
      if (sig !== this._buffSig) {
        this._buffSig = sig;
        d.buffs.innerHTML = (this.buffs.drake ? '<i class="buff drake">STORMCHARGE</i>' : '') +
          (whale > 0 ? '<i class="buff whale">SKYWHALE ' + whale + 's</i>' : '');
      }

      const ch = p.recallT > 0;
      d.recall.classList.toggle('show', ch);
      if (ch) d.recallFill.style.width = Math.max(0, Math.min(100, (1 - p.recallT / 3) * 100)).toFixed(1) + '%';

      d.dead.classList.toggle('show', !p.alive);
      if (!p.alive) d.deadTimer.textContent = 'RESPAWN IN ' + Math.ceil(p.respawn) + 's';

      d.muteTag.classList.toggle('off', this.muted);

      let near = null;
      for (const e of this.epics) {
        if (!e.alive) continue;
        if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 17) { near = e; break; }
      }
      d.epicTag.classList.toggle('show', !!near);
      if (near) d.epicTag.textContent = near.name.toUpperCase() + ' · EPIC';

      this.drawMinimap();
    }

    drawMinimap() {
      const g = this.mm;
      const sx = 192 / W.SX, sz = 128 / W.SZ;
      g.clearRect(0, 0, 192, 128);
      g.fillStyle = 'rgba(6,14,26,0.9)';
      g.fillRect(0, 0, 192, 128);

      // islands: the south bank reaches the river, the red one mirrors it
      g.fillStyle = 'rgba(40,90,150,0.4)';
      g.fillRect(4 * sx, 2 * sz, (W.SX - 8) * sx, (W.BANK_Z - 2) * sz);
      g.fillStyle = 'rgba(150,60,45,0.4)';
      g.fillRect(4 * sx, W.oppositeZ(W.BANK_Z) * sz, (W.SX - 8) * sx, (W.SZ - 4 - W.oppositeZ(W.BANK_Z)) * sz);

      // the river band joins them
      g.fillStyle = 'rgba(120,220,255,0.5)';
      g.fillRect(0, (W.BANK_Z - 3) * sz, 192, 7 * sz);

      // lanes
      g.strokeStyle = 'rgba(190,215,240,0.6)';
      g.lineWidth = 1.5;
      for (const lane of W.LANES) {
        g.beginPath();
        g.moveTo(lane * sx, 3 * sz);
        g.lineTo(lane * sx, (W.SZ - 3) * sz);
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
      // epic lairs: a coloured diamond plus a letter, always on the minimap
      for (const e of this.epics) {
        const ex = e.pos.x * sx, ez = e.pos.z * sz;
        const color = e.type === 'drake' ? '#9fe9ff' : '#ffe6a6';
        g.globalAlpha = e.alive ? 1 : 0.32;
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(ex, ez - 5);
        g.lineTo(ex + 5, ez);
        g.lineTo(ex, ez + 5);
        g.lineTo(ex - 5, ez);
        g.closePath();
        g.fill();
        g.strokeStyle = color;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(ex, ez, 8, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = '#06131f';
        g.font = 'bold 7px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(e.type === 'drake' ? 'D' : 'W', ex, ez + 1);
        g.globalAlpha = 1;
      }
      for (const pk of this.pickups) {
        g.fillStyle = '#d8fbff';
        g.fillRect(pk.pos.x * sx - 1.5, pk.pos.z * sz - 1.5, 3.2, 3.2);
      }
      // every AI champion, ally and enemy, one dot per lane
      for (const h of this.aiHeroes) {
        if (!h.alive) continue;
        g.fillStyle = h.team === 'blue' ? '#7fd8ff' : '#ff6a4d';
        g.beginPath();
        g.arc(h.pos.x * sx, h.pos.z * sz, 4, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(6,19,31,0.9)';
        g.lineWidth = 1;
        g.stroke();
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
        this.camera.position.set(-30 + Math.sin(a) * 7, 12 + Math.sin(this.titleTime * 0.4) * 2, W.RIVER + Math.cos(a) * 8);
        this.camera.lookAt(W.CX, 9, W.RIVER);
        this.world.flushDirty();
        this.world.updateRiver(dt);
        return;
      }

      if (this.state === 'paused' || this.state === 'over' || this.state === 'shop') {
        this.world.flushDirty();
        this.particles.update(dt * 0.25);
        return;
      }

      this.time += dt;
      this.updatePlayer(dt);
      this.updateWaves(dt);
      this.updateField(dt);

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
        this.dom.hud.classList.add('hidden');
        this.allowLock = false;
        this.selectChamp('bara');
        this.titleTime = 14;
        return;
      }
      this.suppressLock = true;
      this.start(name === 'epic' ? 'leto' : 'bara');
      this.suppressLock = false;

      if (name === 'battle') {
        // Bara duels VESKA in mid lane while both waves crash together
        this.player.pos.set(W.CX - 1.4, W.WALK_BLUE, 23.8);
        this.player.yaw = 0.08;
        this.player.pitch = 0.01;
        // the full 3v3 stands together in mid for the lane shot
        const allySpots = [[W.CX - 5.4, 31.4], [W.CX + 5.2, 32.2]];
        const foeSpots = [[W.CX + 1.4, 36.4], [W.CX - 3.4, 37.2]];
        let ai = 0;
        for (const h of this.aiHeroes) {
          if (!h.alive) continue;
          const spot = h.team === 'blue' ? allySpots[ai % 2] : foeSpots[ai % 2];
          ai += 1;
          h.pos.set(spot[0], W.WALK_BLUE, spot[1]);
          h.yaw = h.team === 'blue' ? 0 : Math.PI;
          h.placeMesh();
          h.updateBar();
        }
        const types = ['melee', 'melee', 'caster'];
        for (let i = 0; i < 3; i++) {
          const b = new UL.Minion(this, 'blue', W.CX + (i - 1) * 1.5, types[i]);
          b.pos.set(W.CX - 1 + (i - 1) * 1.6, W.WALK_BLUE, 26.4 + i * 0.7);
          b.placeMesh();
          b.updateBar();
          this.units.push(b);
          const r = new UL.Minion(this, 'red', W.CX + (i - 1) * 1.5, types[i]);
          r.pos.set(W.CX + (i - 1) * 1.6, W.WALK_BLUE, 29.2 + i * 0.7);
          r.placeMesh();
          r.updateBar();
          this.units.push(r);
          this.particles.burst(new THREE.Vector3(W.CX + (i - 1) * 2, W.WALK_BLUE + 1, 28.4), 0xffd9a0, 6, { spread: 3, up: 2, life: 0.7 });
        }
        this.waveNo = 4; this.waveTimer = 16;
        this.gold = 1480; this.kills = 5; this.cs = 41; this.blockScore = 27;
        this.score = { blue: 5, red: 2 };
        this.buffs.drake = true;
        this.buffs.whaleT = 54;
        this._buffSig = '';
        this.time = 412;
        this.player.abilityCd = 2.4;
        this.syncCamera();
        this.updateHud();
        this.state = 'paused';
        this.allowLock = false;
      } else if (name === 'epic') {
        // Leto faces the Cloud Drake in its stormstone lair
        this.player.pos.set(30.5, W.WALK_BLUE, 19.2);
        this.player.yaw = 0.02;
        this.player.pitch = 0.12;
        this.buffs.drake = true;
        this.buffs.whaleT = 62;
        this._buffSig = '';
        const drake = this.epics[0];
        if (drake) {
          drake.hp = Math.round(drake.maxHp * 0.62);
          drake.updateBar();
          this.particles.burst(new THREE.Vector3(drake.pos.x, drake.pos.y + 2, drake.pos.z), 0x9fe9ff, 16, { spread: 4, up: 3, life: 0.9 });
        }
        this.pickups.push(new UL.Pickup(this, new THREE.Vector3(35.5, W.WALK_BLUE, 23), 0x9fe9ff));
        this.waveNo = 6; this.waveTimer = 11;
        this.gold = 2260; this.kills = 8; this.cs = 63; this.blockScore = 44;
        this.score = { blue: 8, red: 3 };
        this.time = 536;
        this.syncCamera();
        this.updateHud();
        this.state = 'paused';
        this.allowLock = false;
      } else if (name === 'river') {
        // standing on the south bank, looking up the water band to the red island
        this.player.pos.set(W.CX, W.WALK_BLUE, 31);
        this.player.yaw = 0;
        this.player.pitch = 0.05;
        for (let i = 0; i < 4; i++) {
          const ally = new UL.Minion(this, 'blue', W.CX + (i - 1.5) * 1.4, i % 3 === 0 ? 'caster' : 'melee');
          ally.pos.set(W.CX + (i - 1.5) * 1.4, W.WALK_BLUE, 35.5 + i * 0.6);
          ally.placeMesh(); ally.updateBar(); this.units.push(ally);
          const foe = new UL.Minion(this, 'red', W.CX + (i - 1.5) * 1.4, i % 3 === 0 ? 'caster' : 'melee');
          foe.pos.set(W.CX + (i - 1.5) * 1.4, W.WALK_BLUE, 38.4 + i * 0.5);
          foe.placeMesh(); foe.updateBar(); this.units.push(foe);
        }
        this.waveNo = 5; this.waveTimer = 9;
        this.gold = 1720; this.kills = 6; this.cs = 48; this.blockScore = 33;
        this.score = { blue: 6, red: 3 };
        this.time = 388;
        this.syncCamera();
        this.updateHud();
        this.state = 'paused';
        this.allowLock = false;
      } else if (name === 'jungle') {
        // the west lane, looking east down the moss trail into the drake lair
        this.player.pos.set(19, W.WALK_BLUE, 27);
        this.player.yaw = Math.atan2(11, -1);
        this.player.pitch = -0.02;
        const drake = this.epics[0];
        if (drake) {
          drake.hp = Math.round(drake.maxHp * 0.72);
          drake.updateBar();
        }
        this.waveNo = 7; this.waveTimer = 14;
        this.gold = 2140; this.kills = 7; this.cs = 57; this.blockScore = 39;
        this.score = { blue: 7, red: 3 };
        this.time = 472;
        this.syncCamera();
        this.updateHud();
        this.state = 'paused';
        this.allowLock = false;
      } else if (name === 'lair') {
        // inside the drake's lair: the beast, its rune ring and the beacon above
        this.player.pos.set(30.2, W.WALK_BLUE, 19.4);
        this.player.yaw = 0;
        this.player.pitch = 0.1;
        const drake = this.epics[0];
        if (drake) {
          drake.hp = Math.round(drake.maxHp * 0.68);
          drake.updateBar();
          this.particles.burst(new THREE.Vector3(drake.pos.x, drake.pos.y + 2, drake.pos.z), 0x9fe9ff, 18, { spread: 4, up: 3, life: 0.9 });
        }
        this.waveNo = 7; this.waveTimer = 12;
        this.gold = 2010; this.kills = 7; this.cs = 55; this.blockScore = 37;
        this.score = { blue: 7, red: 3 };
        this.time = 466;
        this.syncCamera();
        this.updateHud();
        this.state = 'paused';
        this.allowLock = false;
      } else if (name === 'win') {
        this.player.pos.set(W.CX, W.WALK_BLUE, 21);
        this.player.gravUp = 1;
        this.player.yaw = 0;
        this.player.pitch = 0.06;
        this.syncCamera();
        this.gold = 3140; this.kills = 11; this.cs = 96; this.blockScore = 71;
        this.score = { blue: 11, red: 4 };
        this.buffs.drake = true;
        this._buffSig = '';
        this.time = 612;
        this.updateHud();
        if (this.redCore) this.redCore.takeDamage(99999, this.playerUnit);
        this.updateHud();
      }

      // the team panel reads the scripted match, not the empty pre-match pools
      this.teamGold.blue = Math.max(this.teamGold.blue, Math.floor(this.gold) + 1450);
      this.teamGold.red = Math.max(this.teamGold.red, 2600 + this.score.red * 190);
      this.updateHud();
    }
  }

  UL.Game = Game;
  UL.CHAMPS = CHAMPS;
  UL.ITEMS = ITEMS;
  UL.SHOP_CATS = SHOP_CATS;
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
