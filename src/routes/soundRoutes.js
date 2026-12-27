'use strict';
const express = require('express');
const path = require('node:path');
const fs = require('node:fs/promises');
const { runExclusive } = require('../security/authorization');
const { handle, receiver, withFile, identified } = require('./http');
const { fail } = require('../services/assetService');
const { MAX_SOUND_BYTES } = require('../services/soundService');

/** Envoi d'un son par le MJ, et lecture par ceux qui doivent l'entendre. */
function createSoundRouter(services, { incoming }) {
  const { roomManager, roomService, sounds } = services;
  const router = express.Router();
  const upload = receiver(incoming, MAX_SOUND_BYTES);
  const member = req => {
    const roomId = req.query.roomId, room = typeof roomId === 'string' && roomManager.rooms.get(roomId);
    const role = room && roomService.membership(roomId, req.identityId)?.role;
    if (!role) throw fail(403, 'Accès refusé');
    return { room, role };
  };
  const asGM = req => { const { room, role } = member(req); if (role !== 'mj') throw fail(403, 'Action réservée au MJ.'); return room; };
  router.use(identified(services));

  router.post('/', handle(async (req, res) => {
    asGM(req); // avant de recevoir le fichier
    return withFile(upload, req, res, async file => {
      const buffer = await fs.readFile(file);
      return runExclusive(services, async () => {
        const room = asGM(req);
        const { id } = await sounds.add(room, buffer, { name: req.query.name, kind: req.query.kind, duration: req.query.duration });
        services.live.refresh(room.id);
        return { soundId: id };
      });
    });
  }));
  router.get('/:id', handle((req, res) => {
    const { room, role } = member(req), { file, type } = sounds.open(room, role, req.params.id);
    // Un son ne change jamais sous le même identifiant. Les plages d'octets permettent de reprendre en cours de musique.
    res.set('Cache-Control', 'private, max-age=604800, immutable').set('Vary', 'Cookie').type(type);
    return new Promise((resolve, reject) => res.sendFile(path.basename(file), { root: path.dirname(file), cacheControl: false }, error => {
      if (!error || res.headersSent) resolve(); // lecture interrompue par le navigateur : normal
      else reject(error.status === 404 ? fail(404, 'Son introuvable.') : error);
    }));
  }));
  return router;
}
module.exports = { createSoundRouter };
