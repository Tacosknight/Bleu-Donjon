'use strict';
// « Jouer par Internet » : une adresse publique temporaire, fournie par le relais gratuit de Cloudflare.
// Le programme officiel (cloudflared) n'est téléchargé et lancé qu'à la demande du MJ, puis arrêté avec la table.
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Resolver } = require('node:dns/promises');
const { spawn } = require('node:child_process');

const LATEST = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
const ZONE = 'trycloudflare.com';
const PUBLIC_DNS = ['https://dns.google/resolve?type=A&name=', 'https://cloudflare-dns.com/dns-query?type=A&name='];
const DOWNLOADS = 'https://github.com/cloudflare/cloudflared/releases/download/';
const FILES = {
  'win32-x64': 'cloudflared-windows-amd64.exe', 'win32-arm64': 'cloudflared-windows-amd64.exe', 'win32-ia32': 'cloudflared-windows-386.exe',
  'darwin-x64': 'cloudflared-darwin-amd64.tgz', 'darwin-arm64': 'cloudflared-darwin-arm64.tgz',
  'linux-x64': 'cloudflared-linux-amd64', 'linux-arm64': 'cloudflared-linux-arm64', 'linux-arm': 'cloudflared-linux-arm'
};
const ADDRESS = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;
const CONNECTED = /Registered tunnel connection/;
const RENEW = 120 * 86400000; // Cloudflare ne garantit qu'un an à chaque version
const MAX_SIZE = 200 * 1024 * 1024;
const fail = message => new Error(message);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Demande aux serveurs de Cloudflare eux-mêmes : aucune mémoire entre eux et nous. null : pas de réponse. */
async function askAuthority(name, memory) {
  try {
    if (!memory.resolver) {
      const finder = new Resolver({ timeout: 2000, tries: 2 }), found = await Promise.all((await finder.resolveNs(ZONE)).map(server => finder.resolve4(server).catch(() => [])));
      const resolver = new Resolver({ timeout: 2000, tries: 2 });
      resolver.setServers(found.flat());
      memory.resolver = resolver;
    }
    return (await memory.resolver.resolve4(name)).length > 0;
  } catch (error) { return ['ENOTFOUND', 'ENODATA'].includes(error.code) && memory.resolver ? false : null; }
}
const isLoopback = address => /^(::1|(::ffff:)?127\.)/.test(address || '');

class InternetService {
  constructor({ directory, port, instanceId, enabled = true, platform = process.platform, arch = process.arch, fetch = globalThis.fetch, run = spawn, patience = 45000, settle = 3000, publication = 20 * 60000, authority = askAuthority }) {
    Object.assign(this, { directory, port, instanceId, enabled, platform, arch, fetch, run, patience, settle, publication, authority });
    this.onChange = () => {};
    this.attempt = null; // ouverture en cours ou relais ouvert
    this.state = { status: 'closed' };
    this.killer = () => this.attempt?.child?.kill();
  }
  /** closed, downloading (percent), opening, publishing (since), open (origin, confirmed). `error` : raison du dernier arrêt. */
  _set(state) { this.state = state; this.onChange(state); }
  get origin() { return this.attempt?.origin || null; }
  get shared() { return this.state.status === 'open' ? this.origin : null; }
  /** Requête arrivée par le relais : elle vient d'Internet, même si le programme tourne sur cette machine. */
  isRelayed(req) { return Boolean(this.origin && `https://${req.headers.host}` === this.origin && isLoopback(req.socket.remoteAddress)); }
  /** Adresse du visiteur, pour compter les essais de chacun. */
  visitor(req) { return (this.isRelayed(req) && String(req.headers['cf-connecting-ip'] || '').slice(0, 64)) || req.socket.remoteAddress; }

