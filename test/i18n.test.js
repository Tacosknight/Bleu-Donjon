'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = dir => fs.readdirSync(path.join(root, dir), { recursive: true }).filter(name => name.endsWith('.js') && !/^(vendor|i18n)/.test(name)).map(name => path.join(dir, name));

const window = {};
vm.runInNewContext(read('public/js/i18n/en.js'), { window });
const { ui, server } = window.VTT_TEXTS;
const known = key => Object.hasOwn(ui, key) || Object.hasOwn(server, key);

/** Lit un texte à partir de son ouverture : { key, end }, avec {0}, {1}… pour ses valeurs. */
function literal(source, start) {
  const quote = source[start];
  let raw = '', count = 0, at = start + 1;
  while (source[at] !== quote) {
    if (source[at] === '\\') { raw += source.slice(at, at + 2); at += 2; continue; }
    if (quote === '`' && source.startsWith('${', at)) { at = closing(source, at + 2) + 1; raw += `{${count++}}`; continue; }
    raw += source[at++];
  }
  const escapes = { n: '\n', t: '\t' };
  return { key: raw.replace(/\\(.)/g, (_all, letter) => escapes[letter] ?? letter), end: at };
}
/** Position de l'accolade qui ferme une valeur, en sautant les textes qu'elle contient. */
function closing(source, at) {
  for (let depth = 0; ; at++) {
    if (/['"`]/.test(source[at])) at = literal(source, at).end;
    else if (source[at] === '{') depth++;
    else if (source[at] === '}' && depth-- === 0) return at;
  }
}
const found = (source, opening) => [...source.matchAll(opening)].map(match => literal(source, match.index + match[0].length - 1).key);

test('chaque texte de l’interface a sa traduction anglaise', () => {
  const missing = [];
  for (const file of files('public/js')) {
    const source = read(file);
    const keys = [...found(source, /\btr[`]/g), ...found(source, /\btr\(['"]/g), ...[...source.matchAll(/\b(?:count|plural)\([^']*?, '([^']+)'\)/g)].map(match => match[1])];
    // `tr` ne lit que l'interface : un texte connu du serveur seul resterait en français (utiliser `tr.given`).
    for (const key of keys) if (!Object.hasOwn(ui, key)) missing.push(`${file} : ${key}`);
  }
  assert.deepEqual(missing, []);
});

test('chaque texte de la page a sa traduction anglaise', () => {
  const page = read('public/index.html').replace(/<(svg|script|style)[^]*?<\/\1>|<!--[^]*?-->/g, '');
  const plain = text => text.replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/[ \t\r\n]+/g, ' ').trim();
  const texts = [...page.matchAll(/>([^<]+)</g), ...page.matchAll(/\b(?:aria-label|title|placeholder|alt|data-tip)="([^"]*)"/g)].map(match => plain(match[1]));
  const same = new Set(['Bleu Donjon', 'Aa', 'English', 'Ctrl Z']);
  assert.deepEqual([...new Set(texts)].filter(text => /\p{L}{2}/u.test(text) && !same.has(text) && !known(text)), []);
});

test('chaque refus du serveur a sa traduction anglaise', () => {
  const missing = [];
  for (const file of [...files('src'), ...files('public/js/shared')]) {
    for (const key of found(read(file), /\b(?:new Error|fail)\((?:\d+, )?['"`]/g)) {
      const french = /[à-ÿ’]|\b(le|la|les|de|un|une)\b/i.test(key);
      if (french && !known(key)) missing.push(`${file} : ${key}`);
    }
  }
  // Seuls le démarrage et l'administration en ligne de commande les affichent.
  assert.deepEqual(missing.filter(text => !/persistence|services requis|Dépendances manquantes|Configuration des assets/i.test(text)), []);
});

test('chaque salle et chaque meuble ont leur traduction anglaise', () => {
  const { ROOMS, CATEGORIES } = require('../public/js/shared/room-list'), { KINDS, GROUPS } = require('../public/js/shared/room-furniture');
  const texts = [...Object.values(CATEGORIES), ...Object.values(GROUPS), ...Object.values(KINDS).map(kind => kind.name), ...Object.values(ROOMS).flatMap(({ name, about, play, variant }) => [name, about, play, variant])];
  assert.deepEqual(texts.filter(text => !Object.hasOwn(server, text)), []);
});

test('une traduction n’invente aucune valeur', () => {
  for (const [key, text] of [...Object.entries(ui), ...Object.entries(server)]) {
    for (const [, index] of text.matchAll(/\{(\d+)/g)) assert.ok(key.includes(`{${index}}`), `${key} → ${text}`);
  }
});

/** Charge la traduction comme le navigateur, dans la langue voulue. */
function load(language) {
  const page = { VTT_TEXTS: { ui, server }, vttDisplay: { get: () => ({ language }) } };
  const document = { documentElement: {}, write() {} };
  vm.runInNewContext(read('public/js/i18n/i18n.js'), { window: page, document, navigator: { languages: ['fr'] } });
  return page.tr;
}

test('les phrases du serveur sont retrouvées avec leurs valeurs', () => {
  const tr = load('en');
  assert.equal(tr.server('Porte introuvable.'), 'Door not found.');
  assert.equal(tr.server('Pion introuvable : x'), 'Token not found: x');
  assert.equal(tr.message({ sender: 'Piège Déclenché', text: 'CLAC ! Ada a marché sur [Fosse Dissimulée] ! Mouvement stoppé net ! Subit 5 dégâts ! Altération subie : [À terre].' }).text,
    'SNAP! Ada stepped on [Hidden Pit]! Movement stopped dead! Takes 5 damage! Condition suffered: [Prone].');
  assert.equal(tr.given('Scène #2'), 'Scene #2');
  // Même mot français : la forme d'un sort, et la taille d'un cercle.
  assert.equal(tr.given('Rayon'), 'Ray');
  assert.equal(tr('Rayon'), 'Radius');
});

test('ce qu’écrit un joueur n’est jamais traduit', () => {
  const tr = load('en');
  const message = { sender: 'Ada', text: 'Porte introuvable.' };
  assert.equal(tr.message(message), message);
  assert.equal(tr.given('Le Vieux Moulin'), 'Le Vieux Moulin');
});

test('les pluriels suivent la langue, et le français reste intact', () => {
  assert.equal(load('en').count(0, 'pion'), '0 tokens');
  assert.equal(load('en').count(1, 'pion'), '1 token');
  assert.equal(load('fr').count(0, 'pion'), '0 pion');
  const french = load('fr'), name = 'Ada';
  assert.equal(french`Héros de ${name}`, 'Héros de Ada');
  assert.equal(load('en')`Héros de ${name}`, "Ada's hero");
  assert.equal(french.server('Porte introuvable.'), 'Porte introuvable.');
});
