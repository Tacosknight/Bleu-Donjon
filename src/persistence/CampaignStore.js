'use strict';
// Un dossier par campagne : campaigns/<nom-empreinte>/{campaign.json, chat.jsonl, backups/}.
const defaultFs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const zlib = require('node:zlib');
const { parseDocument, validateRooms } = require('./CampaignRepository');
const { SCHEMA_VERSION, migrate } = require('./migrations');
const { syncDir, rename, writeExclusive, replaceFile } = require('./files');

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const BACKUP_INTERVAL = 10 * MINUTE;
const TRASH_DAYS = 30;
const BACKUP_NAME = /^(\d{16})\.json\.gz$/;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const absent = error => { if (error.code !== 'ENOENT') throw error; };

/** Nom de dossier lisible, valable sous Windows, et unique même si seuls les accents ou la casse changent. */
function directoryName(id) {
  const slug = id.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40);
  return `${slug ? `${slug}-` : 'c-'}${sha256(id).slice(0, 12)}`;
}

/** Sauvegardes à retirer : tout garder une heure, puis une par heure, par jour (30 jours) et par mois (6 mois). */
function expiredBackups(times, now) {
  const kept = new Set(), expired = [];
  for (const time of [...times].sort((a, b) => b - a)) {
    const age = now - time;
    let slot;
    if (age < HOUR) slot = `t${time}`;
    else if (age < DAY) slot = `h${Math.floor(time / HOUR)}`;
    else if (age < 30 * DAY) slot = `j${Math.floor(time / DAY)}`;
    else if (age < 180 * DAY) slot = `m${Math.floor(time / (30 * DAY))}`;
    if (!slot || kept.has(slot)) expired.push(time); else kept.add(slot);
  }
  return expired;
}

function parseCampaign(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || typeof data.id !== 'string' || !data.id || !Number.isSafeInteger(data.revision) || data.revision < 0) throw new Error('Fichier de campagne invalide.');
  if (data.schemaVersion > SCHEMA_VERSION) migrate(null, data.schemaVersion); // message précis, avant toute autre vérification
  validateRooms({ [data.id]: data.room });
  return data;
}
const envelope = (id, revision, roomText) => `{"schemaVersion":${SCHEMA_VERSION},"id":${JSON.stringify(id)},"revision":${revision},"savedAt":${JSON.stringify(new Date().toISOString())},"room":${roomText}}`;

class CampaignStore {
  constructor(directory, { fs = defaultFs, now = Date.now, log = console } = {}) {
    if (typeof directory !== 'string' || !directory) throw new TypeError('directory is required');
    this.directory = path.resolve(directory);
    this.root = path.join(this.directory, 'campaigns');
    this.trash = path.join(this.directory, 'trash');
    this.legacyFile = path.join(this.directory, 'rooms.json');
    Object.assign(this, { fs, now, log });
    this.queue = Promise.resolve();
    this.entries = new Map();   // id → { dir, revision, hash, lastBackup }
    this.failures = new Map();  // id → dernière erreur d'écriture
    this.problems = [];         // dossiers laissés de côté au chargement
  }

  file(id, name = 'campaign.json') { return path.join(this.root, this.entries.get(id)?.dir || directoryName(id), name); }
  async names(dir) { try { return await this.fs.readdir(dir); } catch (error) { absent(error); return []; } }
  async read(file) { try { return await this.fs.readFile(file, 'utf8'); } catch (error) { absent(error); return null; } }

  /** Vrai aussi pour une campagne illisible : son nom reste réservé, ses fichiers ne sont pas écrasés. */
  async exists(id) { return this.entries.has(id) || (await this.names(path.join(this.root, directoryName(id)))).length > 0; }

  async load() {
    await this.migrateLegacy();
    const rooms = Object.create(null);
    this.entries.clear();
    this.problems = [];
    for (const dir of (await this.names(this.root)).sort()) {
      const file = path.join(this.root, dir, 'campaign.json');
      let text;
      try { text = await this.fs.readFile(file, 'utf8'); }
      catch (error) {
        if (error.code === 'ENOTDIR') continue; // fichier isolé, tel que origin.json
        if (error.code !== 'ENOENT') throw error;
        if ((await this.names(path.join(this.root, dir))).length) this.problems.push({ dir, error: 'campaign.json manquant.' });
        continue;
      }
      try {
        const data = parseCampaign(text);
        if (this.entries.has(data.id)) throw new Error(`Copie de la campagne « ${data.id} », déjà chargée depuis ${this.entries.get(data.id).dir}.`);
        const times = await this.backupTimes(path.join(this.root, dir));
        if (data.schemaVersion < SCHEMA_VERSION) await this.writeBackup(path.join(this.root, dir), text);
        rooms[data.id] = migrate(data.room, data.schemaVersion);
        this.entries.set(data.id, { dir, revision: data.revision, hash: null, savedAt: data.savedAt, lastBackup: times[0] || 0 });
      } catch (error) { this.problems.push({ dir, error: error.message }); }
    }
    for (const { dir, error } of this.problems) this.log.error(`[Campagnes] ${dir} laissée de côté, fichiers intacts : ${error}`);
    return rooms;
  }

