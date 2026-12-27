'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createOriginCheck, isPrivateHost, shareableOrigins } = require('../src/security/origins');

test('le réseau local est admis en même origine seulement', () => {
  const allowed = createOriginCheck({ allowedOrigins: ['https://vtt.example.org'], allowLan: true });
  assert.equal(allowed(undefined, 'x'), true);
  assert.equal(allowed('https://vtt.example.org', 'interne:3000'), true);
  assert.equal(allowed('http://192.168.1.10:3000', '192.168.1.10:3000'), true);
  assert.equal(allowed('http://192.168.1.66:3000', '192.168.1.10:3000'), false);
  assert.equal(allowed('http://192.168.1.10:8080', '192.168.1.10:3000'), false);
  assert.equal(allowed('http://evil.example:3000', 'evil.example:3000'), false, 'DNS rebinding');
  assert.equal(allowed('null', '192.168.1.10:3000'), false);
  assert.equal(createOriginCheck({})('http://192.168.1.10:3000', '192.168.1.10:3000'), false);
});
test('adresses privées', () => {
  for (const host of ['localhost', 'pc-salon', 'pc.local', '10.0.0.1', '172.31.0.1', '100.100.1.1', '[fd00::1]', '[::1]']) assert.equal(isPrivateHost(host), true, host);
  for (const host of ['8.8.8.8', '172.32.0.1', '100.128.0.1', 'example.com', '[2001:db8::1]', '192.168.1.1.evil.com', '']) assert.equal(isPrivateHost(host), false, host);
});
test('adresses à partager', () => {
  const interfaces = { lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }], eth: [{ address: '192.168.1.10', family: 'IPv4', internal: false }] };
  assert.deepEqual(shareableOrigins({ allowedOrigins: ['http://localhost:3000', 'https://a.example'], allowLan: true, port: 3000, interfaces }), ['https://a.example', 'http://192.168.1.10:3000']);
  const inner = [{ address: '172.17.0.1', family: 'IPv4', internal: false }];
  assert.deepEqual(shareableOrigins({ allowLan: true, port: 3000, interfaces: { docker0: inner, 'br-1a2b': inner } }), [], 'réseaux internes de Docker');
  assert.deepEqual(shareableOrigins({ allowedOrigins: ['http://localhost:3000'], port: 3000, interfaces }), []);
});
