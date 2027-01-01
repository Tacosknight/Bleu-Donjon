'use strict';
// Salles assemblées : nouvelle scène, ou ajout à la scène ouverte. Ajouté au prototype de RoomManager.
const { randomUUID } = require('node:crypto');
const Rooms = require('../../public/js/shared/rooms');
const { CELL } = require('../../public/js/shared/grid');
const { addImage } = require('../rules/sceneImages');
const Furniture = require('../../public/js/shared/room-furniture');
const { readDevice, readLook } = require('../rules/devices');
const { readLock } = require('../rules/locks');
const { settingsOf } = require('../rules/settings');
const Puzzles = require('../rules/puzzles');
const { buildWall, buildLight, buildTrap } = require('./sceneSetup');
const { CELL: PIXELS } = require('../services/roomPainter');

const MAX_WALLS = 5000, MAX_LIGHTS = 500, MAX_NOTES = 200, MAX_SIDE = 16000;
const line = ([x1, y1, x2, y2], { x, y }) => ({ x1: x + x1 * CELL, y1: y + y1 * CELL, x2: x + x2 * CELL, y2: y + y2 * CELL });

const ICONS = { chest: '[■]', lever: '[T]', trapdoor: '[#]', portal: '[O]' };
/** Objet d'un meuble qui s'actionne, relié à la porte ou à l'arrivée choisie sur le plateau. */
function propOf(device, map, doorIds, at, goods) {
  const { name, device: kind } = Furniture.KINDS[device.kind], place = ({ x, y }) => ({ x: Math.round(at.x + x * CELL), y: Math.round(at.y + y * CELL) });
  const to = device.to && map.devices.find(({ id }) => id === device.to), doorId = device.door && doorIds.get(device.door);
  const actions = [...(doorId ? [{ type: 'door', doorId, state: 'toggle' }] : []), ...(to ? [{ type: 'teleport', ...place(to) }] : [])];
  return {
    id: `prop_${randomUUID()}`, name, icon: ICONS[kind], imageUrl: null, ...place(device), size: Math.max(30, Math.min(90, Math.min(device.w, device.h) * CELL - 10)),
    description: '', secretNotes: '', revealedDoc: device.text?.trim() || '', isDocRevealed: false, linkedDoorId: null, lock: device.lock ? readLock({ level: device.lock }) : null, stateLabel: kind === 'chest' ? 'Fermé' : '',
    interactionRadius: 120, createdAt: Date.now(), look: readLook(device), device: readDevice({ kind, who: device.who, actions }),
    ...(device.loot && { loot: goods(device.loot) })
  };
}
/** Pièces et tirage d'une énigme de la carte. Rend null si elles ne permettent aucune solution : elles restent alors du décor. */
function puzzleOf({ kind, who, door, parts }, walls, doorIds, at) {
  const doorId = door && doorIds.get(door);
  const props = parts.map(({ look, ...piece }) => ({
    id: `prop_${randomUUID()}`, name: Furniture.KINDS[look.kind].name, icon: '[?]', imageUrl: null, x: Math.round(at.x + look.x * CELL), y: Math.round(at.y + look.y * CELL), size: Math.max(30, Math.min(90, Math.min(look.w, look.h) * CELL - 10)),
    description: '', secretNotes: '', revealedDoc: '', isDocRevealed: false, linkedDoorId: null, lock: null, stateLabel: '', interactionRadius: 120, createdAt: Date.now(), look: readLook(look), piece
  }));
  const puzzle = Puzzles.create({ kind, who, actions: doorId ? [{ type: 'door', doorId, state: 'open' }] : [] }, props, walls);
  if (!puzzle) return null;
  for (const prop of props) prop.piece.puzzle = puzzle.id;
  return { puzzle, props };
}
/** Murs, lumières, notes et mécanismes d'une carte assemblée, dont le coin est en `at`. */
function contentOf(map, notes, at, goods) {
  const doorIds = new Map(), doors = map.doors.map(({ line: door, locked, key }) => { const wall = buildWall({ ...line(door, at), wallType: 'door', isLocked: locked }); doorIds.set(key, wall.id); return wall; });
  const walls = [...map.walls.map(wall => buildWall({ ...line(wall, at), wallType: wall[4] })), ...doors];
  const puzzles = map.puzzles.map(puzzle => puzzleOf(puzzle, walls, doorIds, at)).filter(Boolean);
  return {
    props: [...map.devices.map(device => propOf(device, map, doorIds, at, goods)), ...puzzles.flatMap(({ props }) => props)],
    puzzles: puzzles.map(({ puzzle }) => puzzle), walls,
    lights: map.lights.map(({ x, y, reach }) => buildLight({ x: at.x + x * CELL, y: at.y + y * CELL, radius: reach * CELL })),
    traps: map.traps.map(({ kind, x, y }) => buildTrap({ subType: kind, x: at.x + x * CELL, y: at.y + y * CELL })),
    // La note se pose dans le coin de la salle, hors du passage.
    notes: map.rooms.flatMap(({ x, y, ox, oy }) => { const text = notes?.[`${x}:${y}`]; return typeof text === 'string' && text.trim() ? [{ id: `note_${randomUUID()}`, x: at.x + (ox + 12) * CELL, y: at.y + (oy + 9) * CELL, text: text.trim().slice(0, 2000) }] : []; })
  };
}
const methods = {
  /**
   * Pions des habitants, prêts à poser. `creatures` : Map des PNJ préparés, par identifiant du SRD.
   * Un groupe en embuscade n'est vu que du MJ ; sans vision des joueurs, tous le sont : rien d'autre ne les cacherait.
   */
  _dwellersOf(roomId, map, creatures, at, tokens = []) {
    const housed = map.rooms.filter(({ dwellers }) => dwellers), room = this.getRoom(roomId), open = settingsOf(room).vision;
    if (!housed.length) return () => [];
    this.checkNpcs(roomId, [...creatures.values()]);
    const taken = (x, y) => tokens.some(token => Math.max(Math.abs(at.x + x * CELL - token.x), Math.abs(at.y + y * CELL - token.y)) < ((Number(token.size) || 40) + CELL) / 2);
    const plans = housed.map(placed => {
      const group = placed.dwellers.creatures.flatMap(({ id, count }) => Array(count).fill(creatures.get(id)));
      const places = Rooms.settle(map, placed, group.map(({ size }) => Math.ceil(size / CELL)), { taken });
      if (!places) throw new Error(`« ${placed.name} » est trop petite pour ses habitants. Retirez-en.`);
      return { group, places, hidden: placed.dwellers.ambush || !open };
    });
    // Tout tient : les PNJ entrent au recueil, et les pions se posent.
    return () => plans.flatMap(({ group, places, hidden }) => {
      const squad = `squad_${randomUUID()}`;
      return group.map((ready, index) => {
        const { npc } = this.recruitNpc(roomId, ready), { x, y } = places[index];
        return { ...this.makeToken(this.npcToken(room, npc, { x: at.x + x * CELL, y: at.y + y * CELL })), npcId: npc.id, squad, ...(hidden && { visibleTo: [] }) };
      });
    });
  },
  addRoomsScene(roomId, { map, board, name, notes, night, imageUrl, creatures, goods }) {
    const { walls, lights, props, puzzles, traps, notes: texts } = contentOf(map, notes, { x: 0, y: 0 }, goods), settle = this._dwellersOf(roomId, map, creatures, { x: 0, y: 0 });
    if (walls.length > MAX_WALLS) throw new Error('Ce lieu a trop de murs. Simplifiez une de vos salles, ou retirez-en.');
    const { start } = map;
    const scene = this.addImportedScene(roomId, { name, backgroundUrl: imageUrl, background: { x: 0, y: 0, scale: CELL / PIXELS }, walls: [], lights: [], lightingMode: night ? 'night' : 'day', start: { x: start.x * CELL, y: start.y * CELL, zoom: 0.6 } });
    Object.assign(scene, { walls, lights, props, puzzles, traps, notes: texts, layout: board, tokens: [...scene.tokens || [], ...settle()] });
    return scene;
  },
  addRooms(roomId, { map, name, notes, imageUrl, at, sceneId, creatures, goods }) {
    const room = this.getRoom(roomId), scene = room.map;
    if (sceneId !== room.activeSceneId) throw new Error('La scène vient de changer : recommencez l’ajout.');
    const w = map.columns * CELL, h = map.rows * CELL;
    if (![at?.x, at?.y].every(n => Number.isInteger(n) && n >= 0 && n % CELL === 0) || at.x + w > MAX_SIDE || at.y + h > MAX_SIDE) throw new Error('Cet endroit est hors de la carte.');
    const { walls, lights, props, puzzles, traps, notes: texts } = contentOf(map, notes, at, goods);
    if (Rooms.crossed(map, scene.walls || [], at, CELL)) throw new Error('Un mur de la carte passe à cet endroit. Choisissez-en un autre.');
    if ((scene.walls || []).length + walls.length > MAX_WALLS || (scene.lights || []).length + lights.length > MAX_LIGHTS) throw new Error('Cette scène contient déjà trop de murs ou de lumières.');
    const settle = this._dwellersOf(roomId, map, creatures, at, scene.tokens);
    addImage(room, { imageUrl, name, x: at.x + w / 2, y: at.y + h / 2, w, h });
    (scene.walls ||= []).push(...walls);
    (scene.lights ||= []).push(...lights);
    (scene.props ||= []).push(...props);
    (scene.puzzles ||= []).push(...puzzles);
    (scene.traps ||= []).push(...traps);
    (scene.tokens ||= []).push(...settle());
    scene.notes = [...scene.notes || [], ...texts].slice(0, MAX_NOTES);
    this._touch(room);
    return scene;
  }
};
module.exports = { roomsMethods: methods, contentOf };
