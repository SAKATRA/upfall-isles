/* ============================================================
   entities.js — minions, towers, cores, the AI heroes of both
   teams and projectile effects. Models are built from primitives.
   v5: every lane now has an AI champion on each side (3 versus 3).
   Units still follow the mirrored island by z, which keeps the
   river crossing (and everything on the red underside) upright.
   ============================================================ */
(function (UL) {
  'use strict';

  const W = UL.WORLD;

  const TEAM = {
    blue: { main: 0x49b7ff, light: 0xa8e4ff, dark: 0x14496f, css: '#4fc3ff' },
    red: { main: 0xff6a4d, light: 0xffc1a6, dark: 0x7a2411, css: '#ff6a4d' },
    neutral: { main: 0xffd27a, light: 0xfff0c0, dark: 0x8a5a12, css: '#ffd27a' }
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

    /* Units hang from whichever island they stand under: the red half of the
       map is mirrored, so a unit's orientation follows its z, not its team. */
    get flip() { return this.pos.z > W.RIVER; }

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
      const z = team === 'blue' ? W.SPAWN_Z + Math.random() * 2 : W.oppositeZ(W.SPAWN_Z) - Math.random() * 2;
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
        this.pos.x = Math.max(2, Math.min(W.SX - 3, this.pos.x));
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
      const z = team === 'blue' ? W.CORE_Z : W.oppositeZ(W.CORE_Z);
      super(game, {
        team, kind: 'core', type: 'core',
        pos: new THREE.Vector3(W.CX, game.world.walkY(z), z),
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

  /* ---------------- AI heroes ---------------- */
  /* Three enemy champions hold Duskfall's lanes. Every one of them has its
     own name, silhouette and skill, and all of it is original to UPFALL. */
  const AI_HEROES = {
    veska: {
      name: 'VESKA', title: 'DUSK WARDEN',
      hp: 900, dmg: 26, range: 7.2, speed: 4.5, atkInterval: 1.15, bounty: 220,
      skill: 'DUSK LANCE'
    },
    nuvara: {
      name: 'NUVARA', title: 'GLOAM HUNTER',
      hp: 820, dmg: 24, range: 8.4, speed: 4.6, atkInterval: 1.05, bounty: 200,
      skill: 'SHADE VOLLEY'
    },
    obren: {
      name: 'OBREN', title: 'CINDER BULWARK',
      hp: 1050, dmg: 32, range: 3.8, speed: 4.2, atkInterval: 1.3, bounty: 230,
      skill: 'EMBER SLAM'
    }
  };

  /* One AI champion: pushes its lane, fights whatever is closest, walks home
     below 30% health and comes back out once it has healed up. */
  class AIHero extends Unit {
    constructor(game, o) {
      const s = o.stats;
      const z = o.team === 'blue' ? W.SPAWN_Z + 1 : W.oppositeZ(W.SPAWN_Z + 1);
      super(game, {
        team: o.team, kind: 'champ', type: 'ai',
        pos: new THREE.Vector3(o.lane, game.world.walkY(z), z),
        hp: s.hp, dmg: s.dmg, range: s.range, speed: s.speed, atkInterval: s.atkInterval,
        radius: 0.5, height: 1.95, barOffset: 2.4, barWidth: 1.6,
        yaw: o.team === 'blue' ? 0 : Math.PI
      });
      this.id = o.id;
      this.name = s.name;
      this.title = s.title;
      this.skillName = s.skill || '';
      this.lane = o.lane;
      // the roster entry itself: it is what the respawn timer hands back
      this.slot = o.slot || o;
      this.gold = s.bounty || 180;
      this.retreat = false;
      this.castCd = 2.5 + Math.random() * 3;
      this.mesh = UL.buildChampMesh(o.id, o.team);
      this.placeMesh();
      game.scene.add(this.mesh);
      this.updateBar();
    }

    basePoint() { return this.game.basePoint(this.team, this.lane); }

    /* no enemy in sight: walk at the far tower of this lane. Once that tower
       is down the lane is open, so the hero rotates onto the enemy core. */
    laneGoal() {
      const g = this.game;
      const tower = (g.towers || []).find((t) => t.team !== this.team && t.lane === this.lane && t.alive);
      if (tower) return { x: this.lane, z: this.team === 'blue' ? W.oppositeZ(W.TOWER_Z) : W.TOWER_Z };
      const core = this.team === 'blue' ? g.redCore : g.blueCore;
      if (core && core.alive) return { x: core.pos.x, z: core.pos.z };
      return { x: this.lane, z: this.team === 'blue' ? W.oppositeZ(W.TOWER_Z) : W.TOWER_Z };
    }

    update(dt) {
      if (!this.alive) return;
      super.update(dt);

      const g = this.game;
      const low = this.hp < this.maxHp * 0.3;
      if (low) this.retreat = true;
      else if (this.retreat && this.hp > this.maxHp * 0.72) this.retreat = false;

      const base = this.basePoint();
      const atBase = Math.hypot(this.pos.x - base.x, this.pos.z - base.z) < 12;
      this.hp = Math.min(this.maxHp, this.hp + dt * (atBase ? (this.retreat ? 120 : 30) : 3));

      const foe = this.retreat ? null : g.nearestEnemy(this, 10.5, true);
      const laneGoal = this.laneGoal();
      const goal = this.retreat ? base : (foe ? foe.pos : laneGoal);

      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      const hold = foe ? this.range * 0.8 : 0.8;
      if (d > hold) {
        const step = Math.min(d - hold, this.speed * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        this.yaw = Math.atan2(dx, dz);
        this.bobPhase = (this.bobPhase || 0) + dt * 7;
      }
      // stay on the island; hold the lane closely until its tower falls
      const open = Math.abs(laneGoal.x - this.lane) > 1;
      const spread = open ? 60 : 6;
      this.pos.x = Math.max(Math.max(3, this.lane - spread), Math.min(Math.min(W.SX - 4, this.lane + spread), this.pos.x));
      this.pos.z = Math.max(3, Math.min(W.SZ - 4, this.pos.z));
      const wantY = g.world.walkY(this.pos.z);
      this.pos.y += (wantY - this.pos.y) * Math.min(1, dt * 6);

      if (foe && this.distTo(foe) <= this.range) {
        this.atkTimer -= dt;
        if (this.atkTimer <= 0 && this.hitTimer <= 0) {
          this.atkTimer = this.atkInterval;
          this.yaw = Math.atan2(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z);
          g.attack(this, foe);
        }
      }

      this.castCd -= dt;
      if (foe && this.castCd <= 0 && this.distTo(foe) <= this.range + 2.5) {
        this.castCd = g.aiCast(this, foe);
      }

      this.placeMesh();
      const bob = Math.sin(this.bobPhase || 0) * 0.03;
      this.mesh.position.y = this.pos.y + (this.flip ? -bob : bob);
      this.mesh.scale.setScalar(1 + Math.max(0, this.hitTimer) * 1.2);
      this.updateBar();
    }
  }

  /* ---------------- epic monsters ---------------- */
  const EPIC_STATS = {
    drake: { hp: 1500, dmg: 44, speed: 2.2, atkInterval: 1.5, radius: 1.5, height: 2.6, barOffset: 4.0, barWidth: 3.0 },
    whale: { hp: 2600, dmg: 58, speed: 1.6, atkInterval: 1.8, radius: 2.1, height: 3.2, barOffset: 4.8, barWidth: 3.4 }
  };

  class EpicMonster extends Unit {
    constructor(game, spot) {
      const s = EPIC_STATS[spot.id];
      super(game, {
        team: 'neutral', kind: 'epic', type: spot.id,
        pos: new THREE.Vector3(spot.x, game.world.walkY(spot.z), spot.z),
        hp: s.hp, dmg: s.dmg, range: 3.4, speed: s.speed, atkInterval: s.atkInterval,
        radius: s.radius, height: s.height, barOffset: s.barOffset, barWidth: s.barWidth
      });
      this.name = spot.name;
      this.home = this.pos.clone();
      this.leash = 10.5;
      this.aggroRange = 9.5;
      this.mesh = UL.buildEpicMesh(spot.id);
      this.placeMesh();
      game.scene.add(this.mesh);
      this.phase = Math.random() * 6;
      this.updateBar();
    }

    update(dt) {
      if (!this.alive) return;
      super.update(dt);
      this.phase += dt;

      const g = this.game;
      let foe = null, best = Infinity;
      for (const u of g.units) {
        if (!u.alive || u.team === 'neutral') continue;
        if (Math.hypot(u.pos.x - this.pos.x, u.pos.z - this.pos.z) > this.aggroRange) continue;
        if (u.kind === 'minion') continue; // the epics ignore the lane traffic
        const d = this.distTo(u);
        if (d < best) { best = d; foe = u; }
      }

      const fromHome = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
      const goal = foe && fromHome < this.leash ? foe.pos : this.home;
      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      const hold = foe ? this.range * 0.85 : 0.6;
      if (d > hold) {
        const step = Math.min(d - hold, this.speed * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        this.yaw = Math.atan2(dx, dz);
      }
      if (!foe && d < 1) this.hp = Math.min(this.maxHp, this.hp + dt * 120);

      if (foe && best <= this.range) {
        this.atkTimer -= dt;
        if (this.atkTimer <= 0) {
          this.atkTimer = this.atkInterval;
          this.yaw = Math.atan2(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z);
          g.attack(this, foe);
        }
      }

      this.placeMesh();
      const bob = Math.sin(this.phase * 1.5) * 0.22;
      this.mesh.position.y = this.pos.y + bob + (this.type === 'whale' ? 0.5 : 0.2);
      this.mesh.rotation.z = Math.sin(this.phase * 0.9) * 0.05;
      this.mesh.scale.setScalar(1 + Math.max(0, this.hitTimer) * 0.35);
      this.updateBar();
    }
  }

  /* ---------------- crystal pickups ---------------- */
  /* The epics drop a shard: walk over it to heal and bank bonus gold. */
  class Pickup {
    constructor(game, pos, color) {
      this.game = game;
      this.pos = new THREE.Vector3(pos.x, pos.y + 0.9, pos.z);
      this.color = color || 0x9fe9ff;
      this.phase = Math.random() * 6;
      this.dead = false;
      this.group = new THREE.Group();
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42),
        new THREE.MeshLambertMaterial({ color: this.color, emissive: this.color, emissiveIntensity: 0.85 })
      );
      shard.scale.set(1, 1.7, 1);
      this.group.add(shard);
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 10, 8),
        new THREE.MeshBasicMaterial({ color: this.color, transparent: true, opacity: 0.16, depthWrite: false })
      );
      this.group.add(halo);
      this.group.position.copy(this.pos);
      game.scene.add(this.group);
    }

    update(dt) {
      if (this.dead) return;
      this.phase += dt;
      this.group.rotation.y += dt * 1.6;
      this.group.position.y = this.pos.y + Math.sin(this.phase * 2.2) * 0.16;
      const p = this.game.player;
      if (p.alive && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 1.9 && Math.abs(p.pos.y - this.pos.y) < 3.5) {
        this.game.collectCrystal(this);
      }
    }

    kill() {
      if (this.dead) return;
      this.dead = true;
      this.game.scene.remove(this.group);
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

  function buildChampMesh(champId, team) {
    const skin = {
      kiki: { robe: 0x6f4fe0, trim: 0xd9ccff, head: 0xf4f1ff, gear: 0x9b7bff },
      bara: { robe: 0x1f9d84, trim: 0xc6fff2, head: 0xf0dcc0, gear: 0xaef7ff },
      leto: { robe: 0xd9772a, trim: 0xffe2c1, head: 0xe8c39a, gear: 0x6b3a12 },
      veska: { robe: 0x7a2411, trim: 0xffb08f, head: 0xc9a08a, gear: 0xffd0a8 },
      nuvara: { robe: 0x35406b, trim: 0xa9c6ff, head: 0xe4d2bd, gear: 0x9fb8e8 },
      obren: { robe: 0x8d3a14, trim: 0xffb070, head: 0xd9a878, gear: 0x5c626b }
    }[champId] || { robe: 0x6f4fe0, trim: 0xd9ccff, head: 0xf4f1ff, gear: 0x9b7bff };
    const t = TEAM[team] || TEAM.blue;
    const g = new THREE.Group();

    // legs and robe
    addBox(g, 0.2, 0.55, 0.22, 0x2a3346, -0.17, 0.3, 0);
    addBox(g, 0.2, 0.55, 0.22, 0x2a3346, 0.17, 0.3, 0);
    addBox(g, 0.62, 0.72, 0.42, skin.robe, 0, 0.95, 0);
    addBox(g, 0.5, 0.2, 0.38, skin.trim, 0, 0.62, 0);

    // shoulders and head
    addBox(g, 0.78, 0.16, 0.34, skin.trim, 0, 1.34, 0);
    addBox(g, 0.4, 0.38, 0.38, skin.head, 0, 1.62, 0.02);
    addBox(g, 0.44, 0.12, 0.4, skin.robe, 0, 1.82, 0);
    addBox(g, 0.1, 0.06, 0.04, 0x101722, -0.1, 1.63, 0.21);
    addBox(g, 0.1, 0.06, 0.04, 0x101722, 0.1, 1.63, 0.21);

    if (champId === 'kiki') {
      // fox ears and a storm staff
      addCone(g, 0.11, 0.26, 4, skin.head, -0.16, 2.0, 0);
      addCone(g, 0.11, 0.26, 4, skin.head, 0.16, 2.0, 0);
      addBox(g, 0.06, 1.5, 0.06, 0x6b4a2c, 0.4, 0.9, 0.08);
      addOcta(g, 0.18, 0xc9b4ff, 0.4, 1.72, 0.08);
      addBox(g, 0.5, 0.16, 0.2, skin.trim, 0, 1.1, -0.26);
    } else if (champId === 'bara') {
      // a wind sword the length of her arm, plus a teal sash
      addBox(g, 0.08, 1.35, 0.16, skin.gear, 0.44, 1.05, 0.12);
      addBox(g, 0.22, 0.1, 0.26, 0x2a3346, 0.44, 0.36, 0.12);
      addBox(g, 0.08, 0.1, 0.5, skin.gear, 0.44, 0.42, 0.3);
      addBox(g, 0.66, 0.1, 0.18, skin.trim, 0, 1.02, 0.26);
      addBox(g, 0.34, 0.3, 0.34, skin.gear, -0.42, 1.26, -0.04);
    } else if (champId === 'leto') {
      // blunderbuss, powder pack and a bandolier
      addBox(g, 0.18, 0.18, 0.9, skin.gear, 0.38, 1.16, 0.34);
      addBox(g, 0.26, 0.26, 0.24, 0x3a3f4a, 0.38, 1.16, -0.14);
      addBox(g, 0.36, 0.42, 0.24, 0x8a4b1f, 0, 1.12, -0.3);
      addBox(g, 0.08, 0.5, 0.08, 0xffd9a0, 0.16, 1.3, 0.2);
      addBox(g, 0.46, 0.1, 0.1, 0x2b2118, 0, 1.5, 0.18);
    } else if (champId === 'nuvara') {
      // Nuvara: a deep hood, a long bow and a quiver of pale arrows
      addCone(g, 0.29, 0.46, 4, skin.robe, 0, 1.96, 0);
      addBox(g, 0.56, 0.74, 0.14, skin.robe, 0, 1.0, -0.26);
      const bow = addBox(g, 0.07, 1.2, 0.07, skin.gear, -0.46, 1.18, 0.1);
      bow.rotation.x = 0.18;
      addBox(g, 0.03, 1.1, 0.03, skin.trim, -0.46, 1.18, 0.32);
      addBox(g, 0.09, 0.09, 0.09, 0xfff2d0, 0.3, 1.42, -0.32);
      addBox(g, 0.4, 0.34, 0.18, skin.gear, 0.28, 1.18, -0.3);
      addOcta(g, 0.11, 0xbfe0ff, 0, 1.86, 0.22);
    } else if (champId === 'obren') {
      // Obren: slab shoulders, a heavy apron and a cinder maul
      addBox(g, 1.0, 0.22, 0.44, skin.gear, 0, 1.32, 0);
      addBox(g, 0.28, 0.28, 0.3, skin.gear, -0.44, 1.28, 0);
      addBox(g, 0.28, 0.28, 0.3, skin.gear, 0.44, 1.28, 0);
      addBox(g, 0.58, 0.9, 0.5, 0x4a2a1a, 0, 0.85, 0.06);
      addBox(g, 0.12, 1.5, 0.12, 0x5b4632, 0.46, 0.95, 0.16);
      addBox(g, 0.48, 0.42, 0.44, skin.gear, 0.46, 1.72, 0.16);
      addOcta(g, 0.1, 0xffa060, 0.46, 1.98, 0.16);
      addBox(g, 0.4, 0.14, 0.36, skin.trim, 0, 1.86, 0);
    } else {
      // Veska: a hood, a cloak and a dusk spear
      addCone(g, 0.3, 0.44, 4, t.dark, 0, 1.95, 0);
      addBox(g, 0.64, 0.8, 0.16, t.dark, 0, 1.0, -0.28);
      addBox(g, 0.06, 1.9, 0.06, 0xd9b48a, -0.42, 1.0, 0.1);
      addBox(g, 0.06, 0.34, 0.2, t.light, -0.42, 1.95, 0.1);
      addOcta(g, 0.14, t.light, -0.42, 1.72, 0.1);
    }

    return g;
  }

  function buildEpicMesh(type) {
    const g = new THREE.Group();
    if (type === 'drake') {
      // a storm serpent of the high clouds
      const scales = 0x8fc9f2, dark = 0x3f6f9e, pale = 0xe8f7ff;
      addBox(g, 1.5, 0.8, 1.9, scales, 0, 1.1, 0.1);
      addBox(g, 1.1, 0.6, 1.5, dark, 0, 1.65, 0.3);
      addBox(g, 1.2, 0.7, 1.1, scales, 0, 1.9, 1.3);
      addBox(g, 0.8, 0.6, 0.9, pale, 0, 2.0, 2.05);
      addBox(g, 0.3, 0.24, 0.34, 0x1b2a3c, 0, 1.98, 2.52);
      // wings
      for (const s of [-1, 1]) {
        addBox(g, 1.9, 0.1, 1.1, pale, s * 1.6, 2.2, 0.7);
        addBox(g, 1.1, 0.1, 0.7, scales, s * 2.3, 2.42, 0.4);
        addBox(g, 0.12, 0.68, 0.12, dark, s * 0.72, 1.28, 0.9);
      }
      // tail and horns
      addBox(g, 1.0, 0.5, 1.4, dark, 0, 1.0, -1.5);
      addBox(g, 0.5, 0.3, 0.9, scales, 0, 0.9, -2.4);
      addCone(g, 0.12, 0.5, 4, pale, -0.28, 2.42, 1.9);
      addCone(g, 0.12, 0.5, 4, pale, 0.28, 2.42, 1.9);
      addOcta(g, 0.16, 0xc8f4ff, -0.22, 2.06, 2.5);
      addOcta(g, 0.16, 0xc8f4ff, 0.22, 2.06, 2.5);
    } else {
      // the Skywhale: a long pale body, fins and glowing baleen
      const body = 0xbcd8ea, belly = 0xeff8ff, fin = 0x8fb4cc;
      addBox(g, 2.6, 1.9, 5.2, body, 0, 1.4, 0);
      addBox(g, 2.1, 0.7, 4.4, belly, 0, 0.72, 0.1);
      addBox(g, 1.9, 1.3, 1.0, body, 0, 1.42, -2.9);
      addBox(g, 1.1, 0.9, 1.4, fin, 0, 1.3, -3.9);
      for (const s of [-1, 1]) {
        addBox(g, 1.3, 0.16, 1.0, fin, s * 1.75, 1.15, 0.6);
        addOcta(g, 0.1, 0xd8fbff, s * 0.62, 1.55, 2.15);
      }
      addBox(g, 1.8, 0.22, 0.5, 0x5d7f97, 0, 0.95, 2.6);
      for (let i = 0; i < 5; i++) {
        addBox(g, 0.16, 0.5, 0.12, 0xf6ffff, -0.6 + i * 0.3, 1.16, 2.5);
      }
      addBox(g, 1.2, 0.5, 0.4, body, 0, 2.4, -0.3);
      addCone(g, 0.16, 0.7, 4, 0xd8fbff, 0, 2.85, -0.3);
    }
    return g;
  }

  UL.TEAM = TEAM;
  UL.Unit = Unit;
  UL.Minion = Minion;
  UL.Tower = Tower;
  UL.Core = Core;
  UL.AIHero = AIHero;
  UL.AI_HEROES = AI_HEROES;
  UL.EpicMonster = EpicMonster;
  UL.Pickup = Pickup;
  UL.Projectile = Projectile;
  UL.HealthBar = HealthBar;
  UL.buildMinionMesh = buildMinionMesh;
  UL.buildTowerMesh = buildTowerMesh;
  UL.buildCoreMesh = buildCoreMesh;
  UL.buildChampMesh = buildChampMesh;
  UL.buildEpicMesh = buildEpicMesh;
})(window.UL = window.UL || {});
