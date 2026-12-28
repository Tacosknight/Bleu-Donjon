'use strict';
const express = require('express');
const { deviceName } = require('../services/pairingService');

const WINDOW = 60000, ATTEMPTS = 20;

/** Identité du navigateur : création, récupération, second appareil. */
function createSessionRouter(services) {
  const { sessions, pairing, returning, roomService, internet } = services;
  const router = express.Router();
  const attempts = new Map();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET') return next();
    const key = internet.visitor(req);
    const now = Date.now();
    if (attempts.size > 5000) for (const [address, { time }] of attempts) if (now - time > WINDOW) attempts.delete(address);
    const bucket = attempts.get(key);
    if (!bucket || now - bucket.time > WINDOW) attempts.set(key, { time: now, count: 1 });
    else if (++bucket.count > ATTEMPTS) return res.status(429).json({ success: false, error: 'Trop de tentatives. Réessayez dans une minute.' });
    next();
  });
  const handle = action => async (req, res, next) => {
    try { res.json({ success: true, ...await action(req, res) }); } catch (error) { next(error); }
  };
  const fail = (status, message) => Object.assign(new Error(message), { status });
  const device = req => deviceName(req.headers['user-agent']);
  const setCookie = (res, token) => res.set('Set-Cookie', sessions.cookie(token, internet.isRelayed(res.req) ? { secure: true } : {}));
  const clearCookie = res => res.set('Set-Cookie', 'vtt_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  /** Session en cours. `main` : refusé à un appareil lié, qui pourrait être un téléphone perdu. */
  const current = (req, { main = false } = {}) => {
    const token = sessions.tokenFromRequest(req);
    const identityId = sessions.resolve(token);
    if (!identityId) throw fail(401, 'Authentification requise');
    if (main && sessions.isLinked(token)) throw fail(403, 'À faire depuis l’ordinateur du MJ : un appareil lié ne gère pas les autres.');
    return { token, identityId };
  };

  router.get('/', handle(req => ({ authenticated: Boolean(sessions.fromRequest(req)) })));
  router.post('/', handle(async (req, res) => {
    if (sessions.fromRequest(req)) return {};
    const identity = await sessions.create(device(req));
    setCookie(res, identity.token);
    return { recoveryCode: identity.recoveryCode };
  }));
  router.post('/recover', handle(async (req, res) => {
    let identity;
    try { identity = await sessions.recover(req.body?.code, device(req)); } catch (error) { throw fail(400, error.message); }
    setCookie(res, identity.token);
    services.live.dropRevoked();
    return { recoveryCode: identity.recoveryCode };
  }));
  router.post('/logout', handle(async (req, res) => {
    await sessions.revoke(sessions.tokenFromRequest(req));
    clearCookie(res);
    services.live.dropRevoked();
  }));

  // --- Second appareil du MJ ----------------------------------------------------
  router.post('/pair', handle(req => {
    const { identityId } = current(req, { main: true });
    const roomId = String(req.body?.roomId || '');
    const member = roomService.membership(roomId, identityId);
    if (member?.role !== 'mj') throw fail(403, 'Action réservée au MJ.');
    return { ...pairing.open(identityId, { roomId, username: member.name || null }), origins: services.shareableOrigins(), internet: internet.shared };
  }));
  router.delete('/pair', handle(req => { pairing.cancel(current(req).identityId); }));
  router.post('/pair/claim', handle(async (req, res) => {
    const { identityId, token, target } = await pairing.claim(req.body?.code, device(req), sessions.tokenFromRequest(req));
    setCookie(res, token);
    services.live.tell(identityId, 'session:linked', { device: device(req) });
    services.live.devicesChanged(identityId);
    return target;
  }));
  // --- Joueur qui revient par une nouvelle adresse : son navigateur n'y est pas encore connu ---------
  router.post('/return', handle(req => {
    const { identityId } = current(req), roomId = String(req.body?.roomId || '');
    const { identityId: guest, name } = roomService.returningMember(roomId, identityId, req.body?.memberId);
    return { code: returning.open(guest, { roomId, username: name }).code };
  }));
  router.post('/return/claim', handle(async (req, res) => {
    const { token, target } = await returning.claim(req.body?.code, device(req), sessions.tokenFromRequest(req));
    setCookie(res, token);
    return target;
  }));
  router.get('/devices', handle(req => {
    const { token, identityId } = current(req);
    return { devices: sessions.devices(identityId, token), canManage: !sessions.isLinked(token) };
  }));
  router.delete('/devices/:id', handle(async req => {
    const { token, identityId } = current(req, { main: true });
    const removed = await sessions.removeDevice(identityId, req.params.id, token);
    if (!removed) throw fail(404, 'Appareil introuvable.');
    services.live.dropRevoked();
    services.live.devicesChanged(identityId);
    return { devices: sessions.devices(identityId, token), canManage: true };
  }));
  return router;
}
module.exports = { createSessionRouter };