  open() {
    if (!this.enabled) throw fail('Le jeu par Internet est désactivé sur ce serveur.');
    if (this.attempt) return this.state;
    const attempt = this.attempt = { origin: null, child: null, dns: {}, abort: new AbortController() };
    this._set({ status: 'opening' });
    this._start(attempt).catch(error => this._end(attempt, error.message));
    return this.state;
  }
  async close() {
    const { attempt } = this;
    if (!attempt) return;
    const { child } = attempt, gone = child && child.exitCode === null && child.signalCode === null && new Promise(resolve => child.once('close', resolve));
    this._end(attempt);
    if (gone) await Promise.race([gone, pause(3000).then(() => child.kill('SIGKILL'))]);
  }
  _end(attempt, error) {
    if (this.attempt !== attempt) return;
    this.attempt = null;
    process.off('exit', this.killer);
    attempt.abort.abort();
    attempt.child?.kill();
    this._set({ status: 'closed', ...(error && { error }) });
  }

  async _start(attempt) {
    const program = await this._program(attempt);
    if (this.attempt !== attempt) return;
    this._set({ status: 'opening' });
    // Sans fichier à lui, le programme lirait celui d'un tunnel personnel déjà réglé sur cette machine.
    const config = path.join(this.directory, 'config.yml');
    await fs.writeFile(config, 'no-autoupdate: true\n');
    if (this.attempt !== attempt) return;
    const child = attempt.child = this.run(program, ['tunnel', '--no-autoupdate', '--config', config, '--metrics', '127.0.0.1:0', '--url', `http://127.0.0.1:${this.port()}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    process.on('exit', this.killer);
    let tail = '', reached = false;
    const connected = new Promise((resolve, reject) => {
      const read = chunk => {
        tail = (tail + chunk).slice(-8000);
        attempt.origin ||= ADDRESS.exec(tail)?.[0] || null;
        if (attempt.origin && CONNECTED.test(tail)) { reached = true; resolve(); }
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.once('error', () => reject(fail('Le programme du relais n’a pas pu démarrer. Un antivirus le bloque peut-être.')));
      child.once('close', () => {
        reject(fail(attempt.origin ? 'Cet ordinateur n’a pas pu joindre le relais. Un pare-feu ou le réseau bloque sans doute le port 7844.' : 'Cloudflare n’a pas donné d’adresse. Vérifiez votre connexion, puis réessayez dans quelques minutes.'));
        if (reached) this._end(attempt, 'Le relais s’est arrêté. Rouvrez l’accès : l’adresse et les liens changent.');
      });
      attempt.timer = setTimeout(() => reject(fail('Le relais ne répond pas. Vérifiez votre connexion, puis réessayez.')), this.patience);
    });
    try { await connected; } finally { clearTimeout(attempt.timer); }
    await this._published(attempt);
    let confirmed = false;
    for (let tries = 0; tries < 4 && !confirmed && this.attempt === attempt; tries++) {
      if (tries) await pause(this.settle);
      confirmed = await this._answers(attempt);
    }
    if (this.attempt === attempt) this._set({ status: 'open', origin: attempt.origin, confirmed });
    if (!confirmed) this._keepTrying(attempt).catch(() => {});
  }
  async _keepTrying(attempt) {
    for (let tries = 0; tries < 60; tries++) {
      await pause(this.settle * 4);
      if (this.attempt !== attempt) return;
      if (await this._answers(attempt) && this.attempt === attempt) return this._set({ ...this.state, confirmed: true });
    }
  }
  /**
   * Cloudflare publie parfois une adresse neuve avec plusieurs minutes de retard. La demander trop tôt à une box
   * lui ferait retenir « introuvable » : on attend, et le lien n'est montré qu'ensuite.
   */
  async _published(attempt) {
    const since = Date.now();
    await pause(this.settle);
    for (let tries = 0; this.attempt === attempt; tries++) {
      if (await this._isKnown(attempt, tries)) return;
      if (this.attempt !== attempt) return;
      if (Date.now() - since > this.publication) throw fail('Cloudflare n’a pas publié votre adresse. Réessayez plus tard : son relais gratuit est parfois surchargé.');
      if (tries === 2) this._set({ status: 'publishing', since });
      await pause(this.settle * (tries < 20 ? 1 : 3));
    }
  }
  /** Vrai aussi quand personne ne peut répondre : inutile d'attendre. */
  async _isKnown({ origin, abort, dns }, tries) {
    const name = origin.slice(8), direct = await this.authority(name, dns);
    // Les DNS publics gardent « introuvable » en mémoire : on les interroge peu, seulement en secours.
    if (direct || (direct === false && tries % 10 !== 9)) return direct;
    for (const address of PUBLIC_DNS) {
      try {
        const response = await this.fetch(address + name, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]) });
        if (response.ok) return Boolean((await response.json()).Answer?.length);
      } catch { /* le suivant */ }
    }
    return direct === null;
  }
  async _answers({ origin, abort }) {
    try {
      const response = await this.fetch(`${origin}/api/health`, { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]) });
      return (await response.json()).instance === this.instanceId;
    } catch (error) { this.unreached = error.cause?.code || error.message; return false; }
  }

  // --- Programme ------------------------------------------------------------------------------
  async _program(attempt) {
    const name = FILES[`${this.platform}-${this.arch}`];
    if (!name) throw fail('Cloudflare ne fournit pas de relais pour ce type d’ordinateur.');
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const program = path.join(this.directory, this.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
    const age = await fs.stat(program).then(({ mtimeMs }) => Date.now() - mtimeMs, () => null);
    if (age !== null && age < RENEW) return program;
    try { await this._download(attempt, name, program); }
    catch (error) { if (age === null || this.attempt !== attempt) throw error; } // l'ancien peut encore servir
    return program;
  }
  async _download(attempt, name, program) {
    this._set({ status: 'downloading', percent: 0 });
    const { signal } = attempt.abort, headers = { 'User-Agent': 'bleu-donjon' };
    const partial = path.join(this.directory, `${randomUUID()}.tmp`), folder = `${partial}.d`;
    try {
      const release = await this.fetch(LATEST, { headers: { ...headers, Accept: 'application/vnd.github+json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (!release.ok) throw fail('GitHub refuse de donner le programme du relais pour l’instant. Réessayez dans une heure.');
      const asset = (await release.json()).assets?.find(item => item.name === name), expected = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest)?.[1];
      if (!expected || !String(asset.browser_download_url).startsWith(DOWNLOADS)) throw fail('Le programme du relais est introuvable chez Cloudflare.');
      const response = await this.fetch(asset.browser_download_url, { headers, signal });
      if (!response.ok) throw fail('Le téléchargement du relais a échoué. Vérifiez votre connexion, puis réessayez.');
      const digest = createHash('sha256'), file = await fs.open(partial, 'wx', 0o700);
      try {
        let size = 0, percent = 0;
        for await (const chunk of response.body) {
          if ((size += chunk.length) > MAX_SIZE) throw fail('Le programme du relais est introuvable chez Cloudflare.');
          digest.update(chunk);
          await file.write(chunk);
          const next = Math.min(99, Math.floor(size / asset.size * 100));
          if (next > percent && this.attempt === attempt) this._set({ status: 'downloading', percent: percent = next });
        }
        await file.sync();
      } finally { await file.close(); }
      if (digest.digest('hex') !== expected) throw fail('Le programme reçu ne correspond pas à celui publié. Rien n’a été installé.');
      let ready = partial;
      if (name.endsWith('.tgz')) {
        await fs.mkdir(folder);
        await new Promise((resolve, reject) => { this.run('tar', ['-xzf', partial, '-C', folder, 'cloudflared'], { stdio: 'ignore' }).once('error', reject).once('close', code => (code ? reject(fail('Le programme du relais n’a pas pu être ouvert.')) : resolve())); });
        ready = path.join(folder, 'cloudflared');
        await fs.chmod(ready, 0o700);
        await fs.utimes(ready, new Date(), new Date()); // l'archive garde sinon la date de publication
      }
      await fs.rename(ready, program);
    } catch (error) {
      if (error.name === 'TypeError' || error.name === 'TimeoutError') throw fail('Le téléchargement du relais a échoué. Vérifiez votre connexion, puis réessayez.');
      throw error;
    } finally {
      await fs.rm(partial, { force: true });
      await fs.rm(folder, { recursive: true, force: true });
    }
  }
}
module.exports = { InternetService, isLoopback };
