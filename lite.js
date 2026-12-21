/*!
 * RealmGrid 2D Lite (Free Browser Edition) — Lite gating layer on top of the RealmGrid 2D app.
 * Free: 4 presets (capped at 48x48), live pan/zoom/seed preview, single Map PNG export.
 * Pro: the other 12 presets, 64x64-256x256 maps, all other export formats, import, Unity package.
 * Copyright (c) 2026 Zhang Jun Wen
 */
(function () {
  'use strict';
  var App = window.RealmGridApp;
  var $ = function (id) { return document.getElementById(id); };
  var FREE = ['Classic Roguelike Crypt', 'Organic Slime Cavern', 'Abandoned Mine Tunnels', 'Archipelago Overworld'];
  var MAX = 48;
  var PRO_URL = 'https://wuyoung.gumroad.com/l/fcoucl';

  function isFree(i) {
    var p = window.RealmGridPresets.PRESETS[i];
    return !!p && FREE.indexOf(p.name) >= 0;
  }

  // Clamp the initial map (default preset is 64x48) to the Lite limit.
  function clampState() {
    var st = App.state, changed = false;
    if (st.params.width > MAX) { st.params.width = MAX; changed = true; }
    if (st.params.height > MAX) { st.params.height = MAX; changed = true; }
    if (changed) App.regenerate(true);
    return changed;
  }

  // ------------------------------------------------------------ modal
  var modal = $('proModal');
  function openModal(reason) {
    $('proModalReason').textContent = reason || 'This feature is part of RealmGrid 2D Pro.';
    modal.hidden = false;
    $('modalCta').focus();
  }
  function closeModal() { modal.hidden = true; }
  $('proModalClose').addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  // ------------------------------------------------------------ presets
  function decoratePresets() {
    document.querySelectorAll('#presetList .preset').forEach(function (b) {
      var i = Number(b.dataset.index);
      if (isFree(i)) { b.classList.add('free-preset'); return; }
      b.classList.add('pro-preset');
      if (!b.querySelector('.pro-badge')) {
        var badge = document.createElement('span');
        badge.className = 'pro-badge'; badge.textContent = 'Pro';
        b.appendChild(badge);
      }
    });
  }
  // Capture phase: runs before the app's own click handler.
  $('presetList').addEventListener('click', function (e) {
    var b = e.target.closest('.preset');
    if (!b) return;
    var i = Number(b.dataset.index);
    if (!isFree(i)) {
      e.stopPropagation(); e.preventDefault();
      openModal('"' + window.RealmGridPresets.PRESETS[i].name + '" is a Pro preset. Lite includes 4 free presets.');
    }
  }, true);
  // After a free preset loads (64x48 / 80x56 originals), cap to 48x48.
  $('presetList').addEventListener('click', function (e) {
    var b = e.target.closest('.preset');
    if (b && isFree(Number(b.dataset.index))) setTimeout(clampState, 0);
  });

  // ------------------------------------------------------------ size cap
  ['p_width', 'p_height'].forEach(function (id) {
    var el = $(id);
    el.max = MAX;
    el.addEventListener('change', function (e) {
      if (Number(el.value) > MAX) {
        e.stopImmediatePropagation();
        el.value = MAX;
        App.state.params[id === 'p_width' ? 'width' : 'height'] = MAX;
        App.regenerate(true);
        openModal('Maps larger than 48×48 (64×64 – 256×256) are a Pro feature. Your map was kept at 48×48.');
      }
    }, true);
    el.addEventListener('input', function (e) {
      if (Number(el.value) > MAX) { e.stopImmediatePropagation(); }
    }, true);
  });
  $('sizeProBadge').style.cursor = 'pointer';
  $('sizeProBadge').addEventListener('click', function () { openModal('Maps from 64×64 up to 256×256 are a Pro feature.'); });

  // ------------------------------------------------------------ exports
  var PRO_EXPORTS = { minimap: 'Minimap PNG export', collision: 'Collision PNG export', tmj: 'Tiled .tmj export', ldtk: 'LDtk .ldtk export', csv: 'CSV grid export', json: 'Unity .realmgrid.json export', zip: 'The All-in-One Export Pack ZIP' };
  document.querySelectorAll('[data-export]').forEach(function (b) {
    var k = b.dataset.export;
    if (!PRO_EXPORTS[k]) return;
    b.classList.add('pro-btn');
    b.addEventListener('click', function (e) {
      e.stopImmediatePropagation(); e.preventDefault();
      openModal(PRO_EXPORTS[k] + ' is a Pro feature. Lite includes free Map PNG export.');
    }, true);
  });
  $('btnImport').addEventListener('click', function (e) {
    e.stopImmediatePropagation(); e.preventDefault();
    openModal('Importing .realmgrid.json presets is a Pro feature.');
  }, true);
  $('btnUnityPkg').addEventListener('click', function () { openModal('The Unity Editor package (Unity 2022.3 LTS+) is included with RealmGrid 2D Pro.'); });

  clampState();
  decoratePresets();

  window.RealmGridLite = { FREE: FREE, MAX: MAX, PRO_URL: PRO_URL, isFree: isFree, openModal: openModal, closeModal: closeModal };
})();
