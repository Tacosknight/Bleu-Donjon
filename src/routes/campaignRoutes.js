'use strict';
const express = require('express');
const fs = require('node:fs/promises');
const multer = require('multer');
const { pipeline } = require('node:stream/promises');
const { runExclusive } = require('../security/authorization');
const { fail } = require('../services/assetService');
const { parseUvtt } = require('../services/uvttImport');
const { CELL } = require('../../public/js/shared/grid');

const MAP_FILE_BYTES = 96 * 1024 * 1024;
const MAP_IMAGE = { maxBytes: 64 * 1024 * 1024, maxPixels: 120e6, maxSide: 6144 };

/** Campagnes hors partie : liste, archive, corbeille. Même identité que la connexion en direct. */
function createCampaignRouter(services, { incoming, updateCheck }) {
  const { roomManager, roomService, sessions, assetService, archives, chatLog, tools } = services;
  const router = express.Router();
  const receiver = fileSize => multer({ dest: incoming, limits: { fileSize, files: 1, fields: 0, parts: 1 } }).single('file');
  const upload = receiver(assetService.quota + 64 * 1024 * 1024);
  const uploadMap = receiver(MAP_FILE_BYTES);
  /** Reçoit le fichier, le confie à `action`, puis l'efface. */
  const withFile = async (receive, req, res, action) => {
    await new Promise((resolve, reject) => receive(req, res, error => error ? reject(error) : resolve()));
    if (!req.file) throw fail(400, 'Fichier manquant.');
    try { return await action(req.file.path); }
    finally { await fs.rm(req.file.path, { force: true }); }
  };

  const handle = action => async (req, res) => {
    try {
      const result = await action(req, res);
      if (!res.headersSent) res.json({ success: true, ...result });
    } catch (error) {
      if (res.headersSent) return res.destroy(error);
      const status = error.status || (error.code === 'LIMIT_FILE_SIZE' ? 413 : error.code?.startsWith?.('LIMIT_') ? 400 : 500);
      if (status === 500) console.error('[Campagnes]', error);
      res.status(status).json({ success: false, error: status === 500 ? 'Erreur serveur' : error.message });
    }
  };
  const member = (req, check, message) => {
    const roomId = req.query.roomId;
    const room = typeof roomId === 'string' && roomManager.rooms.get(roomId);
    // Même réponse que la campagne existe ou non.
    if (!room || !roomService.membership(roomId, req.identityId) || !check(room)) throw fail(403, message);
    return room;
  };
  const asGM = req => member(req, room => room.access.members[req.identityId].role === 'mj', 'Action réservée au MJ.');
  const asOwner = req => member(req, room => room.access.ownerId === req.identityId, 'Action réservée au propriétaire de la campagne.');

  router.use(['/campaigns', '/scenes', '/version'], (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    req.identityId = sessions.fromRequest(req);
    if (!req.identityId) return res.status(401).json({ success: false, error: 'Authentification requise' });
    if (services.closing) return res.status(503).json({ success: false, error: 'Arrêt du serveur en cours.' });
    next();
  });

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
    return withFile(upload, req, res, file => runExclusive(services, async () => {
      if (!replacing) { const { name, missing } = await archives.create(req.query.name, req.identityId, file); return { name, missing }; }
      const room = asGM(req);
      const { result, missing } = await archives.replace(room.id, file);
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
    return { name: (await roomManager.restoreRoom(item.key)).id };
  })));

  return router;
}
module.exports = { createCampaignRouter };
