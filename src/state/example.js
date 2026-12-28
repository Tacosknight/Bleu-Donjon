'use strict';
// Parties d'exemple, prêtes à jouer : chacune a ses textes et son contenu dans src/data/example, ses cartes à côté.
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const srd = require('../rules/srd');
const { memberIdOf } = require('../rules/members');
const { GENERIC } = require('../../public/js/shared/sheet-rules');

const FOLDER = path.join(__dirname, '../data/example');
const SCENARIOS = { dungeon: require('../data/example/dungeon'), inn: require('../data/example/inn'), lighthouse: require('../data/example/lighthouse') };
const cell = (column, row) => ({ x: column * 50 + 25, y: row * 50 + 25 });

/** Outils d'une partie d'exemple : ils agissent sur la dernière scène ajoutée, ou sur celle demandée à `show`. */
function builder({ roomManager, assetService }, room, identityId, language, text) {
  const { id } = room, gm = { role: 'mj', identityId };
  let empty = true;
  const table = {
    cell,
    show(scene) { room.activeSceneId = scene.id; room.map = scene; return scene; },
    async scene(file, name, start, more = {}) {
      const image = await assetService.addFile(room, path.join(FOLDER, `${file}.webp`), { name, by: memberIdOf(id, identityId) });
      if (!image) throw new Error('La carte d’exemple est introuvable.');
      const scene = table.show(empty ? room.map : roomManager.createScene(id, { name }));
      empty = false;
      Object.assign(scene, { name, backgroundUrl: assetService.urlOf(id, image.id), showWalls: false, start, ...more });
      scene.grid = { ...scene.grid, snap: true };
      for (const line of require(`../data/example/${file}.json`)) table.wall(line);
      return scene;
    },
    wall: ([x1, y1, x2, y2], more) => roomManager.addWall(id, { x1, y1, x2, y2, ...more }),
    /** `lock` : difficulté de la serrure, pour une porte verrouillée. */
    door(line, lock) { return Object.assign(table.wall(line, { wallType: 'door', isLocked: Boolean(lock) }), lock && { lockLevel: lock }); },
    zone: fields => Object.assign(roomManager.addZone(id, fields), { id: `zone_${randomUUID()}` }),
    trap: fields => roomManager.addTrap(id, fields),
    prop: fields => roomManager.addProp(id, fields),
    light: fields => roomManager.addLight(id, fields),
    person(name, color, column, row) {
      const npc = Object.assign(roomManager.saveNpc(id, { templateId: GENERIC, fields: { name, icon: 'person', color, size: 40 } }), { hp: 12, maxHp: 12 });
      return roomManager.placeNpc(id, npc.id, cell(column, row))[0];
    },
    async creature(creature, column, row, hidden) {
      const { npc } = roomManager.recruitNpc(id, srd.creatureNpc(await srd.find('creatures', creature, language), srd.languageOf(language)));
      return Object.assign(roomManager.placeNpc(id, npc.id, cell(column, row))[0], hidden && { visibleTo: [] });
    },
    /** Zone vue du MJ seul : le premier héros qui y entre lance le texte et fait paraître les créatures cachées. */
    ambush(area, message, tokens = []) {
      const zone = table.zone({ subType: 'trigger', ...area });
      return roomManager.updateZone(id, zone.id, { trigger: { who: 'heroes', once: true, actions: [{ type: 'message', text: message, to: 'all' }, ...tokens.map(token => ({ type: 'reveal', kind: 'token', id: token.id }))] } });
    },
    stairs(area, to) {
      const zone = table.zone({ subType: 'trigger', ...area });
      return roomManager.updateZone(id, zone.id, { trigger: { who: 'all', once: false, actions: [{ type: 'teleport', ...to }] } });
    },
    portal: (fields, scene, to) => roomManager.addTeleporter(id, { ...fields, targetSceneId: scene.id, targetX: to.x, targetY: to.y }),
    /** Tableau d'enquête : une carte par entrée de `places`, reliées à `center`. */
    board(places, words, center) {
      const cards = Object.fromEntries(Object.entries(places).map(([key, [x, y]]) => [key, roomManager.addClue(id, { ...words[key], type: key === center ? 'clue' : 'npc', author: text.author, authorRole: 'mj', x, y })]));
      for (const [key, label] of Object.entries(words.links)) roomManager.addInvestigationLink(id, { fromId: cards[center].id, toId: cards[key].id, label });
    },
    page: (fields, everyone) => roomManager.savePage(id, gm, { fields: { ...fields, rights: { default: everyone ? 'read' : 'none', members: {} } } }, { author: text.author })
  };
  return table;
}

/** Remplit une campagne qui vient d'être créée. `language` : celle de son MJ. */
async function fillExample(services, room, identityId, language, scenario) {
  const { library } = services, text = SCENARIOS[scenario].texts[srd.languageOf(language)];
  const { guide, scenario: page, points } = await SCENARIOS[scenario].fill(builder(services, room, identityId, language, text), text);
  room.example = { id: scenario, pageId: page.id, tokenId: guide.id, x: guide.x, y: guide.y, ...(points && { points }) };
  // Les tables aléatoires suivent le MJ, pas la campagne : une seconde partie d'exemple ne les double pas.
  const known = new Set(library.tables(identityId).map(table => table.name));
  for (const { name, source } of text.tables) if (!known.has(name)) await library.create(identityId, room, { type: 'table', name, folder: text.folder, tags: [], data: { source } });
}

/** Crée une partie d'exemple pour cette personne, sous un nom libre. */
async function createExample(services, identityId, language, scenario = 'dungeon') {
  if (typeof scenario !== 'string' || !Object.hasOwn(SCENARIOS, scenario)) throw new Error('Partie d’exemple inconnue.');
  const { roomManager, roomService, assetService } = services, { name } = SCENARIOS[scenario].texts[srd.languageOf(language)];
  for (let number = 1; ; number++) {
    const roomId = number === 1 ? name : `${name} ${number}`;
    if (roomManager.rooms.has(roomId) || await roomManager.repository.exists(roomId)) continue;
    const room = await roomService.create(roomId, identityId, { save: false });
    try {
      await fillExample(services, room, identityId, language, scenario);
      await roomManager.persist(roomId);
      return roomId;
    } catch (error) {
      roomManager.rooms.delete(roomId);
      await assetService.removeFiles(Object.keys(room.assets || {}));
      throw error;
    }
  }
}
module.exports = { createExample, SCENARIOS };
