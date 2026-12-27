'use strict';
// Images d'une campagne : où elles servent, et lesquelles ne servent plus à rien.
const { assetIds } = require('./imageUrls');
const { urlFor, fail } = require('./assetService');

const RECENT = 10 * 60000; // peut-être en cours d'ajout sur un autre écran

class ImageCleaner {
  constructor({ roomManager, assetService, undo, shown }) { Object.assign(this, { roomManager, assetService, undo, shown }); }

  async uses(room) {
    const uses = new Map();
    const note = (value, label) => { for (const id of assetIds(value)) uses.set(id, (uses.get(id) || new Set()).add(label)); };
    for (const scene of room.scenes || []) note(scene, scene.name || 'Scène');
    for (const hero of room.characters || []) note(hero, hero?.name || 'Héros');
    note(room.investigation, 'Enquête');
    note(room.journal, 'Journal');
    for (const npc of room.sheets?.npcs || []) note(npc, npc.name);
    note(this.shown.get(room.id)?.url, 'Montrée à la table');
    const saved = new Set();
    for (const snapshot of room.snapshots || []) assetIds(snapshot.game, saved);
    for (const { id } of await this.roomManager.repository.listBackups(room.id)) {
      const { assets, snapshots, ...content } = await this.roomManager.repository.readBackup(room.id, id).catch(error => {
        console.error(`[Images] copie automatique ${id} : ${error.message}`);
        throw fail(500, 'Une copie automatique est illisible : impossible de savoir quelles images elle utilise.');
      });
      assetIds(content, saved);
    }
    return { uses, saved };
  }
  async list(roomId) {
    const room = this.roomManager.getRoom(roomId);
    const { uses, saved } = await this.uses(room);
    const images = Object.values(room.assets || {}).map(({ id, name, size, createdAt }) => ({
      id, url: urlFor(room.id, id), name: name || null, size, createdAt, uses: [...uses.get(id) || []], saved: saved.has(id),
      recent: Date.now() - Date.parse(createdAt) < RECENT
    })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { images, used: this.assetService.used(room), quota: this.assetService.quota };
  }
  /** `ids` : images choisies à la main. Sans choix : toutes celles dont plus rien ne se sert, sauvegardes comprises. */
  async remove(roomId, ids) {
    const room = this.roomManager.getRoom(roomId);
    const { images } = await this.list(roomId);
    if (ids !== undefined && !Array.isArray(ids)) throw fail(400, 'Images invalides.');
    const chosen = images.filter(image => ids ? ids.includes(image.id) : !image.uses.length && !image.saved && !image.recent);
    const busy = chosen.find(image => image.uses.length);
    if (busy) throw fail(409, `Image encore utilisée : ${busy.uses.join(', ')}.`);
    if (!chosen.length) return { removed: 0, freed: 0, ...await this.list(roomId) };
    const before = room.assets;
    room.assets = Object.fromEntries(Object.entries(before).filter(([id]) => !chosen.some(image => image.id === id)));
    try { await this.roomManager.persist(room.id); }
    catch (error) { room.assets = before; throw error; }
    this.undo.forget(room.id); // annuler pourrait rappeler un pion dont l'image vient de partir
    await this.assetService.removeFiles(chosen.map(image => image.id));
    return { removed: chosen.length, freed: chosen.reduce((total, image) => total + image.size, 0), ...await this.list(roomId) };
  }
}
module.exports = { ImageCleaner };
