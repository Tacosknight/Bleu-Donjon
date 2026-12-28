'use strict';
require('dotenv').config();
const path = require('node:path');
const { createServer } = require('./src/createServer');
async function main() {
  const mediaQuota = Number(process.env.MEDIA_QUOTA_MB || 200) * 1024 * 1024;
  if (!Number.isSafeInteger(mediaQuota) || mediaQuota <= 0) throw new Error('MEDIA_QUOTA_MB doit être un nombre entier de mégaoctets.');
  const port = Number(process.env.PORT || 3000);
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || `http://localhost:${port}`).split(',').map(s => s.trim());
  const instance = await createServer({
    dataDirectory: process.env.DATA_DIRECTORY || path.join(__dirname, 'data'),
    allowedOrigins,
    allowLan: process.env.ALLOW_LAN !== 'false',
    // Dans un conteneur, les adresses locales vues d'ici ne sont pas celles de la machine.
    announceLan: process.env.ALLOW_LAN !== 'false' && process.env.IN_CONTAINER !== 'true',
    inContainer: process.env.IN_CONTAINER === 'true',
    internet: { enabled: process.env.INTERNET_PLAY !== 'false' },
    secureCookies: process.env.SECURE_COOKIES === 'true',
    mediaQuota,
    updateCheck: process.env.UPDATE_CHECK !== 'false'
  });
  instance.server.listen(port, () => {
    console.log(`Bleu Donjon : http://localhost:${port}`);
    for (const origin of instance.services.shareableOrigins()) console.log(`  Adresse à partager : ${origin}`);
  });
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try { await instance.close(); process.exitCode = 0; }
    catch (error) { console.error('Échec de la sauvegarde à l’arrêt :', error.message); process.exitCode = 1; }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
if (require.main === module) main().catch(error => { console.error('Démarrage refusé :', error.message); process.exitCode = 1; });
module.exports = { main };
