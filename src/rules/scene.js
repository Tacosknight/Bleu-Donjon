'use strict';
// Cadre d'une scène : grille, placement de l'image, vue de départ.
const { MEASURES, DEFAULT_GRID } = require('../../public/js/shared/grid');
const { rescale } = require('../../public/js/shared/fog-mask');
const { normalizeFog } = require('./fog');
const { normalizeTriggers } = require('./triggers');
const { readImages } = require('./sceneImages');
const { readLasting } = require('./lastingSpells');
const { readBosses } = require('./bosses');
const { readCharges, readBlows } = require('./strikes');
const { normalizeTokens } = require('./forms');
const { isLevel, readLock } = require('./locks');
const { normalizeDevices } = require('./devices');
const { normalizeSpoils } = require('./spoils');
const { normalizeShops } = require('./shops');
const { normalizeFallen } = require('./fallen');
const { normalizePuzzles } = require('./puzzles');
const { readBoard } = require('../../public/js/shared/rooms');

const DEFAULT_BACKGROUND = Object.freeze({ x: 0, y: 0, scale: 1 }); // pixels du monde par pixel d'image
const within = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const CHECKS = {
  grid: {
    show: value => typeof value === 'boolean',
    snap: value => typeof value === 'boolean',
    unit: value => within(value, 0.01, 10000),
    label: value => typeof value === 'string' && value.length <= 8 && !/[<>]/.test(value),
    measure: value => MEASURES.includes(value)
  },
  background: { x: value => within(value, 0, 16000), y: value => within(value, 0, 16000), scale: value => within(value, 0.01, 50) }
};
const DEFAULTS = { grid: DEFAULT_GRID, background: DEFAULT_BACKGROUND };

/** Valeurs lues d'un fichier : ce qui est absent ou illisible reprend la valeur par défaut. */
function readFrame(kind, input) {
  return Object.fromEntries(Object.entries(CHECKS[kind]).map(([key, valid]) => [key, valid(input?.[key]) ? input[key] : DEFAULTS[kind][key]]));
}
/** Modification demandée par le MJ : une valeur invalide est refusée. */
function changeFrame(kind, current, input) {
  if (!input || typeof input !== 'object') throw new Error('Réglage de scène invalide.');
  const next = { ...current };
  for (const [key, valid] of Object.entries(CHECKS[kind])) {
    if (input[key] === undefined) continue;
    if (!valid(input[key])) throw new Error(`Réglage de scène invalide : ${key}.`);
    next[key] = input[key];
  }
  return next;
}
const isStart = start => within(start?.x, 0, 16000) && within(start?.y, 0, 16000) && within(start?.zoom, 0.05, 10);

// Ambiance lancée à l'arrivée dans la scène, et météo affichée tant qu'on y reste.
const LIGHTS = ['keep', 'day', 'night'], WEATHERS = ['none', 'rain', 'snow', 'mist'];
const isMusic = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value); // 'keep', 'silence' ou une liste de lecture
const MOOD = {
  ambience: { music: isMusic, light: value => LIGHTS.includes(value) },
  weather: { kind: value => WEATHERS.includes(value), strength: value => [1, 2, 3].includes(value) }
};
const MOOD_DEFAULTS = { ambience: { music: 'keep', light: 'keep' }, weather: { kind: 'none', strength: 2 } };
const readMood = (kind, input) => Object.fromEntries(Object.entries(MOOD[kind]).map(([key, valid]) => [key, valid(input?.[key]) ? input[key] : MOOD_DEFAULTS[kind][key]]));
function changeMood(scene, changes) {
  const next = {};
  for (const kind of Object.keys(MOOD)) {
    if (changes[kind] === undefined) continue;
    next[kind] = readMood(kind, scene[kind]);
    for (const [key, value] of Object.entries(changes[kind] || {})) {
      if (!Object.hasOwn(MOOD[kind], key) || !MOOD[kind][key](value)) throw new Error('Ambiance de scène invalide.');
      next[kind][key] = value;
    }
  }
  return Object.assign(scene, next);
}
/** Une scène dans la liste du MJ. */
const sceneSummary = scene => ({
  id: scene.id, name: scene.name, backgroundUrl: scene.backgroundUrl, lightingMode: scene.lightingMode, fogEnabled: scene.fogEnabled,
  tokenCount: (scene.tokens || []).length, wallCount: (scene.walls || []).length, teleporterCount: (scene.teleporters || []).length,
  ambience: readMood('ambience', scene.ambience), weather: readMood('weather', scene.weather), ...(scene.layout && { layout: scene.layout })
});

