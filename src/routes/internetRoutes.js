'use strict';
const express = require('express');
const { handle, identified } = require('./http');
const { isLoopback } = require('../services/internetService');
const { fail } = require('../services/assetService');

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const nameOf = address => { try { return new URL(address).hostname; } catch { return ''; } };

/** Ouvrir ou fermer la table sur Internet : réservé à un MJ assis devant l'ordinateur du serveur. */
function createInternetRouter(services, { inContainer = false } = {}) {
  const { internet, roomService } = services;
  const router = express.Router();
  router.use(identified(services));
  const isMaster = req => roomService.isMaster(req.identityId);
  const isHere = req => LOCAL.test(nameOf(`http://${req.headers.host}`)) && (inContainer || isLoopback(req.socket.remoteAddress)) && (!req.headers.origin || LOCAL.test(nameOf(req.headers.origin)));
  const controller = req => {
    if (!isMaster(req)) throw fail(403, 'Action réservée au MJ.');
    if (!isHere(req) || !req.headers.origin) throw fail(403, 'À faire depuis l’ordinateur où tourne Bleu Donjon.');
  };
  router.get('/', handle(req => {
    if (!isMaster(req)) throw fail(403, 'Action réservée au MJ.');
    return { state: internet.state, enabled: internet.enabled, canControl: isHere(req) };
  }));
  router.post('/', handle(req => { controller(req); return { state: internet.open() }; }));
  router.delete('/', handle(async req => { controller(req); await internet.close(); return { state: internet.state }; }));
  return router;
}
module.exports = { createInternetRouter };
