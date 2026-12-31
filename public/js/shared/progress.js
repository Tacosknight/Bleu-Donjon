'use strict';

// Expérience, niveaux et dés de vie d'un héros, selon le SRD 5.2.1. Partagé par le serveur et le navigateur.
// Seuls comptent les champs de sa fiche : `niveau`, `px` et `des_de_vie`. Une fiche sans eux n'a ni PX ni dés à dépenser.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sheet-rules'));
  else root.Progress = factory(root.SheetRules);
})(typeof self !== 'undefined' ? self : this, Rules => {
  const MAX_LEVEL = 20, MAX_XP = 999999, DICE = [6, 8, 10, 12];
  // PX à atteindre pour chaque niveau, de 1 à 20.
  const STEPS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
  // Noms de classe français et anglais, sans accents. La première reconnue l'emporte.
  const HIT_DICE = [[12, /barbar/], [10, /guerrier|fighter|paladin|rodeur|ranger/], [6, /ensorceleu|sorcer|magicien|wizard/]];

  const wholes = level => Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(level)) || 1));
  const plain = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  /** Faces du dé de vie d'une classe ; 8 pour une classe inconnue. */
  const hitDie = name => HIT_DICE.find(([, words]) => words.test(plain(name)))?.[0] || 8;
  /** PV gagnés à un niveau : moyenne du dé, arrondie au-dessus, et Constitution. */
  const gain = (die, con) => Math.max(1, die / 2 + 1 + con);
  /** Un héros arrivé avec un niveau élevé part du seuil de ce niveau. */
  const xpFrom = (level, xp) => Math.max(STEPS[wholes(level) - 1], xp);
  const nextAt = level => (level >= MAX_LEVEL ? null : STEPS[wholes(level)]);

  /**
   * Ce que la fiche d'un héros dit de sa progression.
   * `level`, `xp` et `dice` ({ value, max }) valent null quand sa fiche n'a pas le champ. `due` : assez de PX pour monter.
   */
  function read(template, hero) {
    const at = (key, type) => { const field = Rules.fieldAt(template, key); return field?.type === type ? Rules.stored(field, hero) : null; };
    const number = key => { try { return Rules.numberOf(template, hero, key); } catch { return null; } };
    const level = at('niveau', 'number') === null ? null : wholes(at('niveau', 'number'));
    const px = level === null ? null : at('px', 'number'), xp = px === null ? null : xpFrom(level, px);
    const next = xp === null ? null : nextAt(level), score = number('constitution');
    return {
      level, xp, next, due: next !== null && xp >= next, dice: at('des_de_vie', 'counter'),
      die: hitDie(at('classe', 'text') || hero?.class), con: score === null ? 0 : Math.floor((score - 10) / 2),
      pact: /^Occultiste/.test(at('lanceur', 'choice') || '')
    };
  }
  /** Part de chacun : à égalité, arrondie en dessous. */
  const share = (total, heroes) => (heroes > 0 ? Math.floor(total / heroes) : 0);
  return { MAX_LEVEL, MAX_XP, DICE, STEPS, hitDie, gain, xpFrom, nextAt, read, share };
});
