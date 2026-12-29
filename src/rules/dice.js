'use strict';
const crypto = require('node:crypto');

const MAX_LENGTH = 120, MAX_TERMS = 20, MAX_DICE = 100, MAX_SIDES = 1000, MAX_NUMBER = 1000000;
const EXAMPLES = 'Exemples : 1d20+3, 2d20kh1+5, 1d20+1d4+2, 4d6dl1.';

/**
 * Analyse une formule composée : dés et nombres, séparés par + ou -.
 * Suffixes : khN / klN gardent les N meilleurs / pires dés, dhN / dlN les retirent.
 */
function parseFormula(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Formule de dé manquante.');
  const formula = raw.toLowerCase().replace(/\s+/g, '');
  if (formula.length > MAX_LENGTH) throw new Error('Formule trop longue.');
  const token = /([+-]?)(?:(\d*)d(\d+|%)(?:(kh|kl|dh|dl)(\d*))?|(\d+))/y;
  const terms = [];
  let dice = 0;
  while (token.lastIndex < formula.length) {
    const match = token.exec(formula);
    if (!match || (terms.length && !match[1])) throw new Error(`Formule de dé incorrecte. ${EXAMPLES}`);
    const [, sign, count, sides, select, amount, number] = match;
    const factor = sign === '-' ? -1 : 1;
    if (terms.length >= MAX_TERMS) throw new Error('Formule trop longue.');
    if (number !== undefined) {
      if (Number(number) > MAX_NUMBER) throw new Error('Modificateur trop grand.');
      terms.push({ sign: factor, value: Number(number) });
      continue;
    }
    const term = { sign: factor, count: count === '' ? 1 : Number(count), sides: sides === '%' ? 100 : Number(sides) };
    dice += term.count;
    if (term.count < 1 || dice > MAX_DICE) throw new Error(`Le nombre de dés doit être compris entre 1 et ${MAX_DICE}.`);
    if (term.sides < 2 || term.sides > MAX_SIDES) throw new Error(`Le nombre de faces doit être compris entre 2 et ${MAX_SIDES}.`);
    if (select) {
      const n = amount === '' ? 1 : Number(amount);
      const keep = select[0] === 'k' ? n : term.count - n;
      if (n < 1 || keep < 1 || keep > term.count) throw new Error('Nombre de dés à garder ou à retirer invalide.');
      term.keep = keep;
      // Garder les pires revient à retirer les meilleurs.
      term.best = select === 'kh' || select === 'dl';
    }
    terms.push(term);
  }
  return { formula, terms };
}

/** Lance une formule. `random(faces)` renvoie un entier de 1 à `faces`. */
function rollFormula(raw, random = sides => crypto.randomInt(1, sides + 1)) {
  const { formula, terms } = parseFormula(raw);
  let total = 0, modifier = 0;
  const detail = terms.map(term => {
    if (term.value !== undefined) {
      total += term.sign * term.value;
      modifier += term.sign * term.value;
      return term;
    }
    const dice = Array.from({ length: term.count }, () => ({ value: random(term.sides), kept: true }));
    if (term.keep !== undefined) {
      [...dice].sort((a, b) => term.best ? b.value - a.value : a.value - b.value).slice(term.keep).forEach(die => { die.kept = false; });
    }
    total += term.sign * dice.reduce((sum, die) => sum + (die.kept ? die.value : 0), 0);
    return { sign: term.sign, sides: term.sides, dice };
  });
  const groups = detail.filter(term => term.dice);
  const kept = groups.flatMap(term => term.dice.filter(die => die.kept).map(die => die.value));
  const d20 = groups.filter(term => term.sides === 20 && term.sign > 0).flatMap(term => term.dice.filter(die => die.kept));
  const natural = d20.length === 1 ? d20[0].value : null;
  return {
    formula, terms: detail, rolls: kept, modifier, total,
    count: kept.length, sides: groups.length === 1 ? groups[0].sides : null, natural,
    isCriticalSuccess: natural === 20, isCriticalFailure: natural === 1
  };
}

module.exports = { parseFormula, rollFormula };
