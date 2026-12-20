/*!
 * RealmGrid 2D v1.0.0 — Themed renderer & multi-engine exporters
 * (PNG map / minimap / collision mask, Tiled .tmj, LDtk .ldtk, CSV, Unity .realmgrid.json, ZIP pack).
 * Copyright (c) 2026 Zhang Jun Wen
 */
(function (global) {
  'use strict';

  var Gen = global.RealmGridGen;
  var PR = global.RealmGridPresets;
  var TILE_PX = 16;

  function themeById(id) {
    for (var i = 0; i < PR.THEMES.length; i++) if (PR.THEMES[i].id === id) return PR.THEMES[i];
    return PR.THEMES[0];
  }
  function hex(c) {
    return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)];
  }
  function shade(rgb, f) {
    return [Math.round(rgb[0] * f), Math.round(rgb[1] * f), Math.round(rgb[2] * f)];
  }
  function mix(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }

  var POI_COLORS = {
    spawn: [80, 220, 120], boss: [230, 60, 70], exit: [230, 60, 70], treasure: [250, 200, 60],
    trap: [200, 90, 220], torch: [255, 150, 50], enemy: [240, 100, 100]
  };

  function isSolidTile(map, t) {
    if (map.overworld) return t === 2 || t === 3 || t === 7;
    return t === 0;
  }

  // Render the map into an RGBA pixel buffer (width*ts x height*ts).
  function renderPixels(map, themeId, opts) {
    opts = opts || {};
    var th = themeById(themeId);
    var ts = opts.tileSize || TILE_PX;
    var w = map.width, h = map.height;
    var W = w * ts, H = h * ts;
    var px = new Uint8ClampedArray(W * H * 4);
    var pal = th.tiles.map(hex);
    var edge = hex(th.edge);
    var bg = hex(th.bg);
    function set(x, y, c, a) {
      var o = (y * W + x) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = a === undefined ? 255 : a;
    }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x;
      var t = map.tiles[i];
      var base = pal[t] || pal[0];
      var solid = isSolidTile(map, t);
      var southT = y < h - 1 ? map.tiles[i + w] : -1;
      var southOpen = y < h - 1 && !isSolidTile(map, southT);
      for (var py = 0; py < ts; py++) for (var qx = 0; qx < ts; qx++) {
        var c = base;
        if (solid) {
          // subtle brick / rock texture
          var bx = (qx + ((y & 1) ? Math.floor(ts / 2) : 0)) % ts;
          if (py === Math.floor(ts / 2) || bx === 0) c = shade(base, 0.82);
          if (southOpen && py >= ts - Math.max(2, Math.floor(ts / 4))) c = edge; // front face of wall
          if (py === 0) c = shade(base, 1.18);
        } else {
          if ((qx === 0 || py === 0) && ts >= 8) c = shade(base, 0.94);
          if (!map.overworld && t === 1) {
            // floor edge shadow next to walls (north)
            if (y > 0 && map.tiles[i - w] === 0 && py < Math.max(1, Math.floor(ts / 5))) c = shade(base, 0.7);
          }
          if (t === 6 && ts >= 8 && ((qx - ts / 2) * (qx - ts / 2) + (py - ts / 2) * (py - ts / 2)) < ts * ts / 9) c = shade(base, 0.78);
          if (t === 3 && ts >= 8 && py === Math.floor(ts / 2) && (qx % 4) < 2) c = shade(base, 1.15);
        }
        set(x * ts + qx, y * ts + py, c);
      }
    }

    // heat overlay (BFS distance from spawn)
    if (opts.heatmap && map.distances) {
      var maxD = 1;
      for (var d = 0; d < map.distances.length; d++) if (map.distances[d] > maxD) maxD = map.distances[d];
      for (var hy = 0; hy < h; hy++) for (var hx = 0; hx < w; hx++) {
        var dv = map.distances[hy * w + hx];
        if (dv < 0) continue;
        var f = dv / maxD;
        var col = f < 0.5 ? mix([40, 90, 230], [40, 210, 200], f * 2) : mix([40, 210, 200], [250, 220, 60], (f - 0.5) * 2);
        for (var a1 = 0; a1 < ts; a1++) for (var b1 = 0; b1 < ts; b1++) {
          var o1 = ((hy * ts + a1) * W + hx * ts + b1) * 4;
          var cur = [px[o1], px[o1 + 1], px[o1 + 2]];
          var m = mix(cur, col, 0.55);
          px[o1] = m[0]; px[o1 + 1] = m[1]; px[o1 + 2] = m[2];
        }
      }
    }
    // critical path overlay
    if (opts.path && map.path) {
      for (var p = 0; p < map.path.length; p++) {
        var pc = map.path[p];
        for (var a2 = Math.floor(ts / 3); a2 < ts - Math.floor(ts / 3); a2++) for (var b2 = Math.floor(ts / 3); b2 < ts - Math.floor(ts / 3); b2++) {
          set(pc.x * ts + b2, pc.y * ts + a2, [255, 90, 160]);
        }
      }
    }
    // grid overlay
    if (opts.grid && ts >= 4) {
      var gc = th.id === 'parchment' ? [80, 60, 30] : [255, 255, 255];
      for (var gy = 0; gy < H; gy++) for (var gx = 0; gx < W; gx++) {
        if (gx % ts === 0 || gy % ts === 0) {
          var o2 = (gy * W + gx) * 4;
          var m2 = mix([px[o2], px[o2 + 1], px[o2 + 2]], gc, 0.22);
          px[o2] = m2[0]; px[o2 + 1] = m2[1]; px[o2 + 2] = m2[2];
        }
      }
    }
    return { data: px, width: W, height: H, tileSize: ts, theme: th, bg: bg };
  }

  function drawPOI(ctx, type, cx, cy, r) {
    var col = POI_COLORS[type] || [255, 255, 255];
    ctx.save();
    ctx.fillStyle = 'rgb(' + col.join(',') + ')';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = Math.max(1, r / 5);
    ctx.beginPath();
    if (type === 'spawn') {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else if (type === 'boss' || type === 'exit') {
      ctx.moveTo(cx, cy - r * 1.15); ctx.lineTo(cx + r * 1.15, cy); ctx.lineTo(cx, cy + r * 1.15); ctx.lineTo(cx - r * 1.15, cy); ctx.closePath();
    } else if (type === 'treasure') {
      ctx.rect(cx - r, cy - r * 0.75, r * 2, r * 1.5);
    } else if (type === 'trap') {
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy + r * 0.8); ctx.lineTo(cx - r, cy + r * 0.8); ctx.closePath();
    } else if (type === 'torch') {
      ctx.moveTo(cx, cy - r * 1.1); ctx.quadraticCurveTo(cx + r, cy, cx, cy + r); ctx.quadraticCurveTo(cx - r, cy, cx, cy - r * 1.1);
    } else {
      ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.stroke();
    if (type === 'enemy') {
      ctx.fillStyle = '#1a0000';
      ctx.fillRect(cx - r * 0.4, cy - r * 0.25, r * 0.25, r * 0.25);
      ctx.fillRect(cx + r * 0.15, cy - r * 0.25, r * 0.25, r * 0.25);
    }
    ctx.restore();
  }

  var DIGITS = {
    0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
    3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
    6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '001', '001', '001'], 8: ['111', '101', '111', '101', '111'],
    9: ['111', '101', '111', '001', '111']
  };

  // Draw a rendered map onto a canvas, with optional POIs / bitmask numbers (vector overlays).
  function drawToCanvas(canvas, map, themeId, opts) {
    opts = opts || {};
    var img = renderPixels(map, themeId, opts);
    canvas.width = img.width; canvas.height = img.height;
    var ctx = canvas.getContext('2d');
    var id = ctx.createImageData(img.width, img.height);
    id.data.set(img.data);
    ctx.putImageData(id, 0, 0);
    var ts = img.tileSize;
    if (opts.bitmask && ts >= 8) {
      var s = Math.max(1, Math.floor(ts / 8));
      ctx.fillStyle = themeId === 'parchment' ? 'rgba(30,20,10,0.9)' : 'rgba(255,255,255,0.85)';
      for (var y = 0; y < map.height; y++) for (var x = 0; x < map.width; x++) {
        var v = String(map.bitmasks[y * map.width + x]);
        var gw = v.length * 4 * s - s;
        var ox = x * ts + Math.floor((ts - gw) / 2), oy = y * ts + Math.floor((ts - 5 * s) / 2);
        for (var k = 0; k < v.length; k++) {
          var rows = DIGITS[v[k]];
          for (var r = 0; r < 5; r++) for (var c = 0; c < 3; c++) if (rows[r][c] === '1') ctx.fillRect(ox + (k * 4 + c) * s, oy + r * s, s, s);
        }
      }
    }
    if (opts.pois !== false) {
      for (var p = 0; p < map.pois.length; p++) {
        var q = map.pois[p];
        drawPOI(ctx, q.type, q.x * ts + ts / 2, q.y * ts + ts / 2, ts * 0.32);
      }
    }
    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('PNG encode failed')); }, 'image/png');
      else {
        var url = canvas.toDataURL('image/png');
        var bin = atob(url.split(',')[1]);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: 'image/png' }));
      }
    });
  }
  function blobBytes(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(new Uint8Array(fr.result)); }; fr.onerror = rej; fr.readAsArrayBuffer(blob); });
  }

  function newCanvas() {
    if (typeof document !== 'undefined') return document.createElement('canvas');
    throw new Error('Canvas unavailable');
  }

  function exportMapPNG(map, themeId, opts) {
    var c = newCanvas();
    drawToCanvas(c, map, themeId, Object.assign({ tileSize: TILE_PX, pois: true }, opts || {}));
    return canvasToBlob(c);
  }

  function exportMinimapPNG(map, themeId) {
    var th = themeById(themeId === 'parchment' ? 'parchment' : themeId);
    var pal = th.tiles.map(hex);
    var w = map.width, h = map.height, s = 4, pad = 4;
    var c = newCanvas();
    c.width = w * s + pad * 2; c.height = h * s + pad * 2;
    var ctx = c.getContext('2d');
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, c.width, c.height);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var col = pal[map.tiles[y * w + x]];
      ctx.fillStyle = 'rgb(' + col.join(',') + ')';
      ctx.fillRect(pad + x * s, pad + y * s, s, s);
    }
    for (var p = 0; p < map.pois.length; p++) {
      var q = map.pois[p];
      if (q.type === 'spawn' || q.type === 'boss' || q.type === 'exit' || q.type === 'treasure')
        drawPOI(ctx, q.type, pad + q.x * s + s / 2, pad + q.y * s + s / 2, s * 0.9);
    }
    ctx.strokeStyle = th.edge; ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, c.width - 2, c.height - 2);
    return canvasToBlob(c);
  }

  // Collision mask: white = solid / blocked, black = walkable. 1 pixel per tile, plus 8x scaled copy is not needed.
  function exportCollisionPNG(map, scale) {
    scale = scale || 8;
    var w = map.width, h = map.height;
    var c = newCanvas();
    c.width = w * scale; c.height = h * scale;
    var ctx = c.getContext('2d');
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      ctx.fillStyle = isSolidTile(map, map.tiles[y * w + x]) ? '#ffffff' : '#000000';
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
    return canvasToBlob(c);
  }

  // ------------------------------------------------------------ data formats
  function safeName(name) {
    return String(name || 'realmgrid_map').trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'realmgrid_map';
  }

  function exportCSV(map) {
    var lines = [];
    for (var y = 0; y < map.height; y++) {
      var row = [];
      for (var x = 0; x < map.width; x++) row.push(map.tiles[y * map.width + x]);
      lines.push(row.join(','));
    }
    return lines.join('\n') + '\n';
  }

  var POI_GID = { spawn: 10, boss: 11, exit: 11, treasure: 12, trap: 13, torch: 14, enemy: 15 };

  function exportTiled(map, name) {
    var w = map.width, h = map.height;
    var ground = [], walls = [];
    for (var i = 0; i < w * h; i++) {
      var t = map.tiles[i];
      if (map.overworld) { ground.push(t + 1); walls.push(isSolidTile(map, t) ? t + 1 : 0); }
      else { ground.push(t === 1 ? 2 : 1); walls.push(t === 0 ? 1 : 0); }
    }
    var objects = map.pois.map(function (p, k) {
      return {
        id: k + 1, name: p.type, type: p.type, x: p.x * TILE_PX, y: p.y * TILE_PX,
        width: TILE_PX, height: TILE_PX, rotation: 0, visible: true,
        properties: [{ name: 'tileX', type: 'int', value: p.x }, { name: 'tileY', type: 'int', value: p.y }]
      };
    });
    var tmj = {
      compressionlevel: -1, height: h, width: w, infinite: false,
      nextlayerid: 4, nextobjectid: objects.length + 1,
      orientation: 'orthogonal', renderorder: 'right-down',
      tiledversion: '1.10.2', tileheight: TILE_PX, tilewidth: TILE_PX,
      type: 'map', version: '1.10',
      properties: [
        { name: 'generator', type: 'string', value: 'RealmGrid 2D ' + Gen.VERSION },
        { name: 'algorithm', type: 'string', value: map.algorithm },
        { name: 'seed', type: 'int', value: map.seed },
        { name: 'name', type: 'string', value: String(name || '') }
      ],
      layers: [
        { id: 1, name: 'Ground', type: 'tilelayer', data: ground, width: w, height: h, opacity: 1, visible: true, x: 0, y: 0 },
        { id: 2, name: 'Walls', type: 'tilelayer', data: walls, width: w, height: h, opacity: 1, visible: true, x: 0, y: 0 },
        { id: 3, name: 'POIs', type: 'objectgroup', objects: objects, draworder: 'topdown', opacity: 1, visible: true, x: 0, y: 0 }
      ],
      tilesets: [{
        firstgid: 1, name: 'realmgrid_tiles', tilewidth: TILE_PX, tileheight: TILE_PX,
        tilecount: 9, columns: 9, image: 'realmgrid_tiles.png', imagewidth: 9 * TILE_PX, imageheight: TILE_PX,
        margin: 0, spacing: 0
      }]
    };
    return JSON.stringify(tmj, null, 1);
  }

  function guidLike(seed, salt) {
    var r = Gen.mulberry32((seed ^ salt) >>> 0);
    var hx = '0123456789abcdef', out = '';
    for (var i = 0; i < 32; i++) {
      if (i === 8 || i === 12 || i === 16 || i === 20) out += '-';
      out += hx[Math.floor(r() * 16)];
    }
    return out;
  }

  var LDTK_ENTITY = {
    spawn: { id: 'Spawn', uid: 10, color: '#50DC78' }, boss: { id: 'Boss', uid: 11, color: '#E63C46' },
    exit: { id: 'Exit', uid: 12, color: '#E63C46' }, treasure: { id: 'Treasure', uid: 13, color: '#FAC83C' },
    trap: { id: 'Trap', uid: 14, color: '#C85ADC' }, torch: { id: 'Torch', uid: 15, color: '#FF9632' },
    enemy: { id: 'Enemy', uid: 16, color: '#F06464' }
  };

  function exportLDtk(map, name) {
    var w = map.width, h = map.height;
    var seed = map.seed;
    var csv = [];
    for (var i = 0; i < w * h; i++) csv.push(map.overworld ? map.tiles[i] : (map.tiles[i] === 0 ? 1 : 0));
    var ents = map.pois.map(function (p, k) {
      var e = LDTK_ENTITY[p.type];
      return {
        __identifier: e.id, __grid: [p.x, p.y], __pivot: [0, 0], __tags: ['POI'], __tile: null,
        __smartColor: e.color, iid: guidLike(seed, 1000 + k), width: TILE_PX, height: TILE_PX,
        defUid: e.uid, px: [p.x * TILE_PX, p.y * TILE_PX], fieldInstances: []
      };
    });
    var entityDefs = Object.keys(LDTK_ENTITY).map(function (k) {
      var e = LDTK_ENTITY[k];
      return {
        identifier: e.id, uid: e.uid, tags: ['POI'], exportToToc: false, allowOutOfBounds: false,
        doc: null, width: TILE_PX, height: TILE_PX, fillOpacity: 0.6, lineOpacity: 1, hollow: false,
        color: e.color, renderMode: 'Cross', showName: true, tilesetId: null, tileRenderMode: 'FitInside',
        tileRect: null, uiTileRect: null, nineSliceBorders: [], maxCount: 0, limitScope: 'PerLevel',
        limitBehavior: 'MoveLastOne', pivotX: 0, pivotY: 0, fieldDefs: []
      };
    });
    var values = map.overworld
      ? [['deep_water', '#14213d'], ['shallow_water', '#1d3557'], ['sand', '#c2b280'], ['grass', '#5b8c3e'], ['forest', '#2f5d34'], ['mountain', '#6b6b6b'], ['snow', '#e8eef2']]
      : [['floor', '#8d8578'], ['wall', '#2b2f3a']];
    var offset = map.overworld ? 2 : 0;
    var layerBase = {
      __opacity: 1, __pxTotalOffsetX: 0, __pxTotalOffsetY: 0, __tilesetDefUid: null, __tilesetRelPath: null,
      levelId: 0, pxOffsetX: 0, pxOffsetY: 0, visible: true, optionalRules: [], intGrid: [], autoLayerTiles: [], seed: seed,
      overrideTilesetUid: null, gridTiles: []
    };
    var intLayer = Object.assign({}, layerBase, {
      __identifier: 'Collisions', __type: 'IntGrid', __cWid: w, __cHei: h, __gridSize: TILE_PX,
      iid: guidLike(seed, 1), layerDefUid: 1, intGridCsv: csv, entityInstances: []
    });
    var entLayer = Object.assign({}, layerBase, {
      __identifier: 'Entities', __type: 'Entities', __cWid: w, __cHei: h, __gridSize: TILE_PX,
      iid: guidLike(seed, 2), layerDefUid: 2, intGridCsv: [], entityInstances: ents
    });
    var doc = {
      __header__: {
        fileType: 'LDtk Project JSON', app: 'RealmGrid 2D', doc: 'https://ldtk.io/json/', schema: 'https://ldtk.io/files/JSON_SCHEMA.json',
        appAuthor: 'RealmGrid 2D', appVersion: Gen.VERSION
      },
      iid: guidLike(seed, 3), jsonVersion: '1.5.3', appBuildId: 0, nextUid: 100,
      identifierStyle: 'Free', toc: [], worldLayout: 'Free', worldGridWidth: w * TILE_PX, worldGridHeight: h * TILE_PX,
      defaultLevelWidth: w * TILE_PX, defaultLevelHeight: h * TILE_PX, defaultPivotX: 0, defaultPivotY: 0,
      defaultGridSize: TILE_PX, defaultEntityWidth: TILE_PX, defaultEntityHeight: TILE_PX,
      bgColor: '#40465B', defaultLevelBgColor: '#696A79', minifyJson: false, externalLevels: false, exportTiled: false,
      simplifiedExport: false, imageExportMode: 'None', exportLevelBg: true, pngFilePattern: null,
      backupOnSave: false, backupLimit: 10, backupRelPath: null, levelNamePattern: 'Level_%idx',
      tutorialDesc: null, customCommands: [], flags: [],
      defs: {
        layers: [
          {
            __type: 'IntGrid', identifier: 'Collisions', type: 'IntGrid', uid: 1, doc: null, uiFilterTags: [], gridSize: TILE_PX,
            guideGridWid: 0, guideGridHei: 0, displayOpacity: 1, inactiveOpacity: 1, hideInList: false, hideFieldsWhenInactive: false,
            canSelectWhenInactive: true, renderInWorldView: true, pxOffsetX: 0, pxOffsetY: 0, parallaxFactorX: 0, parallaxFactorY: 0,
            parallaxScaling: true, requiredTags: [], excludedTags: [], autoTilesKilledByOtherLayerUid: null,
            uiFilterTags: [], useAsyncRender: false, intGridValues: values.map(function (v, k) {
              return { value: k + offset, identifier: v[0], color: v[1], tile: null, groupUid: 0 };
            }),
            intGridValuesGroups: [], autoRuleGroups: [], autoSourceLayerDefUid: null, tilesetDefUid: null, tilePivotX: 0, tilePivotY: 0,
            biomeFieldUid: null
          },
          {
            __type: 'Entities', identifier: 'Entities', type: 'Entities', uid: 2, doc: null, uiFilterTags: [], gridSize: TILE_PX,
            guideGridWid: 0, guideGridHei: 0, displayOpacity: 1, inactiveOpacity: 1, hideInList: false, hideFieldsWhenInactive: true,
            canSelectWhenInactive: true, renderInWorldView: true, pxOffsetX: 0, pxOffsetY: 0, parallaxFactorX: 0, parallaxFactorY: 0,
            parallaxScaling: true, requiredTags: [], excludedTags: [], autoTilesKilledByOtherLayerUid: null, useAsyncRender: false,
            intGridValues: [], intGridValuesGroups: [], autoRuleGroups: [], autoSourceLayerDefUid: null, tilesetDefUid: null,
            tilePivotX: 0, tilePivotY: 0, biomeFieldUid: null
          }
        ],
        entities: entityDefs, tilesets: [], enums: [], externalEnums: [], levelFields: []
      },
      worlds: [],
      levels: [{
        identifier: safeName(name || 'RealmGrid_Level'), iid: guidLike(seed, 4), uid: 0, worldX: 0, worldY: 0, worldDepth: 0,
        pxWid: w * TILE_PX, pxHei: h * TILE_PX, __bgColor: '#696A79', bgColor: null, useAutoIdentifier: false,
        bgRelPath: null, bgPos: null, bgPivotX: 0.5, bgPivotY: 0.5, __smartColor: '#ADADB5',
        __neighbours: [], externalRelPath: null, fieldInstances: [],
        layerInstances: [entLayer, intLayer]
      }]
    };
    return JSON.stringify(doc, null, 1);
  }

  // Unity / universal .realmgrid.json — flat arrays, JsonUtility compatible.
  function toPresetData(map, name, themeId) {
    var p = map.params;
    return {
      format: 'realmgrid',
      version: Gen.VERSION,
      name: String(name || 'RealmGrid Map'),
      algorithm: map.algorithm,
      theme: themeId || 'stone',
      seed: map.seed,
      width: map.width,
      height: map.height,
      tileSize: TILE_PX,
      minRoomSize: p.minRoomSize, maxRoomSize: p.maxRoomSize, corridorWidth: p.corridorWidth, roomDensity: p.roomDensity, loopChance: p.loopChance,
      fillPercent: p.fillPercent, smoothIterations: p.smoothIterations, birthLimit: p.birthLimit, deathLimit: p.deathLimit,
      walkerCount: p.walkerCount, floorTarget: p.floorTarget, branchChance: p.branchChance, turnChance: p.turnChance,
      gridCols: p.gridCols, gridRows: p.gridRows, sideRoomChance: p.sideRoomChance,
      noiseScale: p.noiseScale, islandFalloff: p.islandFalloff, waterLevel: p.waterLevel,
      treasureCount: p.treasureCount, trapCount: p.trapCount, torchCount: p.torchCount, enemyCount: p.enemyCount,
      floorCount: map.floorCount,
      walkableCount: map.walkableCount,
      pathLength: map.pathLength,
      reachable: map.reachable,
      tiles: Array.from(map.tiles),
      bitmasks: Array.from(map.bitmasks),
      rooms: map.rooms.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h, kind: r.kind }; }),
      pois: map.pois.map(function (q) { return { type: q.type, x: q.x, y: q.y }; }),
      path: map.path.map(function (q) { return { x: q.x, y: q.y }; })
    };
  }
  function exportRealmGridJSON(map, name, themeId) {
    return JSON.stringify(toPresetData(map, name, themeId), null, 2);
  }

  function packReadme(map, name) {
    return [
      'RealmGrid 2D v' + Gen.VERSION + ' — Export Pack',
      'Copyright (c) 2026 Zhang Jun Wen',
      '',
      'Map: ' + name,
      'Algorithm: ' + map.algorithm,
      'Seed: ' + map.seed,
      'Size: ' + map.width + ' x ' + map.height + ' tiles (' + TILE_PX + ' px per tile)',
      'Walkable tiles: ' + map.walkableCount,
      'Spawn to Exit path length: ' + map.pathLength + ' (BFS verified: ' + (map.reachable ? 'yes' : 'no') + ')',
      '',
      'Files:',
      '  *_map.png         Rendered map with POI markers',
      '  *_minimap.png     Compact minimap (4 px per tile)',
      '  *_collision.png   Collision mask (white = solid, black = walkable, 8 px per tile)',
      '  *.tmj             Tiled JSON map: Ground + Walls tile layers, POIs object layer',
      '  *.ldtk            LDtk project: IntGrid "Collisions" layer + "Entities" layer',
      '  *_grid.csv        Raw tile ids, one row per line',
      '  *.realmgrid.json  Unity / universal preset (parameters + tiles + bitmasks + rooms + POIs)',
      '',
      'Tile ids: 0 wall, 1 floor, 2 deep_water, 3 shallow_water, 4 sand, 5 grass, 6 forest, 7 mountain, 8 snow',
      'Bitmasks: 4-bit cardinal mask (N=1, E=2, S=4, W=8), bit set when the neighbour is open.',
      '',
      'All maps you generate are 100% yours, royalty-free, for commercial and non-commercial use.',
      ''
    ].join('\n');
  }

  async function buildPack(map, name, themeId) {
    var base = safeName(name);
    var entries = [];
    entries.push({ name: base + '_map.png', data: await blobBytes(await exportMapPNG(map, themeId)) });
    entries.push({ name: base + '_minimap.png', data: await blobBytes(await exportMinimapPNG(map, themeId)) });
    entries.push({ name: base + '_collision.png', data: await blobBytes(await exportCollisionPNG(map)) });
    entries.push({ name: base + '.tmj', data: exportTiled(map, name) });
    entries.push({ name: base + '.ldtk', data: exportLDtk(map, name) });
    entries.push({ name: base + '_grid.csv', data: exportCSV(map) });
    entries.push({ name: base + '.realmgrid.json', data: exportRealmGridJSON(map, name, themeId) });
    entries.push({ name: 'README.txt', data: packReadme(map, name) });
    return global.RealmGridZip.createZip(entries);
  }

  var api = {
    TILE_PX: TILE_PX, themeById: themeById, renderPixels: renderPixels, drawToCanvas: drawToCanvas, drawPOI: drawPOI,
    exportMapPNG: exportMapPNG, exportMinimapPNG: exportMinimapPNG, exportCollisionPNG: exportCollisionPNG,
    exportCSV: exportCSV, exportTiled: exportTiled, exportLDtk: exportLDtk, exportRealmGridJSON: exportRealmGridJSON,
    toPresetData: toPresetData, buildPack: buildPack, safeName: safeName, isSolidTile: isSolidTile, POI_COLORS: POI_COLORS
  };
  global.RealmGridExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
