'use strict';
// Outils communs aux routes : réponse, fichier reçu, identité.
const fs = require('node:fs/promises');
const multer = require('multer');
const { fail } = require('../services/assetService');

const handle = action => async (req, res) => {
  try {
    const result = await action(req, res);
    if (!res.headersSent) res.json({ success: true, ...result });
  } catch (error) {
    if (res.headersSent) return res.destroy(error);
    const status = error.status || (error.code === 'LIMIT_FILE_SIZE' ? 413 : error.code?.startsWith?.('LIMIT_') ? 400 : 500);
    if (status === 500) console.error('[HTTP]', error);
    res.status(status).json({ success: false, error: status === 500 && !error.status ? 'Erreur serveur' : error.message });
  }
};
const receiver = (dest, fileSize) => multer({ dest, limits: { fileSize, files: 1, fields: 0, parts: 1 } }).single('file');
/** Reçoit le fichier, le confie à `action`, puis l'efface. */
async function withFile(receive, req, res, action) {
  await new Promise((resolve, reject) => receive(req, res, error => error ? reject(error) : resolve()));
  if (!req.file) throw fail(400, 'Fichier manquant.');
  try { return await action(req.file.path); }
  finally { await fs.rm(req.file.path, { force: true }); }
}
const identified = services => (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  req.identityId = services.sessions.fromRequest(req);
  if (!req.identityId) return res.status(401).json({ success: false, error: 'Authentification requise' });
  if (services.closing) return res.status(503).json({ success: false, error: 'Arrêt du serveur en cours.' });
  next();
};
module.exports = { handle, receiver, withFile, identified };
