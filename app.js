/*!
 * RealmGrid 2D v1.0.0 — UI controller (offline, zero dependencies).
 * Copyright (c) 2026 Zhang Jun Wen
 */
(function () {
  'use strict';
  var Gen = window.RealmGridGen, PR = window.RealmGridPresets, X = window.RealmGridExport;
  var $ = function (id) { return document.getElementById(id); };

  var PARAM_KEYS = ['width', 'height', 'minRoomSize', 'maxRoomSize', 'corridorWidth', 'roomDensity', 'loopChance',
    'fillPercent', 'smoothIterations', 'birthLimit', 'deathLimit', 'walkerCount', 'floorTarget', 'branchChance', 'turnChance',
    'gridCols', 'gridRows', 'sideRoomChance', 'noiseScale', 'islandFalloff', 'waterLevel',
    'treasureCount', 'trapCount', 'torchCount', 'enemyCount'];

  var state = {
    name: PR.PRESETS[0].name,
    presetIndex: 0,
    theme: PR.PRESETS[0].theme,
    params: Object.assign(Gen.defaultParams(), PR.PRESETS[0].params),
    map: null,
    view: { zoom: 1, x: 0, y: 0 },
    overlays: { grid: false, bitmask: false, path: true, pois: true }
  };

  var offscreen = document.createElement('canvas');
  var canvas = $('mapCanvas');
  var viewport = $('viewport');

  function setStatus(t, bad) { var s = $('status'); s.textContent = t; s.style.color = bad ? '#f87171' : '#7dd3a8'; }

  // ---------------------------------------------------------- UI building
  function buildPresets() {
    var list = $('presetList');
    list.innerHTML = '';
    var lastCat = '';
    PR.PRESETS.forEach(function (p, i) {
      if (p.category !== lastCat) {
        var g = document.createElement('div'); g.className = 'group-title'; g.textContent = p.category; list.appendChild(g);
        lastCat = p.category;
      }
      var b = document.createElement('button');
      b.className = 'preset'; b.dataset.index = i;
      b.innerHTML = '';
      b.appendChild(document.createTextNode(p.name));
      var c = document.createElement('span'); c.className = 'cat'; c.textContent = p.category; b.appendChild(c);
      b.addEventListener('click', function () { loadPreset(i); });
      list.appendChild(b);
    });
  }
  function buildAlgorithms() {
    var sel = $('algorithmSelect');
    Gen.ALGORITHMS.forEach(function (a) { var o = document.createElement('option'); o.value = a.id; o.textContent = a.name; sel.appendChild(o); });
    sel.addEventListener('change', function () {
      state.params.algorithm = sel.value;
      state.presetIndex = -1; state.name = 'Custom ' + sel.options[sel.selectedIndex].textContent.replace(/[^A-Za-z0-9]+/g, ' ').trim();
      syncUI(); regenerate(true);
    });
  }
  function buildThemes() {
    var list = $('themeList');
    PR.THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.className = 'theme'; b.dataset.theme = t.id;
      var sw = document.createElement('span'); sw.className = 'sw';
      sw.style.background = 'linear-gradient(135deg, ' + t.tiles[0] + ' 50%, ' + t.tiles[1] + ' 50%)';
      b.appendChild(sw); b.appendChild(document.createTextNode(t.name));
      b.addEventListener('click', function () { state.theme = t.id; syncUI(); redraw(); renderBatch(); });
      list.appendChild(b);
    });
  }
  function buildLegend() {
    var items = [['spawn', 'Spawn'], ['boss', 'Boss / Exit'], ['treasure', 'Treasure'], ['trap', 'Trap'], ['torch', 'Torch'], ['enemy', 'Enemy']];
    $('legend').innerHTML = items.map(function (it) {
      var c = X.POI_COLORS[it[0]];
      return '<div><i style="background:rgb(' + c.join(',') + ')"></i>' + it[1] + '</div>';
    }).join('') + '<div><i style="background:#ff5aa0"></i>Critical path</div><div><i style="background:linear-gradient(90deg,#285ae6,#fadc3c)"></i>BFS distance</div>';
  }

  function syncUI() {
    $('seedInput').value = state.params.seed;
    $('algorithmSelect').value = state.params.algorithm;
    PARAM_KEYS.forEach(function (k) {
      var el = $('p_' + k);
      if (!el) return;
      el.value = state.params[k];
      var out = el.parentElement.querySelector('output');
      if (out) out.textContent = state.params[k];
    });
    document.querySelectorAll('.params').forEach(function (d) { d.style.display = d.dataset.algo === state.params.algorithm ? '' : 'none'; });
    document.querySelectorAll('.preset').forEach(function (b) { b.classList.toggle('active', Number(b.dataset.index) === state.presetIndex); });
    document.querySelectorAll('.theme').forEach(function (b) { b.classList.toggle('active', b.dataset.theme === state.theme); });
  }

  function loadPreset(i) {
    var p = PR.PRESETS[i];
    state.presetIndex = i;
    state.name = p.name;
    state.theme = p.theme;
    state.params = Object.assign(Gen.defaultParams(p.params.algorithm), p.params);
    syncUI(); regenerate(true);
  }

  // ---------------------------------------------------------- generation
  function regenerate(fit) {
    var t0 = performance.now();
    state.map = Gen.generate(state.params);
    state.params = Object.assign({}, state.map.params);
    drawOffscreen();
    if (fit) fitView(); else applyView();
    updateStats(performance.now() - t0);
    renderBatch();
    syncUI();
    setStatus('Generated "' + state.name + '" · seed ' + state.map.seed);
  }

  function drawOffscreen() {
    X.drawToCanvas(offscreen, state.map, state.theme, {
      tileSize: X.TILE_PX, grid: state.overlays.grid, bitmask: state.overlays.bitmask,
      heatmap: state.overlays.path, path: state.overlays.path, pois: state.overlays.pois
    });
  }

  function redraw() { drawOffscreen(); applyView(); }

  function applyView() {
    var z = state.view.zoom;
    canvas.width = offscreen.width; canvas.height = offscreen.height;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, 0, 0);
    canvas.style.width = offscreen.width + 'px';
    canvas.style.height = offscreen.height + 'px';
    canvas.style.transform = 'translate(' + state.view.x + 'px,' + state.view.y + 'px) scale(' + z + ')';
    $('zoomLabel').textContent = Math.round(z * 100) + '%';
  }

  function fitView() {
    var vw = viewport.clientWidth, vh = viewport.clientHeight;
    var z = Math.min((vw - 40) / offscreen.width, (vh - 40) / offscreen.height);
    z = Math.max(0.1, Math.min(4, z));
    state.view.zoom = z;
    state.view.x = (vw - offscreen.width * z) / 2;
    state.view.y = (vh - offscreen.height * z) / 2;
    applyView();
  }

  function zoomAt(factor, cx, cy) {
    var v = state.view;
    var nz = Math.max(0.1, Math.min(8, v.zoom * factor));
    var wx = (cx - v.x) / v.zoom, wy = (cy - v.y) / v.zoom;
    v.zoom = nz;
    v.x = cx - wx * nz; v.y = cy - wy * nz;
    applyView();
  }

  function updateStats(ms) {
    var m = state.map;
    var algo = Gen.ALGORITHMS.filter(function (a) { return a.id === m.algorithm; })[0].name;
    var poiCounts = {};
    m.pois.forEach(function (p) { poiCounts[p.type] = (poiCounts[p.type] || 0) + 1; });
    var html = '';
    function st(label, val, cls) { html += '<span class="stat ' + (cls || '') + '">' + label + ' <b>' + val + '</b></span>'; }
    st('Algorithm', algo);
    st('Size', m.width + '×' + m.height);
    st('Seed', m.seed);
    st(m.overworld ? 'Walkable land' : 'Floor tiles', m.walkableCount);
    st('Rooms', m.rooms.length);
    st('Regions', m.components);
    st('Path length', m.pathLength);
    st('Spawn → Exit', m.reachable ? 'BFS verified ✓' : 'unreachable', m.reachable ? 'ok' : 'bad');
    st('POIs', m.pois.length + ' (' + Object.keys(poiCounts).map(function (k) { return k + ' ' + poiCounts[k]; }).join(', ') + ')');
    st('Time', ms.toFixed(1) + ' ms');
    $('stats').innerHTML = html;
  }

  function renderBatch() {
    var strip = $('batchStrip');
    strip.innerHTML = '';
    for (var k = 1; k <= 5; k++) {
      var seed = (state.params.seed + k * 7919) >>> 0;
      var m = Gen.generate(Object.assign({}, state.params, { seed: seed }));
      var item = document.createElement('div');
      item.className = 'batch-item'; item.dataset.seed = seed;
      var c = document.createElement('canvas');
      X.drawToCanvas(c, m, state.theme, { tileSize: 6, pois: true });
      var lab = document.createElement('span');
      lab.textContent = 'Seed ' + seed + (m.reachable ? ' ✓' : '');
      item.appendChild(c); item.appendChild(lab);
      item.addEventListener('click', function () { state.params.seed = Number(this.dataset.seed); regenerate(false); });
      strip.appendChild(item);
    }
  }

  // ---------------------------------------------------------- downloads
  function download(data, filename, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
  }

  async function doExport(kind) {
    var m = state.map, base = X.safeName(state.name);
    try {
      if (kind === 'png') download(await X.exportMapPNG(m, state.theme), base + '_map.png');
      else if (kind === 'minimap') download(await X.exportMinimapPNG(m, state.theme), base + '_minimap.png');
      else if (kind === 'collision') download(await X.exportCollisionPNG(m), base + '_collision.png');
      else if (kind === 'tmj') download(X.exportTiled(m, state.name), base + '.tmj', 'application/json');
      else if (kind === 'ldtk') download(X.exportLDtk(m, state.name), base + '.ldtk', 'application/json');
      else if (kind === 'csv') download(X.exportCSV(m), base + '_grid.csv', 'text/csv');
      else if (kind === 'json') download(X.exportRealmGridJSON(m, state.name, state.theme), base + '.realmgrid.json', 'application/json');
      else if (kind === 'zip') download(new Blob([await X.buildPack(m, state.name, state.theme)], { type: 'application/zip' }), base + '_ExportPack.zip');
      setStatus('Exported ' + kind.toUpperCase() + ' · ' + base);
    } catch (e) {
      setStatus('Export failed: ' + e.message, true);
    }
  }

  function importJSON(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || typeof d !== 'object') throw new Error('not an object');
        state.params = Object.assign(Gen.defaultParams(d.algorithm), d);
        state.name = d.name || 'Imported Map';
        if (d.theme && PR.THEMES.some(function (t) { return t.id === d.theme; })) state.theme = d.theme;
        state.presetIndex = -1;
        syncUI(); regenerate(true);
        setStatus('Imported "' + state.name + '"');
      } catch (e) { setStatus('Import failed: ' + e.message, true); }
    };
    fr.readAsText(file);
  }

  // ---------------------------------------------------------- events
  function bind() {
    $('btnGenerate').addEventListener('click', function () { regenerate(false); });
    $('btnRandomSeed').addEventListener('click', function () {
      var a = new Uint32Array(1);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else a[0] = Math.floor(Math.random() * 4294967296);
      state.params.seed = a[0] & 0x7fffffff; regenerate(false);
    });
    $('seedInput').addEventListener('change', function () {
      var v = Math.round(Number(this.value));
      state.params.seed = isFinite(v) ? (v >>> 0) : 1337;
      regenerate(false);
    });
    PARAM_KEYS.forEach(function (k) {
      var el = $('p_' + k);
      if (!el) return;
      el.addEventListener('input', function () {
        state.params[k] = Number(el.value);
        state.presetIndex = -1;
        regenerate(k === 'width' || k === 'height');
      });
    });
    [['tgGrid', 'grid'], ['tgBitmask', 'bitmask'], ['tgPath', 'path'], ['tgPOI', 'pois']].forEach(function (pair) {
      $(pair[0]).addEventListener('change', function () { state.overlays[pair[1]] = this.checked; redraw(); });
    });
    $('btnZoomIn').addEventListener('click', function () { zoomAt(1.25, viewport.clientWidth / 2, viewport.clientHeight / 2); });
    $('btnZoomOut').addEventListener('click', function () { zoomAt(0.8, viewport.clientWidth / 2, viewport.clientHeight / 2); });
    $('btnFit').addEventListener('click', fitView);
    $('btnBatch').addEventListener('click', function () { state.params.seed = (state.params.seed + 1) >>> 0; regenerate(false); });
    document.querySelectorAll('[data-export]').forEach(function (b) { b.addEventListener('click', function () { doExport(b.dataset.export); }); });
    $('btnImport').addEventListener('click', function () { $('fileImport').click(); });
    $('fileImport').addEventListener('change', function () { if (this.files[0]) importJSON(this.files[0]); this.value = ''; });

    var drag = null;
    canvas.addEventListener('mousedown', function (e) { drag = { x: e.clientX, y: e.clientY, vx: state.view.x, vy: state.view.y }; canvas.classList.add('dragging'); e.preventDefault(); });
    window.addEventListener('mousemove', function (e) {
      if (!drag) return;
      state.view.x = drag.vx + e.clientX - drag.x; state.view.y = drag.vy + e.clientY - drag.y; applyView();
    });
    window.addEventListener('mouseup', function () { drag = null; canvas.classList.remove('dragging'); });
    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = viewport.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    window.addEventListener('resize', function () { fitView(); });
  }

  buildPresets(); buildAlgorithms(); buildThemes(); buildLegend();
  bind();
  syncUI();
  regenerate(true);

  // Public API for automated tests
  window.RealmGridApp = {
    state: state,
    loadPreset: loadPreset,
    regenerate: regenerate,
    setTheme: function (t) { state.theme = t; syncUI(); redraw(); renderBatch(); },
    setOverlay: function (k, v) { state.overlays[k] = v; redraw(); },
    exportPNG: function (k) { return k === 'minimap' ? X.exportMinimapPNG(state.map, state.theme) : k === 'collision' ? X.exportCollisionPNG(state.map) : X.exportMapPNG(state.map, state.theme); },
    buildPack: function () { return X.buildPack(state.map, state.name, state.theme); },
    doExport: doExport
  };
})();
