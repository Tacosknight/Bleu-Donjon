'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../public');

test('chaque script du navigateur est chargé une seule fois, app.js avant ceux qui partagent sa portée', () => {
  const loaded = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<script src="\/(js\/[^"]+)"/g)].map(match => match[1]);
  // en.js est demandé par i18n.js, selon la langue.
  const present = fs.readdirSync(path.join(root, 'js'), { recursive: true }).map(name => `js/${name.replaceAll('\\', '/')}`).filter(name => name.endsWith('.js') && !/^js\/(vendor\/|i18n\/en\.js)/.test(name));
  assert.deepEqual(loaded.filter(name => !name.startsWith('js/vendor/')).sort(), present.sort());
  const first = loaded.indexOf('js/app.js');
  for (const name of loaded.filter(name => /^js\/(map-|network)|-ui\.js$/.test(name))) assert.ok(loaded.indexOf(name) > first, name);
});
