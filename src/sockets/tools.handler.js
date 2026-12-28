'use strict';

// The caller must register these handlers behind the application's central guard and
// supply its viewer-projecting io adapter. Client-supplied roles are never trusted.
function registerTools(io, socket, { roomManager, tools, library, images }) {
  if (!roomManager || !tools) throw new Error('Dépendances manquantes');
  const me = () => socket.data.identityId;
  const room = id => roomManager.getRoom(id);
  const events = {
    'room:snapshot:list': [true, (r) => tools.listSnapshots(r)],
    'room:snapshot:create': [true, (r, d) => tools.createSnapshot(r, d.name)],
    'room:snapshot:delete': [true, (r, d) => tools.deleteSnapshot(r, d.snapshotId)],
    'room:snapshot:restore': [true, (r, d) => tools.restoreSnapshot(r, d.snapshotId)],
    'room:backup:list': [true, r => tools.listBackups(r)],
    'room:backup:restore': [true, (r, d) => tools.restoreBackup(r, d.backupId)],
    'history:list': [false, (r, d, gm) => tools.listHistory(r, { offset: d.offset, limit: d.limit, isGM: gm })],
    'scene:duplicate': [true, (r, d) => tools.duplicateScene(r, d.sceneId, d.name)],
    'library:list': [true, () => library.list(me())],
    'library:table': [true, (_r, d) => library.table(me(), d.id)],
    'library:create': [true, (r, d) => library.create(me(), room(r), d)],
    'library:update': [true, (r, d) => library.update(me(), d.id, d.fields, room(r))],
    'library:delete': [true, (_r, d) => library.remove(me(), d.id)],
    'library:instantiate': [true, (r, d) => library.instantiate(me(), room(r), d.id, d)],
    'images:list': [true, r => images.list(r)],
    'images:delete': [true, (r, d) => images.remove(r, d.ids)],
    'room:export': [true, r => tools.exportGame(r)],
    'room:import': [true, (r, d) => tools.importGame(r, d.archive)]
  };
  const mutations = new Set(['room:snapshot:create', 'room:snapshot:delete', 'room:snapshot:restore', 'room:backup:restore', 'scene:duplicate', 'library:instantiate', 'images:delete', 'room:import']);
  for (const [event, [requiresGM, run]] of Object.entries(events)) {
    socket.on(event, async (data, callback) => {
      try {
        const d = data && typeof data === 'object' ? data : {};
        const roomId = socket.data?.roomId;
        if (!roomId || (d.roomId && d.roomId !== roomId)) throw new Error('Salle non autorisée');
        const gm = ['mj', 'gm'].includes(socket.data?.user?.role);
        if (requiresGM && !gm) throw new Error('Action réservée au MJ');
        const result = await run(roomId, d, gm);
        if (event === 'room:snapshot:restore' || event === 'room:backup:restore' || event === 'room:import') {
          io.to(roomId).emit('room:restored', { roomId, ...result });
        }
        const added = event === 'scene:duplicate' ? result : event === 'library:instantiate' && result.type === 'map' ? result.result : null;
        if (added) io.to(roomId).emit('scene:created', { scene: added, ...roomManager.getScenes(roomId) });
        if (mutations.has(event)) {
          await tools.appendHistory(roomId, { actor: socket.data.user.username || socket.id, action: event, audience: 'gm' });
        }
        if (typeof callback === 'function') callback({ success: true, result });
      } catch (error) {
        if (typeof callback === 'function') callback({ success: false, error: error.message });
      }
    });
  }
}
module.exports = registerTools;
module.exports.registerTools = registerTools;
