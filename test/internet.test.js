'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');
const { InternetService } = require('../src/services/internetService');
const { relay, ORIGIN } = require('./support/relay');
const { table, ok, call } = require('./support/table');

const HOST = ORIGIN.slice(8);
const until = async check => { for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('Trop long.'); };
/** Requête telle qu'un navigateur l'envoie, sur cette machine ou à travers le relais. */
const api = (socket, method, route, { body, cookie = socket.cookie, host, origin, ip } = {}) => new Promise((resolve, reject) => {
  const { hostname, port } = new URL(socket.url), here = `localhost:${port}`;
  const request = http.request({ hostname, port, method, path: `/api${route}`, headers: { Host: host || here, ...(method !== 'GET' && { Origin: origin || (host ? `https://${host}` : `http://${here}`) }), 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...(ip && { 'CF-Connecting-IP': ip }) } }, response => {
    let text = '';
    response.on('data', chunk => { text += chunk; }).on('end', () => resolve({ status: response.statusCode, set: response.headers['set-cookie']?.[0], ...JSON.parse(text) }));
  }).on('error', reject);
  request.end(body && JSON.stringify(body));
});
/** Table dont le relais est faux, programme déjà installé. */
async function online(t, mode) {
  const fake = relay(mode), port = { url: null };
  const all = await table(t, { allowLan: true, groupFiles: false, internet: { ...fake, platform: 'linux', arch: 'x64', fetch: url => (String(url).startsWith(ORIGIN) ? fetch(port.url + String(url).slice(ORIGIN.length)) : Promise.reject(new TypeError('hors ligne'))) } });
  port.url = all.gm.url;
  const folder = path.join(all.directory, 'relay');
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'cloudflared'), '');
  const open = async () => { const answer = await api(all.gm, 'POST', '/internet', { body: {} }); await until(() => all.app.services.internet.state.status === 'open'); return answer; };
  return { ...all, fake, open, internet: all.app.services.internet, port: Number(new URL(all.gm.url).port) };
}

test('le MJ ouvre la table depuis l’ordinateur du serveur, puis la ferme', async t => {
  const { gm, ada, fake, open, internet, port } = await online(t);
  assert.equal((await api(ada, 'GET', '/internet')).status, 403);
  assert.equal((await api(ada, 'POST', '/internet')).status, 403);
  // Un MJ sur un autre appareil du réseau voit l'état, sans pouvoir l'ouvrir.
  const lan = { host: `192.168.1.5:${port}`, origin: `http://192.168.1.5:${port}` };
  assert.deepEqual([(await api(gm, 'GET', '/internet', lan)).canControl, (await api(gm, 'POST', '/internet', lan)).status], [false, 403]);
  assert.equal((await api(gm, 'GET', '/internet')).canControl, true);
  assert.equal((await api(gm, 'GET', '/campaigns', { host: HOST, origin: ORIGIN })).status, 200);
  assert.equal((await api(gm, 'POST', '/session', { host: HOST, body: {} })).status, 403, 'adresse refusée tant que rien n’est ouvert');

  assert.deepEqual((await open()).state, { status: 'opening' });
  assert.deepEqual(internet.state, { status: 'open', origin: ORIGIN, confirmed: true });
  assert.deepEqual(fake.calls[0].slice(-1), [`http://127.0.0.1:${port}`]);
  assert.deepEqual((await api(gm, 'POST', '/internet')).state.status, 'open');
  assert.equal(fake.calls.length, 1, 'un seul relais à la fois');
  const invite = await ok(gm, 'room:invite');
  assert.equal(invite.internet, ORIGIN);
  assert.equal((await ok(gm, 'room:check_link', { address: ORIGIN })).result.code !== 'origin', true);
  assert.equal((await api(gm, 'POST', '/internet', { host: HOST })).status, 403, 'jamais depuis Internet');

  assert.deepEqual((await api(gm, 'DELETE', '/internet')).state, { status: 'closed' });
  await until(() => fake.children[0].signalCode || fake.children[0].exitCode !== null);
  assert.equal((await api(gm, 'POST', '/session', { host: HOST, body: {} })).status, 403);
  assert.ok(gm.received.some(({ event, payload }) => event === 'internet:state' && payload.status === 'open'));
  assert.equal(ada.received.some(({ event }) => event === 'internet:state'), false);
});

