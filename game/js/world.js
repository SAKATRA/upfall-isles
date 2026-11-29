/* ============================================================
   world.js — the twin islands, the sky river, and chunk meshing.
   One voxel grid covers the whole map (blue half + red half are
   mirror images around the river).
   ============================================================ */
(function (UL) {
  'use strict';

  const B = UL.BLOCK;

  const SX = 128;
  const SZ = 80;
  const Y0 = -16;
  const Y1 = 33;
  const SY = Y1 - Y0 + 1;          // 50 layers
  const CHUNK = 16;

  // the red island is the blue island mirrored through this plane. The two
  // islands overlap at the river (blue reaches BANK_Z, red starts at
  // oppositeZ(BANK_Z)) so the sky band has no empty gap between them.
  const MIRROR_Y = 2;
  const oppositeZ = (z) => SZ - 1 - z;

  // walkable heights (the y a unit's feet rest on)
  const WALK_BLUE = -2;
  const WALK_RED = MIRROR_Y + 3;    // 5, the red island hangs just above the river
  const RIVER = (SZ - 1) / 2;       // 39.5, the gravity line (in z)
  const RIVER_UP = RIVER + 0.42;
  const RIVER_DOWN = RIVER - 0.42;

  const CX = (SX - 1) / 2;          // 63.5, the island and base centre
  const LANES = [14, 64, 114];
  const LANE_HALF = 2;
  const TOWER_Z = 19;
  const CORE_Z = 8;
  const SPAWN_Z = 13;
  const BANK_Z = 40;                // the south island reaches the river bank here
  const BASE_Z0 = 4, BASE_Z1 = 12, BASE_X0 = 8, BASE_X1 = SX - 9;

  // the two epic lairs sit in the west and east jungle of the blue island
  const LAIR_R = 5.2;
  const EPIC_SPOTS = [
    { id: 'drake', x: 30, z: 26, block: B.STORM, name: 'Cloud Drake', color: 0x9fe9ff },
    { id: 'whale', x: 98, z: 26, block: B.BONE, name: 'Skywhale', color: 0xffe6a6 }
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

  /* the island footprint: a rounded rectangle that reaches the river bank */
  const RX = SX / 2 - 8;
  const RZ = 26;
  const CZ = 17;

  function inIsland(x, z) {
    const nx = Math.abs(x - CX) / RX;
    const nz = Math.abs(z - CZ) / RZ;
    return Math.pow(nx, 4) + Math.pow(nz, 4) < 1;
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
      this.buildLairMarkers();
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
      if (z >= BANK_Z - 2) return B.MOSS;            // the river bank
      if (isLaneX(x) && z >= BASE_Z1) return B.LANE;
      return B.GRASS;
    }

    generate() {
      const rnd = mulberry32(20261129);

      // ---- blue island (south half), reaching the river bank itself ----
      for (let x = 0; x < SX; x++) {
        for (let z = 1; z <= BANK_Z; z++) {
          const nx = Math.abs(x - CX) / RX;
          const nz = Math.abs(z - CZ) / RZ;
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
      for (const spot of EPIC_SPOTS) this.lairPath(spot);

      // ---- a glowing lip of crystal along the river bank ----
      for (let x = 0; x < SX; x++) {
        for (let z = BANK_Z - 1; z <= BANK_Z; z++) {
          if (!inIsland(x, z)) continue;
          if ((x + z) % 7 === 0) this.setMirrored(x, -2, z, B.CRYSTAL);
          if ((x + z) % 9 === 0) this.setMirrored(x, -3, z, B.STORM);
        }
      }

      // ---- jungle decoration (mirrored automatically) ----
      for (let x = 0; x < SX; x++) {
        for (let z = 14; z <= BANK_Z - 3; z++) {
          if (!inIsland(x, z)) continue;
          if (isLaneX(x)) continue;
          if (this.nearLair(x, z)) continue;
          if (this.nearLairPath(x, z)) continue;
          const roll = rnd();
          if (roll < 0.07) {
            this.tree(x, z, rnd);
          } else if (roll < 0.095) {
            this.crystalCluster(x, z, rnd);
          } else if (roll < 0.115) {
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
        if (Math.hypot(x - s.x, z - s.z) < LAIR_R + 3.6) return true;
      }
      return false;
    }

    /* the moss trail's course: keep the trees off it so the lair and its
       beacon stay visible from the lane */
    nearLairPath(x, z) {
      for (const spot of EPIC_SPOTS) {
        let lane = LANES[0];
        for (const l of LANES) if (Math.abs(l - spot.x) < Math.abs(lane - spot.x)) lane = l;
        const ax = lane, az = 28, bx = spot.x, bz = spot.z;
        const dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < 3.2) return true;
      }
      return false;
    }

    /* a moss trail from the nearest lane into the lair, so the jungle reads
       as a place you can find without the minimap */
    lairPath(spot) {
      let lane = LANES[0];
      for (const l of LANES) if (Math.abs(l - spot.x) < Math.abs(lane - spot.x)) lane = l;
      const steps = Math.max(Math.abs(spot.x - lane), Math.abs(spot.z - 28));
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(lane + (spot.x - lane) * (i / steps));
        const z = Math.round(28 + (spot.z - 28) * (i / steps));
        if (!inIsland(x, z)) continue;
        this.setBlock(x, -3, z, B.MOSS, true);
        this.setBlock(x, -3, z + 1, B.MOSS, true);
        this.setBlock(x + 1, -3, z, B.MOSS, true);
      }
    }

    /* Tall glowing beacons over each lair: a pillar of light plus a floating
       rune, visible over the canopy from every lane. */
    buildLairMarkers() {
      const group = new THREE.Group();
      this.markers = [];
      for (const spot of EPIC_SPOTS) {
        const color = spot.color || 0xffe6a6;
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.7, 1.2, 30, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        );
        beam.position.set(spot.x, 1 + 15, spot.z);
        group.add(beam);

        const core = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.9),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9 })
        );
        core.position.set(spot.x, 12, spot.z);
        group.add(core);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(LAIR_R - 0.6, 0.12, 6, 40),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.7 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(spot.x, -2.35, spot.z);
        group.add(ring);
        this.markers.push({ id: spot.id, core: core, ring: ring, beam: beam, x: spot.x, z: spot.z });
      }
      this.scene.add(group);
      this.markerGroup = group;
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
      // keep trunks and mirrored canopies out of the lanes and the river
      // crossing: a tree at the bank would hang its mirrored twin across
      // the mouth of the sky river and block the flip.
      if (z > BANK_Z - 7) return;
      for (let i = 0; i < LANES.length; i++) if (Math.abs(x - LANES[i]) <= 3) return;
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
      this.setBlock(x, MIRROR_Y - y, oppositeZ(z), this.ceilingVariant(id), true);
    }

    setBlockMirrored(x, y, z, id, silent) {
      this.setBlock(x, y, z, id, silent);
      this.setBlock(x, MIRROR_Y - y, oppositeZ(z), this.ceilingVariant(id), silent);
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

    /* the water atlas: a blue band with painted ripple lines */
    waterTexture() {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.00, '#1d6ea8');
      grad.addColorStop(0.45, '#3fb6e8');
      grad.addColorStop(0.75, '#8fe2ff');
      grad.addColorStop(1.00, '#d6f6ff');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(240,253,255,0.7)';
      for (let i = 0; i < 8; i++) {
        g.lineWidth = i % 2 === 0 ? 1.4 : 0.8;
        g.beginPath();
        for (let x = 0; x <= 128; x += 4) {
          const y = 8 + i * 15 + Math.sin((x / 128) * Math.PI * 4 + i * 0.9) * 3.4;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    /* The sky river: a visible water band that climbs from the south bank,
       over the gravity line, to the bank of the inverted island. The two
       islands overlap at the river, so the band joins their edges with no
       empty sky between them; the player crosses by walking into it. */
    buildRiver() {
      const g = new THREE.Group();
      const halfW = 44;
      const x0 = CX - halfW, x1 = CX + halfW;
      const width = x1 - x0;
      const base = this.waterTexture();
      const materials = [];
      const water = (opacity, repeatX, repeatY) => {
        const map = base.clone();
        map.needsUpdate = true;
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(repeatX, repeatY);
        const m = new THREE.MeshLambertMaterial({
          map: map, transparent: true, opacity: opacity, depthWrite: false,
          side: THREE.DoubleSide, emissive: 0x1d6f9e, emissiveIntensity: 0.45
        });
        materials.push(m);
        return m;
      };

      // the shallow water lip on the south bank
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, 4.6), water(0.8, 8, 1));
      sheet.rotation.x = -Math.PI / 2;
      sheet.position.set(CX, -1.82, 34.5);
      g.add(sheet);

      // the climbing band: z 36.2 -> 47, y -1.82 -> 5.00
      const ROWS = 36, COLS = 16;
      const pos = [], uvs = [], index = [];
      for (let r = 0; r <= ROWS; r++) {
        const t = r / ROWS;
        const z = 36.2 + t * 10.8;
        const climb = t * t * (3 - 2 * t);
        const y = -1.82 + climb * 6.82;
        for (let c = 0; c <= COLS; c++) {
          const u = c / COLS;
          const x = x0 + u * width;
          const ripple = Math.sin(t * Math.PI * 5 + u * Math.PI * 4) * 0.13;
          pos.push(x, y + ripple, z);
          uvs.push(u * 8, t * 3);
        }
      }
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const a = r * (COLS + 1) + c;
          const b = a + 1;
          const d = a + COLS + 1;
          const e = d + 1;
          index.push(a, d, b, b, d, e);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(index);
      geo.computeVertexNormals();
      const ramp = new THREE.Mesh(geo, water(0.82, 1, 1));
      g.add(ramp);

      // the water where it hangs under the inverted island
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, 4.6), water(0.8, 8, 1));
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(CX, 4.95, 49.2);
      g.add(ceiling);

      // foam at both lips
      const foamMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
      for (const [z, y] of [[36.0, -1.76], [47.0, 4.92]]) {
        const foam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.6), foamMat);
        foam.position.set(CX, y, z);
        g.add(foam);
      }

      const N = 150;
      const arr = new Float32Array(N * 3);
      const rnd = mulberry32(4242);
      for (let i = 0; i < N; i++) {
        arr[i * 3] = x0 + rnd() * width;
        arr[i * 3 + 1] = -2 + rnd() * 7.1;
        arr[i * 3 + 2] = 36 + rnd() * 10.5;
      }
      const pgeo = new THREE.BufferGeometry();
      pgeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pts = new THREE.Points(pgeo, new THREE.PointsMaterial({
        color: 0xbfeaff, size: 0.12, transparent: true, opacity: 0.55,
        depthWrite: false, sizeAttenuation: true
      }));
      g.add(pts);
      this.river = { group: g, points: pts, data: arr, count: N, materials: materials, x0: x0, x1: x1 };
      this.scene.add(g);
    }

    updateRiver(dt) {
      if (!this.river) return;
      const d = this.river.data;
      for (let i = 0; i < this.river.count; i++) {
        d[i * 3 + 1] += dt * (1.2 + (i % 7) * 0.2);
        if (d[i * 3 + 1] > 5.4) {
          d[i * 3 + 1] = -2;
          d[i * 3] = this.river.x0 + Math.random() * (this.river.x1 - this.river.x0);
        }
      }
      this.river.points.geometry.attributes.position.needsUpdate = true;
      for (const m of this.river.materials) {
        m.map.offset.y -= dt * 0.11;
        m.map.offset.x += dt * 0.02;
      }
      if (this.markers) {
        for (const mk of this.markers) {
          mk.core.rotation.y += dt * 0.9;
          mk.core.position.y = 12 + Math.sin(performance.now() * 0.0012 + mk.x) * 0.5;
          mk.ring.rotation.z += dt * 0.35;
        }
      }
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
      for (let i = 0; i < 12; i++) {
        puff(-70 + rnd() * 270, 30 + rnd() * 18, -50 + rnd() * 190, 1.8 + rnd());
      }
      for (let i = 0; i < 8; i++) {
        puff(-60 + rnd() * 250, -26 - rnd() * 12, -40 + rnd() * 170, 1.4);
      }
      this.scene.add(group);
      return group;
    }
  }

  UL.World = World;
  UL.WORLD = {
    SX, SZ, Y0, Y1, SY, CHUNK,
    WALK_BLUE, WALK_RED, RIVER, RIVER_UP, RIVER_DOWN,
    LANES, LANE_HALF, TOWER_Z, CORE_Z, SPAWN_Z, MIRROR_Y, BANK_Z, CX,
    oppositeZ, inIsland,
    EPIC_SPOTS, LAIR_R
  };
})(window.UL = window.UL || {});
