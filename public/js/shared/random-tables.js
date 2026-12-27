'use strict';

// Tables aléatoires : lecture du texte écrit par le MJ. Partagé par le serveur et le navigateur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RandomTables = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const MAX_ROWS = 300, MAX_TEXT = 400, MAX_SOURCE = 40000, MAX_NUMBER = 1000;
  // « 4 : ogre », « 1-3 : rien », « 01–10. brume », « 5 - loup », « 6⇥troll »
  const NUMBERED = /^(\d{1,4})(?:\s*(?:-|–|—|à)\s*(\d{1,4}))?(?:\s*:\s*|[.)]\s+|\s*\t\s*|\s+[-–—]\s+)(.+)$/;
  // Sur un d100, « 00 » vaut 100.
  const numberOf = text => (/^0+$/.test(text) ? 100 : Number(text));

  /** Lignes d'une table : [{ from, to, text }], dans l'ordre. Une erreur dit quelle ligne corriger. */
  function parse(source) {
    if (typeof source !== 'string' || !source.trim()) throw new Error('Écrivez au moins un résultat, un par ligne.');
    if (source.length > MAX_SOURCE) throw new Error(`Table trop longue : ${MAX_SOURCE} caractères maximum.`);
    const lines = source.split(/\r?\n/).map((text, index) => ({ text: text.trim(), line: index + 1 })).filter(({ text }) => text);
    if (lines.length > MAX_ROWS) throw new Error(`Une table compte au plus ${MAX_ROWS} résultats.`);
    const read = lines.map(({ text, line }) => ({ line, text, match: text.match(NUMBERED) }));
    const numbered = read.some(({ match }) => match);
    const rows = read.map(({ line, text, match }, index) => {
      if (numbered && !match) throw new Error(`Ligne ${line} : commencez par un nombre, comme « 4 : ogre », ou retirez tous les nombres.`);
      const from = match ? numberOf(match[1]) : index + 1, to = match?.[2] ? numberOf(match[2]) : from, result = (match ? match[3] : text).trim();
      if (from > to || to > MAX_NUMBER) throw new Error(`Ligne ${line} : « ${match[1]}-${match[2] || match[1]} » n’est pas une plage valable.`);
      if (result.length > MAX_TEXT) throw new Error(`Ligne ${line} : ${MAX_TEXT} caractères maximum.`);
      return { from, to, text: result, line };
    }).sort((a, b) => a.from - b.from);
    rows.forEach((row, index) => {
      const before = rows[index - 1];
      if (!before) return;
      if (row.from <= before.to) throw new Error(`Le ${row.from} a deux résultats : lignes ${Math.min(before.line, row.line)} et ${Math.max(before.line, row.line)}.`);
      if (row.from > before.to + 1) throw new Error(before.to + 2 === row.from ? `Le ${before.to + 1} n’a pas de résultat.` : `De ${before.to + 1} à ${row.from - 1}, il manque un résultat.`);
    });
    return rows.map(({ from, to, text }) => ({ from, to, text }));
  }
  const span = rows => ({ first: rows[0].from, last: rows.at(-1).to });

  /** Noms des tables citées entre crochets. */
  const references = rows => [...new Set(rows.flatMap(({ text }) => [...text.matchAll(/\[([^[\]]{1,200})\]/g)].map(match => match[1].trim())))];
  const key = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

  return { MAX_ROWS, MAX_TEXT, MAX_SOURCE, parse, span, references, key };
});
