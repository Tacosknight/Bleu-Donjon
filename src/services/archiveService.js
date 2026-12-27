'use strict';
// Archive portable : campagne.json (partie et réglages, ou bibliothèque) et images/.
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const yauzl = require('yauzl');
const yazl = require('yazl');
const { version } = require('../../package.json');
const { MAX_GAME_BYTES } = require('./campaignTools');
const { assetIds, mapUrls } = require('./imageUrls');
const { urlFor, validId, fail } = require('./assetService');
const { MAX_SOUNDS, MAX_SOUND_BYTES, importPlaylists } = require('./soundService');

const ARCHIVE_VERSION = 2; // 1 : ancien export JSON, sans images
const MAX_MANIFEST = 2 * MAX_GAME_BYTES;
const MAX_ENTRIES = 10000;
// Un dossier de premier niveau est toléré : beaucoup d'outils en ajoutent un en recompressant.
const MANIFEST = /^(?:[^/]+\/)?campagne\.json$/;
const SOUND = /^(?:[^/]+\/)?sons\/([0-9a-f-]{36})\.(?:mp3|ogg|wav|m4a)$/;
const IMAGE = /^(?:[^/]+\/)?images\/([0-9a-f-]{36})\.webp$/;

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
    const images = new Map(), sounds = new Map();
    await new Promise((resolve, reject) => {
      zip.on('error', reject).on('end', resolve).on('entry', entry => {
        if (MANIFEST.test(entry.fileName)) manifest ||= entry;
        const id = entry.fileName.match(IMAGE)?.[1];
        if (id) images.set(id, entry);
        const sound = entry.fileName.match(SOUND)?.[1];
        if (sound) sounds.set(sound, entry);
        zip.readEntry();
      });
      zip.readEntry();
    });
    if (!manifest) throw fail(400, 'Ce fichier n’est pas une archive de campagne.');
    return { zip, manifest, images, sounds };
  } catch (error) { zip.close(); throw error; }
}

class ArchiveService {
  constructor({ roomManager, roomService, assetService, tools, library, sounds }) { Object.assign(this, { roomManager, roomService, assetService, tools, library, sounds }); }

  /** Flux ZIP : les données, et les images qu'elles citent. `fileOf` rend le chemin d'une image, ou rien. */
  async pack(content, fileOf, extra = []) {
    const zip = new yazl.ZipFile();
    // « foundry-lite » est l'ancien nom du projet. Il reste l'identifiant du format, déjà présent dans les archives.
    zip.addBuffer(Buffer.from(JSON.stringify({ format: 'foundry-lite', schemaVersion: ARCHIVE_VERSION, appVersion: version, exportedAt: new Date().toISOString(), ...content })), 'campagne.json');
    for (const id of assetIds(content)) {
      const file = validId(id) && fileOf(id);
      if (!file) continue;
      try { await fs.access(file); } catch { console.error(`[Archive] Image absente du disque : ${id}`); continue; }
      zip.addFile(file, `images/${id}.webp`, { compress: false });
    }
    for (const { file, name } of extra) {
      try { await fs.access(file); } catch { console.error(`[Archive] Son absent du disque : ${name}`); continue; }
      zip.addFile(file, name, { compress: false });
    }
    zip.end();
    return zip.outputStream;
  }
  /** Les images orphelines, le chat, les accès, les points de sauvegarde et la bibliothèque du MJ n'y sont pas. */
  export(roomId) {
    const room = this.roomManager.getRoom(roomId);
    const game = this.tools.gameOf(room);
    // Les droits individuels désignent des participants de cette table : ils n'ont pas de sens ailleurs.
    for (const page of game.journal?.pages || []) { page.rights.members = {}; delete page.authorId; }
    for (const scene of game.scenes) for (const token of scene.tokens || []) if (token.visibleTo) token.visibleTo = [];
    const { list, ...settings } = this.sounds.of(room);
    const sounds = { ...settings, list: list.map(({ id, name, kind, duration }) => ({ id, name, kind, duration })) };
    return this.pack({ name: room.id, game, ...((list.length || settings.playlists.length) && { sounds }) }, id => Object.hasOwn(room.assets || {}, id) && this.assetService.fileOf(id),
      list.map(sound => ({ file: this.sounds.fileOf(sound), name: `sons/${sound.id}.${sound.format}` })));
  }

