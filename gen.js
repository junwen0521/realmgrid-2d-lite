/*!
 * RealmGrid 2D v1.0.0 — Deterministic procedural map generation core.
 * Pure logic (no DOM). Identical results in Node, browsers and the Unity C# port.
 * Copyright (c) 2026 Zhang Jun Wen
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';

  // Tile ids (shared by every algorithm and export format)
  var T = {
    WALL: 0, FLOOR: 1, DEEP_WATER: 2, SHALLOW_WATER: 3, SAND: 4,
    GRASS: 5, FOREST: 6, MOUNTAIN: 7, SNOW: 8
  };
  var TILE_NAMES = ['wall', 'floor', 'deep_water', 'shallow_water', 'sand', 'grass', 'forest', 'mountain', 'snow'];
  var MAX_SIZE = 256, MIN_SIZE = 8;

  var ALGORITHMS = [
    { id: 'bsp', name: 'BSP Rooms & Corridors' },
    { id: 'cellular', name: 'Cellular Automata Caves' },
    { id: 'drunkard', name: "Drunkard's Walk / Winding Tunnels" },
    { id: 'critical', name: 'Critical-Path Room Grid' },
    { id: 'overworld', name: 'Overworld Biome Island' }
  ];

  // ---------------------------------------------------------------- PRNG
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ri(rng, lo, hi) { // inclusive
    if (hi <= lo) return lo;
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function clampInt(v, lo, hi, dflt) {
    v = Math.round(Number(v));
    if (!isFinite(v)) v = dflt;
    return Math.max(lo, Math.min(hi, v));
  }

  function defaultParams(algo) {
    var p = {
      algorithm: algo || 'bsp', width: 64, height: 48, seed: 1337,
      minRoomSize: 4, maxRoomSize: 9, corridorWidth: 1, roomDensity: 70, loopChance: 15,
      fillPercent: 46, smoothIterations: 5, birthLimit: 5, deathLimit: 4,
      walkerCount: 3, floorTarget: 40, branchChance: 6, turnChance: 35,
      gridCols: 5, gridRows: 4, sideRoomChance: 45,
      noiseScale: 14, islandFalloff: 55, waterLevel: 40,
      treasureCount: 3, trapCount: 4, torchCount: 6, enemyCount: 6
    };
    return p;
  }

  function normalize(src) {
    var p = defaultParams(src && src.algorithm);
    src = src || {};
    var ids = ALGORITHMS.map(function (a) { return a.id; });
    p.algorithm = ids.indexOf(src.algorithm) >= 0 ? src.algorithm : 'bsp';
    p.width = clampInt(src.width !== undefined ? src.width : p.width, MIN_SIZE, MAX_SIZE, 64);
    p.height = clampInt(src.height !== undefined ? src.height : p.height, MIN_SIZE, MAX_SIZE, 48);
    var seed = Math.round(Number(src.seed !== undefined ? src.seed : p.seed));
    if (!isFinite(seed)) seed = 1337;
    p.seed = seed >>> 0;
    function c(k, lo, hi) { if (src[k] !== undefined) p[k] = clampInt(src[k], lo, hi, p[k]); }
    c('minRoomSize', 3, 20); c('maxRoomSize', 3, 30);
    if (p.maxRoomSize < p.minRoomSize) p.maxRoomSize = p.minRoomSize;
    c('corridorWidth', 1, 3); c('roomDensity', 10, 100); c('loopChance', 0, 100);
    c('fillPercent', 30, 65); c('smoothIterations', 0, 12); c('birthLimit', 3, 8); c('deathLimit', 1, 6);
    c('walkerCount', 1, 12); c('floorTarget', 15, 70); c('branchChance', 0, 40); c('turnChance', 0, 100);
    c('gridCols', 2, 10); c('gridRows', 2, 8); c('sideRoomChance', 0, 100);
    c('noiseScale', 4, 64); c('islandFalloff', 0, 100); c('waterLevel', 10, 70);
    c('treasureCount', 0, 12); c('trapCount', 0, 20); c('torchCount', 0, 30); c('enemyCount', 0, 30);
    return p;
  }

  // ---------------------------------------------------------------- helpers
  function idx(w, x, y) { return y * w + x; }
  function inb(w, h, x, y) { return x >= 0 && y >= 0 && x < w && y < h; }

  function isWalkable(t, overworld) {
    if (overworld) return t === T.SAND || t === T.GRASS || t === T.FOREST || t === T.SNOW;
    return t === T.FLOOR;
  }

  function fillRect(g, w, h, x0, y0, rw, rh, v) {
    for (var y = y0; y < y0 + rh; y++) for (var x = x0; x < x0 + rw; x++) {
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) g[idx(w, x, y)] = v;
    }
  }

  function neighbors8Walls(g, w, h, x, y) {
    var n = 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      var nx = x + dx, ny = y + dy;
      if (!inb(w, h, nx, ny) || g[idx(w, nx, ny)] === T.WALL) n++;
    }
    return n;
  }

  // 4-connected components of walkable tiles. Returns {labels, sizes} (labels -1 = not walkable)
  function labelComponents(g, w, h, overworld) {
    var labels = new Int32Array(w * h).fill(-1);
    var sizes = [];
    var queue = new Int32Array(w * h);
    for (var i = 0; i < w * h; i++) {
      if (labels[i] !== -1 || !isWalkable(g[i], overworld)) continue;
      var id = sizes.length, head = 0, tail = 0, size = 0;
      queue[tail++] = i; labels[i] = id;
      while (head < tail) {
        var c = queue[head++]; size++;
        var cx = c % w, cy = (c - cx) / w;
        var nb = [cy > 0 ? c - w : -1, cx < w - 1 ? c + 1 : -1, cy < h - 1 ? c + w : -1, cx > 0 ? c - 1 : -1];
        for (var k = 0; k < 4; k++) {
          var n = nb[k];
          if (n >= 0 && labels[n] === -1 && isWalkable(g[n], overworld)) { labels[n] = id; queue[tail++] = n; }
        }
      }
      sizes.push(size);
    }
    return { labels: labels, sizes: sizes };
  }

  // Keep only the largest walkable region (ties -> lowest label). Returns number of removed tiles.
  function keepLargest(g, w, h, overworld, fillTile) {
    var comp = labelComponents(g, w, h, overworld);
    if (comp.sizes.length <= 1) return 0;
    var best = 0;
    for (var s = 1; s < comp.sizes.length; s++) if (comp.sizes[s] > comp.sizes[best]) best = s;
    var removed = 0;
    for (var i = 0; i < w * h; i++) {
      if (comp.labels[i] >= 0 && comp.labels[i] !== best) { g[i] = fillTile; removed++; }
    }
    return removed;
  }

  // ---------------------------------------------------------------- 1. BSP
  function genBSP(p, rng) {
    var w = p.width, h = p.height;
    var g = new Uint8Array(w * h); // all walls
    var rooms = [];
    var leaves = [];
    var root = { x: 1, y: 1, w: w - 2, h: h - 2, left: null, right: null, room: null };
    var minLeaf = p.minRoomSize + 2;

    function split(node, depth) {
      var canV = node.w >= minLeaf * 2; // vertical cut -> left/right
      var canH = node.h >= minLeaf * 2;
      if ((!canV && !canH) || depth >= 7) { leaves.push(node); return; }
      if (depth >= 2 && rng() * 100 >= p.roomDensity) { leaves.push(node); return; }
      var vertical;
      if (canV && canH) {
        if (node.w > node.h * 1.25) vertical = true;
        else if (node.h > node.w * 1.25) vertical = false;
        else vertical = rng() < 0.5;
      } else vertical = canV;
      if (vertical) {
        var sx = ri(rng, minLeaf, node.w - minLeaf);
        node.left = { x: node.x, y: node.y, w: sx, h: node.h, left: null, right: null, room: null };
        node.right = { x: node.x + sx, y: node.y, w: node.w - sx, h: node.h, left: null, right: null, room: null };
      } else {
        var sy = ri(rng, minLeaf, node.h - minLeaf);
        node.left = { x: node.x, y: node.y, w: node.w, h: sy, left: null, right: null, room: null };
        node.right = { x: node.x, y: node.y + sy, w: node.w, h: node.h - sy, left: null, right: null, room: null };
      }
      split(node.left, depth + 1);
      split(node.right, depth + 1);
    }
    split(root, 0);

    for (var i = 0; i < leaves.length; i++) {
      var L = leaves[i];
      var maxW = Math.min(p.maxRoomSize, L.w - 2), maxH = Math.min(p.maxRoomSize, L.h - 2);
      var rw = ri(rng, Math.min(p.minRoomSize, maxW), maxW);
      var rh = ri(rng, Math.min(p.minRoomSize, maxH), maxH);
      rw = Math.max(1, rw); rh = Math.max(1, rh);
      var rx = L.x + 1 + ri(rng, 0, L.w - 2 - rw);
      var ry = L.y + 1 + ri(rng, 0, L.h - 2 - rh);
      L.room = { x: rx, y: ry, w: rw, h: rh, kind: 'room' };
      rooms.push(L.room);
      fillRect(g, w, h, rx, ry, rw, rh, T.FLOOR);
    }

    var cw = p.corridorWidth;
    function center(r) { return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) }; }
    function carveH(x1, x2, y) {
      for (var x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
        for (var o = 0; o < cw; o++) { var yy = y + o; if (x > 0 && yy > 0 && x < w - 1 && yy < h - 1) g[idx(w, x, yy)] = T.FLOOR; }
    }
    function carveV(y1, y2, x) {
      for (var y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
        for (var o = 0; o < cw; o++) { var xx = x + o; if (xx > 0 && y > 0 && xx < w - 1 && y < h - 1) g[idx(w, xx, y)] = T.FLOOR; }
    }
    function connect(a, b) {
      if (rng() < 0.5) { carveH(a.x, b.x, a.y); carveV(a.y, b.y, b.x); }
      else { carveV(a.y, b.y, a.x); carveH(a.x, b.x, b.y); }
    }
    function firstRoom(node) { while (node.left) node = node.left; return node.room; }
    function lastRoom(node) { while (node.right) node = node.right; return node.room; }
    function join(node) {
      if (!node.left) return;
      join(node.left); join(node.right);
      connect(center(lastRoom(node.left)), center(firstRoom(node.right)));
    }
    join(root);

    // loops: extra corridors between random room pairs
    var extra = Math.floor(rooms.length * p.loopChance / 100);
    for (var e = 0; e < extra && rooms.length > 1; e++) {
      var a = rooms[ri(rng, 0, rooms.length - 1)], b = rooms[ri(rng, 0, rooms.length - 1)];
      if (a !== b) connect(center(a), center(b));
    }
    return { grid: g, rooms: rooms };
  }

  // ---------------------------------------------------------------- 2. Cellular automata
  function genCellular(p, rng) {
    var w = p.width, h = p.height;
    var g = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) g[idx(w, x, y)] = T.WALL;
      else g[idx(w, x, y)] = (rng() * 100 < p.fillPercent) ? T.WALL : T.FLOOR;
    }
    for (var it = 0; it < p.smoothIterations; it++) {
      var n = new Uint8Array(w * h);
      for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
        var k = idx(w, xx, yy);
        if (xx === 0 || yy === 0 || xx === w - 1 || yy === h - 1) { n[k] = T.WALL; continue; }
        var walls = neighbors8Walls(g, w, h, xx, yy);
        if (g[k] === T.WALL) n[k] = (walls < p.deathLimit) ? T.FLOOR : T.WALL;
        else n[k] = (walls >= p.birthLimit) ? T.WALL : T.FLOOR;
      }
      g = n;
    }
    ensureFloor(g, w, h);
    keepLargest(g, w, h, false, T.WALL);
    return { grid: g, rooms: [] };
  }

  function ensureFloor(g, w, h) {
    for (var i = 0; i < w * h; i++) if (g[i] === T.FLOOR) return;
    var cx = Math.floor(w / 2), cy = Math.floor(h / 2);
    fillRect(g, w, h, cx - 2, cy - 2, 5, 5, T.FLOOR);
  }

  // ---------------------------------------------------------------- 3. Drunkard's walk
  function genDrunkard(p, rng) {
    var w = p.width, h = p.height;
    var g = new Uint8Array(w * h);
    var dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    var interior = (w - 2) * (h - 2);
    var target = Math.floor(interior * p.floorTarget / 100);
    var floor = 0;
    var walkers = [];
    var sx = Math.floor(w / 2), sy = Math.floor(h / 2);
    for (var i = 0; i < p.walkerCount; i++) walkers.push({ x: sx, y: sy, d: ri(rng, 0, 3) });
    function carve(x, y) {
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && g[idx(w, x, y)] !== T.FLOOR) { g[idx(w, x, y)] = T.FLOOR; floor++; }
    }
    carve(sx, sy);
    var maxSteps = w * h * 20;
    for (var step = 0; step < maxSteps && floor < target; step++) {
      for (var wi = 0; wi < walkers.length; wi++) {
        var wk = walkers[wi];
        if (rng() * 100 < p.turnChance) wk.d = (wk.d + (rng() < 0.5 ? 1 : 3)) % 4;
        var nx = wk.x + dirs[wk.d][0], ny = wk.y + dirs[wk.d][1];
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) { wk.d = (wk.d + 2) % 4; continue; }
        wk.x = nx; wk.y = ny;
        carve(nx, ny);
        if (rng() * 100 < p.branchChance && walkers.length < p.walkerCount * 3) {
          walkers.push({ x: nx, y: ny, d: (wk.d + (rng() < 0.5 ? 1 : 3)) % 4 });
        }
      }
    }
    ensureFloor(g, w, h);
    keepLargest(g, w, h, false, T.WALL);
    return { grid: g, rooms: [] };
  }

  // ---------------------------------------------------------------- 4. Critical-path room grid
  function genCritical(p, rng) {
    var w = p.width, h = p.height;
    var g = new Uint8Array(w * h);
    var cols = p.gridCols, rows = p.gridRows;
    var cw = Math.floor((w - 2) / cols), ch = Math.floor((h - 2) / rows);
    var ox = 1 + Math.floor(((w - 2) - cw * cols) / 2), oy = 1 + Math.floor(((h - 2) - ch * rows) / 2);
    function cellIndex(cx, cy) { return cy * cols + cx; }

    var startRow = ri(rng, 0, rows - 1);
    var critical = [];
    var cx = 0, cy = startRow;
    critical.push(cellIndex(cx, cy));
    var visited = {};
    visited[cellIndex(cx, cy)] = true;
    var guard = 0;
    while (cx < cols - 1 && guard++ < 1000) {
      var opts = [];
      opts.push([cx + 1, cy]);
      if (cy > 0 && !visited[cellIndex(cx, cy - 1)]) opts.push([cx, cy - 1]);
      if (cy < rows - 1 && !visited[cellIndex(cx, cy + 1)]) opts.push([cx, cy + 1]);
      var pick;
      if (opts.length > 1 && rng() < 0.45) pick = opts[ri(rng, 1, opts.length - 1)];
      else pick = opts[0];
      cx = pick[0]; cy = pick[1];
      visited[cellIndex(cx, cy)] = true;
      critical.push(cellIndex(cx, cy));
    }

    var cellKind = new Array(cols * rows).fill('');
    for (var i = 0; i < critical.length; i++) cellKind[critical[i]] = 'critical';
    cellKind[critical[0]] = 'spawn';
    cellKind[critical[critical.length - 1]] = 'boss';

    // side rooms: neighbours of critical cells
    var links = []; // [cellA, cellB]
    for (var c = 1; c < critical.length; c++) links.push([critical[c - 1], critical[c]]);
    var sideCount = 0;
    for (var ci = 0; ci < critical.length; ci++) {
      var cc = critical[ci], ccx = cc % cols, ccy = (cc - ccx) / cols;
      var nb = [[ccx, ccy - 1], [ccx + 1, ccy], [ccx, ccy + 1], [ccx - 1, ccy]];
      for (var k = 0; k < 4; k++) {
        var nx = nb[k][0], ny = nb[k][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        var n = cellIndex(nx, ny);
        if (cellKind[n] !== '') continue;
        if (rng() * 100 < p.sideRoomChance) {
          cellKind[n] = (sideCount % 3 === 2) ? 'secret' : 'treasure';
          sideCount++;
          links.push([cc, n]);
        }
      }
    }

    var rooms = [], roomOf = {};
    for (var r = 0; r < cols * rows; r++) {
      if (cellKind[r] === '') continue;
      var rx0 = r % cols, ry0 = (r - rx0) / cols;
      var maxRw = Math.max(3, cw - 2), maxRh = Math.max(3, ch - 2);
      var rw = cellKind[r] === 'boss' ? maxRw : ri(rng, Math.max(3, maxRw - 2), maxRw);
      var rh = cellKind[r] === 'boss' ? maxRh : ri(rng, Math.max(3, maxRh - 2), maxRh);
      var x = ox + rx0 * cw + 1 + Math.floor((maxRw - rw) / 2);
      var y = oy + ry0 * ch + 1 + Math.floor((maxRh - rh) / 2);
      var room = { x: x, y: y, w: rw, h: rh, kind: cellKind[r], cell: r };
      rooms.push(room); roomOf[r] = room;
      fillRect(g, w, h, x, y, rw, rh, T.FLOOR);
    }
    function center(rm) { return { x: rm.x + Math.floor(rm.w / 2), y: rm.y + Math.floor(rm.h / 2) }; }
    for (var li = 0; li < links.length; li++) {
      var a = center(roomOf[links[li][0]]), b = center(roomOf[links[li][1]]);
      var xa = Math.min(a.x, b.x), xb = Math.max(a.x, b.x);
      for (var xx = xa; xx <= xb; xx++) if (xx > 0 && a.y > 0 && xx < w - 1 && a.y < h - 1) g[idx(w, xx, a.y)] = T.FLOOR;
      var ya = Math.min(a.y, b.y), yb = Math.max(a.y, b.y);
      for (var yy = ya; yy <= yb; yy++) if (b.x > 0 && yy > 0 && b.x < w - 1 && yy < h - 1) g[idx(w, b.x, yy)] = T.FLOOR;
    }
    for (var ri2 = 0; ri2 < rooms.length; ri2++) delete rooms[ri2].cell;
    var spawnRoom = roomOf[critical[0]], bossRoom = roomOf[critical[critical.length - 1]];
    return { grid: g, rooms: rooms, spawnHint: center(spawnRoom), exitHint: center(bossRoom) };
  }

  // ---------------------------------------------------------------- 5. Overworld
  function hash2(x, y, seed) {
    var n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  }
  function valueNoise(x, y, seed) {
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var fx = x - x0, fy = y - y0;
    var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    var n00 = hash2(x0, y0, seed), n10 = hash2(x0 + 1, y0, seed);
    var n01 = hash2(x0, y0 + 1, seed), n11 = hash2(x0 + 1, y0 + 1, seed);
    var a = n00 + (n10 - n00) * sx, b = n01 + (n11 - n01) * sx;
    return a + (b - a) * sy;
  }
  function fbm(x, y, seed, octaves) {
    var amp = 1, freq = 1, sum = 0, norm = 0;
    for (var i = 0; i < octaves; i++) {
      sum += amp * valueNoise(x * freq, y * freq, (seed + i * 1013) | 0);
      norm += amp; amp *= 0.5; freq *= 2;
    }
    return sum / norm;
  }
  function genOverworld(p) {
    var w = p.width, h = p.height;
    var g = new Uint8Array(w * h);
    var seed = p.seed | 0;
    var scale = p.noiseScale;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var e = fbm(x / scale, y / scale, seed, 4);
      var m = fbm(x / scale + 37.5, y / scale + 11.25, (seed ^ 0x5bd1e995) | 0, 3);
      var nx = (x / (w - 1)) * 2 - 1, ny = (y / (h - 1)) * 2 - 1;
      var d = Math.sqrt(nx * nx + ny * ny) / 1.4142135623730951;
      var fall = d * d * (p.islandFalloff / 100) * 1.2;
      e = e - fall + 0.1;
      var wl = p.waterLevel / 100;
      var t;
      if (e < wl * 0.6) t = T.DEEP_WATER;
      else if (e < wl) t = T.SHALLOW_WATER;
      else if (e < wl + 0.05) t = T.SAND;
      else if (e < wl + 0.22) t = (m > 0.55) ? T.FOREST : T.GRASS;
      else if (e < wl + 0.34) t = (m > 0.5) ? T.FOREST : T.GRASS;
      else if (e < wl + 0.44) t = T.MOUNTAIN;
      else t = T.SNOW;
      g[idx(w, x, y)] = t;
    }
    return { grid: g, rooms: [] };
  }

  // ---------------------------------------------------------------- BFS
  function bfsDistances(g, w, h, overworld, start) {
    var dist = new Int32Array(w * h).fill(-1);
    if (start < 0) return dist;
    var q = new Int32Array(w * h), head = 0, tail = 0;
    dist[start] = 0; q[tail++] = start;
    while (head < tail) {
      var c = q[head++];
      var cx = c % w, cy = (c - cx) / w;
      var nb = [cy > 0 ? c - w : -1, cx < w - 1 ? c + 1 : -1, cy < h - 1 ? c + w : -1, cx > 0 ? c - 1 : -1];
      for (var k = 0; k < 4; k++) {
        var n = nb[k];
        if (n >= 0 && dist[n] === -1 && isWalkable(g[n], overworld)) { dist[n] = dist[c] + 1; q[tail++] = n; }
      }
    }
    return dist;
  }

  // ---------------------------------------------------------------- bitmasks
  // 4-bit cardinal mask: N=1, E=2, S=4, W=8. Bit set when the neighbour is "open"
  // (walkable or same terrain); out-of-bounds counts as closed. Value 0..15 for every tile.
  function computeBitmasks(g, w, h, overworld) {
    var bm = new Uint8Array(w * h);
    function open(x, y, t) {
      if (!inb(w, h, x, y)) return false;
      var n = g[idx(w, x, y)];
      if (overworld) return n === t || (isWalkable(n, true) && isWalkable(t, true));
      if (t === T.WALL) return n === T.WALL;
      return n === T.FLOOR;
    }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var t = g[idx(w, x, y)], m = 0;
      if (open(x, y - 1, t)) m |= 1;
      if (open(x + 1, y, t)) m |= 2;
      if (open(x, y + 1, t)) m |= 4;
      if (open(x - 1, y, t)) m |= 8;
      bm[idx(w, x, y)] = m;
    }
    return bm;
  }

  // ---------------------------------------------------------------- POIs
  function placePOIs(p, g, w, h, overworld, rng, spawnHint, exitHint) {
    var pois = [];
    function walk(i) { return isWalkable(g[i], overworld); }
    var spawn = -1;
    if (spawnHint) {
      var hi = idx(w, spawnHint.x, spawnHint.y);
      if (walk(hi)) spawn = hi;
    }
    if (spawn < 0) {
      // left-most walkable tile of the largest walkable region, then top-most
      var comp = labelComponents(g, w, h, overworld);
      var big = 0;
      for (var s = 1; s < comp.sizes.length; s++) if (comp.sizes[s] > comp.sizes[big]) big = s;
      for (var x = 0; x < w && spawn < 0; x++) for (var y = 0; y < h; y++) if (comp.labels[idx(w, x, y)] === big) { spawn = idx(w, x, y); break; }
      // overworld: keep spawn a few tiles inland when possible (avoid tiny coastal slivers)
      if (spawn >= 0 && overworld) {
        var d0 = bfsDistances(g, w, h, overworld, spawn);
        var best = spawn;
        for (var q = 0; q < w * h; q++) if (d0[q] > d0[best] && d0[q] <= 6) best = q;
        // move spawn to the tile reached after up to 6 steps that is farthest from spawn but still near the coast start
        var cur0 = best;
        spawn = cur0;
      }
    }
    if (spawn < 0) return { pois: pois, dist: new Int32Array(w * h).fill(-1), spawn: -1, exit: -1, path: [] };
    var dist = bfsDistances(g, w, h, overworld, spawn);
    var exit = -1, bestD = -1;
    if (exitHint) {
      var eh = idx(w, exitHint.x, exitHint.y);
      if (walk(eh) && dist[eh] > 0) exit = eh;
    }
    if (exit < 0) {
      for (var i = 0; i < w * h; i++) if (dist[i] > bestD) { bestD = dist[i]; exit = i; }
    }
    var sx = spawn % w, sy = (spawn - sx) / w;
    var ex = exit % w, ey = (exit - ex) / w;
    pois.push({ type: 'spawn', x: sx, y: sy });
    pois.push({ type: overworld ? 'exit' : 'boss', x: ex, y: ey });

    // BFS path exit -> spawn (greedy descent)
    var path = [];
    var cur = exit;
    path.push({ x: ex, y: ey });
    var guard = 0;
    while (cur !== spawn && dist[cur] > 0 && guard++ < w * h) {
      var cx = cur % w, cy = (cur - cx) / w;
      var nb = [cy > 0 ? cur - w : -1, cx < w - 1 ? cur + 1 : -1, cy < h - 1 ? cur + w : -1, cx > 0 ? cur - 1 : -1];
      var next = -1;
      for (var k = 0; k < 4; k++) if (nb[k] >= 0 && dist[nb[k]] === dist[cur] - 1) { next = nb[k]; break; }
      if (next < 0) break;
      cur = next;
      var px = cur % w; path.push({ x: px, y: (cur - px) / w });
    }
    path.reverse();

    var used = {};
    used[spawn] = true; used[exit] = true;
    var onPath = {};
    for (var pi = 0; pi < path.length; pi++) onPath[idx(w, path[pi].x, path[pi].y)] = true;

    function candidates(filter) {
      var list = [];
      for (var i2 = 0; i2 < w * h; i2++) if (walk(i2) && dist[i2] >= 0 && !used[i2] && filter(i2)) list.push(i2);
      return list;
    }
    function isDeadEnd(i2) {
      var x2 = i2 % w, y2 = (i2 - x2) / w, open = 0;
      var nb2 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      for (var k2 = 0; k2 < 4; k2++) { var ax = x2 + nb2[k2][0], ay = y2 + nb2[k2][1]; if (inb(w, h, ax, ay) && walk(idx(w, ax, ay))) open++; }
      return open <= 1;
    }
    function nearSolid(i2) {
      var x2 = i2 % w, y2 = (i2 - x2) / w;
      return !inb(w, h, x2, y2 - 1) || !walk(idx(w, x2, y2 - 1));
    }
    function shufflePick(list, count, type) {
      // deterministic partial Fisher-Yates
      var n = list.length;
      for (var s = 0; s < count && s < n; s++) {
        var j = s + ri(rng, 0, n - 1 - s);
        var tmp = list[s]; list[s] = list[j]; list[j] = tmp;
        var c = list[s];
        if (used[c]) { s--; list.splice(s + 1, 1); n = list.length; continue; }
        used[c] = true;
        var qx = c % w;
        pois.push({ type: type, x: qx, y: (c - qx) / w });
      }
    }

    var far = Math.floor(dist[exit] * 0.35);
    var treasure = candidates(function (i2) { return dist[i2] >= far && !onPath[i2]; });
    treasure.sort(function (a, b) { return (isDeadEnd(b) - isDeadEnd(a)) || (dist[b] - dist[a]) || (a - b); });
    var tCount = Math.min(p.treasureCount, treasure.length);
    for (var t = 0; t < tCount; t++) {
      // pick among the top candidates deterministically
      var pool = Math.min(treasure.length - t, 3);
      var pickIdx = t + ri(rng, 0, pool - 1);
      var c = treasure[pickIdx];
      treasure[pickIdx] = treasure[t]; treasure[t] = c;
      used[c] = true;
      var tx = c % w;
      pois.push({ type: 'treasure', x: tx, y: (c - tx) / w });
    }
    shufflePick(candidates(function (i2) { return onPath[i2] && dist[i2] > 2; }), p.trapCount, 'trap');
    shufflePick(candidates(function (i2) { return overworld ? true : nearSolid(i2); }), p.torchCount, 'torch');
    shufflePick(candidates(function (i2) { return dist[i2] > 3; }), p.enemyCount, 'enemy');
    return { pois: pois, dist: dist, spawn: spawn, exit: exit, path: path };
  }

  // ---------------------------------------------------------------- main
  function generate(params) {
    var p = normalize(params);
    var rng = mulberry32(p.seed);
    var res;
    if (p.algorithm === 'cellular') res = genCellular(p, rng);
    else if (p.algorithm === 'drunkard') res = genDrunkard(p, rng);
    else if (p.algorithm === 'critical') res = genCritical(p, rng);
    else if (p.algorithm === 'overworld') res = genOverworld(p);
    else res = genBSP(p, rng);
    var w = p.width, h = p.height;
    var overworld = p.algorithm === 'overworld';
    var g = res.grid;
    if (overworld) {
      var anyLand = false;
      for (var i = 0; i < w * h; i++) if (isWalkable(g[i], true)) { anyLand = true; break; }
      if (!anyLand) { var ci = idx(w, Math.floor(w / 2), Math.floor(h / 2)); g[ci] = T.GRASS; }
    }
    // RNG stream for POIs is independent of terrain RNG so terrain stays stable when POI counts change
    var poiRng = mulberry32((p.seed ^ 0x9e3779b9) >>> 0);
    var poi = placePOIs(p, g, w, h, overworld, poiRng, res.spawnHint, res.exitHint);
    var bm = computeBitmasks(g, w, h, overworld);

    var counts = {};
    for (var t = 0; t < TILE_NAMES.length; t++) counts[TILE_NAMES[t]] = 0;
    var floorCount = 0, walkableCount = 0;
    for (var j = 0; j < w * h; j++) {
      counts[TILE_NAMES[g[j]]]++;
      if (g[j] === T.FLOOR) floorCount++;
      if (isWalkable(g[j], overworld)) walkableCount++;
    }
    var comp = labelComponents(g, w, h, overworld);
    var reachable = poi.spawn >= 0 && poi.exit >= 0 && poi.dist[poi.exit] >= 0 && poi.path.length > 0 &&
      poi.path[0].x === (poi.spawn % w) && poi.path[poi.path.length - 1].x === (poi.exit % w);
    return {
      params: p, algorithm: p.algorithm, seed: p.seed, width: w, height: h,
      tiles: g, bitmasks: bm, rooms: res.rooms, pois: poi.pois, path: poi.path,
      distances: poi.dist, spawn: poi.spawn, exit: poi.exit,
      floorCount: floorCount, walkableCount: walkableCount, tileCounts: counts,
      components: comp.sizes.length, connected: comp.sizes.length <= 1,
      pathLength: poi.path.length, reachable: reachable, overworld: overworld
    };
  }

  var api = {
    VERSION: VERSION, TILE: T, TILE_NAMES: TILE_NAMES, ALGORITHMS: ALGORITHMS,
    mulberry32: mulberry32, defaultParams: defaultParams, normalize: normalize,
    generate: generate, isWalkable: isWalkable, computeBitmasks: computeBitmasks
  };
  global.RealmGridGen = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
