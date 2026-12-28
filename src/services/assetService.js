'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { projectMap } = require('../security/projections');
const { memberIdOf } = require('../rules/members');
const { accessOf, pagesOf } = require('../state/journal');
const { assetIds } = require('./imageUrls');

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_QUOTA = 200 * 1024 * 1024;
const validId = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const urlFor = (roomId, id) => `/api/assets/${id}?roomId=${encodeURIComponent(roomId)}`;
function fail(status, message) { const error = new Error(message); error.status = status; return error; }

class AssetService {
  constructor({ directory, roomManager, roomService, shown = null, maxBytes = DEFAULT_MAX_BYTES, maxPixels = 40e6, quota = DEFAULT_QUOTA, casts = null }) {
    if (!directory || !roomManager || !roomService || ![maxBytes, maxPixels, quota].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('Configuration des assets invalide');
    Object.assign(this, { directory: path.resolve(directory), roomManager, roomService, shown, casts, maxBytes, maxPixels, quota });
    this.queue = Promise.resolve();
  }
  async init() { await fs.mkdir(this.directory, { recursive: true, mode: 0o700 }); }
  authorize(roomId, identityId, writing = true) {
    if (typeof roomId !== 'string' || !roomId || typeof identityId !== 'string' || !identityId) throw fail(403, 'Accès refusé');
    // getRoom creates rooms; never use it for an untrusted ID.
    const room = this.roomManager.rooms.get(roomId);
    const member = room && this.roomService.membership(roomId, identityId);
    if (!room || !member || (writing && !['mj', 'player'].includes(member.role))) throw fail(403, 'Accès refusé');
    return { room, member };
  }
  async upload(roomId, identityId, file, name) {
    const task = this.queue.catch(() => {}).then(() => this.uploadInternal(roomId, identityId, file, name));
    this.queue = task;
    return task;
  }
  async uploadInternal(roomId, identityId, file, name) {
    const { assetId, url } = await this.store(roomId, identityId, file?.buffer, { name });
    return { assetId, url };
  }
  /** `maxSide` : au-delà, l'image est réduite. Rend aussi ses dimensions finales. */
  async store(roomId, identityId, buffer, { maxBytes = this.maxBytes, maxPixels = this.maxPixels, maxSide, name } = {}) {
    const { room } = this.authorize(roomId, identityId);
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw fail(400, 'Image manquante');
    if (buffer.length > maxBytes) throw fail(413, 'Image trop volumineuse');
    let output, info, reduced = false;
    try {
      const image = sharp(buffer, { limitInputPixels: maxPixels, animated: true, failOn: 'warning' });
      const meta = await image.metadata();
      if (!['png', 'jpeg', 'webp'].includes(meta.format) || (meta.pages || 1) !== 1 || !meta.width || !meta.height || meta.width * meta.height > maxPixels) throw new Error('unsupported');
      reduced = Boolean(maxSide) && Math.max(meta.width, meta.height) > maxSide;
      const oriented = reduced ? image.rotate().resize({ width: maxSide, height: maxSide, fit: 'inside' }) : image.rotate();
      ({ data: output, info } = await oriented.webp().toBuffer({ resolveWithObject: true }));
    } catch (_) { throw fail(400, 'Image invalide, animée ou non prise en charge'); }
    // Check again after decoding in case membership changed during the await.
    this.authorize(roomId, identityId);
    const assets = room.assets || (room.assets = {});
    if (this.used(room) + output.length > this.quota) throw fail(413, 'Quota de campagne dépassé');
    const id = randomUUID();
    const filename = `${id}.webp`;
    const target = path.join(this.directory, filename);
    await fs.writeFile(target, output, { flag: 'wx', mode: 0o600 });
    assets[id] = { id, size: output.length, contentType: 'image/webp', createdAt: new Date().toISOString(), by: memberIdOf(room.id, identityId), ...(typeof name === 'string' && name.trim() && { name: name.trim().slice(0, 80) }) };
    try { await this.roomManager.persist(roomId); }
    catch (error) { delete assets[id]; await fs.rm(target, { force: true }); throw error; }
    return { assetId: id, url: urlFor(roomId, id), width: info.width, height: info.height, reduced };
  }
  async get(roomId, identityId, id) {
    const { room, member } = this.authorize(roomId, identityId, false);
    if (!validId(id) || !Object.hasOwn(room.assets || {}, id)) throw fail(404, 'Asset introuvable');
    if (member.role !== 'mj' && !this.visible(room, { role: member.role, identityId }, urlFor(roomId, id))) throw fail(404, 'Asset introuvable');
    try { return await fs.readFile(path.join(this.directory, `${id}.webp`)); }
    catch (error) { if (error.code === 'ENOENT') throw fail(404, 'Asset introuvable'); throw error; }
  }
  used(room) {
    // Images et sons partagent l'espace de la campagne.
    return [...Object.values(room.assets || {}), ...(room.sounds?.list || [])].reduce((total, asset) => total + (Number.isSafeInteger(asset?.size) && asset.size >= 0 ? asset.size : this.quota), 0);
  }
  fileOf(id) { if (!validId(id)) throw new Error('Identifiant invalide'); return path.join(this.directory, `${id}.webp`); }
  urlOf(roomId, id) { return urlFor(roomId, id); }
  /** Copie dans la campagne une image déjà vérifiée ; la campagne reste à enregistrer. Rend null si le fichier manque. */
  async addFile(room, file, extra = {}) {
    let size;
    try { ({ size } = await fs.stat(file)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    if (this.used(room) + size > this.quota) throw fail(413, 'Quota de campagne dépassé. Nettoyez les images inutilisées.');
    const id = randomUUID();
    await fs.copyFile(file, this.fileOf(id), fs.constants.COPYFILE_EXCL);
    return (room.assets ||= {})[id] = { id, size, contentType: 'image/webp', createdAt: new Date().toISOString(), ...extra };
  }
  /** Image venue d'une archive : vérifiée, puis gardée telle quelle pour ne pas la dégrader. */
  async importFile(buffer, fileOf = id => this.fileOf(id)) {
    try {
      const image = sharp(buffer, { limitInputPixels: this.maxPixels, animated: true, failOn: 'warning' });
      const meta = await image.metadata();
      if (meta.format !== 'webp' || (meta.pages || 1) !== 1 || !meta.width || !meta.height) throw new Error('unsupported');
      await image.stats();
    } catch (_) { throw fail(400, 'L’archive contient une image invalide.'); }
    const id = randomUUID();
    await fs.writeFile(fileOf(id), buffer, { flag: 'wx', mode: 0o600 });
    return { id, size: buffer.length, contentType: 'image/webp', createdAt: new Date().toISOString() };
  }
  async removeFiles(ids) { for (const id of ids) if (validId(id)) await fs.rm(this.fileOf(id), { force: true }); }
  visible(room, viewer, url) {
    if (this.shown?.for(room, viewer)?.url === url || this.casts?.has(room.id, url)) return true;
    const illustrates = actor => (actor.spells || []).some(spell => spell.imageUrl === url);
    if (viewer.role !== 'screen') {
      if (pagesOf(room).some(page => page.image === url && accessOf(room, viewer, page))) return true;
      // Celle qu'on vient d'envoyer soi-même, avant de l'avoir placée.
      const [id] = assetIds(url);
      if (id && room.assets?.[id]?.by === memberIdOf(room.id, viewer.identityId)) return true;
    }
    const map = projectMap(room, viewer);
    if (map.backgroundUrl === url) return true;
    const own = (room.characters || []).filter(c => c.ownerId === viewer.identityId);
    if (own.some(c => [c.image, c.imageUrl, c.portrait, c.portraitUrl, c.avatar, c.avatarUrl].includes(url) || illustrates(c) || (c.forms || []).some(form => form.imageUrl === url))) return true;
    if ((map.tokens || []).some(t => [t.image, t.imageUrl].includes(url))) return true;
    // Character inventories are already shared in the player character projection.
    if ((room.characters || []).some(c => [c.imageUrl, c.portraitUrl, ...(c.inventory || []).map(item => item.imgUrl)].includes(url))) return true;
    if (viewer.role !== 'screen' && [...(room.sheets?.npcs || []), ...room.characters].some(actor => actor.sheetShared && (illustrates(actor) || (actor.portraitUrl === url && actor.slot === undefined)))) return true;
    if ([...(map.props || []), ...(map.images || []), ...(map.spells || [])].some(item => item.imageUrl === url)) return true;
    return (room.investigation?.clues || []).some(c => !c.hidden && !c.isSealed && c.image === url);
  }
}

module.exports = { AssetService, urlFor, validId, fail, DEFAULT_MAX_BYTES, DEFAULT_QUOTA };
