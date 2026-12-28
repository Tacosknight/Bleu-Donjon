'use strict';
const { randomInt } = require('node:crypto');

const ELEMENTS = ['stone', 'ember', 'frost', 'storm', 'thorn', 'bone', 'glass', 'forge', 'wood', 'pearl'];
const TRAYS = ['none', 'felt', 'slab', 'chart', 'deck', 'altar'];
const inUnit = value => Number.isFinite(value) && value >= 0 && value <= 1;

/**
 * Mise en scène d'un lancer : matière, plateau, force et direction choisis par le lanceur, graine tirée ici
 * pour que tous les écrans montrent le même mouvement. Aucun de ces champs n'influe sur le résultat.
 * Un jet secret est toujours neutre : ni la matière, ni le plateau, ni l'élan ne disent qui lance.
 */
function readCast(raw, { secret = false } = {}) {
  const cast = !secret && raw && typeof raw === 'object' ? raw : {};
  let [x, y] = Array.isArray(cast.angle) ? cast.angle.map(Number) : [];
  // Sans geste, les dés partent vers le haut, un peu de biais.
  if (!Number.isFinite(Math.hypot(x, y)) || Math.hypot(x, y) < 0.01) [x, y] = [randomInt(-700, 701) / 1000, 1];
  const size = Math.hypot(x, y);
  return {
    seed: randomInt(0, 2 ** 32),
    element: ELEMENTS.includes(cast.element) ? cast.element : 'stone',
    tray: TRAYS.includes(cast.tray) ? cast.tray : 'none',
    force: inUnit(cast.force) ? Math.round(cast.force * 100) / 100 : 0.35 + randomInt(0, 36) / 100,
    angle: [x, y].map(value => Math.round(value / size * 1000) / 1000)
  };
}
module.exports = { ELEMENTS, TRAYS, readCast };
