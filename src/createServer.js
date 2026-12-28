'use strict';
const express = require('express');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { RoomManager } = require('./state/RoomManager');
const { RoomService } = require('./services/roomService');
const { SessionService } = require('./services/sessionService');
const { AssetService } = require('./services/assetService');
const { createUploadRouter } = require('./routes/uploadRoutes');
const { createCampaignTools } = require('./services/campaignTools');
const { ArchiveService } = require('./services/archiveService');
const { ChatLog } = require('./services/chatLog');
const { UndoService } = require('./services/undoService');
const { createUpdateCheck } = require('./services/updateCheck');
const { createCampaignRouter } = require('./routes/campaignRoutes');
const { drainCommands } = require('./security/authorization');
const { createOriginCheck, shareableOrigins } = require('./security/origins');
const { contentSecurityPolicy } = require('./security/contentPolicy');
const { createSessionRouter } = require('./routes/sessionRoutes');
const { createLibraryRouter } = require('./routes/libraryRoutes');
const { LibraryService } = require('./services/libraryService');
const { ImageCleaner } = require('./services/imageCleaner');
const { SoundService } = require('./services/soundService');
const { createSoundRouter } = require('./routes/soundRoutes');
const { createSrdRouter } = require('./routes/srdRoutes');
const { CastImages } = require('./services/castImages');
const { LockService } = require('./services/lockService');
const { ShownImages } = require('./services/shownImages');
const { PairingService } = require('./services/pairingService');
const { InternetService } = require('./services/internetService');
const { createInternetRouter } = require('./routes/internetRoutes');
const { serveGroups } = require('./services/pageGroups');
const { createLinkCheck } = require('./services/linkCheck');
const initSocketServer = require('./sockets');

async function createServer({ dataDirectory, allowedOrigins = ['http://localhost:3000'], allowLan = false, announceLan = allowLan, secureCookies = false, debounceDelay = 1000, latency, mediaQuota, updateCheck = false, inContainer = false, groupFiles = process.env.GROUP_FILES === 'true', internet: relayOptions } = {}) {
  if (!dataDirectory) throw new Error('An explicit dataDirectory is required');
  const directory = path.resolve(dataDirectory);
  const roomManager = new RoomManager(path.join(directory, 'rooms.json'), debounceDelay);
  const roomService = new RoomService(roomManager);
  const sessions = new SessionService(path.join(directory, 'identities.json'), { secure: secureCookies });
  await Promise.all([roomManager.init(), sessions.init()]);
  const shown = new ShownImages(), casts = new CastImages();
  const assetService = new AssetService({ shown, casts, directory: path.join(directory, 'assets'), roomManager, roomService, ...(mediaQuota && { quota: mediaQuota }) });
  await assetService.init();
  const sounds = new SoundService({ directory: path.join(directory, 'sounds'), roomManager, assetService });
  await sounds.init();
  roomManager.onSceneEntered = (room, music) => sounds.enterScene(room, music);
  for (const { room } of await roomManager.repository.purgeTrash()) {
    await assetService.removeFiles(Object.keys(room.assets || {}));
    await sounds.removeFiles(room.sounds?.list);
  }
  const library = new LibraryService({ directory: path.join(directory, 'library'), roomManager, assetService, ...(mediaQuota && { quota: mediaQuota }) });
  await library.init();
  const incoming = path.join(directory, 'incoming'); // archives en cours de réception
  await fs.rm(incoming, { recursive: true, force: true });
  await fs.mkdir(incoming, { mode: 0o700 });
  const tools = createCampaignTools(roomManager);
  const chatLog = new ChatLog(roomManager.repository);
  const archives = new ArchiveService({ roomManager, roomService, assetService, tools, library, sounds });
  const undo = new UndoService(roomManager);
  const services = { roomManager, roomService, sessions, pairing: new PairingService(sessions), assetService, tools, archives, chatLog, undo, library, images: new ImageCleaner({ roomManager, assetService, undo, shown }), shown, sounds, casts, locks: new LockService({ roomManager }), openChats: new Map(), screenFrames: new Map(), draws: new Map(), copied: new Map() };
  sounds.onAdvance = roomId => services.live?.refresh(roomId);
  const instanceId = randomUUID(); // reconnaître ce serveur derrière une adresse à partager
  const internet = services.internet = new InternetService({ directory: path.join(directory, 'relay'), port: () => server.address().port, instanceId, ...relayOptions });
  services.returning = new PairingService(sessions, { lifetime: 86400000, linked: false, refused: 'Ce lien a expiré ou a déjà servi. Demandez-en un nouveau au MJ.' });
  const isAllowedOrigin = createOriginCheck({ allowedOrigins, allowLan, relay: () => internet.origin });
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    res.set('Content-Security-Policy', contentSecurityPolicy(req.headers.host));
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, req.headers.host)) return res.status(403).json({ success: false, error: 'Origine refusée.' });
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({ success: false, error: 'Requête intersite refusée.' });
    next();
  });
  app.use(express.json({ limit: '6mb' }));
  app.use('/api/session', createSessionRouter(services));
  app.use('/api/library', createLibraryRouter(services, { incoming }));
  app.use('/api/sounds', createSoundRouter(services, { incoming }));
  app.use('/api/srd', createSrdRouter());
  app.use('/api/internet', createInternetRouter(services, { inContainer }));
  app.use('/api', createCampaignRouter(services, { incoming, updateCheck: createUpdateCheck({ enabled: updateCheck }) }));
  app.use('/api', createUploadRouter(services));
  app.get('/api/health', (_req, res) => res.set('Cache-Control', 'no-store').json({ status: 'ok', instance: instanceId }));
  app.use('/uploads', (_req, res) => res.status(404).end());
  app.use(serveGroups(path.join(__dirname, '../public'), req => groupFiles || internet.isRelayed(req)));
  app.use(express.static(path.join(__dirname, '../public')));
  app.use((error, _req, res, _next) => {
    console.error('[HTTP]', error.message);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : 'Erreur interne du serveur.' });
  });
  const server = http.createServer(app);
  services.shareableOrigins = () => shareableOrigins({ allowedOrigins, allowLan: announceLan, port: server.address()?.port });
  services.checkLink = createLinkCheck({ instanceId, isAllowedOrigin, ownOrigins: () => [internet.shared, ...services.shareableOrigins()], secureCookies, knowsLan: announceLan || !allowLan });
  const io = initSocketServer(server, services, { isAllowedOrigin, latency });
  let closing;
  function close() {
    if (!closing) closing = (async () => {
      services.closing = true;
      await internet.close();
      io.stopLatency();
      for (const socket of io.sockets.sockets.values()) socket.disconnect(true);
      // Les requêtes en cours ont deux secondes pour finir. Une connexion ouverte sans requête,
      // comme en gardent les navigateurs, retiendrait sinon l'arrêt et la sauvegarde qui suit.
      const cutoff = setTimeout(() => server.closeAllConnections(), 2000);
      await new Promise(resolve => io.close(resolve));
      clearTimeout(cutoff);
      await drainCommands(services);
      clearTimeout(roomManager.debounceTimer);
      await assetService.queue.catch(() => {});
      await chatLog.flush();
      await roomManager.flush();
      await services.library.flush();
      await sessions.flush();
    })();
    return closing;
  }
  return { app, server, io, services, close };
}
module.exports = { createServer };
