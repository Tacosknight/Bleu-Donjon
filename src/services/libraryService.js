'use strict';
// Bibliothèque du MJ, commune à toutes ses campagnes : cartes, pions, rencontres, images et tables aléatoires.
// Elle suit son identité, pas la campagne. Les images y sont copiées : effacer une campagne ne l'abîme pas.
const nodeFs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { replaceFile } = require('../persistence/files');
const { clean, bounded, validId: validEntryId, requireEntry, resetToken, duplicateScene } = require('./campaignTools');
const { assetIds, mapUrls } = require('./imageUrls');
const { DEFAULT_QUOTA, fail, urlFor, validId } = require('./assetService');
const { packNpc, validPack, unpackNpc } = require('../state/sheets');
const { CELL } = require('../../public/js/shared/grid');
const RandomTables = require('../../public/js/shared/random-tables');
const Own = require('../../public/js/shared/own-attacks');
const OwnRooms = require('../../public/js/shared/own-rooms');
const Encounters = require('../../public/js/shared/encounters');

const TYPES = ['map', 'token', 'encounter', 'image', 'npc', 'table', 'plan', 'attack', 'boss', 'room']; // encounter : pions déjà posés ; plan : créatures 5E choisies d'avance
const MAX_ENTRIES = 2000, MAX_TAGS = 12;
const text = (value, max, label) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw fail(400, `${label} invalide.`);
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
};
const nameOf = value => { const name = text(value, 200, 'Nom'); if (!name) throw fail(400, 'Indiquez un nom.'); return name; };
const tagsOf = value => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw fail(400, 'Étiquettes invalides.');
  return [...new Map(value.map(tag => text(tag, 30, 'Étiquette')).filter(Boolean).map(tag => [tag.toLocaleLowerCase('fr'), tag])).values()].slice(0, MAX_TAGS);
};
const libraryUrl = id => `/api/library/images/${id}`;
const validTable = data => { try { return Boolean(RandomTables.parse(data.source)); } catch { return false; } };
const validPlan = data => { try { return Boolean(Encounters.read(data.creatures)); } catch { return false; } };
const readable = (read, data) => { try { return Boolean(read(data)); } catch { return false; } };
const validData = (type, data) => Boolean(data) && typeof data === 'object' && (type === 'encounter'
  ? Array.isArray(data) && data.length > 0 && data.every(t => t && typeof t === 'object' && !Array.isArray(t) && t.type !== 'player')
  : type === 'npc' ? validPack(data) : type === 'table' ? validTable(data) : type === 'plan' ? validPlan(data) : type === 'attack' ? readable(Own.readAttack, data) : type === 'room' ? readable(OwnRooms.readRoom, data) : type === 'boss' ? readable(Own.readBoss, data) : !Array.isArray(data) && !(type === 'token' && data.type === 'player') && !(type === 'image' && !assetIds(data.url).size));

