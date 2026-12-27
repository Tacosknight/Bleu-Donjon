'use strict';
const express = require('express');
const { pipeline } = require('node:stream/promises');
const { runExclusive } = require('../security/authorization');
const { handle, receiver, withFile, identified } = require('./http');

/** Bibliothèque du MJ : chacun n'atteint que la sienne, quelle que soit la campagne ouverte. */
function createLibraryRouter(services, { incoming }) {
  const { library, archives } = services;
  const router = express.Router();
  const upload = receiver(incoming, library.quota + 64 * 1024 * 1024);
  router.use(identified(services));

  router.get('/images/:id', handle(async (req, res) => {
    const image = await library.image(req.identityId, req.params.id);
    res.set('Cache-Control', 'private, max-age=604800, immutable').set('Vary', 'Cookie').type('image/webp').send(image);
  }));
  router.get('/archive', handle(async (req, res) => {
    const stream = await runExclusive(services, () => archives.exportLibrary(req.identityId));
    res.attachment(`Bibliothèque ${new Date().toISOString().slice(0, 10)}.zip`).type('application/zip');
    await pipeline(stream, res);
  }));
  router.post('/import', handle((req, res) => withFile(upload, req, res, file => runExclusive(services, () => archives.importLibrary(req.identityId, file)))));
  return router;
}
module.exports = { createLibraryRouter };
