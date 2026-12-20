/*!
 * RealmGrid 2D v1.0.0 — 16 original built-in presets & 6 visual render themes.
 * Copyright (c) 2026 Zhang Jun Wen
 */
(function (global) {
  'use strict';

  function P(name, category, theme, params) {
    return { name: name, category: category, theme: theme, params: params };
  }

  var PRESETS = [
    P('Classic Roguelike Crypt', 'BSP Rooms & Corridors', 'stone',
      { algorithm: 'bsp', width: 64, height: 48, seed: 1337, minRoomSize: 4, maxRoomSize: 9, corridorWidth: 1, roomDensity: 70, loopChance: 15, treasureCount: 3, trapCount: 4, torchCount: 6, enemyCount: 6 }),
    P('Tight Catacombs', 'BSP Rooms & Corridors', 'stone',
      { algorithm: 'bsp', width: 56, height: 40, seed: 2024, minRoomSize: 3, maxRoomSize: 5, corridorWidth: 1, roomDensity: 95, loopChance: 5, treasureCount: 2, trapCount: 6, torchCount: 5, enemyCount: 8 }),
    P('Grand Vault Halls', 'BSP Rooms & Corridors', 'mossy',
      { algorithm: 'bsp', width: 80, height: 56, seed: 777, minRoomSize: 7, maxRoomSize: 14, corridorWidth: 2, roomDensity: 55, loopChance: 30, treasureCount: 5, trapCount: 3, torchCount: 10, enemyCount: 8 }),
    P('Organic Slime Cavern', 'Cellular Automata Caves', 'mossy',
      { algorithm: 'cellular', width: 64, height: 48, seed: 4242, fillPercent: 46, smoothIterations: 5, birthLimit: 5, deathLimit: 4, treasureCount: 3, trapCount: 3, torchCount: 6, enemyCount: 7 }),
    P('Lava Fissure Caves', 'Cellular Automata Caves', 'magma',
      { algorithm: 'cellular', width: 72, height: 48, seed: 6663, fillPercent: 46, smoothIterations: 4, birthLimit: 5, deathLimit: 3, treasureCount: 3, trapCount: 6, torchCount: 8, enemyCount: 9 }),
    P('Crystal Grotto', 'Cellular Automata Caves', 'ice',
      { algorithm: 'cellular', width: 60, height: 44, seed: 9090, fillPercent: 43, smoothIterations: 7, birthLimit: 6, deathLimit: 4, treasureCount: 4, trapCount: 2, torchCount: 7, enemyCount: 5 }),
    P('Abandoned Mine Tunnels', "Drunkard's Walk / Winding Tunnels", 'stone',
      { algorithm: 'drunkard', width: 64, height: 48, seed: 5150, walkerCount: 3, floorTarget: 32, branchChance: 4, turnChance: 25, treasureCount: 3, trapCount: 3, torchCount: 8, enemyCount: 6 }),
    P('Ant Colony Maze', "Drunkard's Walk / Winding Tunnels", 'mossy',
      { algorithm: 'drunkard', width: 60, height: 44, seed: 31337, walkerCount: 6, floorTarget: 45, branchChance: 14, turnChance: 55, treasureCount: 4, trapCount: 4, torchCount: 5, enemyCount: 10 }),
    P('Tower Floor Critical Path', 'Critical-Path Room Grid', 'stone',
      { algorithm: 'critical', width: 64, height: 48, seed: 8080, gridCols: 5, gridRows: 4, sideRoomChance: 45, treasureCount: 3, trapCount: 3, torchCount: 6, enemyCount: 6 }),
    P('Side-Scroll Chamber Grid', 'Critical-Path Room Grid', 'cyber',
      { algorithm: 'critical', width: 96, height: 32, seed: 1212, gridCols: 8, gridRows: 3, sideRoomChance: 35, treasureCount: 3, trapCount: 5, torchCount: 8, enemyCount: 8 }),
    P('Archipelago Overworld', 'Overworld Biome Island', 'parchment',
      { algorithm: 'overworld', width: 80, height: 56, seed: 2468, noiseScale: 9, islandFalloff: 25, waterLevel: 48, treasureCount: 4, trapCount: 0, torchCount: 3, enemyCount: 6 }),
    P('Frozen Continent', 'Overworld Biome Island', 'ice',
      { algorithm: 'overworld', width: 80, height: 56, seed: 1717, noiseScale: 18, islandFalloff: 60, waterLevel: 32, treasureCount: 3, trapCount: 0, torchCount: 3, enemyCount: 5 }),
    P('Desert Oasis Map', 'Overworld Biome Island', 'parchment',
      { algorithm: 'overworld', width: 72, height: 52, seed: 5555, noiseScale: 16, islandFalloff: 45, waterLevel: 30, treasureCount: 3, trapCount: 2, torchCount: 2, enemyCount: 5 }),
    P('Cyber Sector Grid', 'BSP Rooms & Corridors', 'cyber',
      { algorithm: 'bsp', width: 72, height: 48, seed: 3003, minRoomSize: 5, maxRoomSize: 8, corridorWidth: 2, roomDensity: 85, loopChance: 40, treasureCount: 3, trapCount: 5, torchCount: 8, enemyCount: 8 }),
    P('Boss Arena Sanctum', 'Critical-Path Room Grid', 'magma',
      { algorithm: 'critical', width: 56, height: 40, seed: 9999, gridCols: 4, gridRows: 3, sideRoomChance: 60, treasureCount: 2, trapCount: 4, torchCount: 6, enemyCount: 5 }),
    P('Compact Jam Micro-Dungeon', 'BSP Rooms & Corridors', 'stone',
      { algorithm: 'bsp', width: 28, height: 20, seed: 101, minRoomSize: 3, maxRoomSize: 5, corridorWidth: 1, roomDensity: 80, loopChance: 10, treasureCount: 1, trapCount: 1, torchCount: 3, enemyCount: 3 })
  ];

  // Theme palettes. tiles: colour per tile id 0..8. edge: wall face highlight.
  var THEMES = [
    { id: 'stone', name: 'Stone Crypt', bg: '#0d0f14', tiles: ['#2b2f3a', '#8d8578', '#14213d', '#1d3557', '#c2b280', '#5b8c3e', '#2f5d34', '#6b6b6b', '#e8eef2'], edge: '#4a5060', grid: 'rgba(255,255,255,0.10)' },
    { id: 'magma', name: 'Magma Cavern', bg: '#140806', tiles: ['#3a1712', '#7a4a33', '#5a0d05', '#8c1d0a', '#b5651d', '#7a4a33', '#5e3a26', '#4a2a22', '#d98c5f'], edge: '#ff6a2a', grid: 'rgba(255,160,90,0.12)' },
    { id: 'mossy', name: 'Mossy Ruins', bg: '#0b120c', tiles: ['#26352a', '#7d8a62', '#173a3a', '#22514c', '#a39a6a', '#5f8f45', '#356b34', '#5d6658', '#dfe9d8'], edge: '#5f8a4a', grid: 'rgba(180,255,180,0.10)' },
    { id: 'ice', name: 'Ice Dungeon', bg: '#07101a', tiles: ['#1d3550', '#a9cbe0', '#0b2a4a', '#17456e', '#cfe3ee', '#9fc3d6', '#6f9fbf', '#7f9bb5', '#f2f8fc'], edge: '#6fb6e0', grid: 'rgba(160,220,255,0.12)' },
    { id: 'cyber', name: 'Cyber Grid', bg: '#05060d', tiles: ['#10142a', '#232a4d', '#061a2e', '#0a2a45', '#2b3a66', '#1f2f5a', '#1a2850', '#2a2f55', '#3a4478'], edge: '#22e0ff', grid: 'rgba(34,224,255,0.16)' },
    { id: 'parchment', name: 'Parchment Minimap', bg: '#e9dcb5', tiles: ['#6b5436', '#efe2bd', '#6f9fbf', '#93bdd3', '#e6cf8f', '#c8cf8a', '#9fb26a', '#a8926b', '#fbf6e6'], edge: '#4a3820', grid: 'rgba(80,60,30,0.18)' }
  ];

  var api = { PRESETS: PRESETS, THEMES: THEMES };
  global.RealmGridPresets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
