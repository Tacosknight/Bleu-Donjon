'use strict';
const express = require('express');
const fs = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { runExclusive } = require('../security/authorization');
const { handle, receiver, withFile, identified } = require('./http');
const { fail } = require('../services/assetService');
const { parseUvtt } = require('../services/uvttImport');
const { CELL } = require('../../public/js/shared/grid');
const Rooms = require('../../public/js/shared/rooms');
const { drawRooms } = require('../services/roomPainter');
const Loot = require('../rules/loot');
const srd = require('../rules/srd');
const { memberIdOf } = require('../rules/members');

const MAP_FILE_BYTES = 96 * 1024 * 1024;
const MAP_IMAGE = { maxBytes: 64 * 1024 * 1024, maxPixels: 120e6, maxSide: 6144 };

/** Campagnes hors partie : liste, archive, corbeille. Même identité que la connexion en direct. */
function createCampaignRouter(services, { incoming, updateCheck }) {
  const { roomManager, roomService, assetService, archives, chatLog, tools } = services;
  const router = express.Router();
  const upload = receiver(incoming, assetService.quota + 64 * 1024 * 1024);
  const uploadMap = receiver(incoming, MAP_FILE_BYTES);
  const member = (req, check, message) => {
    const roomId = req.query.roomId;
    const room = typeof roomId === 'string' && roomManager.rooms.get(roomId);
    // Même réponse que la campagne existe ou non.
    if (!room || !roomService.membership(roomId, req.identityId) || !check(room)) throw fail(403, message);
    return room;
  };
  const asGM = req => member(req, room => room.access.members[req.identityId].role === 'mj', 'Action réservée au MJ.');
  const asOwner = req => member(req, room => room.access.ownerId === req.identityId, 'Action réservée au propriétaire de la campagne.');

  router.use(['/campaigns', '/scenes', '/version'], identified(services));

  router.get('/version', handle(() => updateCheck()));

  router.get('/campaigns', handle(async req => ({
    campaigns: roomService.campaignsOf(req.identityId),
    deleted: (await roomManager.repository.listTrash()).filter(item => item.room.access?.ownerId === req.identityId)
      .map(({ key, id, deletedAt, expiresAt }) => ({ key, name: id, deletedAt, expiresAt }))
  })));

  router.get('/campaigns/archive', handle(async (req, res) => {
    const room = asGM(req);
    const stream = await runExclusive(services, () => archives.export(room.id));
    res.attachment(`${room.id} ${new Date().toISOString().slice(0, 10)}.zip`).type('application/zip');
    await pipeline(stream, res);
  }));

  router.post('/campaigns/import', handle(async (req, res) => {
    const replacing = req.query.roomId !== undefined;
    if (replacing) asGM(req); // avant de recevoir le fichier
    else if (services.internet.isRelayed(req) && !roomService.isMaster(req.identityId)) throw fail(403, 'Par Internet, on rejoint une table : seul un MJ de ce serveur peut en créer.');
    return withFile(upload, req, res, file => runExclusive(services, async () => {
      if (!replacing) { const { name, missing } = await archives.create(req.query.name, req.identityId, file); return { name, missing }; }
      const room = asGM(req);
      const { result, missing } = await archives.replace(room.id, req.identityId, file);
      services.live.restored(room.id, result);
      await tools.appendHistory(room.id, { actor: room.access.members[req.identityId].name || 'MJ', action: 'room:import' });
      return { name: room.id, missing };
    }));
  }));

  // Carte Universal VTT : une nouvelle scène, sans toucher à celle qui est en cours.
  router.post('/scenes/import', handle(async (req, res) => {
    asGM(req); // avant de recevoir le fichier
    const name = String(req.query.name || '').trim().slice(0, 80) || 'Carte importée';
    return withFile(uploadMap, req, res, async file => {
      const map = parseUvtt(await fs.readFile(file), { objects: req.query.objects !== '0' });
      return runExclusive(services, async () => {
        const room = asGM(req);
        const image = await assetService.store(room.id, req.identityId, map.image, MAP_IMAGE);
        const scale = map.cells.w * CELL / image.width;
        const warnings = [...map.warnings];
        if (image.reduced) warnings.push(`Image réduite à ${image.width} × ${image.height} pixels pour rester fluide.`);
        if (Math.abs(image.height * scale - map.cells.h * CELL) > CELL / 2) warnings.push('Les proportions de l’image ne correspondent pas à la grille annoncée : vérifiez le calage.');
        const scene = roomManager.addImportedScene(room.id, { ...map, name, backgroundUrl: image.url, background: { x: 0, y: 0, scale },
          lightingMode: req.query.night === '1' ? 'night' : 'day', start: null });
        await roomManager.persist(room.id);
        services.live.sceneAdded(room.id, scene);
        await tools.appendHistory(room.id, { actor: room.access.members[req.identityId].name || 'MJ', action: 'scene:import' });
        return { sceneId: scene.id, name, counts: map.counts, cells: map.cells, warnings };
      });
    });
  }));

  /** Créatures et objets 5E que cite un plan, lus avant de toucher à la campagne. */
  const stock = async (map, language) => {
    const lang = srd.languageOf(language), ids = new Set(map.rooms.flatMap(({ dwellers }) => dwellers?.creatures.map(({ id }) => id) || [])), chests = map.devices.map(({ loot }) => loot).filter(Boolean);
    try {
      const creatures = new Map(await Promise.all([...ids].map(async id => [id, srd.creatureNpc(await srd.find('creatures', id, lang), lang)])));
      const filled = new Map(await Promise.all(chests.map(async loot => [loot, await Loot.fill(loot, lang)])));
      return { creatures, goods: loot => filled.get(loot) };
    } catch (error) { throw fail(400, error.message); }
  };
  // Salles assemblées : une nouvelle scène, ou un ajout à la scène ouverte. L'image se dessine avant, sans retenir la table.
  router.post('/scenes/rooms', handle(async req => {
    asGM(req);
    const board = Rooms.readBoard(req.body?.board), add = req.body?.add;
    if (!board) throw fail(400, 'Ce plan est illisible.');
    const map = Rooms.build(board), { creatures, goods } = await stock(map, req.body.language), file = await drawRooms(map, { clear: Boolean(add), directory: incoming });
    try {
      return await runExclusive(services, async () => {
        const room = asGM(req), name = String(req.body.name || '').trim().slice(0, 80) || 'Lieu assemblé';
        const image = await assetService.addFile(room, file, { name, by: memberIdOf(room.id, req.identityId) });
        const content = { map, name, notes: req.body.notes, imageUrl: assetService.urlOf(room.id, image.id), creatures, goods };
        const captured = add && services.undo.capture('rooms:add', {}, room, req.identityId);
        let scene;
        try { scene = add ? roomManager.addRooms(room.id, { ...content, at: add, sceneId: req.body.sceneId }) : roomManager.addRoomsScene(room.id, { ...content, board, night: req.body.night === true }); }
        catch (error) { delete room.assets[image.id]; await assetService.removeFiles([image.id]); throw fail(400, error.message); }
        if (captured) services.undo.commit(captured, { success: true }, room, req.identityId);
        await roomManager.persist(room.id);
        if (add) services.live.refresh(room.id); else services.live.sceneAdded(room.id, scene);
        await tools.appendHistory(room.id, { actor: room.access.members[req.identityId].name || 'MJ', action: add ? 'rooms:add' : 'rooms:scene' });
        return { sceneId: scene.id, name };
      });
    } finally { await fs.rm(file, { force: true }); }
  }));

  router.delete('/campaigns', handle(async req => {
    asOwner(req);
    return runExclusive(services, async () => {
      const { id } = asOwner(req);
      await chatLog.settle(id);
      await roomManager.deleteRoom(id);
      chatLog.forget(id);
      await services.live.close(id, 'Cette campagne a été supprimée par son propriétaire.');
    });
  }));

  router.post('/campaigns/restore', handle(req => runExclusive(services, async () => {
    const item = (await roomManager.repository.listTrash()).find(entry => entry.key === req.body?.key && entry.room.access?.ownerId === req.identityId);
    if (!item) throw fail(404, 'Campagne introuvable dans la corbeille.');
    if (await roomManager.repository.exists(item.id)) throw fail(409, `Une campagne « ${item.id} » existe déjà.`);
    const room = await roomManager.restoreRoom(item.key);
    await services.library.absorb(room);
    return { name: room.id };
  })));

  return router;
}
module.exports = { createCampaignRouter };
