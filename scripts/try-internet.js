'use strict';
// Essai réel de « Jouer par Internet » : vrai téléchargement, vrai relais, vraie connexion par l'adresse publique.
// Lancé par GitHub quand ce code change ; demande un accès à Internet.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');
const { createServer } = require('../src/createServer');

const check = (value, message) => { if (!value) throw new Error(message); console.log(`ok : ${message}`); };
(async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-internet-'));
  const app = await createServer({ dataDirectory: directory, allowLan: true });
  try {
    await new Promise(resolve => app.server.listen(0, resolve));
    const { internet } = app.services, started = Date.now(), closed = new Promise(resolve => { internet.onChange = state => { if (['open', 'closed'].includes(state.status)) resolve(state); }; });
    // Chaque étape, avec son heure : un relais lent se comprend sans relancer l'essai.
    const log = text => console.log(`  ${((Date.now() - started) / 1000).toFixed(1)} s  ${text}`), { fetch: ask, run, authority } = internet;
    let before;
    internet.authority = async (...of) => { const answer = await authority(...of); if (answer !== before) log(`serveurs de Cloudflare : ${{ true: 'adresse publiée', false: 'pas encore publiée', null: 'sans réponse' }[answer]}`); before = answer; return answer; };
    internet.run = (program, args, options) => {
      const child = run(program, args, options);
      child.stderr?.on('data', chunk => { for (const line of String(chunk).split('\n')) if (/ ERR |Registered|has been created|Initial protocol/.test(line)) log(line.slice(21, 180)); });
      return child;
    };
    // Les machines d'essai partagent leur adresse : sans jeton, GitHub finit par refuser leurs demandes.
    const token = process.env.GITHUB_TOKEN;
    internet.fetch = async (url, options) => {
      if (token && new URL(url).hostname === 'api.github.com') options = { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } };
      try { const response = await ask(url, options); log(`${new URL(url).hostname} ${response.status}${String(url).includes('dns-query') ? ` ${(await response.clone().text()).slice(0, 60)}` : ''}`); return response; }
      catch (error) { log(`${new URL(url).hostname} ${error.cause?.code || error.message}`); throw error; }
    };
    internet.open();
    const state = await closed;
    console.log(`${state.status} après ${Math.round((Date.now() - started) / 1000)} s`, state.error || '');
    check(state.status === 'open', 'relais ouvert');
    for (let i = 0; i < 90 && !internet.state.confirmed; i++) await new Promise(resolve => setTimeout(resolve, 1000));
    console.log(`jointe après ${Math.round((Date.now() - started) / 1000)} s`, internet.unreached || '');
    check(internet.state.confirmed, 'l’adresse publique mène à cette table');
    const headers = { Origin: state.origin, 'Content-Type': 'application/json' };
    const session = await fetch(`${state.origin}/api/session`, { method: 'POST', headers, body: '{}' });
    const cookie = session.headers.get('set-cookie');
    check(/; Secure$/.test(cookie), 'cookie protégé');
    await new Promise((resolve, reject) => {
      const socket = io(state.origin, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie.split(';')[0], Origin: state.origin } });
      socket.once('connect', () => { socket.disconnect(); resolve(); }).once('connect_error', reject);
    });
    check(true, 'connexion en direct (WebSocket)');
    // Cinq joueurs arrivent en même temps : le relais gratuit n'accepte que 200 requêtes à la fois.
    const page = await (await fetch(state.origin)).text(), files = [...page.matchAll(/(?:src|href)="(\/[^"#]+)"/g)].map(match => match[1]);
    const answers = await Promise.all(Array(5).fill(files).flat().map(file => fetch(state.origin + file).then(async r => { await r.arrayBuffer(); return r.status; }, error => error.cause?.code || error.message)));
    const count = {};
    for (const answer of answers) count[answer] = (count[answer] || 0) + 1;
    console.log(`${files.length} fichiers, 5 fois :`, count);
    check(count[200] === answers.length, 'tous les fichiers reçus');
    await internet.close();
    check(internet.state.status === 'closed', 'relais fermé');
  } finally {
    await app.close();
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