test('par Internet : cookie protégé, essais comptés par visiteur, aucune campagne créée', async t => {
  const { gm, open } = await online(t);
  await open();
  const visitor = (ip, route = '/session', cookie = null) => api(gm, 'POST', route, { host: HOST, ip, cookie, body: {} });
  const first = await visitor('203.0.113.1');
  assert.match(first.set, /; Secure$/);
  assert.doesNotMatch((await api(gm, 'POST', '/session', { cookie: null, body: {} })).set, /Secure/);
  let last;
  for (let i = 0; i < 25; i++) last = await visitor('203.0.113.1');
  assert.equal(last.status, 429);
  assert.equal((await visitor('203.0.113.2')).status, 200, 'les autres ne sont pas bloqués');
  assert.equal((await api(gm, 'POST', '/session', { body: {} })).status, 200, 'le MJ non plus');

  const cookie = first.set.split(';')[0];
  const connect = headers => new Promise((resolve, reject) => { const socket = io(gm.url, { extraHeaders: headers, transports: ['websocket'], reconnection: false }); t.after(() => socket.disconnect()); socket.once('connect', () => resolve(socket)).once('connect_error', reject); });
  const guest = await connect({ Cookie: cookie, Host: HOST, Origin: ORIGIN });
  assert.match((await call(guest, 'room:create', { roomId: 'Intrus' })).error, /Par Internet/);
  assert.match((await call(guest, 'room:create_example', {})).error, /Par Internet/);
  assert.equal((await api(gm, 'POST', '/campaigns/import?name=Intrus', { host: HOST, cookie })).status, 403);
  assert.equal((await call(guest, 'room:join', { roomId: 'table', username: 'X' })).success, false);
  const { code } = await ok(gm, 'room:invite');
  await ok(guest, 'room:join', { roomId: 'table', username: 'Zoé', invitationCode: code });
  await assert.rejects(connect({ Cookie: cookie, Host: HOST, Origin: 'https://autre.trycloudflare.com' }));
});

test('un lien personnel rend sa place à un joueur, une seule fois', async t => {
  const { app, gm, ada, bob, open } = await online(t);
  await open();
  const { members } = await ok(gm, 'room:members:list'), idOf = name => members.find(member => member.name === name).memberId;
  const link = (socket, name, roomId = 'table') => api(socket, 'POST', '/session/return', { body: { roomId, memberId: idOf(name) } });
  const claim = code => api(gm, 'POST', '/session/return/claim', { host: HOST, cookie: null, body: { code } });
  assert.equal((await link(ada, 'Bob')).status, 403);
  assert.equal((await link(gm, 'MJ')).status, 400);
  assert.equal((await api(gm, 'POST', '/session/return', { body: { roomId: 'table', memberId: 'x' } })).status, 404);
  const old = await link(gm, 'Ada'), { code } = await link(gm, 'Ada');
  assert.equal((await claim(old.code)).status, 400, 'remplacé');
  const back = await claim(code);
  assert.deepEqual([back.roomId, back.username], ['table', 'Ada']);
  assert.match(back.set, /; Secure$/);
  const { sessions } = app.services, tokenOf = cookie => cookie.split(';')[0].split('=')[1];
  assert.equal(sessions.resolve(tokenOf(back.set)), sessions.resolve(tokenOf(ada.cookie)));
  assert.equal(sessions.isLinked(tokenOf(back.set)), false);
  const again = await claim(code);
  assert.deepEqual([again.status, again.set], [400, undefined]);
  assert.match(again.error, /Demandez-en un nouveau/);

  // Ce lien ouvre toutes les tables d'une personne : pas question de le donner au MJ d'une seule.
  await ok(bob, 'room:create', { roomId: 'À Bob' });
  assert.match((await link(gm, 'Bob')).error, /Un MJ revient/);
  const { code: other } = await (async () => { await ok(bob, 'room:join', { roomId: 'À Bob', username: 'Bob' }); return ok(bob, 'room:invite'); })();
  await ok(ada, 'room:join', { roomId: 'À Bob', username: 'Ada', invitationCode: other });
  assert.match((await link(gm, 'Ada')).error, /autre MJ/);
});