  async read(file) {
    const handle = await fs.open(file, 'r');
    const head = Buffer.alloc(2);
    try { await handle.read(head, 0, 2, 0); } finally { await handle.close(); }
    let archive = { images: new Map(), sounds: new Map(), zip: null }, text;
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
      if (!data || typeof data !== 'object' || !(data.game || data.library) || !Number.isSafeInteger(data.schemaVersion) || data.schemaVersion < 1) throw fail(400, 'Ce fichier n’est pas une archive de campagne.');
      if (data.schemaVersion > ARCHIVE_VERSION) throw fail(400, 'Archive créée par une version plus récente de Bleu Donjon.');
      return { ...archive, data };
    } catch (error) { archive.zip?.close(); throw error.status ? error : fail(400, `Archive illisible : ${error.message}`); }
  }

  /** Lit une image de l'archive, vérifiée. Rend null si elle n'y est pas. */
  imageReader({ zip, images }) {
    return async (id, fileOf) => images.has(id) ? this.assetService.importFile(await readEntry(zip, images.get(id), this.assetService.maxBytes), fileOf) : null;
  }

  /** Sons de l'archive ajoutés à ceux de la campagne. `added` retient les fichiers écrits, à effacer en cas d'échec. */
  async readSounds(room, archive, added, reserved) {
    const { data, zip } = archive, entries = Array.isArray(data.sounds?.list) ? data.sounds.list : [];
    const playlists = Array.isArray(data.sounds?.playlists) ? data.sounds.playlists : [];
    if (!entries.length && !playlists.length) return { missing: 0 };
    const current = this.sounds.of(room);
    if (current.list.length + entries.length > MAX_SOUNDS) throw fail(400, `${MAX_SOUNDS} sons maximum par campagne.`);
    let missing = 0;
    const ids = new Map(); // identifiant dans l'archive → dans cette campagne
    for (const item of entries) {
      if (current.list.some(sound => sound.id === item?.id)) { ids.set(item.id, item.id); continue; } // déjà dans cette campagne
      if (!archive.sounds.has(item?.id)) { missing++; continue; }
      const sound = await this.sounds.store(room, await readEntry(zip, archive.sounds.get(item.id), MAX_SOUND_BYTES), item, reserved);
      ids.set(item.id, sound.id);
      added.push(sound);
      reserved += sound.size;
    }
    const list = [...current.list, ...added];
    // Les scènes désignent leur liste de lecture par son identifiant : il est conservé.
    return { missing, ids, sounds: { ...current, list, playlists: importPlaylists(current.playlists, playlists, ids, list) } };
  }

  async applyTo(room, identityId, file, options = {}) {
    const archive = await this.read(file);
    const { data } = archive, readImage = this.imageReader(archive);
    const assets = {}, addedSounds = [];
    try {
      if (!data.game) throw fail(400, 'Cette archive ne contient qu’une bibliothèque. Importez-la depuis la bibliothèque.');
      // Les modèles rejoignent la bibliothèque du MJ ; ils n'y restent pas si la partie est refusée.
      return await this.library.receive(identityId, data.library, readImage, async () => {
        const known = room.assets || {};
        const urls = new Map();
        let missing = 0, used = this.assetService.used(room);
        for (const id of assetIds(data.game)) {
          if (Object.hasOwn(known, id)) { urls.set(id, urlFor(room.id, id)); continue; } // déjà dans cette campagne
          const asset = await readImage(id);
          if (!asset) { missing++; continue; }
          assets[asset.id] = asset;
          used += asset.size;
          if (used > this.assetService.quota) throw fail(413, 'Les images de l’archive dépassent l’espace prévu par campagne (MEDIA_QUOTA_MB).');
          urls.set(id, urlFor(room.id, asset.id));
        }
        const heard = await this.readSounds(room, archive, addedSounds, used - this.assetService.used(room));
        missing += heard.missing;
        const game = mapUrls(data.game, id => urls.get(id) || null);
        // Un son importé a pu changer d'identifiant.
        for (const actor of [game.characters, game.sheets?.npcs].filter(Array.isArray).flat()) for (const spell of Array.isArray(actor?.spells) ? actor.spells : []) if (spell?.soundId) spell.soundId = heard.ids?.get(spell.soundId) || null;
        try { return { result: await this.tools.applyGame(room, game, { ...options, assets, ...(heard.sounds && { sounds: heard.sounds }) }), missing }; }
        catch (error) { throw error.code ? error : fail(error.status || 400, error.message); }
      }).then(({ result, missing }) => ({ ...result, missing: result.missing + missing }));
    } catch (error) {
      await this.assetService.removeFiles(Object.keys(assets));
      await this.sounds.removeFiles(addedSounds);
      throw error;
    } finally { archive.zip?.close(); }
  }

  /** Remplace la partie en cours, après une copie de sauvegarde. */
  replace(roomId, identityId, file) { return this.applyTo(this.roomManager.getRoom(roomId), identityId, file); }

  /** Nouvelle campagne à partir d'une archive : rien ne reste si elle est refusée. */
  async create(name, identityId, file) {
    const roomId = String(name || '').trim();
    const room = await this.roomService.create(roomId, identityId, { save: false });
    try { return { name: roomId, ...await this.applyTo(room, identityId, file, { isNew: true }) }; }
    catch (error) { this.roomManager.rooms.delete(roomId); throw error; }
  }

  /** Bibliothèque seule, pour une autre installation. Accepte aussi les modèles d'une archive de campagne. */
  exportLibrary(identityId) {
    const { entries, images } = this.library.of(identityId);
    return this.pack({ library: entries }, id => Object.hasOwn(images, id) && this.library.fileOf(id));
  }
  async importLibrary(identityId, file) {
    const archive = await this.read(file);
    try { const { added, missing } = await this.library.receive(identityId, archive.data.library, this.imageReader(archive)); return { added, missing }; }
    finally { archive.zip?.close(); }
  }
}
module.exports = { ArchiveService };
