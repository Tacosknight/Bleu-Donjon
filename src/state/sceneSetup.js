'use strict';
// Préparation des scènes : cadre, lumières et import de cartes. Ajouté au prototype de RoomManager.
const { randomUUID } = require('node:crypto');
const Grid = require('../../public/js/shared/grid');
const { changeFrame, isStart, moveWithBackground } = require('../rules/scene');

const LIGHT_RADIUS = { min: 25, max: 5000, default: 400 };
const lightRadius = value => Math.max(LIGHT_RADIUS.min, Math.min(LIGHT_RADIUS.max, Math.round(Number(value) || LIGHT_RADIUS.default)));

/** Seules les quatre natures connues existent ; ce qu'elles arrêtent en découle. */
function buildWall(data) {
  const type = ['door', 'window', 'chasm'].includes(data.wallType) ? data.wallType : data.blocksLight === false ? 'chasm' : 'wall';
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
/** Position d'arrivée d'un pion : sur la grille si la scène aimante. */
const landing = (scene, x, y, size) => scene.grid?.snap ? Grid.snapToken({ x, y }, size) : { x, y };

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
module.exports = { sceneMethods: methods, buildWall, buildLight, landing };