class LibraryService {
  constructor({ directory, roomManager, assetService, quota = DEFAULT_QUOTA, fs = nodeFs }) {
    Object.assign(this, { directory: path.resolve(directory), roomManager, assetService, quota, fs });
    this.images = path.join(this.directory, 'images');
    this.libraries = new Map();
    this.queue = Promise.resolve();
  }
  async init() {
    await this.fs.mkdir(this.images, { recursive: true, mode: 0o700 });
    for (const file of await this.fs.readdir(this.directory)) {
      const identityId = file.match(/^([0-9a-f-]{36})\.json$/)?.[1];
      if (!identityId) continue;
      try {
        const library = JSON.parse(await this.fs.readFile(path.join(this.directory, file), 'utf8'));
        if (library.version !== 1 || !Array.isArray(library.entries) || !library.images || typeof library.images !== 'object') throw new Error('format inconnu');
        this.libraries.set(identityId, library);
      } catch (error) {
        // Fichier gardé intact : on refuse d'y toucher plutôt que de le remplacer par une bibliothèque vide.
        console.error(`[Bibliothèque] ${file} illisible : ${error.message}`);
        this.libraries.set(identityId, { broken: true });
      }
    }
    // Avant la v1.9, chaque campagne avait la sienne.
    for (const room of this.roomManager.rooms.values()) await this.absorb(room).catch(error => console.error(`[Bibliothèque] ${room.id} : ${error.message}`));
  }
  of(identityId) {
    if (!validId(identityId)) throw fail(403, 'Accès refusé');
    const library = this.libraries.get(identityId) || { version: 1, entries: [], images: {} };
    if (library.broken) throw fail(500, 'La bibliothèque est illisible. Restaurez son fichier depuis une copie du dossier de données.');
    return library;
  }
  persist(identityId, library) {
    this.libraries.set(identityId, library);
    const content = JSON.stringify(library);
    const write = this.queue.catch(() => {}).then(() => replaceFile(this.fs, path.join(this.directory, `${identityId}.json`), content));
    this.queue = write;
    return write;
  }
  async flush() { await this.queue; }
  used(library) { return Object.values(library.images).reduce((total, image) => total + image.size, 0); }
  fileOf(id) { if (!validId(id)) throw fail(404, 'Image introuvable'); return path.join(this.images, `${id}.webp`); }
  async image(identityId, id) {
    if (!validId(id) || !Object.hasOwn(this.of(identityId).images, id)) throw fail(404, 'Image introuvable');
    try { return await this.fs.readFile(this.fileOf(id)); }
    catch (error) { if (error.code === 'ENOENT') throw fail(404, 'Image introuvable'); throw error; }
  }

  /** Applique `change` à une copie : rien ne reste, ni fiche ni image, si l'écriture échoue. */
  async edit(identityId, change) {
    const current = this.of(identityId);
    const next = { ...current, entries: [...current.entries], images: { ...current.images } };
    let result;
    try {
      result = await change(next);
      const wanted = assetIds(next.entries.map(entry => entry.data));
      for (const id of Object.keys(next.images)) if (!wanted.has(id)) delete next.images[id];
      await this.persist(identityId, next);
    } catch (error) {
      this.libraries.set(identityId, current);
      await this.discard(next.images, current.images);
      throw error;
    }
    await this.discard(current.images, next.images);
    return result;
  }
  async discard(images, kept) { for (const id of Object.keys(images)) if (!Object.hasOwn(kept, id)) await this.fs.rm(this.fileOf(id), { force: true }); }

  /** Copie dans la bibliothèque les images d'une campagne citées par `value`, et rend `value` avec leurs nouvelles adresses. */
  async takeImages(library, room, value, { force = false } = {}) {
    const urls = new Map();
    for (const id of assetIds(value)) {
      if (Object.hasOwn(library.images, id)) { urls.set(id, libraryUrl(id)); continue; }
      if (!Object.hasOwn(room.assets || {}, id)) continue;
      const known = Object.keys(library.images).find(key => library.images[key].from === id || key === room.assets[id].origin);
      if (known) { urls.set(id, libraryUrl(known)); continue; }
      const { size, name } = room.assets[id];
      if (!force && this.used(library) + size > this.quota) throw fail(413, 'La bibliothèque est pleine. Supprimez des modèles avec images.');
      const copy = randomUUID();
      try { await this.fs.copyFile(this.assetService.fileOf(id), this.fileOf(copy), nodeFs.constants.COPYFILE_EXCL); }
      catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      library.images[copy] = { size, from: id, ...(name && { name }) };
      urls.set(id, libraryUrl(copy));
    }
    return mapUrls(value, id => urls.get(id) || null);
  }
  /** Le chemin inverse. Une image déjà dans la campagne n'est pas copiée deux fois. */
  async giveImages(library, room, value) {
    const urls = new Map();
    for (const id of assetIds(value)) {
      if (!Object.hasOwn(library.images, id)) continue;
      const image = library.images[id];
      const known = Object.keys(room.assets || {}).find(key => key === image.from || room.assets[key].origin === id);
      const asset = known || (await this.assetService.addFile(room, this.fileOf(id), { origin: id, ...(image.name && { name: image.name }) }))?.id;
      if (asset) urls.set(id, urlFor(room.id, asset));
    }
    return mapUrls(value, id => urls.get(id) || null);
  }

