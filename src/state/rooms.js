'use strict';
// Salles assemblées : nouvelle scène, ou ajout à la scène ouverte. Ajouté au prototype de RoomManager.
const { randomUUID } = require('node:crypto');
const Rooms = require('../../public/js/shared/rooms');
const { CELL } = require('../../public/js/shared/grid');
const { addImage } = require('../rules/sceneImages');
const { buildWall, buildLight } = require('./sceneSetup');
const { CELL: PIXELS } = require('../services/roomPainter');

const MAX_WALLS = 5000, MAX_LIGHTS = 500, MAX_NOTES = 200, MAX_SIDE = 16000;
const line = ([x1, y1, x2, y2], { x, y }) => ({ x1: x + x1 * CELL, y1: y + y1 * CELL, x2: x + x2 * CELL, y2: y + y2 * CELL });

/** Murs, lumières et notes d'une carte assemblée, dont le coin est en `at`. */
function contentOf(map, notes, at) {
  return {
    walls: [...map.walls.map(wall => buildWall({ ...line(wall, at), wallType: wall[4] })), ...map.doors.map(({ line: door, locked }) => buildWall({ ...line(door, at), wallType: 'door', isLocked: locked }))],
    lights: map.lights.map(({ x, y, reach }) => buildLight({ x: at.x + x * CELL, y: at.y + y * CELL, radius: reach * CELL })),
    // La note se pose dans le coin de la salle, hors du passage.
    notes: map.rooms.flatMap(({ x, y, ox, oy }) => { const text = notes?.[`${x}:${y}`]; return typeof text === 'string' && text.trim() ? [{ id: `note_${randomUUID()}`, x: at.x + (ox + 12) * CELL, y: at.y + (oy + 9) * CELL, text: text.trim().slice(0, 2000) }] : []; })
  };
}
const methods = {
  addRoomsScene(roomId, { map, board, name, notes, night, imageUrl }) {
    const { walls, lights, notes: texts } = contentOf(map, notes, { x: 0, y: 0 });
    if (walls.length > MAX_WALLS) throw new Error('Ce lieu a trop de murs. Simplifiez une de vos salles, ou retirez-en.');
    const { start } = map;
    const scene = this.addImportedScene(roomId, { name, backgroundUrl: imageUrl, background: { x: 0, y: 0, scale: CELL / PIXELS }, walls: [], lights: [], lightingMode: night ? 'night' : 'day', start: { x: start.x * CELL, y: start.y * CELL, zoom: 0.6 } });
    Object.assign(scene, { walls, lights, notes: texts, layout: board });
    return scene;
  },
  addRooms(roomId, { map, name, notes, imageUrl, at, sceneId }) {
    const room = this.getRoom(roomId), scene = room.map;
    if (sceneId !== room.activeSceneId) throw new Error('La scène vient de changer : recommencez l’ajout.');
    const w = map.columns * CELL, h = map.rows * CELL;
    if (![at?.x, at?.y].every(n => Number.isInteger(n) && n >= 0 && n % CELL === 0) || at.x + w > MAX_SIDE || at.y + h > MAX_SIDE) throw new Error('Cet endroit est hors de la carte.');
    const { walls, lights, notes: texts } = contentOf(map, notes, at);
    if (Rooms.crossed(map, scene.walls || [], at, CELL)) throw new Error('Un mur de la carte passe à cet endroit. Choisissez-en un autre.');
    if ((scene.walls || []).length + walls.length > MAX_WALLS || (scene.lights || []).length + lights.length > MAX_LIGHTS) throw new Error('Cette scène contient déjà trop de murs ou de lumières.');
    addImage(room, { imageUrl, name, x: at.x + w / 2, y: at.y + h / 2, w, h });
    (scene.walls ||= []).push(...walls);
    (scene.lights ||= []).push(...lights);
    scene.notes = [...scene.notes || [], ...texts].slice(0, MAX_NOTES);
    this._touch(room);
    return scene;
  }
};
module.exports = { roomsMethods: methods };