  /**
   * v1.4 et antérieures : un seul rooms.json. Tout est préparé et relu à côté, puis mis en
   * place par un seul renommage. rooms.json n'est jamais modifié.
   */
  async migrateLegacy() {
    for (const name of await this.names(this.directory)) if (name.startsWith('campaigns.tmp-')) await this.fs.rm(path.join(this.directory, name), { recursive: true, force: true });
    const text = await this.read(this.legacyFile);
    const present = await this.names(this.root);
    if (present.length) {
      const origin = text && JSON.parse(await this.read(path.join(this.root, 'origin.json')) || '{}');
      if (text && origin.sha256 !== sha256(text)) this.log.warn('[Campagnes] rooms.json a changé ou ne vient pas de cette installation : il est ignoré, le dossier campaigns fait foi. Voir docs/OPERATIONS.md.');
      return;
    }
    if (text === null) { await this.fs.mkdir(this.root, { recursive: true, mode: 0o700 }); return; }

    const { envelope: legacy } = parseDocument(text);
    const digest = sha256(text);
    const backups = path.join(this.directory, 'backups');
    await this.fs.mkdir(backups, { recursive: true });
    const copy = path.join(backups, `rooms.json.avant-v1.5-${digest.slice(0, 12)}.json`);
    if (await this.read(copy) !== text) { await this.fs.rm(copy, { force: true }); await writeExclusive(this.fs, copy, text); }
    await syncDir(this.fs, backups);

    const temp = path.join(this.directory, `campaigns.tmp-${randomUUID()}`);
    const ids = Object.keys(legacy.rooms);
    try {
      await this.fs.mkdir(temp, { mode: 0o700 });
      for (const id of ids) {
        const dir = path.join(temp, directoryName(id));
        await this.fs.mkdir(dir, { mode: 0o700 });
        const roomText = JSON.stringify(migrate(legacy.rooms[id], 1));
        const file = path.join(dir, 'campaign.json');
        await writeExclusive(this.fs, file, envelope(id, legacy.revision, roomText));
        const reread = parseCampaign(await this.fs.readFile(file, 'utf8'));
        if (reread.id !== id || JSON.stringify(reread.room) !== roomText) throw new Error(`Relecture différente pour « ${id} ».`);
        await syncDir(this.fs, dir);
      }
      await writeExclusive(this.fs, path.join(temp, 'origin.json'), JSON.stringify({ source: 'rooms.json', sha256: digest, migratedAt: new Date().toISOString(), campaigns: ids.length }));
      await syncDir(this.fs, temp);
      await this.fs.rmdir(this.root).catch(absent);
      await rename(this.fs, temp, this.root);
      await syncDir(this.fs, this.directory);
    } catch (error) {
      await this.fs.rm(temp, { recursive: true, force: true }).catch(() => {});
      throw new Error(`Migration des campagnes interrompue, rooms.json est intact : ${error.message}`, { cause: error });
    }
    this.log.log(`[Campagnes] ${ids.length} campagne(s) migrée(s) vers ${this.root}. L’ancien rooms.json est conservé.`);
  }

  /** L'état est figé tout de suite ; l'écriture attend son tour. */
  save(id, room) {
    let text, invalid;
    try { validateRooms({ [id]: room }); text = JSON.stringify(room); } catch (error) { invalid = error; }
    return this.enqueue(async () => {
      if (invalid) throw invalid;
      await this.commit(id, text);
    }, id);
  }
  /** État chargé et complété : ne pas le réécrire tant qu'il ne change pas. */
  baseline(id, room) { const entry = this.entries.get(id); if (entry) entry.hash = sha256(JSON.stringify(room)); }
  enqueue(action, id) {
    const operation = this.queue.then(action);
    this.queue = operation.then(() => { if (id) this.failures.delete(id); }, error => { if (id) this.failures.set(id, error); });
    return operation;
  }
  async commit(id, text) {
    const hash = sha256(text);
    let entry = this.entries.get(id);
    if (entry?.hash === hash) return;
    if (!entry) {
      if (await this.exists(id)) throw new Error('Un dossier existe déjà pour cette campagne.');
      entry = { dir: directoryName(id), revision: 0, hash: null, lastBackup: 0 };
      await this.fs.mkdir(path.join(this.root, entry.dir), { recursive: true, mode: 0o700 });
    }
    const dir = path.join(this.root, entry.dir);
    const file = path.join(dir, 'campaign.json');
    if (this.now() - entry.lastBackup >= BACKUP_INTERVAL) {
      const previous = await this.read(file);
      if (previous !== null) entry.lastBackup = await this.writeBackup(dir, previous);
    }
    await replaceFile(this.fs, file, envelope(id, entry.revision + 1, text));
    this.entries.set(id, Object.assign(entry, { revision: entry.revision + 1, hash, savedAt: new Date().toISOString() }));
  }

