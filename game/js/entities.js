/* ============================================================
   entities.js — minions, towers, cores, the rival champion and
   projectile effects. Models are built from primitives at runtime.
   ============================================================ */
(function (UL) {
  'use strict';

  const W = UL.WORLD;

  const TEAM = {
    blue: { main: 0x49b7ff, light: 0xa8e4ff, dark: 0x14496f, css: '#4fc3ff' },
    red: { main: 0xff6a4d, light: 0xffc1a6, dark: 0x7a2411, css: '#ff6a4d' }
  };

  const geoCache = new Map();
  const matCache = new Map();

  function boxGeo(w, h, d) {
    const k = w + ':' + h + ':' + d;
    let g = geoCache.get(k);
    if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); }
    return g;
  }

  function lamb(color) {
    let m = matCache.get(color);
    if (!m) { m = new THREE.MeshLambertMaterial({ color: color }); matCache.set(color, m); }
    return m;
  }

  function addBox(parent, w, h, d, color, x, y, z) {
    const m = new THREE.Mesh(boxGeo(w, h, d), lamb(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function addCone(parent, r, h, seg, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), lamb(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function addOcta(parent, r, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(r), lamb(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  /* ---------------- health bar ---------------- */
  class HealthBar {
    constructor(scene, css, width) {
      this.css = css;
      this.width = width || 1.5;
      this.canvas = document.createElement('canvas');
      this.canvas.width = 64;
      this.canvas.height = 10;
      this.ctx = this.canvas.getContext('2d');
      this.tex = new THREE.CanvasTexture(this.canvas);
      this.tex.magFilter = THREE.NearestFilter;
      this.tex.minFilter = THREE.NearestFilter;
      this.ratio = -1;
      this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.tex, transparent: true, depthTest: false, depthWrite: false
      }));
      this.sprite.scale.set(this.width, this.width * 10 / 64, 1);
      this.sprite.renderOrder = 900;
      scene.add(this.sprite);
      this.set(1);
    }

    set(r) {
      r = Math.max(0, Math.min(1, r));
      if (Math.abs(r - this.ratio) < 0.005) return;
      this.ratio = r;
      const c = this.ctx;
      c.clearRect(0, 0, 64, 10);
      c.fillStyle = 'rgba(5,9,16,0.85)';
      c.fillRect(0, 0, 64, 10);
      c.fillStyle = this.css;
      c.fillRect(1, 1, Math.round(62 * r), 8);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(1, 1, Math.round(62 * r), 2);
      this.tex.needsUpdate = true;
    }

    place(pos, flip, up) {
      this.sprite.position.set(pos.x, pos.y + (flip ? -up : up), pos.z);
    }

    dispose(scene) {
      scene.remove(this.sprite);
      this.sprite.material.dispose();
      this.tex.dispose();
    }
  }

  /* ---------------- base unit ---------------- */
  class Unit {
    constructor(game, o) {
      this.game = game;
      this.team = o.team;
      this.kind = o.kind;
      this.type = o.type || o.kind;
      this.pos = new THREE.Vector3().copy(o.pos);
      this.maxHp = o.hp;
      this.hp = o.hp;
      this.dmg = o.dmg || 0;
      this.range = o.range || 0;
      this.speed = o.speed || 0;
      this.atkInterval = o.atkInterval || 1;
      this.atkTimer = 0.5 + Math.random() * 0.6;
      this.alive = true;
      this.radius = o.radius || 0.45;
      this.height = o.height || 1.6;
      this.barOffset = o.barOffset || 2.0;
      this.bar = new HealthBar(game.scene, TEAM[this.team].css, o.barWidth || 1.5);
      this.mesh = null;
      this.yaw = o.yaw || 0;
      this.hitTimer = 0;
    }

    get flip() { return this.team === 'red'; }

    placeMesh() {
      if (!this.mesh) return;
      this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
      this.mesh.rotation.set(this.flip ? Math.PI : 0, this.flip ? this.yaw + Math.PI : this.yaw, 0, 'YXZ');
    }

    updateBar() {
      this.bar.set(this.hp / this.maxHp);
      this.bar.place(this.pos, this.flip, this.barOffset);
    }

    takeDamage(n, source) {
      if (!this.alive) return;
      this.hp -= n;
      this.hitTimer = 0.12;
      this.updateBar();
      if (this.hp <= 0) this.die(source);
    }

    die(killer) {
      if (!this.alive) return;
      this.alive = false;
      this.hp = 0;
      this.game.onUnitDeath(this, killer);
      if (this.mesh) {
        this.game.scene.remove(this.mesh);
        this.mesh = null;
      }
      this.bar.dispose(this.game.scene);
      this.bar = null;
    }

    distTo(other) {
      const dx = other.pos ? other.pos.x - this.pos.x : other.x - this.pos.x;
      const dz = other.pos ? other.pos.z - this.pos.z : other.z - this.pos.z;
      return Math.hypot(dx, dz);
    }

    update(dt) {
      if (!this.alive) return;
      if (this.hitTimer > 0) this.hitTimer -= dt;
      this.updateBar();
    }
  }

  /* ---------------- minions ---------------- */
  const MINION_STATS = {
    melee: { hp: 110, dmg: 10, range: 1.9, speed: 1.9, atkInterval: 1.0, gold: 12, barOffset: 1.5, barWidth: 0.85, height: 1.1 },
    caster: { hp: 70, dmg: 8, range: 5.4, speed: 1.9, atkInterval: 1.3, gold: 14, barOffset: 1.5, barWidth: 0.85, height: 1.1 },
    siege: { hp: 210, dmg: 26, range: 6.5, speed: 1.3, atkInterval: 1.9, gold: 26, barOffset: 2.0, barWidth: 1.25, height: 1.6 }
  };

  class Minion extends Unit {
    constructor(game, team, lane, type) {
      const s = MINION_STATS[type];
      const z = team === 'blue' ? W.SPAWN_Z + Math.random() * 2 : 63 - W.SPAWN_Z - Math.random() * 2;
      super(game, {
        team, kind: 'minion', type,
        pos: new THREE.Vector3(lane + (Math.random() - 0.5) * 1.6, game.world.walkY(z), z),
        hp: s.hp, dmg: s.dmg, range: s.range, speed: s.speed,
        atkInterval: s.atkInterval, barOffset: s.barOffset, barWidth: s.barWidth,
        radius: type === 'siege' ? 0.7 : 0.42, height: s.height, yaw: team === 'blue' ? 0 : Math.PI
      });
      this.gold = s.gold;
      this.dir = team === 'blue' ? 1 : -1;
      this.lane = lane;
      this.mesh = UL.buildMinionMesh(type, team);
      this.placeMesh();
      game.scene.add(this.mesh);
      this.updateBar();
    }

    update(dt) {
      if (!this.alive) return;
      super.update(dt);
      if (this.hitTimer > 0) this.mesh.scale.setScalar(1 + this.hitTimer * 1.4);

      const target = this.game.nearestEnemy(this, this.range + 5.5);
      if (target && this.distTo(target) <= this.range) {
        this.atkTimer -= dt;
        this.yaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
        if (this.atkTimer <= 0) {
          this.atkTimer = this.atkInterval;
          this.game.attack(this, target);
        }
      } else {
        const goal = target ? target.pos : null;
        let mx = 0, mz = 0;
        if (goal) {
          const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          mx = dx / d; mz = dz / d;
        } else {
          mz = this.dir;
        }
        // keep minions on their lane
        const laneDx = this.lane - this.pos.x;
        mx += laneDx * 0.6;
        const len = Math.hypot(mx, mz) || 1;
        this.pos.x += (mx / len) * this.speed * dt;
        this.pos.z += (mz / len) * this.speed * dt;
        this.pos.x = Math.max(2, Math.min(93, this.pos.x));
        const wantY = this.game.world.walkY(this.pos.z);
        this.pos.y += (wantY - this.pos.y) * Math.min(1, dt * 6);
        this.yaw = Math.atan2(mx, mz);
        this.bobPhase = (this.bobPhase || 0) + dt * 8;
      }

      this.placeMesh();
      this.mesh.position.y = this.pos.y + Math.sin(this.bobPhase || 0) * 0.04;
      if (this.mesh) this.mesh.scale.setScalar(1 + Math.max(0, this.hitTimer) * 1.4);
      this.updateBar();
    }
  }

  /* ---------------- towers ---------------- */
  class Tower extends Unit {
    constructor(game, team, lane, z) {
      super(game, {
        team, kind: 'tower', type: 'tower',
        pos: new THREE.Vector3(lane, game.world.walkY(z), z),
        hp: 2400, dmg: 62, range: 11, speed: 0, atkInterval: 1.05,
        radius: 1.1, height: 4.6, barOffset: 5.6, barWidth: 1.9
      });
      this.lane = lane;
      this.z = z;
      this.mesh = UL.buildTowerMesh(team);
      this.placeMesh();
      game.scene.add(this.mesh);
      this.crystal = this.mesh.userData.crystal;
      this.updateBar();
    }

    update(dt) {
      if (!this.alive) return;
      super.update(dt);
      if (this.crystal) this.crystal.rotation.y += dt * 0.9;
      const target = this.game.nearestEnemy(this, this.range, true);
      if (target) {
        this.atkTimer -= dt;
        if (this.atkTimer <= 0) {
          this.atkTimer = this.atkInterval;
          this.game.launchProjectile({
            from: new THREE.Vector3(this.pos.x, this.pos.y + (this.flip ? -3.6 : 3.6), this.pos.z),
            target: target, speed: 34, dmg: this.dmg, team: this.team,
            color: this.team === 'blue' ? 0x9fe3ff : 0xffb08f, radius: 0.28
          });
        }
      }
      this.updateBar();
    }
  }

  /* ---------------- core ---------------- */
  class Core extends Unit {
    constructor(game, team) {
      const z = team === 'blue' ? W.CORE_Z : 63 - W.CORE_Z;
      super(game, {
        team, kind: 'core', type: 'core',
        pos: new THREE.Vector3(48, game.world.walkY(z), z),
        hp: 4200, dmg: 0, range: 0, speed: 0,
        radius: 2.2, height: 4.4, barOffset: 5.2, barWidth: 2.6
      });
      this.mesh = UL.buildCoreMesh(team);
      this.placeMesh();
      game.scene.add(this.mesh);
      this.orbit = this.mesh.userData.crystal;
      this.updateBar();
    }

    update(dt) {
      if (!this.alive) return;
      if (this.orbit) {
        this.orbit.rotation.y += dt * 0.5;
        this.orbit.position.y = 2.3 + Math.sin(this.game.time * 1.6) * 0.18;
      }
      this.updateBar();
    }
  }

  /* ---------------- projectiles ---------------- */
  class Projectile {
    constructor(game, o) {
      this.game = game;
      this.pos = o.from.clone();
      this.target = o.target || null;
      this.speed = o.speed || 20;
      this.dmg = o.dmg || 0;
      this.team = o.team;
      this.radius = o.radius || 0.2;
      this.dir = o.dir ? o.dir.clone().normalize() : null;
      this.ttl = o.ttl || 3.5;
      this.splash = o.splash || 0;
      this.onHit = o.onHit || null;
      this.mesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.radius, 8, 6),
        new THREE.MeshBasicMaterial({ color: o.color || 0xffffff })
      );
      this.mesh.position.copy(this.pos);
      game.scene.add(this.mesh);
      this.dead = false;
    }

    update(dt) {
      if (this.dead) return;
      this.ttl -= dt;
      if (this.ttl <= 0) return this.kill();

      if (this.dir) {
        this.pos.addScaledVector(this.dir, this.speed * dt);
        this.mesh.position.copy(this.pos);
        for (const u of this.game.units) {
          if (!u.alive || u.team === this.team) continue;
          if (u.pos.distanceTo(this.pos) < u.radius + this.radius + 0.6) {
            this.hit(u);
            return;
          }
        }
        const p = this.game.player;
        if (p.alive && p.team !== this.team && p.pos.distanceTo(this.pos) < 1.2) {
          this.game.hurtPlayer(this.dmg);
          this.kill();
        }
        return;
      }

      if (this.target && this.target.alive) {
        const goal = new THREE.Vector3(this.target.pos.x, this.target.pos.y + 0.9, this.target.pos.z);
        const delta = goal.clone().sub(this.pos);
        const dist = delta.length();
        if (dist < 0.55) { this.hit(this.target); return; }
        delta.multiplyScalar(Math.min(1, (this.speed * dt) / dist));
        this.pos.add(delta);
        this.mesh.position.copy(this.pos);
      } else {
        this.kill();
      }
    }

    hit(u) {
      this.game.impact(this.pos, this.team);
      if (this.splash > 0) {
        for (const other of this.game.units) {
          if (!other.alive || other.team === this.team) continue;
          if (other.pos.distanceTo(u.pos) < this.splash) other.takeDamage(this.dmg, this.game.player);
        }
      } else {
        u.takeDamage(this.dmg, this.game.player);
      }
      this.kill();
    }

    kill() {
      if (this.dead) return;
      this.dead = true;
      this.game.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
    }
  }

  /* ---------------- model builders ---------------- */
  function buildMinionMesh(type, team) {
    const t = TEAM[team];
    const g = new THREE.Group();
    if (type === 'melee') {
      addBox(g, 0.5, 0.5, 0.42, t.main, 0, 0.62, 0);
      addBox(g, 0.3, 0.26, 0.3, t.light, 0, 1.0, 0.02);
      addBox(g, 0.14, 0.3, 0.14, t.dark, -0.14, 0.16, 0);
      addBox(g, 0.14, 0.3, 0.14, t.dark, 0.14, 0.16, 0);
      addBox(g, 0.1, 0.5, 0.1, 0xdce8f5, 0.3, 0.7, 0.1);
      addBox(g, 0.26, 0.08, 0.34, 0xdce8f5, 0.16, 0.95, 0.12);
    } else if (type === 'caster') {
      addBox(g, 0.52, 0.2, 0.46, t.dark, 0, 0.1, 0);
      addBox(g, 0.46, 0.36, 0.42, t.main, 0, 0.38, 0);
      addBox(g, 0.4, 0.3, 0.36, t.main, 0, 0.68, 0);
      addBox(g, 0.3, 0.24, 0.3, t.light, 0, 0.94, 0.02);
      addOcta(g, 0.13, 0xb9f0ff, 0.36, 0.92, 0.08);
    } else {
      addBox(g, 0.9, 0.55, 0.8, t.main, 0, 0.5, 0);
      addBox(g, 0.5, 0.4, 0.5, t.dark, 0, 0.95, -0.12);
      addBox(g, 0.24, 0.24, 0.7, 0xdce8f5, 0, 0.62, 0.6);
      addBox(g, 0.3, 0.3, 0.3, t.light, -0.5, 0.32, 0);
      addBox(g, 0.3, 0.3, 0.3, t.light, 0.5, 0.32, 0);
      addBox(g, 1.0, 0.14, 0.9, 0x2b3648, 0, 0.12, 0);
    }
    return g;
  }

  function buildTowerMesh(team) {
    const t = TEAM[team];
    const g = new THREE.Group();
    const stone = 0x9aa4b5, stoneDark = 0x6f7889;
    addBox(g, 2.0, 0.5, 2.0, stoneDark, 0, 0.25, 0);
    addBox(g, 1.5, 0.35, 1.5, stone, 0, 0.62, 0);
    addBox(g, 1.15, 1.2, 1.15, stone, 0, 1.35, 0);
    addBox(g, 1.5, 0.24, 1.5, stoneDark, 0, 2.0, 0);
    addBox(g, 0.95, 1.1, 0.95, stone, 0, 2.6, 0);
    addBox(g, 0.55, 0.2, 0.55, t.dark, 0, 3.22, 0);
    // crown arms
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      addBox(g, 0.16, 0.9, 0.16, stoneDark, Math.cos(a) * 0.6, 3.6, Math.sin(a) * 0.6);
    }
    const crystal = addOcta(g, 0.5, t.light, 0, 4.25, 0);
    crystal.material = new THREE.MeshLambertMaterial({ color: t.light, emissive: t.main, emissiveIntensity: 0.6 });
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 8),
      new THREE.MeshBasicMaterial({ color: t.main, transparent: true, opacity: 0.18 })
    );
    glow.position.y = 4.25;
    g.add(glow);
    g.userData.crystal = crystal;
    return g;
  }

  function buildCoreMesh(team) {
    const t = TEAM[team];
    const g = new THREE.Group();
    addBox(g, 4.2, 0.5, 4.2, 0x7f8899, 0, 0.25, 0);
    addBox(g, 3.4, 0.6, 3.4, 0x9aa4b5, 0, 0.8, 0);
    addBox(g, 2.2, 1.0, 2.2, 0xb4bdcb, 0, 1.55, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      addBox(g, 0.3, 2.2, 0.3, 0x8e97a8, Math.cos(a) * 1.5, 1.8, Math.sin(a) * 1.5);
    }
    const crystal = addOcta(g, 1.15, t.main, 0, 2.4, 0);
    crystal.material = new THREE.MeshLambertMaterial({
      color: t.light, emissive: t.main, emissiveIntensity: 0.9, transparent: true, opacity: 0.96
    });
    crystal.scale.set(1, 1.5, 1);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.9, 0.07, 6, 24),
      new THREE.MeshBasicMaterial({ color: t.main, transparent: true, opacity: 0.65 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.4;
    g.add(ring);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 12, 10),
      new THREE.MeshBasicMaterial({ color: t.main, transparent: true, opacity: 0.12 })
    );
    glow.position.y = 2.4;
    g.add(glow);
    g.userData.crystal = crystal;
    return g;
  }

  UL.TEAM = TEAM;
  UL.Unit = Unit;
  UL.Minion = Minion;
  UL.Tower = Tower;
  UL.Core = Core;
  UL.Projectile = Projectile;
  UL.HealthBar = HealthBar;
  UL.buildMinionMesh = buildMinionMesh;
  UL.buildTowerMesh = buildTowerMesh;
  UL.buildCoreMesh = buildCoreMesh;
})(window.UL = window.UL || {});
