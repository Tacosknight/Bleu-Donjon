'use strict';
// Partie d'exemple : le donjon dessiné sur l'accueil, prêt à jouer, pour découvrir la table sans rien préparer.
const path = require('node:path');
const srd = require('../rules/srd');
const { memberIdOf } = require('../rules/members');
const { GENERIC } = require('../../public/js/shared/sheet-rules');
const WALLS = require('../data/example/walls.json');
const TEXTS = require('../data/example/texts');

const IMAGE = path.join(__dirname, '../data/example/map.webp');
const cell = (column, row) => ({ x: column * 50 + 25, y: row * 50 + 25 });
// Les couloirs qui sortent de la carte sont fermés : personne ne quitte le plan par mégarde.
const EDGES = [[2, 900, 2, 950], [1450, 2, 1500, 2], [1998, 300, 1998, 350]];
const DOORS = {
  hall: [700, 850, 700, 900], north: [350, 700, 400, 700], columns: [600, 250, 600, 300], stairs: [900, 600, 950, 600],
  guard: [1250, 200, 1250, 250], cellar: [1550, 750, 1600, 750], store: [750, 1200, 800, 1200], lair: [1200, 1300, 1200, 1350], back: [1550, 1150, 1600, 1150]
};
const CREATURES = [['skeleton', cell(21, 13)], ['skeleton', cell(21, 18)], ['goblin-warrior', cell(28, 5)], ['goblin-warrior', cell(30, 7)], ['goblin-minion', cell(31, 4)], ['giant-spider', cell(31, 26)]];

/** Remplit une campagne qui vient d'être créée. `language` : celle de son MJ. */
async function fillExample({ roomManager, assetService, library }, room, identityId, language) {
  const text = TEXTS[srd.languageOf(language)], { id } = room, scene = room.map, gm = { role: 'mj', identityId };
  const image = await assetService.addFile(room, IMAGE, { name: text.scene, by: memberIdOf(id, identityId) });
  if (!image) throw new Error('La carte d’exemple est introuvable.');
  Object.assign(scene, { name: text.scene, backgroundUrl: assetService.urlOf(id, image.id), showWalls: false, start: { x: 325, y: 900, zoom: 0.9 } });
  scene.grid = { ...scene.grid, snap: true };
  const wall = ([x1, y1, x2, y2], more) => roomManager.addWall(id, { x1, y1, x2, y2, ...more });
  for (const line of [...WALLS, ...EDGES]) wall(line);
  const doors = Object.fromEntries(Object.entries(DOORS).map(([name, line]) => [name, wall(line, { wallType: 'door', isLocked: name === 'lair' })]));
  doors.lair.lockLevel = 'simple';
  roomManager.addZone(id, { subType: 'water', x: 790, y: 700, w: 270, h: 175 });
  roomManager.addTrap(id, { subType: 'pit', ...cell(25, 15) });
  roomManager.addProp(id, { ...cell(8, 7), icon: '[S]', size: 60, ...text.statue });
  roomManager.addProp(id, { ...cell(13, 27), icon: '[■]', ...text.chest, lock: { level: 'easy', locked: true, reveal: true } });

  const guide = roomManager.saveNpc(id, { templateId: GENERIC, fields: { name: text.guide, icon: 'person', color: '#2c6e49', size: 40 } });
  Object.assign(guide, { hp: 12, maxHp: 12 });
  const [ally] = roomManager.placeNpc(id, guide.id, cell(7, 17));
  for (const [creature, place] of CREATURES) {
    const { npc } = roomManager.recruitNpc(id, srd.creatureNpc(await srd.find('creatures', creature, language), srd.languageOf(language)));
    roomManager.placeNpc(id, npc.id, place);
  }
  const page = (fields, everyone) => roomManager.savePage(id, gm, { fields: { ...fields, rights: { default: everyone ? 'read' : 'none', members: {} } } }, { author: text.author });
  page(text.scenario);
  page(text.rumour, true);
  room.example = { tokenId: ally.id, x: ally.x, y: ally.y };
  // Les tables aléatoires suivent le MJ, pas la campagne : une seconde partie d'exemple ne les double pas.
  const known = new Set(library.tables(identityId).map(table => table.name));
  for (const { name, source } of text.tables) if (!known.has(name)) await library.create(identityId, room, { type: 'table', name, folder: text.folder, tags: [], data: { source } });
}

/** Crée la partie d'exemple de cette personne, sous un nom libre. */
async function createExample(services, identityId, language) {
  const { roomManager, roomService, assetService } = services, { name } = TEXTS[srd.languageOf(language)];
  for (let number = 1; ; number++) {
    const roomId = number === 1 ? name : `${name} ${number}`;
    if (roomManager.rooms.has(roomId) || await roomManager.repository.exists(roomId)) continue;
    const room = await roomService.create(roomId, identityId, { save: false });
    try {
      await fillExample(services, room, identityId, language);
      await roomManager.persist(roomId);
      return roomId;
    } catch (error) {
      roomManager.rooms.delete(roomId);
      await assetService.removeFiles(Object.keys(room.assets || {}));
      throw error;
    }
  }
}
module.exports = { createExample };