  /** Verse l'ancienne bibliothèque d'une campagne dans celle de chacun de ses MJ. */
  async absorb(room) {
    if (!room.library?.length) return;
    const masters = Object.entries(room.access?.members || {}).filter(([, member]) => member.role === 'mj').map(([id]) => id);
    if (!masters.length) return;
    for (const identityId of masters) await this.edit(identityId, async library => {
      const known = new Set(library.entries.map(entry => entry.id));
      const now = new Date().toISOString();
      for (const { id, type, name, data } of room.library) {
        if (known.has(id) || !TYPES.includes(type) || !validData(type, data)) continue;
        library.entries.push({ id, type, name, folder: room.id.slice(0, 60), tags: [], data: await this.takeImages(library, room, data, { force: true }), createdAt: now, updatedAt: now });
      }
    });
    room.library = [];
    await this.roomManager.persist(room.id);
  }

  /**
   * Modèles venus d'une archive. `readImage(id, fileOf)` écrit une image de l'archive et rend sa fiche, ou null.
   * `then` s'exécute avant l'enregistrement : s'il échoue, la bibliothèque reste comme avant.
   */
  async receive(identityId, entries, readImage, then = () => null) {
    if (entries !== undefined && !Array.isArray(entries)) throw fail(400, 'Bibliothèque invalide.');
    const valid = (entries || []).map(entry => {
      if (!entry || !validEntryId(entry.id) || !TYPES.includes(entry.type) || !validData(entry.type, entry.data)) throw fail(400, 'Bibliothèque invalide.');
      const { id, type, data } = entry;
      return bounded({ id, type, name: nameOf(entry.name), folder: text(entry.folder, 60, 'Dossier'), tags: tagsOf(entry.tags), data: clean(data) });
    });
    if (!valid.length) return { added: 0, missing: 0, result: await then() };
    return this.edit(identityId, async library => {
      const known = new Set(library.entries.map(entry => entry.id));
      let added = 0, missing = 0;
      for (const { data, ...entry } of valid) {
        if (known.has(entry.id)) continue;
        if (library.entries.length >= MAX_ENTRIES) throw fail(400, `La bibliothèque ne peut pas dépasser ${MAX_ENTRIES} modèles.`);
        const urls = new Map();
        for (const id of assetIds(data)) {
          let own = Object.keys(library.images).find(key => key === id || library.images[key].from === id);
          if (!own) {
            const image = await readImage(id, copy => this.fileOf(copy));
            if (!image) { missing++; continue; }
            own = image.id;
            library.images[own] = { size: image.size, from: id };
            if (this.used(library) > this.quota) throw fail(413, 'Les images de l’archive dépassent l’espace de la bibliothèque.');
          }
          urls.set(id, libraryUrl(own));
        }
        const now = new Date().toISOString();
        known.add(entry.id);
        library.entries.push({ ...entry, data: mapUrls(data, id => urls.get(id) || null), createdAt: now, updatedAt: now });
        added++;
      }
      return { added, missing, result: await then() };
    });
  }

