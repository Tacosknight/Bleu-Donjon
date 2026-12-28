'use strict';

// Difficulté d'une rencontre, d'après la table « Budget de PX par personnage » du SRD 5.2.1. Partagé par le serveur et le navigateur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Encounters = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const MAX_KINDS = 20, MAX_COUNT = 20, MAX_TOTAL = 60, MAX_HEROES = 12;
  const LEVELS = ['low', 'moderate', 'high'];
  // Une ligne par niveau de personnage, de 1 à 20 : faible, modérée, élevée.
  const BUDGET = [[50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
    [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000]];

  /** PX d'une créature, lus dans son bloc : « 10 (5 900 PX, ou 7 200 dans son antre ; BM +4) ». */
  function xpOf(challenge) {
    const inside = /\((?:PX|XP)?\s*(\d[\d\s,.]*)/.exec(String(challenge || ''));
    return inside ? Number(inside[1].replace(/\D/g, '')) : 0;
  }
  /** Budgets du groupe entier. Chaque personnage compte à son niveau. */
  function budget(levels) {
    return LEVELS.map((_name, at) => levels.reduce((sum, level) => sum + BUDGET[Math.max(1, Math.min(20, level)) - 1][at], 0));
  }
  /** Premier budget qui contient ces PX ; « beyond » s'ils les dépassent tous. */
  function rate(xp, levels) {
    if (!xp || !levels.length) return null;
    const at = budget(levels).findIndex(limit => xp <= limit);
    return at < 0 ? 'beyond' : LEVELS[at];
  }
  /** Liste venue du navigateur ou d'une archive : créatures distinctes et nombres entiers. */
  function read(creatures) {
    if (!Array.isArray(creatures) || !creatures.length) throw new Error('Choisissez au moins une créature.');
    if (creatures.length > MAX_KINDS) throw new Error(`${MAX_KINDS} créatures différentes maximum.`);
    const list = creatures.map(item => {
      if (!/^[a-z0-9-]{1,80}$/.test(item?.id)) throw new Error('Créature invalide.');
      if (!Number.isInteger(item.count) || item.count < 1 || item.count > MAX_COUNT) throw new Error(`De 1 à ${MAX_COUNT} pions par créature.`);
      return { id: item.id, count: item.count };
    });
    if (new Set(list.map(item => item.id)).size !== list.length) throw new Error('Créature invalide.');
    if (list.reduce((sum, item) => sum + item.count, 0) > MAX_TOTAL) throw new Error(`${MAX_TOTAL} pions maximum par rencontre.`);
    return list;
  }
  return { LEVELS, BUDGET, MAX_COUNT, MAX_TOTAL, MAX_HEROES, xpOf, budget, rate, read };
});