test('une adresse que la box ne connaît pas encore est confirmée plus tard', async t => {
  const { gm, internet, open } = await online(t);
  const real = internet.fetch;
  let known = false;
  internet.fetch = (url, options) => (String(url).startsWith(ORIGIN) && !known ? Promise.reject(new TypeError('ENOTFOUND')) : real(url, options));
  await open();
  assert.deepEqual([internet.state.confirmed, internet.unreached], [false, 'ENOTFOUND']);
  known = true;
  await until(() => internet.state.confirmed);
  assert.equal((await api(gm, 'GET', '/internet')).state.confirmed, true);
});

test('une adresse que Cloudflare tarde à publier : le lien attend, puis arrive', async t => {
  const { gm, internet } = await online(t);
  let known = false;
  internet.authority = async () => known;
  await api(gm, 'POST', '/internet', { body: {} });
  await until(() => internet.state.status === 'publishing');
  assert.equal((await ok(gm, 'room:invite')).internet ?? null, null, 'aucun lien avant l’heure');
  assert.equal('origin' in (await api(gm, 'GET', '/internet')).state, false);
  known = true;
  await until(() => internet.state.status === 'open');
  assert.equal(internet.state.confirmed, true);
  await internet.close();
  // Annuler pendant l'attente, puis une adresse jamais publiée.
  known = false;
  internet.open();
  await until(() => internet.state.status === 'publishing');
  await internet.close();
  assert.deepEqual(internet.state, { status: 'closed' });
  internet.publication = 200;
  internet.open();
  await until(() => internet.state.error);
  assert.match(internet.state.error, /pas publié/);
});

test('sans réponse directe, un DNS public suffit, et le second sert de secours', async () => {
  const asked = [], known = (fetch, direct, tries = 0) => new InternetService({ directory: '', port: () => 1, authority: async () => direct, fetch: async url => { asked.push(new URL(url).hostname); return fetch(url); } })._isKnown({ origin: ORIGIN, abort: new AbortController(), dns: {} }, tries);
  const yes = () => Response.json({ Answer: [{}] }), no = () => Response.json({ Status: 3 });
  assert.equal(await known(no, true), true);
  assert.equal(await known(yes, false), false);
  assert.deepEqual(asked, [], 'une réponse directe évite les autres');
  assert.equal(await known(yes, false, 9), true, 'vérifié de temps en temps');
  assert.equal(await known(no, null), false);
  assert.equal(await known(url => (url.includes('google') ? Promise.reject(new TypeError('bloqué')) : no()), null), false);
  assert.deepEqual(asked.slice(-2), ['dns.google', 'cloudflare-dns.com']);
  assert.equal(await known(() => Promise.reject(new TypeError('hors ligne')), null), true);
});

