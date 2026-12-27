'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createLinkCheck } = require('../src/services/linkCheck');
const { createOriginCheck } = require('../src/security/origins');
const { contentSecurityPolicy } = require('../src/security/contentPolicy');
const { ok, refused, table } = require('./support/table');

const TUNNEL = 'https://table.exemple.fr';
const answer = (body, init) => new Response(typeof body === 'string' ? body : JSON.stringify(body), init);
const failure = code => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });
function check(fetch, options = {}) {
  const calls = [];
  const run = createLinkCheck({
    instanceId: 'ici', isAllowedOrigin: createOriginCheck({ allowedOrigins: [TUNNEL, 'http://table.exemple.fr'], allowLan: true }),
    ownOrigins: () => [TUNNEL, 'http://table.exemple.fr', 'http://192.168.1.10:3000'], secureCookies: false,
    fetch: async (url, init) => { calls.push(url); assert.equal(init.redirect, 'manual'); return fetch(url); }, ...options
  });
  return Object.assign(async (address, current) => ({ ...await run(address, current), calls }), {});
}

test('chaque cause d’échec est nommée', async () => {
  const cases = [
    [() => answer({ status: 'ok', instance: 'ici' }), 'ok', /mène bien/],
    [() => answer({ status: 'ok', instance: 'ailleurs' }), 'other-server', /autre serveur/],
    [() => answer('<html>Bienvenue</html>'), 'other-site', /autre site/],
    [() => answer({ success: false }, { status: 403 }), 'host', /relais modifie/],
    [() => answer('Bad gateway', { status: 502 }), 'relay', /erreur 502/],
    [() => new Response(null, { status: 301, headers: { Location: 'https://ailleurs.fr' } }), 'redirect', /redirige/],
    [() => { throw failure('ENOTFOUND'); }, 'unreachable', /introuvable/],
    [() => { throw failure('ECONNREFUSED'); }, 'unreachable', /rien n’écoute/],
    [() => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); }, 'unreachable', /pare-feu/],
    [() => { throw failure('CERT_HAS_EXPIRED'); }, 'unreachable', /certificat/],
    [() => { throw failure('DEPTH_ZERO_SELF_SIGNED_CERT'); }, 'unreachable', /certificat/]
  ];
  for (const [fetch, code, message] of cases) {
    const result = await check(fetch)(`${TUNNEL}/#campagne=x`);
    assert.equal(result.code, code);
    assert.match(result.message, message);
    assert.deepEqual(result.calls, [`${TUNNEL}/api/health`]);
  }
});

test('une adresse inconnue n’est jamais contactée', async () => {
  const never = () => assert.fail('requête envoyée');
  for (const [address, code] of [
    ['https://inconnu.exemple.fr', 'origin'], ['http://192.168.1.1', 'other-machine'], ['http://169.254.169.254/latest', 'other-machine'],
    ['http://localhost:3000', 'loopback'], ['http://127.0.0.1:22', 'loopback'], ['http://[::1]:3000', 'loopback'], ['ftp://table.exemple.fr', 'invalid'], ['https://moi:secret@table.exemple.fr', 'invalid'], ['', 'invalid']
  ]) assert.equal((await check(never)(address)).code, code, address);
  assert.match((await check(never)('inconnu.exemple.fr')).message, /ALLOWED_ORIGINS=https:\/\/inconnu\.exemple\.fr/);
  assert.equal((await check(never, { secureCookies: true })('http://table.exemple.fr')).code, 'cookies');
  assert.equal((await check(never, { knowsLan: false })('http://192.168.1.77:3000')).code, 'container');
});

test('depuis la table : adresse valable, autre serveur, et MJ seulement', async t => {
  const origins = [];
  const { gm, ada, app } = await table(t, { allowedOrigins: origins });
  const real = `http://foundry.test:${app.server.address().port}`;
  origins.push(real);
  await refused(ada, 'room:check_link', { address: real });
  // Un nom fictif, sans DNS : l'échec est expliqué, pas l'erreur technique.
  const { result } = await ok(gm, 'room:check_link', { address: real });
  assert.equal(result.reachable, false);
  assert.equal(result.code, 'unreachable');
});

test('politique de sécurité du navigateur', async t => {
  const { gm } = await table(t);
  for (const path of ['/', '/api/health', '/js/app.js']) {
    const policy = (await fetch(gm.url + path)).headers.get('content-security-policy');
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /script-src 'self';/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.ok(!/unsafe-eval|script-src[^;]*unsafe-inline/.test(policy));
  }
  // Un en-tête Host forgé n'ajoute aucune directive.
  assert.ok(!contentSecurityPolicy("x; script-src *").includes('script-src *'));
  const policy = await new Promise((resolve, reject) => http.get(gm.url, { headers: { Host: 'mal.fr; script-src *' } }, r => { r.resume(); resolve(r.headers['content-security-policy']); }).on('error', reject));
  assert.ok(!policy?.includes('script-src *'));
});
