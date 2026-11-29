/* ============================================================
   world.js — the twin islands, the sky river, and chunk meshing.
   One voxel grid covers the whole map (blue half + red half are
   mirror images around the river).
   ============================================================ */
(function (UL) {
  'use strict';

  const B = UL.BLOCK;

  const SX = 96;
  const SZ = 64;
  const Y0 = -14;
  const Y1 = 33;
  const SY = Y1 - Y0 + 1;          // 48 layers
  const CHUNK = 16;

  // the red island is the blue island mirrored through this plane
  const MIRROR_Y = 17;

  // walkable heights (the y a unit's feet rest on)
  const WALK_BLUE = -2;
  const WALK_RED = MIRROR_Y + 3;
  const RIVER = 33.5;              // gravity line (in z)
  const RIVER_UP = 34.6;
  const RIVER_DOWN = 34.0;

  const LANES = [10, 48, 86];
  const LANE_HALF = 2;
  const TOWER_Z = 19;              // mirrored to 63 - 19 = 44
  const CORE_Z = 8;                // mirrored to 55
  const SPAWN_Z = 13;              // mirrored to 50
  const BASE_Z0 = 4, BASE_Z1 = 12, BASE_X0 = 4, BASE_X1 = 91;

  // the two epic lairs sit in the west and east jungle of the blue island
  const LAIR_R = 4.6;
  const EPIC_SPOTS = [
    { id: 'drake', x: 16, z: 25, block: B.STORM, name: 'Cloud Drake' },
    { id: 'whale', x: 80, z: 25, block: B.BONE, name: 'Skywhale' }
  ];

  const FACES = [
    { n: [1, 0, 0], v: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], s: 0.86, f: 'side' },
    { n: [-1, 0, 0], v: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]], s: 0.74, f: 'side' },
    { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], s: 1.00, f: 'top' },
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], s: 0.50, f: 'bottom' },
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], s: 0.93, f: 'side' },
    { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], s: 0.66, f: 'side' }
  ];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isLaneX(x) {
    for (let i = 0; i < LANES.length; i++) {
      if (Math.abs(x - LANES[i]) <= LANE_HALF) return true;
    }
    return false;
  }

  class World {
    constructor(scene) {
      this.scene = scene;
      this.data = new Uint8Array(SX * SY * SZ);
      this.chunkMeshes = new Map();
      this.dirty = new Set();
      this.material = new THREE.MeshLambertMaterial({
        map: UL.getBlockTexture(),
        vertexColors: true,
        side: THREE.DoubleSide
      });
      this.group = new THREE.Group();
      scene.add(this.group);
      this.generate();
      this.buildAll();
      this.buildRiver();
    }

    /* ---------------- grid access ---------------- */
    idx(x, y, z) {
      return ((x * SY) + (y - Y0)) * SZ + z;
    }

    getBlock(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (x < 0 || x >= SX || z < 0 || z >= SZ || y < Y0 || y > Y1) return 0;
      return this.data[this.idx(x, y, z)];
    }

    solid(x, y, z) {
      return this.getBlock(x, y, z) !== 0;
    }

    setBlock(x, y, z, id, silent) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (x < 0 || x >= SX || z < 0 || z >= SZ || y < Y0 || y > Y1) return false;
      this.data[this.idx(x, y, z)] = id;
      if (!silent) this.touch(x, z);
      return true;
    }

    touch(x, z) {
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const ax = cx + dx, az = cz + dz;
          if (ax < 0 || az < 0 || ax * CHUNK >= SX || az * CHUNK >= SZ) continue;
          this.dirty.add(ax + ':' + az);
        }
      }
    }

    /* ---------------- generation ---------------- */
    surfaceId(x, z) {
      if (x >= BASE_X0 && x <= BASE_X1 && z >= BASE_Z0 && z <= BASE_Z1) return B.LANE;
      if (isLaneX(x) && z >= BASE_Z1) return B.LANE;
      return B.GRASS;
    }

    generate() {
      const rnd = mulberry32(20261129);

      // ---- blue island (south half) ----
      for (let x = 0; x < SX; x++) {
        for (let z = 2; z <= 30; z++) {
          const nx = Math.abs(x - 47.5) / 45.5;
          const nz = Math.abs(z - 16.2) / 13.7;
          const r = Math.pow(nx, 4) + Math.pow(nz, 4);
          if (r >= 1) continue;
          const edge = Math.max(0, 1 - r);
          const depth = 3 + Math.round(9 * Math.min(1, edge * 3.4));
          for (let i = 0; i < depth; i++) {
            const y = -3 - i;
            let id = B.STONE;
            if (i === 0) id = this.surfaceId(x, z);
            else if (i <= 2) id = B.DIRT;
            this.setMirrored(x, y, z, id);
          }
        }
      }

      // ---- the two epic lairs, carved out of the west and east jungle ----
      for (const spot of EPIC_SPOTS) this.lair(spot);

      // ---- bridge across the sky river, at the blue walk level ----
      for (let i = 0; i < LANES.length; i++) {
        const lx = LANES[i];
        for (let x = lx - 1; x <= lx + 1; x++) {
          for (let z = 28; z <= 38; z++) {
            this.setBlock(x, -3, z, B.LANE, true);
          }
        }
      }

      // ---- jungle decoration (mirrored automatically) ----
      for (let x = 0; x < SX; x++) {
        for (let z = 14; z <= 29; z++) {
          const nx = Math.abs(x - 47.5) / 45.5;
          const nz = Math.abs(z - 16.2) / 13.7;
          if (Math.pow(nx, 4) + Math.pow(nz, 4) > 0.94) continue;
          if (isLaneX(x) || (x >= BASE_X0 && x <= BASE_X1)) continue;
          if (this.nearLair(x, z)) continue;
          const roll = rnd();
          if (roll < 0.045) {
            this.tree(x, z, rnd);
          } else if (roll < 0.062) {
            this.crystalCluster(x, z, rnd);
          } else if (roll < 0.075) {
            this.rock(x, z, rnd);
          }
        }
      }

      // ---- crystal accents around each core ----
      for (let i = 0; i < LANES.length; i++) {
        const lx = LANES[i];
        for (let dz = -3; dz <= 3; dz++) {
          for (let dx = -3; dx <= 3; dx++) {
            const d = Math.hypot(dx, dz);
            if (d > 2.6 && d < 3.4 && (i + dz + dx) % 2 === 0) {
              this.setMirrored(lx + dx, -2, CORE_Z + dz, B.CRYSTAL);
            }
          }
        }
      }

      this.dirty.clear();
    }

    nearLair(x, z) {
      for (let i = 0; i < EPIC_SPOTS.length; i++) {
        const s = EPIC_SPOTS[i];
        if (Math.hypot(x - s.x, z - s.z) < LAIR_R + 1.4) return true;
      }
      return false;
    }

    /* A round lair floor with a rune ring, two pillars and a crystal garnish.
       Only the blue side is laid: the epics are neutral, one lair each. */
    lair(spot) {
      const r = LAIR_R;
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r) continue;
          const x = spot.x + dx, z = spot.z + dz;
          this.setBlock(x, -3, z, d > r - 1.3 ? B.MOSS : spot.block, true);
          for (let y = -2; y <= 5; y++) this.setBlock(x, y, z, 0, true);
        }
      }
      // two pillars framing the entrance, plus crystal studs
      this.setBlock(spot.x - 4, -2, spot.z + 3, B.STONE, true);
      this.setBlock(spot.x - 4, -1, spot.z + 3, B.CRYSTAL, true);
      this.setBlock(spot.x + 4, -2, spot.z + 3, B.STONE, true);
      this.setBlock(spot.x + 4, -1, spot.z + 3, B.CRYSTAL, true);
      // crystal studs only on the far half, so the lair reads clearly on approach
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        if (Math.sin(a) < -0.15) continue;
        const x = spot.x + Math.round(Math.cos(a) * (r - 0.4));
        const z = spot.z + Math.round(Math.sin(a) * (r - 0.4));
        this.setBlock(x, -2, z, B.CRYSTAL, true);
      }
    }

    tree(x, z, rnd) {
      if (this.getBlock(x, -3, z) !== B.GRASS) return;
      const h = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < h; i++) this.setBlock(x, -2 + i, z, B.LOG, true);
      const top = -2 + h;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = -1; dy <= 2; dy++) {
            if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && rnd() < 0.7) continue;
            if (dx * dx + dz * dz + dy * dy > 7) continue;
            const y = top + dy;
            if (this.getBlock(x + dx, y, z + dz) === 0) this.setBlockMirrored(x + dx, y, z + dz, B.LEAVES, true);
          }
        }
      }
    }

    crystalCluster(x, z, rnd) {
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const h = 1 + Math.floor(rnd() * 2);
        for (let k = 0; k < h; k++) this.setMirrored(x, -2 + k, z, B.CRYSTAL);
      }
    }

    rock(x, z, rnd) {
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        this.setMirrored(x + Math.floor(rnd() * 3) - 1, -2, z + Math.floor(rnd() * 3) - 1, B.STONE);
      }
    }

    /* blue (x,y,z) also writes its mirrored red twin */
    setMirrored(x, y, z, id) {
      this.setBlock(x, y, z, id, true);
      this.setBlock(x, MIRROR_Y - y, 63 - z, this.ceilingVariant(id), true);
    }

    setBlockMirrored(x, y, z, id, silent) {
      this.setBlock(x, y, z, id, silent);
      this.setBlock(x, MIRROR_Y - y, 63 - z, this.ceilingVariant(id), silent);
    }

    ceilingVariant(id) {
      if (id === B.GRASS) return B.GRASS_CEIL;
      if (id === B.LANE) return B.LANE_CEIL;
      return id;
    }

    /* ---------------- meshing ---------------- */
    buildAll() {
      for (let cx = 0; cx * CHUNK < SX; cx++) {
        for (let cz = 0; cz * CHUNK < SZ; cz++) {
          this.rebuild(cx, cz);
        }
      }
    }

    rebuild(cx, cz) {
      const key = cx + ':' + cz;
      const x0 = cx * CHUNK, x1 = Math.min(x0 + CHUNK - 1, SX - 1);
      const z0 = cz * CHUNK, z1 = Math.min(z0 + CHUNK - 1, SZ - 1);

      const pos = [], nor = [], uv = [], col = [];

      const indices = [];
      const emit = (x, y, z, face, info) => {
        const t = face.f === 'top' ? info.top : (face.f === 'bottom' ? info.bottom : info.side);
        const uvs = UL.tileUV(t);
        const uvq = [[uvs.u0, uvs.v0], [uvs.u1, uvs.v0], [uvs.u1, uvs.v1], [uvs.u0, uvs.v1]];
        const base = pos.length / 3;
        for (let i = 0; i < 4; i++) {
          const c = face.v[i];
          pos.push(x + c[0], y + c[1], z + c[2]);
          nor.push(face.n[0], face.n[1], face.n[2]);
          uv.push(uvq[i][0], uvq[i][1]);
          const s = face.s;
          col.push(s, s, s);
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };

      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          for (let y = Y0; y <= Y1; y++) {
            const id = this.data[this.idx(x, y, z)];
            if (!id) continue;
            const info = UL.BLOCK_INFO[id];
            if (!info) continue;
            for (let f = 0; f < FACES.length; f++) {
              const face = FACES[f];
              if (this.getBlock(x + face.n[0], y + face.n[1], z + face.n[2]) === 0) {
                emit(x, y, z, face, info);
              }
            }
          }
        }
      }

      let mesh = this.chunkMeshes.get(key);
      if (pos.length === 0) {
        if (mesh) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
          this.chunkMeshes.delete(key);
        }
        return;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(indices);
      geo.computeBoundingSphere();

      if (mesh) {
        mesh.geometry.dispose();
        mesh.geometry = geo;
      } else {
        mesh = new THREE.Mesh(geo, this.material);
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.chunkMeshes.set(key, mesh);
      }
    }

    flushDirty() {
      if (!this.dirty.size) return;
      const list = Array.from(this.dirty);
      this.dirty.clear();
      for (const key of list) {
        const parts = key.split(':');
        this.rebuild(parseInt(parts[0], 10), parseInt(parts[1], 10));
      }
    }

    /* ---------------- queries ---------------- */
    walkY(z) {
      return z < RIVER ? WALK_BLUE : WALK_RED;
    }

    /* the sky river: a glowing band of air between the two islands */
    buildRiver() {
      const g = new THREE.Group();
      const volume = new THREE.Mesh(
        new THREE.BoxGeometry(94, 24, 6.6),
        new THREE.MeshBasicMaterial({
          color: 0x8fdcff, transparent: true, opacity: 0.10,
          depthWrite: false, side: THREE.DoubleSide
        })
      );
      volume.position.set(47.5, 9.6, 32.2);
      g.add(volume);

      const N = 180;
      const arr = new Float32Array(N * 3);
      const rnd = mulberry32(4242);
      for (let i = 0; i < N; i++) {
        arr[i * 3] = rnd() * 96;
        arr[i * 3 + 1] = -2 + rnd() * 24;
        arr[i * 3 + 2] = 29 + rnd() * 7;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xdff6ff, size: 0.26, transparent: true, opacity: 0.7,
        depthWrite: false, sizeAttenuation: true
      }));
      g.add(pts);
      this.river = { group: g, points: pts, data: arr, count: N };
      this.scene.add(g);
    }

    updateRiver(dt) {
      if (!this.river) return;
      const d = this.river.data;
      for (let i = 0; i < this.river.count; i++) {
        d[i * 3 + 1] += dt * (1.6 + (i % 7) * 0.28);
        if (d[i * 3 + 1] > 22) d[i * 3 + 1] = -2;
      }
      this.river.points.geometry.attributes.position.needsUpdate = true;
    }

    /* decorative cloud puffs (not part of the block grid) */
    buildClouds() {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshLambertMaterial({ color: 0xf3f9ff, transparent: true, opacity: 0.5, depthWrite: false });
      const group = new THREE.Group();
      const rnd = mulberry32(777);
      const puff = (cx, cy, cz, scale) => {
        const n = 3 + Math.floor(rnd() * 4);
        for (let i = 0; i < n; i++) {
          const m = new THREE.Mesh(geo, mat);
          const s = (2 + rnd() * 4) * scale;
          m.scale.set(s * (1 + rnd()), s * 0.55, s * (1 + rnd() * 0.8));
          m.position.set(cx + (rnd() - 0.5) * 9 * scale, cy + (rnd() - 0.5) * 2.4, cz + (rnd() - 0.5) * 7 * scale);
          group.add(m);
        }
      };
      // clouds live well outside the fighting space: above the red island, or far below
      for (let i = 0; i < 10; i++) {
        puff(-60 + rnd() * 220, 38 + rnd() * 16, -40 + rnd() * 150, 1.8 + rnd());
      }
      for (let i = 0; i < 6; i++) {
        puff(-50 + rnd() * 200, -26 - rnd() * 12, -30 + rnd() * 130, 1.4);
      }
      this.scene.add(group);
      return group;
    }
  }

  UL.World = World;
  UL.WORLD = {
    SX, SZ, Y0, Y1, SY, CHUNK,
    WALK_BLUE, WALK_RED, RIVER, RIVER_UP, RIVER_DOWN,
    LANES, LANE_HALF, TOWER_Z, CORE_Z, SPAWN_Z, MIRROR_Y,
    EPIC_SPOTS, LAIR_R
  };
})(window.UL = window.UL || {});
