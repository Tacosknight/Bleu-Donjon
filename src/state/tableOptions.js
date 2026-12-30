'use strict';
const { randomUUID } = require('node:crypto');
const { parseFormula, rollFormula } = require('../rules/dice');
const { DEFAULT_SETTINGS, normalizeSettings, settingsOf } = require('../rules/settings');
const { CELL } = require('../../public/js/shared/grid');
const { landing } = require('./sceneSetup');
const { readTrigger, TARGETS } = require('../rules/triggers');
const { pagesOf } = require('./journal');
const { heroOfToken } = require('../rules/party');
const { plain } = require('../rules/forms');
const { fresh } = require('../rules/spoils');
const { formation } = require('../rules/formation');
const { shiftOf } = require('../rules/groups');
const { assetIds } = require('../services/imageUrls');

const VISIBILITIES = ['public', 'private', 'blind'];
const MAX_SAVED_ROLLS = 40, MAX_CONDITIONS = 40, MAX_NOTES = 200, MAX_COPIES = 20, MAX_GROUP = 200;
const has = (fields, key) => fields[key] !== undefined;

function string(value, label, max, { required = true } = {}) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max) throw new Error(`${label} : texte de ${max} caractères maximum attendu.`);
  return value.trim();
}
function integer(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`);
  return value;
}
function color(value) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Couleur invalide.');
  return value;
}
/** Dégâts : un entier fixe ou une formule de dés. */
function damage(value) {
  if (typeof value === 'number') return integer(value, 'Dégâts', 0, 9999);
  const text = string(value, 'Dégâts', 40);
  if (/^\d+$/.test(text)) return integer(Number(text), 'Dégâts', 0, 9999);
  return parseFormula(text).formula;
}
const resolveDamage = value => typeof value === 'string' ? Math.max(0, rollFormula(value).total) : Math.max(0, Number(value) || 0);

// Ajoutées au prototype de RoomManager : réglages de campagne, états personnalisés,
// jets enregistrés, notes du MJ, copie de pions, pièges et zones réglables.
const tableOptionMethods = {
  _touch(room) { room.updatedAt = new Date().toISOString(); this.triggerAutoSave(room.id); },

  getSettings(roomId) { return settingsOf(this.getRoom(roomId)); },
  updateSettings(roomId, changes) {
    const room = this.getRoom(roomId);
    if (!changes || typeof changes !== 'object') throw new Error('Réglages invalides.');
    for (const [key, value] of Object.entries(changes)) if (!Object.hasOwn(DEFAULT_SETTINGS, key) || typeof value !== 'boolean') throw new Error('Réglage inconnu ou invalide.');
    room.settings = normalizeSettings(changes, settingsOf(room));
    this._touch(room);
    return room.settings;
  },

  _condition(room, conditionId) { return (room.customConditions || []).find(c => c.id === conditionId); },
  _checkCondition(room, conditionId) {
    if (conditionId === null || conditionId === '') return null;
    if (!this.getConditionsList(room.id).some(c => c.id === conditionId)) throw new Error('État inconnu.');
    return conditionId;
  },
  addCustomCondition(roomId, fields = {}) {
    const room = this.getRoom(roomId);
    const list = (room.customConditions ||= []);
    if (list.length >= MAX_CONDITIONS) throw new Error(`${MAX_CONDITIONS} états personnalisés maximum.`);
    const name = string(fields.name, 'Nom', 40);
    if (this.getConditionsList(roomId).some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error('Un état porte déjà ce nom.');
    const condition = {
      id: `custom_${randomUUID()}`, name, icon: string(fields.icon || '✦', 'Icône', 8),
      color: color(fields.color || '#f59e0b'), desc: string(fields.desc || '', 'Description', 200, { required: false }), custom: true
    };
    list.push(condition);
    this._touch(room);
    return condition;
  },
  removeCustomCondition(roomId, conditionId) {
    const room = this.getRoom(roomId);
    if (!this._condition(room, conditionId)) throw new Error('État introuvable.');
    room.customConditions = room.customConditions.filter(c => c.id !== conditionId);
    this._touch(room);
  },

  // Rangés par identité : jamais envoyés à un autre participant, ni exportés.
  getSavedRolls(roomId, identityId) {
    const saved = this.getRoom(roomId).savedRolls;
    return saved && Object.hasOwn(saved, identityId) ? saved[identityId] : [];
  },
  saveRoll(roomId, identityId, fields = {}) {
    if (!identityId) throw new Error('Session requise.');
    const room = this.getRoom(roomId);
    const list = this.getSavedRolls(roomId, identityId);
    if (list.length >= MAX_SAVED_ROLLS) throw new Error(`${MAX_SAVED_ROLLS} jets enregistrés maximum.`);
    const visibility = fields.visibility || 'public';
    if (!VISIBILITIES.includes(visibility)) throw new Error('Visibilité inconnue.');
    const roll = { id: randomUUID(), name: string(fields.name, 'Nom du jet', 60), formula: parseFormula(fields.formula).formula, visibility };
    (room.savedRolls ||= {})[identityId] = [...list, roll];
    this._touch(room);
    return room.savedRolls[identityId];
  },
  deleteRoll(roomId, identityId, rollId) {
    const list = this.getSavedRolls(roomId, identityId);
    if (!list.some(r => r.id === rollId)) throw new Error('Jet introuvable.');
    const room = this.getRoom(roomId);
    room.savedRolls[identityId] = list.filter(r => r.id !== rollId);
    this._touch(room);
    return room.savedRolls[identityId];
  },

  /** Copies numérotées d'une créature, en pleine forme, disposées à côté de l'original. */
  duplicateToken(roomId, tokenId, count = 1) {
    const room = this.getRoom(roomId);
    const original = room.map.tokens.find(t => t.id === tokenId);
    if (!original) throw new Error('Pion introuvable.');
    const source = fresh(plain(original));
    if (source.type === 'player') throw new Error('Le pion d’un héros ne se duplique pas.');
    integer(count, 'Nombre de copies', 1, MAX_COPIES);
    const base = source.name.replace(/\s+\d+$/, '');
    const names = new Set(room.map.tokens.map(t => t.name));
    const size = Number(source.size) || 40;
    const step = room.map.grid?.snap ? Math.max(1, Math.round(size / CELL)) * CELL : size + 10;
    let number = 2;
    const copies = Array.from({ length: count }, (_, index) => {
      while (names.has(`${base} ${number}`)) number++;
      const name = `${base} ${number}`;
      names.add(name);
      return { ...structuredClone(source), id: `token_monster_${randomUUID()}`, name, hp: source.maxHp, conditions: [], locked: false,
        ...landing(room.map, source.x + step * ((index + 1) % 5), source.y + step * Math.floor((index + 1) / 5), source.size) };
    });
    room.map.tokens.push(...copies);
    this._touch(room);
    return copies;
  },

  /** Pions visés par une action de groupe, dans l'ordre de la carte. */
  groupOf(roomId, tokenIds) {
    if (!Array.isArray(tokenIds) || !tokenIds.length || tokenIds.length > MAX_GROUP) throw new Error(`Choisissez de 1 à ${MAX_GROUP} pions.`);
    const wanted = new Set(tokenIds), tokens = this.getMapState(roomId).tokens.filter(t => wanted.has(t.id));
    if (!tokens.length) throw new Error('Ces pions ne sont plus sur la carte.');
    return tokens;
  },
  /** PV de tout un groupe. Ceux d'un héros viennent de sa fiche. */
  adjustGroup(roomId, tokenIds, change) {
    if (!Number.isInteger(change) || !change || Math.abs(change) > 9999) throw new Error('Changement de PV invalide.');
    const room = this.getRoom(roomId), tokens = this.groupOf(roomId, tokenIds);
    for (const token of tokens) {
      if (token.type !== 'player') this.adjustCreature(roomId, token.id, change);
      else if (heroOfToken(room, token)) this.updateCharacterVitals(roomId, token.slot, { hpChange: change });
    }
    return tokens.length;
  },
  /** PV d'une créature. Des dégâts passent d'abord par sa forme ; un soin, jamais. */
  adjustCreature(roomId, tokenId, change) {
    const token = this.getRoom(roomId).map.tokens.find(t => t.id === tokenId);
    if (!token) throw new Error('Pion introuvable.');
    if (change < 0 && token.form) return this.hurtToken(roomId, token, -change);
    return this.updateToken(roomId, tokenId, { hp: Math.max(0, Math.min(token.maxHp > 0 ? token.maxHp : 9999, (Number(token.hp) || 0) + change)) });
  },
  hideGroup(roomId, tokenIds, hidden) {
    const tokens = this.groupOf(roomId, tokenIds);
    for (const token of tokens) this.updateToken(roomId, token.id, { visibleTo: hidden ? [] : null });
    return tokens.length;
  },
  markGroup(roomId, tokenIds, conditionId, duration) {
    const tokens = this.groupOf(roomId, tokenIds);
    if (duration !== undefined && !this.getConditionsList(roomId).some(c => c.id === conditionId)) throw new Error('État inconnu.');
    for (const token of tokens) duration === undefined ? this.removeTokenCondition(roomId, token.id, conditionId) : this.setTokenCondition(roomId, token.id, conditionId, duration);
    return tokens.length;
  },
  removeGroup(roomId, tokenIds) {
    const tokens = this.groupOf(roomId, tokenIds);
    for (const token of tokens) this.removeToken(roomId, token.id);
    return tokens.length;
  },
  /** Copies d'un groupe, prêtes à coller dans une autre scène. Un héros n'existe qu'une fois : il n'en fait pas partie. */
  copyGroup(roomId, tokenIds) {
    const tokens = this.groupOf(roomId, tokenIds).filter(t => t.type !== 'player');
    if (!tokens.length) throw new Error('Le pion d’un héros ne se copie pas.');
    return tokens.map(token => fresh(structuredClone(plain(token))));
  },
  pasteGroup(roomId, copied, center) {
    if (![center?.x, center?.y].every(Number.isFinite)) throw new Error('Position invalide.');
    const room = this.getRoom(roomId), names = new Set(room.map.tokens.map(t => t.name));
    const middle = axis => { const all = copied.map(t => t[axis]); return (Math.min(...all) + Math.max(...all)) / 2; };
    const by = shiftOf(room.map, { x: center.x - middle('x'), y: center.y - middle('y') });
    const tokens = copied.map(source => {
      const base = source.name.replace(/\s+\d+$/, '');
      let name = source.name;
      for (let number = 2; names.has(name); number++) name = `${base} ${number}`;
      names.add(name);
      const [asset] = assetIds(source.imageUrl), kept = asset && Object.hasOwn(room.assets || {}, asset);
      return { ...structuredClone(source), id: `token_monster_${randomUUID()}`, name, locked: false, imageUrl: kept ? source.imageUrl : null, ...landing(room.map, source.x + by.x, source.y + by.y, source.size) };
    });
    room.map.tokens.push(...tokens);
    this._touch(room);
    return tokens;
  },

  updateTrap(roomId, trapId, fields = {}) {
    const room = this.getRoom(roomId);
    const trap = (room.map.traps || []).find(t => t.id === trapId);
    if (!trap) throw new Error('Piège introuvable.');
    const next = {};
    if (has(fields, 'name')) next.name = next.label = string(fields.name, 'Nom', 80);
    if (has(fields, 'dc')) next.dc = integer(fields.dc, 'Difficulté', 1, 99);
    if (has(fields, 'damage')) next.damage = damage(fields.damage);
    if (has(fields, 'condition')) next.condition = this._checkCondition(room, fields.condition);
    if (has(fields, 'revealed')) next.revealed = Boolean(fields.revealed);
    Object.assign(trap, next);
    this._touch(room);
    return trap;
  },
  /**
   * Exécute le déclencheur d'une zone pour ce pion. Une cible supprimée depuis est ignorée.
   * Rend les messages à envoyer, et `moved` si le pion a été téléporté.
   */
  runTrigger(roomId, zoneId, tokenId) {
    const room = this.getRoom(roomId), { map } = room;
    const { trigger } = map.zones.find(z => z.id === zoneId);
    if (trigger.once) trigger.enabled = false;
    return this.runActions(roomId, trigger.actions, map.tokens.find(t => t.id === tokenId));
  },
  /** Joue les actions d'un déclencheur ou d'un mécanisme. Sans pion, personne n'est déplacé. `spread` : ne pas arriver sur un autre pion. */
  runActions(roomId, actions, token, { spread = false } = {}) {
    const room = this.getRoom(roomId), { map } = room;
    const done = { messages: [], moved: false };
    for (const action of actions) {
      if (action.type === 'message') done.messages.push({ text: action.text, to: action.to });
      else if (action.type === 'door') {
        const door = map.walls.find(w => w.id === action.doorId && w.wallType === 'door');
        if (!door) continue;
        door.isOpen = action.state === 'toggle' ? !door.isOpen : action.state === 'open';
        if (door.isOpen) door.isLocked = false;
        door.blocksMovement = door.blocksLight = !door.isOpen;
      } else if (action.type === 'teleport') {
        if (!token) continue;
        const others = map.tokens.filter(t => t !== token), spot = landing(map, action.x, action.y, token.size), taken = others.some(t => Math.max(Math.abs(t.x - spot.x), Math.abs(t.y - spot.y)) < ((Number(t.size) || 40) + token.size) / 2);
        Object.assign(token, spread && taken ? formation({ ...map, tokens: others }, [token.size], spot)[0] : spot);
        done.moved = true;
      } else if (action.kind === 'page') {
        const page = pagesOf(room).find(p => p.id === action.id);
        if (page?.rights.default === 'none') Object.assign(page, { rights: { ...page.rights, default: 'read' }, rev: page.rev + 1 });
      } else {
        const target = (map[TARGETS[action.kind]] || []).find(item => item.id === action.id);
        if (!target) continue;
        if (action.kind === 'token') target.visibleTo = null;
        else if (action.kind === 'trap') target.revealed = true;
        else this.paintFog(roomId, target.shape === 'circle' ? { type: 'circle', x: target.x, y: target.y, r: target.r } : { type: 'rect', x: target.x, y: target.y, w: target.w, h: target.h });
      }
    }
    this._touch(room);
    return done;
  },
  updateZone(roomId, zoneId, fields = {}) {
    const room = this.getRoom(roomId);
    const zone = (room.map.zones || []).find(z => z.id === zoneId);
    if (!zone) throw new Error('Zone introuvable.');
    const next = {}, effect = { ...zone.effect };
    if (has(fields, 'name')) next.name = next.label = string(fields.name, 'Nom', 80);
    if (zone.type === 'hazard') {
      if (has(fields, 'damage')) effect.damage = damage(fields.damage);
      if (has(fields, 'condition')) effect.condition = this._checkCondition(room, fields.condition);
    }
    if (has(fields, 'trigger')) {
      next.trigger = readTrigger(fields.trigger);
      for (const action of next.trigger?.actions || []) {
        if (action.type === 'door' && !room.map.walls.some(w => w.id === action.doorId && w.wallType === 'door')) throw new Error('Porte introuvable.');
        if (action.type === 'reveal' && !(action.kind === 'page' ? pagesOf(room) : room.map[TARGETS[action.kind]] || []).some(item => item.id === action.id)) throw new Error('Élément à révéler introuvable.');
      }
    }
    Object.assign(zone, next, { effect });
    this._touch(room);
    return zone;
  },

  addNote(roomId, fields = {}) {
    const room = this.getRoom(roomId);
    const notes = (room.map.notes ||= []);
    if (notes.length >= MAX_NOTES) throw new Error(`${MAX_NOTES} notes maximum par scène.`);
    if (!Number.isFinite(fields.x) || !Number.isFinite(fields.y)) throw new Error('Position de note invalide.');
    const note = { id: `note_${randomUUID()}`, x: Math.round(fields.x), y: Math.round(fields.y), text: string(fields.text, 'Note', 2000) };
    notes.push(note);
    this._touch(room);
    return note;
  },
  updateNote(roomId, noteId, fields = {}) {
    const room = this.getRoom(roomId);
    const note = (room.map.notes || []).find(n => n.id === noteId);
    if (!note) throw new Error('Note introuvable.');
    note.text = string(fields.text, 'Note', 2000);
    this._touch(room);
    return note;
  },
  removeNote(roomId, noteId) {
    const room = this.getRoom(roomId);
    if (!(room.map.notes || []).some(n => n.id === noteId)) throw new Error('Note introuvable.');
    room.map.notes = room.map.notes.filter(n => n.id !== noteId);
    this._touch(room);
  }
};

module.exports = { tableOptionMethods, resolveDamage, VISIBILITIES };