  async backupTimes(dir) {
    return (await this.names(path.join(dir, 'backups'))).map(name => Number(name.match(BACKUP_NAME)?.[1])).filter(Boolean).sort((a, b) => b - a);
  }
  async writeBackup(dir, text) {
    const target = path.join(dir, 'backups');
    await this.fs.mkdir(target, { recursive: true, mode: 0o700 });
    const times = await this.backupTimes(dir);
    const time = Math.max(this.now(), (times[0] || 0) + 1);
    const name = value => path.join(target, `${String(value).padStart(16, '0')}.json.gz`);
    await writeExclusive(this.fs, name(time), await gzip(text));
    await syncDir(this.fs, target);
    for (const old of expiredBackups([time, ...times], time)) await this.fs.unlink(name(old)).catch(absent);
    return time;
  }
  async listBackups(id) {
    return (await this.backupTimes(path.dirname(this.file(id)))).map(time => ({ id: String(time), createdAt: new Date(time).toISOString() }));
  }
  async readBackup(id, time) {
    if (!/^\d{1,16}$/.test(String(time))) throw new Error('Sauvegarde introuvable.');
    let data;
    try { data = await this.fs.readFile(this.file(id, path.join('backups', `${String(time).padStart(16, '0')}.json.gz`))); }
    catch (error) { absent(error); throw new Error('Sauvegarde introuvable.'); }
    const campaign = parseCampaign((await gunzip(data)).toString('utf8'));
    return migrate(campaign.room, campaign.schemaVersion);
  }

  /** Supprimer = mettre à la corbeille : le dossier entier est déplacé, et effacé après 30 jours. */
  remove(id) {
    return this.enqueue(async () => {
      const entry = this.entries.get(id);
      if (!entry) return null;
      await this.fs.mkdir(this.trash, { recursive: true, mode: 0o700 });
      const taken = new Set(await this.names(this.trash));
      let time = this.now();
      while (taken.has(`${entry.dir}~${time}`)) time++;
      const key = `${entry.dir}~${time}`;
      await rename(this.fs, path.join(this.root, entry.dir), path.join(this.trash, key));
      this.entries.delete(id);
      this.failures.delete(id);
      return key;
    });
  }
  async listTrash() {
    const items = [];
    for (const key of await this.names(this.trash)) {
      const deletedAt = Number(key.match(/~(\d+)$/)?.[1]);
      if (!deletedAt) continue;
      try {
        const { id, room } = parseCampaign(await this.fs.readFile(path.join(this.trash, key, 'campaign.json'), 'utf8'));
        items.push({ key, id, room, deletedAt, expiresAt: deletedAt + TRASH_DAYS * DAY });
      } catch (error) { this.log.error(`[Campagnes] Corbeille, ${key} : ${error.message}`); }
    }
    return items;
  }
  restoreTrash(key) {
    return this.enqueue(async () => {
      const item = (await this.listTrash()).find(entry => entry.key === key);
      if (!item) throw new Error('Campagne introuvable dans la corbeille.');
      if (await this.exists(item.id)) throw new Error('Une campagne porte déjà ce nom.');
      const dir = key.replace(/~\d+$/, '');
      const { revision, schemaVersion } = JSON.parse(await this.fs.readFile(path.join(this.trash, key, 'campaign.json'), 'utf8'));
      await rename(this.fs, path.join(this.trash, key), path.join(this.root, dir));
      this.entries.set(item.id, { dir, revision, hash: null, lastBackup: 0 });
      return { id: item.id, room: migrate(item.room, schemaVersion) };
    });
  }
  /** Rend les campagnes effacées pour de bon, afin de libérer aussi leurs images. */
  async purgeTrash() {
    const purged = [];
    for (const item of await this.listTrash()) {
      if (item.expiresAt > this.now()) continue;
      await this.fs.rm(path.join(this.trash, item.key), { recursive: true, force: true });
      purged.push(item);
    }
    return purged;
  }

  async flush() {
    let pending;
    do { pending = this.queue; await pending; } while (pending !== this.queue);
    for (const error of this.failures.values()) throw error;
  }
}
/** Pour les outils hors ligne : lecture seule, ou null si ce répertoire est encore au format rooms.json. */
async function openMigrated(directory) {
  const store = new CampaignStore(directory, { log: { error: console.error, warn() {}, log() {} } });
  if (!(await store.names(store.root)).length) return null;
  return { store, rooms: await store.load() };
}
module.exports = { CampaignStore, openMigrated, SCHEMA_VERSION, directoryName, expiredBackups, parseCampaign };
