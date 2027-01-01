'use strict';
// Préparation des scènes : cadre, lumières et import de cartes. Ajouté au prototype de RoomManager.
const { randomUUID } = require('node:crypto');
const { changeFrame, isStart, moveWithBackground } = require('../rules/scene');

const LIGHT_RADIUS = { min: 25, max: 5000, default: 400 };
const lightRadius = value => Math.max(LIGHT_RADIUS.min, Math.min(LIGHT_RADIUS.max, Math.round(Number(value) || LIGHT_RADIUS.default)));

/** Seules les cinq natures connues existent ; ce qu'elles arrêtent en découle. */
function buildWall(data) {
  const type = ['door', 'window', 'chasm', 'low'].includes(data.wallType) ? data.wallType : data.blocksLight === false ? 'chasm' : 'wall';
  const isDoor = type === 'door', isOpen = isDoor && Boolean(data.isOpen);
  return {
    id: `wall_${randomUUID()}`,
    x1: Math.round(Number(data.x1)), y1: Math.round(Number(data.y1)),
    x2: Math.round(Number(data.x2)), y2: Math.round(Number(data.y2)),
    wallType: type,
    isOpen,
    isLocked: isDoor && Boolean(data.isLocked),
    blocksMovement: isDoor ? !isOpen : data.blocksMovement !== false,
    blocksLight: isDoor ? !isOpen : type === 'wall'
  };
}
function buildLight(data) {
  return {
    id: `light_${randomUUID()}`,
    x: Math.round(Number(data.x)), y: Math.round(Number(data.y)),
    radius: lightRadius(data.radius),
    color: data.color || '#f59e0b', type: data.type || 'brazier', label: data.label || 'Brasero',
    enabled: data.enabled !== false
  };
}
const TRAPS = {
  pit: { name: 'Fosse Dissimulée', dc: 12, damage: 5, condition: 'prone' },
  snare: { name: 'Piège à Mâchoires', dc: 13, damage: 6, condition: 'restrained' },
  poison_dart: { name: 'Fléchettes Empoisonnées', dc: 14, damage: 4, condition: 'poisoned' },
  secret_passage: { name: 'Passage Secret', dc: 13, damage: 0, condition: null }
};
/** Piège ou passage secret, caché tant que rien ne le révèle. */
function buildTrap(data) {
  const subType = data.subType || 'pit', preset = TRAPS[subType] || TRAPS.pit, name = data.label || data.name || preset.name;
  return {
    id: `trap_${randomUUID()}`, name, label: name, subType, type: subType === 'secret_passage' ? 'secret_passage' : 'trap',
    x: Math.round(Number(data.x || 0)), y: Math.round(Number(data.y || 0)),
    r: Math.round(Number(data.r || 25)),  // rayon de déclenchement : une case
    dc: Number(data.dc) || preset.dc,     // seuil de Perception passive
    damage: typeof data.damage === 'number' ? data.damage : preset.damage,
    condition: data.condition !== undefined ? data.condition : preset.condition,
    revealed: Boolean(data.revealed), triggered: Boolean(data.triggered), disarmed: Boolean(data.disarmed)
  };
}
/** Position d'arrivée d'un pion : sur la grille si la scène aimante. */
const { landing } = require('./landing');

const methods = {
  /** Cadre d'une scène : { grid, background, start, showWalls, moveContent }. Tout est validé avant d'agir. */
  configureScene(roomId, sceneId, { grid, background, start, showWalls, moveContent } = {}) {
    const room = this.getRoom(roomId);
    const scene = room.scenes.find(s => s.id === sceneId);
    if (!scene) throw new Error('Scène introuvable.');
    const next = {};
    if (grid !== undefined) next.grid = changeFrame('grid', scene.grid, grid);
    if (background !== undefined) next.background = changeFrame('background', scene.background, background);
    if (start !== undefined) {
      if (start !== null && !isStart(start)) throw new Error('Vue de départ invalide.');
      next.start = start && { x: Math.round(start.x), y: Math.round(start.y), zoom: start.zoom };
    }
    if (showWalls !== undefined) next.showWalls = showWalls === true;
    const from = scene.background, to = next.background;
    if (to && moveContent === true && (from.x !== to.x || from.y !== to.y || from.scale !== to.scale)) {
      const portals = room.scenes.flatMap(s => s.teleporters || []).filter(p => p.targetSceneId === sceneId);
      moveWithBackground(scene, from, to, portals);
    }
    Object.assign(scene, next);
    this._touch(room);
    return scene;
  },

  updateLight(roomId, lightId, fields = {}) {
    const room = this.getRoom(roomId);
    const light = (room.map.lights || []).find(l => l.id === lightId);
    if (!light) throw new Error('Lumière introuvable.');
    if (fields.radius !== undefined) {
      if (typeof fields.radius !== 'number' || !(fields.radius >= LIGHT_RADIUS.min && fields.radius <= LIGHT_RADIUS.max)) throw new Error('Portée de lumière invalide.');
      light.radius = Math.round(fields.radius);
    }
    if (typeof fields.enabled === 'boolean') light.enabled = fields.enabled;
    this._touch(room);
    return light;
  },

  /** Nouvelle scène issue d'un fichier de carte déjà vérifié. */
  addImportedScene(roomId, { name, backgroundUrl, background, walls, lights, lightingMode, start }) {
    const scene = this.createScene(roomId, { name, backgroundUrl, lightingMode });
    Object.assign(scene, { walls: walls.map(buildWall), lights: lights.map(buildLight), background, start, showWalls: false });
    scene.grid = { ...scene.grid, snap: true };
    return scene;
  }
};
module.exports = { sceneMethods: methods, buildWall, buildLight, buildTrap, landing };
