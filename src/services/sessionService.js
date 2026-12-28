'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const secret = () => crypto.randomBytes(32).toString('base64url');

class SessionService {
  constructor(filePath, { secure = false, ttl = 30 * 86400000 } = {}) {
    if (!filePath) throw new Error('Session storage path required');
    this.filePath = filePath;
    this.secure = secure;
    this.ttl = ttl;
    this.state = { version: 1, identities: {}, sessions: {} };
    this.queue = Promise.resolve();
  }
  async init() {
    try {
      const value = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
      if (value.version !== 1 || !value.identities || !value.sessions) throw new Error('Invalid identity storage');
      this.state = value;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  async persist() {
    const snapshot = JSON.stringify(this.state);
    const write = this.queue.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
      try {
        const handle = await fs.open(temp, 'wx', 0o600);
        try { await handle.writeFile(snapshot); await handle.sync(); } finally { await handle.close(); }
        await fs.rename(temp, this.filePath);
      } finally { await fs.rm(temp, { force: true }); }
    });
    this.queue = write;
    return write;
  }
  tokenFromRequest(req) {
    const cookie = req.headers.cookie || '';
    const entry = cookie.split(';').map(s => s.trim()).find(s => s.startsWith('vtt_session='));
    return entry ? entry.slice('vtt_session='.length) : null;
  }
  resolve(token) {
    if (typeof token !== 'string' || token.length > 128) return null;
    const entry = this.state.sessions[hash(token)];
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return this.state.identities[entry.identityId] ? entry.identityId : null;
  }
  fromRequest(req) { return this.resolve(this.tokenFromRequest(req)); }
  /** `secure` : la page est venue en HTTPS, le navigateur ne doit jamais renvoyer ce cookie autrement. */
  cookie(token, { secure = this.secure } = {}) {
    return `vtt_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(this.ttl / 1000)}${secure ? '; Secure' : ''}`;
  }
  /** `linked` : second appareil, ouvert par un code. Il a les mêmes droits de jeu, mais ne gère pas les autres. */
  async issue(identityId, { device = null, linked = false } = {}) {
    const token = secret(), now = Date.now();
    for (const [key, session] of Object.entries(this.state.sessions)) if (session.expiresAt <= now) delete this.state.sessions[key];
    this.state.sessions[hash(token)] = { identityId, expiresAt: now + this.ttl, createdAt: now, ...(device && { device }), ...(linked && { linked }) };
    await this.persist();
    return token;
  }
  async create(device) {
    const identityId = crypto.randomUUID();
    const recoveryCode = secret();
    this.state.identities[identityId] = { recoveryHash: hash(recoveryCode), createdAt: new Date().toISOString() };
    const token = await this.issue(identityId, { device });
    return { identityId, token, recoveryCode };
  }
  async recover(code, device) {
    if (typeof code !== 'string' || code.length > 128) throw new Error('Code de récupération invalide.');
    const digest = hash(code);
    const found = Object.entries(this.state.identities).find(([, value]) => value.recoveryHash === digest);
    if (!found) throw new Error('Code de récupération invalide.');
    const [identityId, identity] = found;
    for (const [key, session] of Object.entries(this.state.sessions)) if (session.identityId === identityId) delete this.state.sessions[key];
    const recoveryCode = secret();
    identity.recoveryHash = hash(recoveryCode);
    return { identityId, token: await this.issue(identityId, { device }), recoveryCode };
  }
  async revoke(token) { if (token) delete this.state.sessions[hash(token)]; await this.persist(); }
  isLinked(token) { return Boolean(this.state.sessions[hash(String(token))]?.linked); }
  /** Navigateurs ouverts avec cette identité. L'identifiant rendu ne permet pas de retrouver la session. */
  devices(identityId, token) {
    const own = token && hash(token), now = Date.now();
    return Object.entries(this.state.sessions).filter(([, s]) => s.identityId === identityId && s.expiresAt > now)
      .map(([key, s]) => ({ id: hash(key).slice(0, 16), device: s.device || null, linked: Boolean(s.linked), createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : null, current: key === own }))
      .sort((a, b) => Number(b.current) - Number(a.current) || String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  async removeDevice(identityId, id, token) {
    const key = Object.keys(this.state.sessions).find(k => hash(k).slice(0, 16) === id && this.state.sessions[k].identityId === identityId && k !== hash(token));
    if (!key) return false;
    delete this.state.sessions[key];
    await this.persist();
    return true;
  }
  async flush() { await this.queue; }
}
module.exports = { SessionService, hash, secret };
