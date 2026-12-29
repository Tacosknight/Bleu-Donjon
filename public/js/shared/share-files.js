'use strict';

// Petits fichiers à partager : un sort, ou une table aléatoire avec celles qu'elle cite.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./random-tables'), require('./own-attacks'), require('./own-rooms'));
  else root.ShareFiles = factory(root.RandomTables, root.OwnAttacks, root.OwnRooms);
})(typeof self !== 'undefined' ? self : this, (RandomTables, OwnAttacks, OwnRooms) => {
  const VERSION = 1, MAX_TABLES = 40, MAX_NAME = 200;
  const MAX_SIZE = 5 * 1024 * 1024; // octets
  const FORMATS = { spell: 'bleu-donjon-sort', table: 'bleu-donjon-table', attack: 'bleu-donjon-attaque', boss: 'bleu-donjon-boss', room: 'bleu-donjon-salle' };
  const NAMED = { spell: 'Ce fichier n’est pas un sort Bleu Donjon.', table: 'Ce fichier n’est pas une table aléatoire Bleu Donjon.', attack: 'Ce fichier n’est pas une attaque Bleu Donjon.', boss: 'Ce fichier n’est pas un boss Bleu Donjon.', room: 'Ce fichier n’est pas une salle Bleu Donjon.' };
  const IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
  const { key } = RandomTables;
  const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

  const pack = (kind, content) => JSON.stringify({ format: FORMATS[kind], version: VERSION, ...content }, null, 2);
  /** Ouvre un fichier reçu. Une erreur dit s'il s'est trompé de fenêtre. */
  function open(text, kind) {
    let data = null;
    try { data = JSON.parse(text); } catch { /* pas du JSON */ }
    if (data?.format !== FORMATS[kind]) {
      if (data?.format === FORMATS.spell) throw new Error('Ce fichier contient un sort. Importez-le depuis les sorts d’une fiche.');
      if (data?.format === FORMATS.table) throw new Error('Ce fichier contient une table. Importez-le depuis « Tables aléatoires ».');
      if (data?.format === FORMATS.attack) throw new Error('Ce fichier contient une attaque. Importez-le depuis la fiche d’attaque d’un monstre.');
      if (data?.format === FORMATS.boss) throw new Error('Ce fichier contient un boss. Importez-le depuis « Combat de boss ».');
      if (data?.format === FORMATS.room) throw new Error('Ce fichier contient une salle. Importez-le depuis « Assembler un lieu ».');
      throw new Error(NAMED[kind]);
    }
    if (data.version !== VERSION) throw new Error('Ce fichier vient d’une version plus récente de Bleu Donjon.');
    return data;
  }

  /** Le son reste : il appartient à la campagne. `image` : contenu de l'image, ou rien. */
  function packSpell(spell, image = null) {
    const { name, form, matter, ending, color, size, duration, rounds, concentration, acts } = spell;
    return pack('spell', { spell: { name, form, matter, ending, color, size, duration, rounds, ...(concentration && { concentration }), ...(acts && { acts }), ...(image && { image }) } });
  }
  /** Rend { spell, image }. Le serveur contrôle ensuite chaque réglage. */
  function readSpell(text) {
    const { spell } = open(text, 'spell');
    if (!isObject(spell) || typeof spell.form !== 'string') throw new Error('Ce fichier de sort est abîmé.');
    const { name, form, matter, ending, color, size, duration, rounds, concentration, acts, image } = spell;
    if (image !== undefined && !IMAGE.test(image)) throw new Error('Ce fichier de sort est abîmé.');
    return { spell: { name, form, matter, ending, color, size, duration, rounds, ...(concentration && { concentration }), ...(acts && { acts }) }, image: image || null };
  }

  /** Une attaque et un boss du MJ : `readAttack` et `readBoss` de own-attacks.js disent ce qui ne va pas. */
  const packAttack = ({ id: _id, ...attack }) => pack('attack', { attack });
  const readAttack = text => { const { attack } = open(text, 'attack'), { id: _id, ...ready } = OwnAttacks.readAttack(attack); return ready; };
  const packBoss = ({ imageUrl: _url, ...boss }, image = null) => pack('boss', { boss: { ...boss, ...(image && { image }) } });
  /** Rend { boss, image }. */
  function readBoss(text) {
    const { boss } = open(text, 'boss'), image = boss?.image;
    if (image !== undefined && !IMAGE.test(image)) throw new Error('Ce fichier de boss est abîmé.');
    return { boss: OwnAttacks.readBoss({ ...boss, imageUrl: undefined }), image: image || null };
  }

  const packRoom = room => pack('room', { room: OwnRooms.readRoom(room) });
  const readRoom = text => OwnRooms.readRoom(open(text, 'room').room);

  /** Une table et toutes celles qu'elle cite, de proche en proche. `source(name)` : texte d'une table connue, sinon null. */
  async function withCited(name, source) {
    const found = [], seen = new Set([key(name)]), waiting = [name];
    while (waiting.length) {
      const table = await source(waiting.shift());
      if (!table) continue;
      if (found.length === MAX_TABLES) throw new Error(`Cette table en cite trop : ${MAX_TABLES} tables maximum par fichier.`);
      found.push({ name: table.name, source: table.source });
      for (const cited of RandomTables.references(RandomTables.parse(table.source))) if (!seen.has(key(cited))) { seen.add(key(cited)); waiting.push(cited); }
    }
    return found;
  }
  const packTables = tables => pack('table', { tables });
  function readTables(text) {
    const { tables } = open(text, 'table'), names = new Set();
    if (!Array.isArray(tables) || !tables.length || tables.length > MAX_TABLES) throw new Error('Ce fichier de table est abîmé.');
    return tables.map(table => {
      const name = typeof table?.name === 'string' ? table.name.trim() : '';
      if (!name || name.length > MAX_NAME || names.has(key(name))) throw new Error('Ce fichier de table est abîmé.');
      names.add(key(name));
      RandomTables.parse(table.source);
      return { name, source: table.source };
    });
  }
  const lines = source => source.trim().split(/\s*\n\s*/).join('\n');
  /**
   * Range des tables reçues à côté de celles du MJ, sans rien remplacer. Une table identique ressert ;
   * un nom déjà pris devient « Butin (2) », et les tables reçues citent ce nouveau nom.
   * `mine` : [{ name, source }]. Rend [{ name, source, same }], dans l'ordre reçu.
   */
  function merge(received, mine) {
    const known = new Map(mine.map(table => [key(table.name), table])), incoming = new Map(received.map(table => [key(table.name), table]));
    // Une table n'est « la même » que si celles qu'elle cite le sont aussi.
    const differs = new Set(received.filter(table => { const own = known.get(key(table.name)); return !own || lines(own.source) !== lines(table.source); }).map(table => key(table.name)));
    const cites = new Map(received.map(table => [key(table.name), RandomTables.references(RandomTables.parse(table.source)).map(key)]));
    for (let before = -1; before !== differs.size;) {
      before = differs.size;
      for (const [id, cited] of cites) if (cited.some(other => incoming.has(other) && differs.has(other) && known.has(other))) differs.add(id);
    }
    const taken = new Set([...known.keys(), ...incoming.keys()]), renamed = new Map();
    for (const [id, { name }] of incoming) {
      if (!differs.has(id) || !known.has(id)) continue;
      let next = name;
      for (let n = 2; taken.has(key(next)); n++) next = `${name.slice(0, MAX_NAME - 6)} (${n})`;
      taken.add(key(next));
      renamed.set(id, next);
    }
    return received.map(({ name, source }) => {
      const text = source.replace(/\[([^[\]]{1,200})\]/g, (whole, cited) => (renamed.has(key(cited)) ? `[${renamed.get(key(cited))}]` : whole));
      if (text !== source) RandomTables.parse(text);
      return { name: renamed.get(key(name)) || name, source: text, same: !differs.has(key(name)) };
    });
  }
  return { MAX_SIZE, MAX_TABLES, packSpell, readSpell, packAttack, readAttack, packBoss, readBoss, packRoom, readRoom, withCited, packTables, readTables, merge };
});
