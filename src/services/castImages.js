'use strict';
/** Images montrées par un sort depuis le démarrage : ceux qui l'ont vu partir peuvent les lire. */
class CastImages {
  constructor() { this.rooms = new Map(); }
  show(roomId, url) { if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Set()); this.rooms.get(roomId).add(url); }
  has(roomId, url) { return Boolean(this.rooms.get(roomId)?.has(url)); }
  close(roomId) { this.rooms.delete(roomId); }
}
module.exports = { CastImages };
