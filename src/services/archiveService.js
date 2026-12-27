'use strict';
// Archive portable : campagne.json (partie, réglages, bibliothèque) et images/.
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const yauzl = require('yauzl');
const yazl = require('yazl');
const { version } = require('../../package.json');
const { clean, bounded, validId: validEntryId, MAX_GAME_BYTES } = require('./campaignTools');
const { urlFor, validId, fail } = require('./assetService');

const ARCHIVE_VERSION = 2; // 1 : ancien export JSON, sans images
const MAX_MANIFEST = 2 * MAX_GAME_BYTES;
const MAX_ENTRIES = 10000;
const ASSET_URL = /^\/api\/assets\/([0-9a-f-]{36})\?roomId=/;
// Un dossier de premier niveau est toléré : beaucoup d'outils en ajoutent un en recompressant.
const MANIFEST = /^(?:[^/]+\/)?campagne\.json$/;
const IMAGE = /^(?:[^/]+\/)?images\/([0-9a-f-]{36})\.webp$/;

function assetIds(value, found = new Set()) {
  if (typeof value === 'string') { const id = value.match(ASSET_URL)?.[1]; if (id) found.add(id); }
  else if (value && typeof value === 'object') for (const item of Object.values(value)) assetIds(item, found);
  return found;
}
function mapUrls(value, replace) {
  if (typeof value === 'string') { const id = value.match(ASSET_URL)?.[1]; return id ? replace(id) : value; }
  if (Array.isArray(value)) return value.map(item => mapUrls(item, replace));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapUrls(item, replace)]));
  return value;
}
async function readEntry(zip, entry, limit) {
  if (entry.uncompressedSize > limit) throw fail(413, 'L’archive contient un fichier trop volumineux.');
  const stream = await promisify(zip.openReadStream.bind(zip))(entry);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw fail(413, 'L’archive contient un fichier trop volumineux.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function openZip(file) {
  const zip = await promisify(yauzl.open)(file, { lazyEntries: true, autoClose: false });
  try {
    if (zip.entryCount > MAX_ENTRIES) throw fail(400, 'L’archive contient trop de fichiers.');
    let manifest = null;
    const images = new Map();
    await new Promise((resolve, reject) => {
      zip.on('error', reject).on('end', resolve).on('entry', entry => {
        if (MANIFEST.test(entry.fileName)) manifest ||= entry;
        const id = entry.fileName.match(IMAGE)?.[1];
        if (id) images.set(id, entry);
        zip.readEntry();
      });
      zip.readEntry();
    });
    if (!manifest) throw fail(400, 'Ce fichier n’est pas une archive de campagne.');
    return { zip, manifest, images };
  } catch (error) { zip.close(); throw error; }
}

class ArchiveService {
  constructor({ roomManager, roomService, assetService, tools }) { Object.assign(this, { roomManager, roomService, assetService, tools }); }

  /** Rend un flux ZIP. Les images orphelines, le chat, les accès et les points de sauvegarde n'y sont pas. */
  async export(roomId) {
    const room = this.roomManager.getRoom(roomId);
    const content = { game: this.tools.gameOf(room), library: clean(room.library || []) };
    const zip = new yazl.ZipFile();
    // « foundry-lite » est l'ancien nom du projet. Il reste l'identifiant du format, déjà présent dans les archives.
    zip.addBuffer(Buffer.from(JSON.stringify({ format: 'foundry-lite', schemaVersion: ARCHIVE_VERSION, appVersion: version, name: room.id, exportedAt: new Date().toISOString(), ...content })), 'campagne.json');
    for (const id of assetIds(content)) {
      if (!validId(id) || !Object.hasOwn(room.assets || {}, id)) continue;
      const file = this.assetService.fileOf(id);
      try { await fs.access(file); } catch { console.error(`[Archive] Image absente du disque : ${id}`); continue; }
      zip.addFile(file, `images/${id}.webp`, { compress: false });
    }
    zip.end();
    return zip.outputStream;
  }

  async read(file) {
    const handle = await fs.open(file, 'r');
    const head = Buffer.alloc(2);
    try { await handle.read(head, 0, 2, 0); } finally { await handle.close(); }
    let archive = { images: new Map(), zip: null }, text;
    try {
      if (head.toString('latin1') === 'PK') {
        archive = await openZip(file);
        text = await readEntry(archive.zip, archive.manifest, MAX_MANIFEST);
      } else {
        if ((await fs.stat(file)).size > MAX_MANIFEST) throw fail(413, 'Fichier trop volumineux.');
        text = await fs.readFile(file);
      }
      let data;
      try { data = JSON.parse(text.toString('utf8')); } catch { throw fail(400, 'Ce fichier n’est pas une archive de campagne.'); }
      if (!data || typeof data !== 'object' || !data.game || !Number.isSafeInteger(data.schemaVersion) || data.schemaVersion < 1) throw fail(400, 'Ce fichier n’est pas une archive de campagne.');
      if (data.schemaVersion > ARCHIVE_VERSION) throw fail(400, 'Archive créée par une version plus récente de Bleu Donjon.');
      return { ...archive, data };
    } catch (error) { archive.zip?.close(); throw error.status ? error : fail(400, `Archive illisible : ${error.message}`); }
  }

  libraryOf(entries, existing) {
    if (entries === undefined) return [];
    if (!Array.isArray(entries)) throw fail(400, 'Bibliothèque invalide.');
    const known = new Set(existing.map(entry => entry.id));
    return entries.filter(entry => {
      if (!entry || !validEntryId(entry.id) || !['map', 'token', 'encounter'].includes(entry.type) || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 200 ||
        !entry.data || typeof entry.data !== 'object' || (entry.type === 'encounter') !== Array.isArray(entry.data)) throw fail(400, 'Bibliothèque invalide.');
      return !known.has(entry.id) && known.add(entry.id);
    }).map(({ id, type, name, data }) => bounded({ id, type, name, data: clean(data) }));
  }

  async applyTo(room, file, options = {}) {
    const { zip, images, data } = await this.read(file);
    const assets = {};
    try {
      const known = room.assets || {};
      const urls = new Map();
      let missing = 0, used = this.assetService.used(room);
      for (const id of assetIds([data.game, data.library])) {
        if (Object.hasOwn(known, id)) { urls.set(id, urlFor(room.id, id)); continue; } // déjà dans cette campagne
        if (!images.has(id)) { missing++; continue; }
        const buffer = await readEntry(zip, images.get(id), this.assetService.maxBytes);
        used += buffer.length;
        if (used > this.assetService.quota) throw fail(413, 'Les images de l’archive dépassent l’espace prévu par campagne (MEDIA_QUOTA_MB).');
        const asset = await this.assetService.importFile(buffer);
        assets[asset.id] = asset;
        urls.set(id, urlFor(room.id, asset.id));
      }
      const { game, library } = mapUrls({ game: data.game, library: data.library }, id => urls.get(id) || null);
      let result;
      try { result = await this.tools.applyGame(room, game, { ...options, assets, library: this.libraryOf(library, room.library || []) }); }
      catch (error) { throw error.code ? error : fail(error.status || 400, error.message); }
      return { result, missing };
    } catch (error) {
      await this.assetService.removeFiles(Object.keys(assets));
      throw error;
    } finally { zip?.close(); }
  }

  /** Remplace la partie en cours, après une copie de sauvegarde. */
  replace(roomId, file) { return this.applyTo(this.roomManager.getRoom(roomId), file); }

  /** Nouvelle campagne à partir d'une archive : rien ne reste si elle est refusée. */
  async create(name, identityId, file) {
    const roomId = String(name || '').trim();
    const room = await this.roomService.create(roomId, identityId, { save: false });
    try { return { name: roomId, ...await this.applyTo(room, file, { isNew: true }) }; }
    catch (error) { this.roomManager.rooms.delete(roomId); throw error; }
  }
}
module.exports = { ArchiveService };
