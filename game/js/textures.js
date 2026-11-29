/* ============================================================
   textures.js — every texture is painted from code into one
   canvas atlas. No image files are loaded anywhere.
   v3: the atlas also carries the upside-down turf/lane tiles and the
   stormstone, bonestone and moss lair floors for the red island.
   ============================================================ */
(function (UL) {
  'use strict';

  const TILE = 32, COLS = 5, ROWS = 4;

  const T = {
    GRASS_TOP: 0,
    GRASS_SIDE: 1,
    DIRT: 2,
    STONE: 3,
    LOG_SIDE: 4,
    LOG_TOP: 5,
    LEAVES: 6,
    LANE: 7,
    CRYSTAL: 8,
    CLOUD: 9,
    GLOW: 10,
    RUNE: 11,
    GRASS_SIDE_DOWN: 12,
    MIST: 13,
    RUNE2: 14,
    RUNE3: 15,
    STORM: 16,
    BONE: 17,
    MOSS: 18
  };

  const BLOCK = {
    AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, LOG: 4, LEAVES: 5, LANE: 6, CRYSTAL: 7, CLOUD: 8,
    // upside-down twins used by the mirrored island (not placeable)
    GRASS_CEIL: 9, LANE_CEIL: 10,
    // epic lair floors (not placeable)
    STORM: 11, BONE: 12, MOSS: 13
  };

  const BLOCK_INFO = {};
  BLOCK_INFO[BLOCK.GRASS] = { name: 'Turf', top: T.GRASS_TOP, side: T.GRASS_SIDE, bottom: T.DIRT };
  BLOCK_INFO[BLOCK.DIRT] = { name: 'Soil', top: T.DIRT, side: T.DIRT, bottom: T.DIRT };
  BLOCK_INFO[BLOCK.STONE] = { name: 'Stone', top: T.STONE, side: T.STONE, bottom: T.STONE };
  BLOCK_INFO[BLOCK.LOG] = { name: 'Wood', top: T.LOG_TOP, side: T.LOG_SIDE, bottom: T.LOG_TOP };
  BLOCK_INFO[BLOCK.LEAVES] = { name: 'Leaves', top: T.LEAVES, side: T.LEAVES, bottom: T.LEAVES };
  BLOCK_INFO[BLOCK.LANE] = { name: 'Lanestone', top: T.LANE, side: T.LANE, bottom: T.STONE };
  BLOCK_INFO[BLOCK.CRYSTAL] = { name: 'Crystal', top: T.CRYSTAL, side: T.CRYSTAL, bottom: T.CRYSTAL };
  BLOCK_INFO[BLOCK.CLOUD] = { name: 'Cloud', top: T.CLOUD, side: T.CLOUD, bottom: T.CLOUD };
  BLOCK_INFO[BLOCK.GRASS_CEIL] = { name: 'Turf', top: T.DIRT, side: T.GRASS_SIDE_DOWN, bottom: T.GRASS_TOP };
  BLOCK_INFO[BLOCK.LANE_CEIL] = { name: 'Lanestone', top: T.STONE, side: T.LANE, bottom: T.LANE };
  BLOCK_INFO[BLOCK.STORM] = { name: 'Stormstone', top: T.STORM, side: T.STORM, bottom: T.STONE };
  BLOCK_INFO[BLOCK.BONE] = { name: 'Bonestone', top: T.BONE, side: T.BONE, bottom: T.STONE };
  BLOCK_INFO[BLOCK.MOSS] = { name: 'Moss', top: T.MOSS, side: T.MOSS, bottom: T.DIRT };

  const PLACEABLE = [BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.LOG, BLOCK.LEAVES, BLOCK.LANE, BLOCK.CRYSTAL, BLOCK.CLOUD];

  /* ---------- tiny helpers ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function shade(hex, amount) {
    const c = hexToRgb(hex);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + amount)));
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }

  /* ---------- painter ---------- */
  function paintTile(ctx, ox, oy, rnd, base, opts) {
    opts = opts || {};
    const grain = opts.grain === undefined ? 26 : opts.grain;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        let a = (rnd() - 0.5) * grain;
        // slight vertical banding so flat surfaces still read as stone/soil
        if (opts.bands) a += Math.sin((x + y * 0.35) * 0.55) * opts.bands;
        ctx.fillStyle = shade(base, a);
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }

  function speckle(ctx, ox, oy, rnd, color, count, size, alpha) {
    ctx.globalAlpha = alpha === undefined ? 0.5 : alpha;
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
      const s = 1 + Math.floor(rnd() * (size || 2));
      ctx.fillRect(ox + x, oy + y, s, s);
    }
    ctx.globalAlpha = 1;
  }

  function makeAtlas() {
    const canvas = document.createElement('canvas');
    canvas.width = TILE * COLS;
    canvas.height = TILE * ROWS;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const at = (t) => ({ x: (t % COLS) * TILE, y: Math.floor(t / COLS) * TILE });

    const rnd = mulberry32(90210);

    // 0 — grass top
    let p = at(T.GRASS_TOP);
    paintTile(ctx, p.x, p.y, rnd, '#6fbf4a', { grain: 34 });
    speckle(ctx, p.x, p.y, rnd, '#8ce05f', 90, 2, 0.55);
    speckle(ctx, p.x, p.y, rnd, '#4f9433', 70, 2, 0.5);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
      ctx.fillStyle = '#3f7c2a';
      ctx.fillRect(p.x + x, p.y + y, 1, 2 + Math.floor(rnd() * 3));
    }

    // 1 — grass side (dirt with turf lip)
    p = at(T.GRASS_SIDE);
    paintTile(ctx, p.x, p.y, rnd, '#7d5a3b', { grain: 30 });
    speckle(ctx, p.x, p.y, rnd, '#96714a', 80, 2, 0.4);
    const lip = 8;
    for (let y = 0; y < lip; y++) {
      for (let x = 0; x < TILE; x++) {
        const n = Math.floor((rnd() - 0.5) * 30);
        ctx.fillStyle = shade('#6fbf4a', n);
        ctx.fillRect(p.x + x, p.y + y, 1, 1);
      }
    }
    for (let x = 0; x < TILE; x += 2) {
      const h = 1 + Math.floor(rnd() * 4);
      ctx.fillStyle = '#5aa83c';
      ctx.fillRect(p.x + x, p.y + lip - 1, 1, h);
    }

    // 2 — dirt
    p = at(T.DIRT);
    paintTile(ctx, p.x, p.y, rnd, '#7d5a3b', { grain: 34 });
    speckle(ctx, p.x, p.y, rnd, '#9a7450', 110, 2, 0.45);
    speckle(ctx, p.x, p.y, rnd, '#5d4229', 70, 2, 0.45);

    // 3 — stone
    p = at(T.STONE);
    paintTile(ctx, p.x, p.y, rnd, '#8d94a2', { grain: 30, bands: 7 });
    speckle(ctx, p.x, p.y, rnd, '#aab2c0', 90, 2, 0.4);
    speckle(ctx, p.x, p.y, rnd, '#6a7181', 90, 2, 0.45);
    ctx.strokeStyle = 'rgba(80,88,102,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(p.x + rnd() * TILE, p.y + rnd() * TILE);
      ctx.lineTo(p.x + rnd() * TILE, p.y + rnd() * TILE);
      ctx.stroke();
    }

    // 4 — log side
    p = at(T.LOG_SIDE);
    paintTile(ctx, p.x, p.y, rnd, '#7a5230', { grain: 22 });
    for (let x = 0; x < TILE; x += 4) {
      ctx.fillStyle = 'rgba(60,38,20,0.45)';
      ctx.fillRect(p.x + x, p.y, 1, TILE);
      ctx.fillStyle = 'rgba(150,108,66,0.30)';
      ctx.fillRect(p.x + x + 2, p.y, 1, TILE);
    }
    speckle(ctx, p.x, p.y, rnd, '#5c3c22', 40, 2, 0.35);

    // 5 — log top (rings)
    p = at(T.LOG_TOP);
    paintTile(ctx, p.x, p.y, rnd, '#a9814f', { grain: 18 });
    ctx.strokeStyle = 'rgba(90,60,32,0.65)';
    for (let r = 3; r < 17; r += 4) {
      ctx.beginPath();
      ctx.arc(p.x + 16, p.y + 16, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6 — leaves
    p = at(T.LEAVES);
    paintTile(ctx, p.x, p.y, rnd, '#357f34', { grain: 40 });
    speckle(ctx, p.x, p.y, rnd, '#5cb654', 140, 2, 0.55);
    speckle(ctx, p.x, p.y, rnd, '#1f5722', 110, 2, 0.5);

    // 7 — lane stone (paving)
    p = at(T.LANE);
    paintTile(ctx, p.x, p.y, rnd, '#8f9cb2', { grain: 16 });
    ctx.strokeStyle = 'rgba(58,72,92,0.55)';
    for (let i = 0; i <= TILE; i += 8) {
      ctx.beginPath(); ctx.moveTo(p.x + i, p.y); ctx.lineTo(p.x + i, p.y + TILE); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y + i); ctx.lineTo(p.x + TILE, p.y + i); ctx.stroke();
    }
    speckle(ctx, p.x, p.y, rnd, '#b6c2d6', 60, 2, 0.3);

    // 8 — crystal
    p = at(T.CRYSTAL);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const d = Math.hypot(x - 16, y - 16) / 22;
        const v = Math.max(0, 1 - d);
        const r = Math.round(80 + v * 150);
        const g = Math.round(190 + v * 60);
        const b = Math.round(230 + v * 25);
        ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
        ctx.fillRect(p.x + x, p.y + y, 1, 1);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.moveTo(p.x + 6, p.y + 24); ctx.lineTo(p.x + 16, p.y + 4); ctx.lineTo(p.x + 26, p.y + 22);
    ctx.stroke();

    // 9 — cloud
    p = at(T.CLOUD);
    paintTile(ctx, p.x, p.y, rnd, '#e8f2ff', { grain: 12 });
    speckle(ctx, p.x, p.y, rnd, '#ffffff', 120, 3, 0.6);
    speckle(ctx, p.x, p.y, rnd, '#cfe0f5', 60, 3, 0.4);

    // 10 — glow (unused placeholder, kept readable)
    p = at(T.GLOW);
    paintTile(ctx, p.x, p.y, rnd, '#ffcf6b', { grain: 24 });

    // 12 — grass side, mirrored (turf lip at the bottom)
    p = at(T.GRASS_SIDE_DOWN);
    paintTile(ctx, p.x, p.y, rnd, '#7d5a3b', { grain: 30 });
    speckle(ctx, p.x, p.y, rnd, '#96714a', 80, 2, 0.4);
    for (let y = TILE - lip; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const n = Math.floor((rnd() - 0.5) * 30);
        ctx.fillStyle = shade('#6fbf4a', n);
        ctx.fillRect(p.x + x, p.y + y, 1, 1);
      }
    }
    for (let x = 0; x < TILE; x += 2) {
      const h = 1 + Math.floor(rnd() * 4);
      ctx.fillStyle = '#5aa83c';
      ctx.fillRect(p.x + x, p.y + TILE - lip - h, 1, h);
    }

    // 13 — mist
    p = at(T.MIST);
    paintTile(ctx, p.x, p.y, rnd, '#bfe9ff', { grain: 16 });
    speckle(ctx, p.x, p.y, rnd, '#ffffff', 90, 3, 0.5);

    // 16 — stormstone: the Cloud Drake's lair floor, split by lightning veins
    p = at(T.STORM);
    paintTile(ctx, p.x, p.y, rnd, '#3b5b86', { grain: 20, bands: 4 });
    speckle(ctx, p.x, p.y, rnd, '#6fa8de', 80, 2, 0.45);
    ctx.strokeStyle = 'rgba(190,235,255,0.8)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      let x = p.x + rnd() * TILE, y = p.y;
      ctx.moveTo(x, y);
      while (y < p.y + TILE) { x += (rnd() - 0.5) * 12; y += 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }

    // 17 — bonestone: the Skywhale's shelf, pale ribs and carved lines
    p = at(T.BONE);
    paintTile(ctx, p.x, p.y, rnd, '#cfc6b0', { grain: 16 });
    speckle(ctx, p.x, p.y, rnd, '#f1ead6', 90, 2, 0.5);
    speckle(ctx, p.x, p.y, rnd, '#9f927a', 70, 2, 0.4);
    ctx.strokeStyle = 'rgba(120,104,80,0.55)';
    ctx.lineWidth = 2;
    for (let i = 4; i < TILE; i += 8) {
      ctx.beginPath();
      ctx.moveTo(p.x + i, p.y + 3);
      ctx.quadraticCurveTo(p.x + i + 5, p.y + 16, p.x + i, p.y + 29);
      ctx.stroke();
    }

    // 18 — moss: jungle ground cover around the lairs
    p = at(T.MOSS);
    paintTile(ctx, p.x, p.y, rnd, '#4f8a3f', { grain: 30 });
    speckle(ctx, p.x, p.y, rnd, '#79c25d', 110, 2, 0.55);
    speckle(ctx, p.x, p.y, rnd, '#2f5f28', 80, 2, 0.5);

    // 11 — rune
    p = at(T.RUNE);
    paintTile(ctx, p.x, p.y, rnd, '#3c4a72', { grain: 18 });
    ctx.strokeStyle = 'rgba(160,210,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + 16, p.y + 5); ctx.lineTo(p.x + 26, p.y + 27); ctx.lineTo(p.x + 6, p.y + 27);
    ctx.closePath();
    ctx.stroke();

    return canvas;
  }

  let atlasCanvas = null;
  let texture = null;

  function getTexture() {
    if (!texture) {
      atlasCanvas = makeAtlas();
      texture = new THREE.CanvasTexture(atlasCanvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    }
    return texture;
  }

  function tileUV(t) {
    const col = t % COLS, row = Math.floor(t / COLS);
    return {
      u0: col / COLS,
      u1: (col + 1) / COLS,
      v1: 1 - row / ROWS,
      v0: 1 - (row + 1) / ROWS
    };
  }

  function blockIcon(blockId) {
    getTexture();
    const info = BLOCK_INFO[blockId];
    const t = info ? info.top : 0;
    const col = t % COLS, row = Math.floor(t / COLS);
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(atlasCanvas, col * TILE, row * TILE, TILE, TILE, 0, 0, 32, 32);
    return c.toDataURL('image/png');
  }

  UL.TILE = TILE;
  UL.TILES = T;
  UL.BLOCK = BLOCK;
  UL.BLOCK_INFO = BLOCK_INFO;
  UL.PLACEABLE = PLACEABLE;
  UL.getBlockTexture = getTexture;
  UL.tileUV = tileUV;
  UL.blockIcon = blockIcon;
})(window.UL = window.UL || {});
