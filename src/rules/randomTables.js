'use strict';
// Tirage d'une table aléatoire : un nombre, sa ligne, puis les dés et les autres tables qu'elle cite.
const { randomInt } = require('node:crypto');
const { rollFormula } = require('./dice');
const { parse, span, key } = require('../../public/js/shared/random-tables');

const MAX_DEPTH = 6, MAX_STEPS = 60, MAX_RESULT = 1200;
const PART = /\[([^[\]]{1,200})\]|(?<![\p{L}\d])(\d{0,3}d(?:\d{1,4}|%)(?:[kd][hl]\d{0,2})?(?:[+-]\d{1,3}(?:d\d{1,4})?)*)(?![\p{L}\d])/giu;
const uniform = (from, to) => randomInt(from, to + 1);

/**
 * `table` : { name, source }. `find(clé)` rend une autre table du même MJ, ou undefined.
 * Une table inconnue reste écrite entre crochets : le MJ voit ce qui manque.
 */
function draw(table, { find = () => undefined, random = uniform, roll = rollFormula } = {}) {
  let steps = 0;
  const pick = ({ source }) => {
    const rows = parse(source), { first, last } = span(rows), number = random(first, last);
    return { first, last, number, text: rows.find(row => number >= row.from && number <= row.to).text };
  };
  const complete = (text, chain) => text.replace(PART, (whole, name, formula) => {
    if (++steps > MAX_STEPS) throw new Error('Ce résultat renvoie à trop de tables à la fois.');
    if (formula) { try { return String(roll(formula).total); } catch { return whole; } }
    const next = find(key(name));
    if (!next) return whole;
    if (chain.length >= MAX_DEPTH) throw new Error(`Ces tables se renvoient l’une à l’autre : ${[...new Set(chain)].slice(0, 3).join(', ')}.`);
    return complete(pick(next).text, [...chain, next.name]);
  });
  const result = pick(table);
  return { ...result, text: complete(result.text, [table.name]).slice(0, MAX_RESULT) };
}
module.exports = { draw };