/** Garantit brouillard et cadre, quelle que soit la version qui a enregistré la scène. */
function normalizeScene(scene) {
  normalizeFog(scene);
  normalizeTriggers(scene);
  scene.grid = readFrame('grid', scene.grid);
  scene.background = readFrame('background', scene.background);
  scene.start = isStart(scene.start) ? { x: scene.start.x, y: scene.start.y, zoom: scene.start.zoom } : null;
  scene.showWalls = scene.showWalls !== false;
  scene.images = readImages(scene.images);
  scene.spells = readLasting(scene.spells);
  normalizeTokens(scene.tokens);
  scene.bosses = readBosses(scene.bosses);
  scene.charges = readCharges(scene.charges);
  scene.blows = readBlows(scene.blows);
  // Plan des salles assemblées, pour repartir du même.
  if (scene.layout !== undefined && !(scene.layout = readBoard(scene.layout))) delete scene.layout;
  for (const wall of scene.walls || []) if (wall.lockLevel !== undefined && !isLevel(wall.lockLevel)) delete wall.lockLevel;
  for (const prop of scene.props || []) if (prop.lock !== undefined) prop.lock = readLock(prop.lock);
  normalizeDevices(scene);
  normalizeSpoils(scene);
  normalizeShops(scene);
  normalizeFallen(scene);
  normalizePuzzles(scene);
  scene.ambience = readMood('ambience', scene.ambience);
  scene.weather = readMood('weather', scene.weather);
  // Champs d'avant la v1.6, enregistrés mais jamais utilisés.
  delete scene.gridSize;
  delete scene.snapToGrid;
  return scene;
}

/** Déplace tout le contenu d'une scène comme son image, d'un placement à un autre. */
function moveWithBackground(scene, from, to, portals = []) {
  const k = to.scale / from.scale;
  const x = value => Math.round((value - from.x) * k + to.x);
  const y = value => Math.round((value - from.y) * k + to.y);
  const move = item => { if (Number.isFinite(item?.x) && Number.isFinite(item?.y)) { item.x = x(item.x); item.y = y(item.y); } };
  for (const key of ['tokens', 'lights', 'traps', 'teleporters', 'props', 'notes', 'images', 'spells']) (scene[key] || []).forEach(move);
  // Une zone annoncée tient à la grille : elle ne suit pas l'image. Le MJ replace ses refuges.
  for (const boss of scene.bosses || []) Object.assign(boss, { pending: null, marks: [], refuges: [], ...(boss.posts && { posts: [], stop: null }), arena: [Math.max(0, Math.floor(x(boss.arena[0] * 50) / 50)), Math.max(0, Math.floor(y(boss.arena[1] * 50) / 50))] });
  scene.charges = [];
  for (const image of scene.images || []) for (const side of ['w', 'h']) image[side] = Math.max(10, Math.round(image[side] * k));
  for (const wall of scene.walls || []) Object.assign(wall, { x1: x(wall.x1), y1: y(wall.y1), x2: x(wall.x2), y2: y(wall.y2) });
  for (const zone of scene.zones || []) {
    move(zone);
    (zone.trigger?.actions || []).forEach(move);
    for (const side of ['w', 'h', 'r']) if (Number.isFinite(zone[side])) zone[side] = Math.round(zone[side] * k);
  }
  for (const drawing of scene.drawings || []) (drawing.points || []).forEach(move);
  move(scene.start);
  for (const portal of portals) if (Number.isFinite(portal.targetX) && Number.isFinite(portal.targetY)) {
    portal.targetX = x(portal.targetX);
    portal.targetY = y(portal.targetY);
  }
  scene.fog = { tiles: rescale(scene.fog.tiles, k, to.x - from.x * k, to.y - from.y * k) };
}

module.exports = { DEFAULT_BACKGROUND, DEFAULT_GRID, normalizeScene, readMood, changeMood, sceneSummary, changeFrame, isStart, moveWithBackground };