test('par le relais, la page tient en peu de fichiers et garde tous ses scripts', async t => {
  const { gm, open } = await online(t);
  const page = (route, host) => new Promise((resolve, reject) => http.get({ port: new URL(gm.url).port, host: '127.0.0.1', path: route, headers: host ? { Host: host } : {} }, response => {
    let text = '';
    response.setEncoding('utf8').on('data', chunk => { text += chunk; }).on('end', () => resolve({ status: response.statusCode, headers: response.headers, text }));
  }).on('error', reject));
  const filesOf = html => [...html.matchAll(/<(?:script src|link rel="stylesheet" href)="([^"]+)"/g)].map(match => match[1]);
  await open();
  const near = filesOf((await page('/')).text), far = filesOf((await page('/', HOST)).text);
  assert.ok(near.length > 60);
  assert.ok(far.length <= 12, `${far.length} fichiers`);
  let everything = '';
  for (const file of far) {
    const { status, headers, text } = await page(file, HOST);
    assert.equal(status, 200);
    if (file.startsWith('/groupe/')) assert.match(headers['content-type'], file.endsWith('.js') ? /javascript/ : /css/);
    if (file.endsWith('.js')) new Function(text); // une erreur de syntaxe ferait tout perdre
    everything += text;
  }
  let last = -1;
  for (const file of near.filter(name => name.startsWith('/js/') && !name.includes('vendor'))) {
    const at = everything.indexOf((await page(file)).text);
    assert.ok(at >= 0, file);
    if (!/display|i18n|icons/.test(file)) { assert.ok(at > last, `${file} dans l’ordre`); last = at; }
  }
  assert.equal((await page('/groupe/inconnu.js', HOST)).status, 404);
});

test('chaque panne du relais donne sa raison', async t => {
  for (const [mode, reason] of [['offline', /pas donné d’adresse/], ['blocked', /port 7844/], ['drop', /s’est arrêté/]]) {
    const { gm, internet } = await online(t, mode);
    await api(gm, 'POST', '/internet', { body: {} });
    await until(() => internet.state.error);
    assert.match(internet.state.error, reason);
    assert.deepEqual([internet.state.status, internet.origin], ['closed', null]);
  }
});

test('le programme est contrôlé avant d’être installé', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-relais-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const content = Buffer.from('programme'), good = createHash('sha256').update(content).digest('hex');
  const asset = { name: 'cloudflared-linux-amd64', size: content.length, digest: `sha256:${good}`, browser_download_url: 'https://github.com/cloudflare/cloudflared/releases/download/1/cloudflared-linux-amd64' };
  const attempt = async (change, options) => {
    const fake = relay();
    const service = new InternetService({ ...fake, directory, port: () => 1, platform: 'linux', arch: 'x64', fetch: async url => (String(url).includes('api.github') ? Response.json({ assets: [{ ...asset, ...change }] }) : new Response(content)), ...options });
    service.settle = 1;
    service.open();
    await until(() => service.state.error || service.state.status === 'open');
    await service.close();
    return { error: service.state.error, runs: fake.calls.length, files: await fs.readdir(directory) };
  };
  for (const [change, reason] of [[{ digest: `sha256:${'0'.repeat(64)}` }, /ne correspond pas/], [{ digest: null }, /introuvable/], [{ browser_download_url: 'https://exemple.org/x' }, /introuvable/]]) {
    const { error, runs, files } = await attempt(change);
    assert.match(error, reason);
    assert.deepEqual([runs, files], [0, []]);
  }
  assert.match((await attempt({}, { platform: 'aix' })).error, /type d’ordinateur/);
  assert.match((await attempt({}, { fetch: () => Promise.reject(new TypeError('fetch failed')) })).error, /connexion/);
  const done = await attempt({});
  assert.deepEqual([done.error, done.runs, done.files.sort()], [undefined, 1, ['cloudflared', 'config.yml']]);
  const program = path.join(directory, 'cloudflared');
  assert.ok((await fs.stat(program)).mode & 0o100);
  // Ancien : renouvelé si possible, gardé si GitHub ne répond pas.
  const old = new Date(Date.now() - 200 * 86400000);
  await fs.utimes(program, old, old);
  assert.equal((await attempt({}, { fetch: () => Promise.reject(new TypeError('hors ligne')) })).runs, 1);
});
