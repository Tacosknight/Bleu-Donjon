'use strict';

const { randomUUID } = require('crypto');
const { normalizeSettings, settingsOf } = require('../rules/settings');
const { normalizeScene } = require('../rules/scene');
const { repairSlots } = require('../rules/party');
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_GAME_BYTES = 20 * 1024 * 1024;
const MAX_AUTO_SNAPSHOTS = 5;
const MAX_HISTORY = 1000;
const id = () => randomUUID();
const copy = value => JSON.parse(JSON.stringify(value));
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const forbidden = /^(?:password|access|auth|session|socketId|owner|ownerId|owners|snapshots|history|library|revision|generation|epoch|__proto__|constructor|prototype)$/i;

// Only game data is portable; session and authorization data never enter an archive.
function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (!forbidden.test(key)) result[key] = clean(item);
  }
  return result;
}
function bounded(value, max = MAX_BYTES) {
  const json = JSON.stringify(value);
  if (!json || Buffer.byteLength(json) > max) throw new Error('Données trop volumineuses ou invalides');
  return JSON.parse(json);
}
function gameOf(room) {
  return bounded(clean({ scenes: room.scenes, activeSceneId: room.activeSceneId,
    characters: room.characters, investigation: room.investigation,
    settings: settingsOf(room), customConditions: room.customConditions || [] }), MAX_GAME_BYTES);
}
function validateGame(input) {
  const game = bounded(input, MAX_GAME_BYTES);
  if (!game || typeof game !== 'object' || Array.isArray(game) || !Array.isArray(game.scenes) || !game.scenes.length || !Array.isArray(game.characters) || !game.investigation || !Array.isArray(game.investigation.clues) || !Array.isArray(game.investigation.links)) throw new Error('Schéma de partie invalide');
  if (game.characters.some(c => !c || typeof c !== 'object' || Array.isArray(c))) throw new Error('Personnage invalide');
  const ids = new Set();
  for (const scene of game.scenes) {
    if (!scene || !validId(scene.id) || ids.has(scene.id)) throw new Error('Identifiant de scène invalide ou dupliqué');
    ids.add(scene.id);
    for (const key of ['tokens', 'walls', 'lights', 'zones', 'traps', 'teleporters', 'drawings', 'props', 'notes', 'revealedAreas']) {
      if (scene[key] !== undefined && !Array.isArray(scene[key])) throw new Error('Contenu de scène invalide');
      const seen = new Set();
      for (const item of scene[key] || []) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Élément de scène invalide');
        if (item.id !== undefined && (!validId(item.id) || seen.has(item.id))) throw new Error('Identifiant invalide ou dupliqué');
        if (item.id) seen.add(item.id);
      }
    }
  }
  if (!ids.has(game.activeSceneId)) throw new Error('Scène active invalide');
  game.scenes.forEach(normalizeScene);
  // Absents des archives antérieures à la v1.3.
  if (game.settings !== undefined) game.settings = normalizeSettings(game.settings);
  if (game.customConditions !== undefined) {
    if (!Array.isArray(game.customConditions) || game.customConditions.some(c => !validId(c?.id) || typeof c.name !== 'string' || typeof c.icon !== 'string' || !/^#[0-9a-f]{6}$/i.test(c.color))) throw new Error('États personnalisés invalides');
  }
  return clean(game);
}
function resetToken(token) {
  const result = clean(token);
  result.id = id();
  if (typeof result.maxHp === 'number') result.hp = result.maxHp;
  result.conditions = [];
  return result;
}
function duplicateScene(source, name) {
  const scene = bounded(clean(source));
  const oldSceneId = scene.id;
  scene.id = id();
  scene.name = name || `${scene.name || 'Scène'} (copie)`;
  const remaps = {};
  for (const key of ['tokens', 'walls', 'lights', 'zones', 'traps', 'teleporters', 'drawings', 'props', 'notes']) {
    scene[key] = (scene[key] || []).filter(item => key !== 'tokens' || item.type !== 'player');
    remaps[key] = new Map();
    for (const item of scene[key]) {
      const old = item.id;
      item.id = id();
      if (old) remaps[key].set(old, item.id);
    }
  }
  for (const prop of scene.props) if (prop.linkedDoorId) prop.linkedDoorId = remaps.walls.get(prop.linkedDoorId) || null;
  for (const portal of scene.teleporters) {
    if (portal.targetSceneId === oldSceneId) portal.targetSceneId = scene.id;
    else if (portal.targetSceneId) { portal.targetSceneId = null; portal.active = false; }
  }
  scene.fog = { tiles: {} };
  delete scene.revealedAreas;
  scene.currentTurn = null;
  scene.turnSystem = { round: 1, turnOrder: [], currentIndex: 0, active: false };
  return scene;
}

function createCampaignTools(roomManager) {
  if (!roomManager || typeof roomManager.getRoom !== 'function' || typeof roomManager.persist !== 'function') throw new Error('RoomManager requis');
  const room = roomId => roomManager.getRoom(roomId);
  const save = async r => { await roomManager.persist(r.id); };
  const snapshots = r => (r.snapshots ||= []);
  const library = r => (r.library ||= []);
  function requireEntry(entries, entryId) {
    if (!validId(entryId)) throw new Error('Identifiant invalide');
    const item = entries.find(entry => entry.id === entryId);
    if (!item) throw new Error('Élément introuvable');
    return item;
  }
  function makeSnapshot(r, name) {
    if (typeof name !== 'string' || !name.trim() || name.length > 200) throw new Error('Nom invalide');
    for (const character of r.characters || []) if (!validId(character.id)) character.id = id();
    const item = { id: id(), name: name.trim(), createdAt: new Date().toISOString(), game: gameOf(r) };
    snapshots(r).push(item);
    return item;
  }
  /** `extra` : images et bibliothèque d'une archive, annulées avec le reste en cas d'échec. */
  async function applyGame(r, input, extra = {}) {
    const game = validateGame(input);
    if (r._restoring) throw new Error('Restauration en cours');
    r._restoring = true;
    const before = { scenes: r.scenes, activeSceneId: r.activeSceneId, map: r.map,
      characters: r.characters, investigation: r.investigation, generation: r.generation,
      revision: r.revision, epoch: r.epoch, snapshots: r.snapshots, settings: r.settings, customConditions: r.customConditions, assets: r.assets, library: r.library };
    try {
      // Drain previously queued writes before changing the room; block incoming mutations.
      if (roomManager.repository?.queue) await roomManager.repository.queue;
      const backup = { id: id(), name: 'Sauvegarde avant restauration', auto: true, createdAt: new Date().toISOString(), game: gameOf(r) };
      const owners = new Map((r.characters || []).filter(c => validId(c.id)).map(c => [c.id, c]));
      game.characters.forEach(c => {
        const old = validId(c.id) && owners.get(c.id);
        if (old) for (const key of ['socketId', 'owner', 'ownerId', 'owners']) if (Object.hasOwn(old, key)) c[key] = copy(old[key]);
      });
      if (!extra.isNew) {
        // Les copies automatiques les plus anciennes cèdent la place ; celles du MJ restent.
        const automatic = (r.snapshots || []).filter(s => s.auto).slice(0, -(MAX_AUTO_SNAPSHOTS - 1));
        r.snapshots = [...(r.snapshots || []).filter(s => !automatic.includes(s)), backup];
      }
      if (extra.assets) r.assets = { ...r.assets, ...extra.assets };
      if (extra.library?.length) r.library = [...(r.library || []), ...extra.library];
      r.scenes = game.scenes; r.activeSceneId = game.activeSceneId;
      r.map = r.scenes.find(s => s.id === r.activeSceneId);
      r.characters = repairSlots(game.characters); r.investigation = game.investigation;
      if (game.settings) r.settings = game.settings;
      if (game.customConditions) r.customConditions = game.customConditions;
      r.generation = (Number.isSafeInteger(r.generation) ? r.generation : 0) + 1;
      r.revision = (Number.isSafeInteger(r.revision) ? r.revision : 0) + 1;
      r.epoch = id();
      await save(r);
      return { map: copy(r.map), scenes: copy(r.scenes), activeSceneId: r.activeSceneId, characters: copy(r.characters), investigation: copy(r.investigation), settings: settingsOf(r), generation: r.generation, revision: r.revision, epoch: r.epoch };
    } catch (error) {
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) delete r[key]; else r[key] = value;
      }
      throw error;
    } finally { delete r._restoring; }
  }
  return {
    async listSnapshots(roomId) { return snapshots(room(roomId)).map(({ game, ...meta }) => copy(meta)); },
    async createSnapshot(roomId, name) { const r = room(roomId); const { game, ...meta } = makeSnapshot(r, name); await save(r); return copy(meta); },
    async deleteSnapshot(roomId, snapshotId) { const r = room(roomId); const list = snapshots(r); const item = requireEntry(list, snapshotId); list.splice(list.indexOf(item), 1); await save(r); },
    async restoreSnapshot(roomId, snapshotId) { const r = room(roomId); return applyGame(r, requireEntry(snapshots(r), snapshotId).game); },
    /** Copies automatiques espacées dans le temps, faites par le stockage. */
    async listBackups(roomId) { return roomManager.repository.listBackups(room(roomId).id); },
    async restoreBackup(roomId, backupId) { const r = room(roomId); return applyGame(r, gameOf(await roomManager.repository.readBackup(r.id, backupId))); },
    async appendHistory(roomId, { actor, audience = 'gm', action, details = null }) {
      if (!actor || typeof actor !== 'string' || typeof action !== 'string' || !action || !['gm', 'all'].includes(audience)) throw new Error('Entrée de journal invalide');
      const r = room(roomId); const list = (r.history ||= []);
      const entry = bounded({ id: id(), timestamp: new Date().toISOString(), actor: actor.slice(0, 200), audience, action: action.slice(0, 200), details: clean(details) });
      list.push(entry); if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY);
      // Le journal suit le rythme de sauvegarde de l'action qu'il décrit : réécrire
      // toute la campagne à chaque pas bloquait les commandes suivantes.
      if (roomManager.triggerAutoSave) roomManager.triggerAutoSave(r.id); else await save(r);
      return copy(entry);
    },
    async listHistory(roomId, { offset = 0, limit = 50, isGM = false } = {}) {
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Pagination invalide');
      const entries = (room(roomId).history || []).filter(e => isGM || e.audience === 'all').slice().reverse();
      return { entries: copy(entries.slice(offset, offset + limit)), total: entries.length, offset, limit };
    },
    async duplicateScene(roomId, sceneId, name) { const r = room(roomId); const scene = duplicateScene(requireEntry(r.scenes, sceneId), name); r.scenes.push(scene); await save(r); return copy(scene); },
    async listLibrary(roomId) { return copy(library(room(roomId))); },
    async createLibrary(roomId, { type, name, data, sceneId, tokenIds } = {}) {
      const r = room(roomId);
      if (!['map', 'token', 'encounter'].includes(type) || typeof name !== 'string' || !name.trim() || name.length > 200) throw new Error('Modèle invalide');
      if (type === 'encounter') {
        const scene = requireEntry(r.scenes, sceneId || r.activeSceneId);
        if (!Array.isArray(tokenIds) || !tokenIds.length || new Set(tokenIds).size !== tokenIds.length) throw new Error('Pions invalides');
        data = tokenIds.map(tokenId => { const token = requireEntry(scene.tokens, tokenId); if (token.type === 'player') throw new Error('Pion joueur interdit'); return resetToken(token); });
      }
      if (!data || typeof data !== 'object' || (type === 'encounter' ? !Array.isArray(data) : Array.isArray(data))) throw new Error('Données de modèle invalides');
      if (type === 'token' && data.type === 'player') throw new Error('Pion joueur interdit');
      const entry = bounded({ id: id(), type, name: name.trim(), data: clean(data) });
      library(r).push(entry); await save(r); return copy(entry);
    },
    async updateLibrary(roomId, entryId, fields = {}) {
      const r = room(roomId); const entry = requireEntry(library(r), entryId);
      if (typeof fields.name !== 'string' || !fields.name.trim() || fields.name.length > 200) throw new Error('Nom invalide');
      if (fields.data !== undefined) {
        const data = bounded(fields.data);
        if (!data || typeof data !== 'object' || (entry.type === 'encounter' ? !Array.isArray(data) || data.some(t => !t || typeof t !== 'object' || t.type === 'player') : Array.isArray(data)) || (entry.type === 'token' && data.type === 'player')) throw new Error('Données de modèle invalides');
        entry.data = clean(data);
      }
      entry.name = fields.name.trim(); await save(r); return copy(entry);
    },
    async deleteLibrary(roomId, entryId) { const r = room(roomId); const list = library(r); const entry = requireEntry(list, entryId); list.splice(list.indexOf(entry), 1); await save(r); },
    async instantiateLibrary(roomId, entryId, { sceneId, x = 0, y = 0 } = {}) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Position invalide');
      const r = room(roomId); const entry = requireEntry(library(r), entryId);
      let result;
      if (entry.type === 'map') { result = duplicateScene(entry.data, entry.name); r.scenes.push(result); }
      else {
        const scene = requireEntry(r.scenes, sceneId || r.activeSceneId);
        const templates = entry.type === 'encounter' ? entry.data : [entry.data];
        result = templates.map(t => { const token = resetToken(t); token.x = (Number(t.x) || 0) + x; token.y = (Number(t.y) || 0) + y; return token; });
        scene.tokens ||= []; scene.tokens.push(...result);
      }
      await save(r); return copy(result);
    },
    async exportGame(roomId) { return { schemaVersion: 1, game: gameOf(room(roomId)) }; },
    async importGame(roomId, archive) { const data = bounded(archive); if (!data || data.schemaVersion !== 1) throw new Error('Version invalide'); return applyGame(room(roomId), data.game); },
    applyGame, gameOf
  };
}
module.exports = { createCampaignTools, clean, bounded, validId, MAX_GAME_BYTES, MAX_BYTES, MAX_HISTORY };