  /** Sans le contenu : une carte peut peser plusieurs mégaoctets. */
  summary({ data, ...entry }) {
    const tokens = entry.type === 'encounter' ? data : entry.type === 'map' ? (data.tokens || []).filter(t => t.type !== 'player') : [];
    const image = { map: data.backgroundUrl, token: data.imageUrl, image: data.url, npc: data.npc?.portraitUrl, encounter: tokens.find(t => t.imageUrl)?.imageUrl }[entry.type] || null;
    if (entry.type === 'table') return { ...entry, image: null, ...this.outline(data) };
    if (entry.type === 'plan') return { ...entry, image: null, creatures: data.creatures };
    if (entry.type === 'attack') return { ...entry, image: null, attack: data };
    if (entry.type === 'room') return { ...entry, image: null, room: { ...data, name: entry.name } };
    if (entry.type === 'boss') return { ...entry, image: data.imageUrl || null, icon: data.icon, color: data.color, boss: data };
    return { ...entry, image, ...(entry.type === 'npc' ? { icon: data.npc.icon || null, color: data.npc.color } : entry.type === 'token' ? { icon: data.icon || null, color: data.color || null } : tokens.length && { tokens: tokens.map(t => String(t.name || 'Pion')).slice(0, 30) }) };
  }
  /** Une table en bref : son dé et le nombre de résultats. */
  outline({ source }) { const rows = RandomTables.parse(source), { first, last } = RandomTables.span(rows); return { first, last, rows: rows.length }; }
  /** Toutes les tables aléatoires, texte compris. */
  tables(identityId) {
    return this.of(identityId).entries.filter(entry => entry.type === 'table').map(({ id, name, folder, data }) => ({ id, name, folder, source: data.source, ...this.outline(data) }));
  }
  table(identityId, entryId) {
    const table = this.tables(identityId).find(entry => entry.id === entryId);
    if (!table) throw fail(404, 'Table introuvable.');
    return table;
  }
  /** Définition d'un boss du MJ, avec son image copiée dans la campagne. */
  async boss(identityId, room, entryId) {
    const library = this.of(identityId), entry = library.entries.find(item => item.id === entryId && item.type === 'boss');
    if (!entry) throw fail(404, 'Ce boss n’est plus dans votre bibliothèque.');
    return this.giveImages(library, room, entry.data);
  }
  list(identityId) {
    const library = this.of(identityId);
    return { entries: library.entries.map(entry => this.summary(entry)), used: this.used(library), quota: this.quota };
  }
  async create(identityId, room, { type, name, folder, tags, data, sceneId, tokenIds, url, npcId } = {}) {
    if (!TYPES.includes(type)) throw fail(400, 'Modèle invalide');
    const fields = { name: nameOf(name), folder: text(folder, 60, 'Dossier'), tags: tagsOf(tags) };
    if (type === 'map' && data === undefined) data = requireEntry(room.scenes, sceneId || room.activeSceneId);
    if (type === 'image') data = { url };
    if (type === 'npc') data = packNpc(room, npcId);
    if (type === 'table') { RandomTables.parse(data?.source); data = { source: data.source }; } // dit quelle ligne corriger
    if (type === 'attack') { const { id: _id, ...attack } = Own.readAttack(data); data = attack; }
    if (type === 'boss') data = Own.readBoss(data);
    if (type === 'room') data = OwnRooms.readRoom({ ...data, name: fields.name });
    if (type === 'plan') data = { creatures: Encounters.read(data?.creatures) };
    if (type === 'encounter' || (type === 'token' && data === undefined)) {
      const scene = requireEntry(room.scenes, sceneId || room.activeSceneId);
      if (!Array.isArray(tokenIds) || !tokenIds.length || new Set(tokenIds).size !== tokenIds.length) throw fail(400, 'Choisissez au moins un pion.');
      const tokens = tokenIds.map(tokenId => {
        const token = requireEntry(scene.tokens, tokenId);
        if (token.type === 'player') throw fail(400, 'Un héros ne se range pas dans la bibliothèque.');
        return resetToken(token);
      });
      data = type === 'token' ? tokens[0] : tokens;
    }
    if (!validData(type, data)) throw fail(400, 'Données de modèle invalides');
    if (type === 'map') data = duplicateScene(data, fields.name);
    if (type === 'token') data = resetToken(data);
    if (type === 'image' && !Object.hasOwn(room.assets || {}, [...assetIds(data)][0])) throw fail(400, 'Image introuvable');
    return this.edit(identityId, async library => {
      if (library.entries.length >= MAX_ENTRIES) throw fail(400, `La bibliothèque compte déjà ${MAX_ENTRIES} modèles.`);
      const now = new Date().toISOString();
      const entry = bounded({ id: randomUUID(), type, ...fields, data: await this.takeImages(library, room, clean(data)), createdAt: now, updatedAt: now });
      library.entries.push(entry);
      return this.summary(entry);
    });
  }
  async update(identityId, entryId, fields = {}, room = null) {
    return this.edit(identityId, async library => {
      const entry = requireEntry(library.entries, entryId);
      const next = { ...entry, updatedAt: new Date().toISOString() };
      if (fields.name !== undefined) next.name = nameOf(fields.name);
      if (fields.folder !== undefined) next.folder = text(fields.folder, 60, 'Dossier');
      if (fields.tags !== undefined) next.tags = tagsOf(fields.tags);
      if (fields.source !== undefined) {
        if (entry.type !== 'table') throw fail(400, 'Ce modèle n’est pas une table.');
        RandomTables.parse(fields.source);
        next.data = { source: fields.source };
      }
      if (fields.creatures !== undefined) {
        if (entry.type !== 'plan') throw fail(400, 'Ce modèle n’est pas une rencontre préparée.');
        next.data = { creatures: Encounters.read(fields.creatures) };
      }
      if (fields.boss !== undefined) {
        if (entry.type !== 'boss') throw fail(400, 'Ce modèle n’est pas un boss.');
        const boss = Own.readBoss(fields.boss);
        Object.assign(next, { name: boss.name, data: await this.takeImages(library, room, clean(boss)) });
      }
      if (fields.room !== undefined) {
        if (entry.type !== 'room') throw fail(400, 'Ce modèle n’est pas une salle.');
        const drawn = OwnRooms.readRoom(fields.room);
        Object.assign(next, { name: drawn.name, data: clean(drawn) });
      }
      library.entries[library.entries.indexOf(entry)] = next;
      return this.summary(next);
    });
  }
  async remove(identityId, entryId) {
    return this.edit(identityId, library => { library.entries.splice(library.entries.indexOf(requireEntry(library.entries, entryId)), 1); });
  }
  /** `center` : milieu du groupe posé, gardé sur les cases ; sinon les pions reprennent leur place d'origine. */
  async instantiate(identityId, room, entryId, { sceneId, center } = {}) {
    if (center && ![center.x, center.y].every(Number.isFinite)) throw fail(400, 'Position invalide');
    const library = this.of(identityId), entry = requireEntry(library.entries, entryId);
    if (entry.type === 'table') throw fail(400, 'Une table se tire, elle ne se pose pas.');
    if (entry.type === 'attack') throw fail(400, 'Ouvrez la fiche d’attaque d’un monstre pour la lui donner.');
    if (entry.type === 'boss') throw fail(400, 'Ouvrez « Combat de boss » pour le poser.');
    if (entry.type === 'room') throw fail(400, 'Ouvrez « Assembler un lieu » pour poser cette salle.');
    if (entry.type === 'plan') throw fail(400, 'Ouvrez cette rencontre dans « Préparer une rencontre » pour la poser.');
    const scene = ['token', 'encounter'].includes(entry.type) ? requireEntry(room.scenes, sceneId || room.activeSceneId) : null;
    const before = { ...room.assets }, sheets = room.sheets;
    const data = await this.giveImages(library, room, entry.data);
    let result;
    if (entry.type === 'image') result = { url: data.url };
    else if (entry.type === 'npc') { const added = unpackNpc(room, data); room.sheets = added.sheets; result = { npcId: added.npc.id }; }
    else if (entry.type === 'map') { result = duplicateScene(data, entry.name); room.scenes.push(result); }
    else {
      const tokens = [].concat(data).map(resetToken);
      if (center) {
        const middle = axis => { const all = tokens.map(t => Number(t[axis]) || 0); return (Math.min(...all) + Math.max(...all)) / 2; };
        const shift = { x: Math.round((center.x - middle('x')) / CELL) * CELL, y: Math.round((center.y - middle('y')) / CELL) * CELL };
        for (const token of tokens) for (const axis of ['x', 'y']) token[axis] = (Number(token[axis]) || 0) + shift[axis];
      }
      (scene.tokens ||= []).push(...tokens);
      result = tokens;
    }
    try { await this.roomManager.persist(room.id); }
    catch (error) {
      if (entry.type === 'map') room.scenes.splice(room.scenes.indexOf(result), 1);
      else if (entry.type === 'npc') room.sheets = sheets;
      else if (scene) scene.tokens = scene.tokens.filter(token => !result.includes(token));
      await this.assetService.removeFiles(Object.keys(room.assets || {}).filter(id => !Object.hasOwn(before, id)));
      room.assets = before;
      throw error;
    }
    return { type: entry.type, name: entry.name, result: structuredClone(result) };
  }
}
module.exports = { LibraryService };
