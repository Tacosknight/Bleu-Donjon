'use strict';
const express = require('express');
const srd = require('../rules/srd');
const { handle } = require('./http');

/** Contenu 5E, public et identique pour tous : compressé une fois, puis gardé par le navigateur. */
function createSrdRouter() {
  const router = express.Router();
  router.get('/:language', handle(async (req, res) => {
    const { language } = req.params;
    if (!srd.LANGUAGES.includes(language)) return res.status(404).json({ success: false, error: 'Contenu 5E introuvable.' });
    const { raw, packed, etag } = await srd.file(language);
    res.set({ 'Cache-Control': 'no-cache', 'Content-Type': 'application/json; charset=utf-8', ETag: etag, Vary: 'Accept-Encoding' });
    if (req.get('If-None-Match')?.includes(etag)) return res.status(304).end();
    if (req.acceptsEncodings('gzip')) res.set('Content-Encoding', 'gzip').end(packed);
    else res.end(raw);
  }));
  return router;
}
module.exports = { createSrdRouter };
