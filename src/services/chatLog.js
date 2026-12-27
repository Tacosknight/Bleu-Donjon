'use strict';
// Messages et jets de la table, conservés dans chat.jsonl (une entrée par ligne).
// Chaque entrée garde la liste de ses destinataires : personne d'autre ne la relit.
const fs = require('node:fs/promises');
const path = require('node:path');
const { writeExclusive, rename } = require('../persistence/files');

const KEEP = 5000, SLACK = 1000, MAX_PAGE = 100;

class ChatLog {
  constructor(store, { keep = KEEP, slack = SLACK } = {}) {
    Object.assign(this, { store, keep, slack });
    this.rooms = new Map(); // id → { entries, seq, queue }
  }
  file(roomId) { return this.store.file(roomId, 'chat.jsonl'); }

  async open(roomId) {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, this.load(roomId).catch(error => { this.rooms.delete(roomId); throw error; }));
    return this.rooms.get(roomId);
  }
  async load(roomId) {
    let text = '';
    try { text = await fs.readFile(this.file(roomId), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const entries = [];
    // Une ligne coupée par un arrêt brutal est ignorée, pas les suivantes.
    for (const line of text.split('\n')) if (line) try { const entry = JSON.parse(line); if (Number.isSafeInteger(entry.seq)) entries.push(entry); } catch { /* ligne incomplète */ }
    const log = { entries: entries.slice(-this.keep), seq: entries.at(-1)?.seq || 0, lines: entries.length, queue: Promise.resolve() };
    if (text && !text.endsWith('\n')) log.queue = fs.appendFile(this.file(roomId), '\n');
    return log;
  }

  /** `to` : identités destinataires, ou null pour toute la table. Rend le numéro d'ordre. */
  append(log, roomId, event, payload, to) {
    const entry = { seq: ++log.seq, event, to, payload };
    log.entries.push(entry);
    if (log.entries.length > this.keep) log.entries.splice(0, log.entries.length - this.keep);
    const compact = ++log.lines > this.keep + this.slack;
    if (compact) log.lines = log.entries.length;
    const text = compact ? this.serialize(log) : `${JSON.stringify(entry)}\n`;
    this.write(log, () => compact ? this.replace(roomId, text) : fs.appendFile(this.file(roomId), text, { mode: 0o600 }));
    return entry.seq;
  }
  serialize(log) { return log.entries.map(entry => `${JSON.stringify(entry)}\n`).join(''); }
  async replace(roomId, text) {
    const temp = `${this.file(roomId)}.tmp`;
    await fs.rm(temp, { force: true });
    await writeExclusive(fs, temp, text);
    await rename(fs, temp, this.file(roomId));
  }
  write(log, action) {
    log.queue = log.queue.then(action).catch(error => console.error('[Chat] Message non enregistré :', error.message));
  }

  /** Page la plus récente avant `before`, telle que ce participant peut la relire. */
  async page(roomId, identityId, { before, limit = 50, skip = () => false } = {}) {
    if (before !== undefined && !Number.isSafeInteger(before)) throw new Error('Pagination invalide.');
    const size = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(limit)) || 50));
    const { entries } = await this.open(roomId);
    const page = [];
    let more = false;
    for (let i = entries.length - 1; i >= 0; i--) {
      const { seq, event, to, payload } = entries[i];
      if ((before !== undefined && seq >= before) || (to && !to.includes(identityId)) || skip(payload)) continue;
      if (page.length === size) { more = true; break; }
      page.push({ event, message: { ...payload, seq } });
    }
    return { entries: page.reverse(), more };
  }
  async clear(roomId) {
    const log = await this.open(roomId);
    log.entries = [];
    log.lines = 0;
    this.write(log, () => this.replace(roomId, ''));
    await log.queue;
  }
  /** À attendre avant de déplacer le dossier de la campagne, puis `forget` une fois déplacé. */
  async settle(roomId) { await (await this.rooms.get(roomId))?.queue; }
  forget(roomId) { this.rooms.delete(roomId); }
  async flush() { for (const log of this.rooms.values()) await (await log).queue; }
}
module.exports = { ChatLog };
