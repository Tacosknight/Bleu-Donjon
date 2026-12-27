'use strict';

// Grille, mesure et aimantation. Partagé par le serveur et le navigateur.
//
// Dans le monde, une case fait toujours 50 px : c'est l'image de fond qui est mise à
// l'échelle. Vitesses, portées et brouillard ne dépendent donc pas de la carte.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Grid = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const CELL = 50;
  const MEASURES = ['direct', 'cases', 'alternate'];
  const DEFAULT_GRID = Object.freeze({
    show: false,       // lignes dessinées par-dessus l'image
    snap: false,       // pions et murs aimantés
    unit: 1.5,         // valeur d'une case
    label: 'm',        // et son unité
    measure: 'direct'  // direct : à vol d'oiseau ; cases : diagonale = 1 ; alternate : 1 puis 2
  });

  /** Longueur d'un déplacement en pixels, selon la règle de mesure de la scène. */
  function distance(a, b, measure = 'direct') {
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    const long = Math.max(dx, dy), short = Math.min(dx, dy);
    if (measure === 'cases') return long;
    if (measure === 'alternate') {
      const cells = short / CELL, whole = Math.round(cells);
      // De case à case, une diagonale sur deux compte double ; entre deux, la moyenne.
      const aligned = Math.abs(cells - whole) < 1e-6 && Math.abs(long / CELL - Math.round(long / CELL)) < 1e-6;
      return long + (aligned ? Math.floor(whole / 2) * CELL : short / 2);
    }
    return Math.hypot(dx, dy);
  }

  /** Contour des points situés à `radius` du centre, ou null pour un simple cercle. */
  function outline(radius, measure) {
    if (measure === 'cases') return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: x * radius, y: y * radius }));
    if (measure !== 'alternate') return null;
    const k = 2 / 3;
    return [[1, 0], [k, k], [0, 1], [-k, k], [-1, 0], [-k, -k], [0, -1], [k, -k]].map(([x, y]) => ({ x: x * radius, y: y * radius }));
  }

  /** Centre un pion sur ses cases : au milieu d'une case, ou sur un angle s'il en couvre un nombre pair. */
  function snapToken(point, size = 40) {
    const even = Math.max(1, Math.round(size / CELL)) % 2 === 0;
    const snap = even
      ? value => Math.round(value / CELL) * CELL
      : value => Math.floor(value / CELL) * CELL + CELL / 2;
    return { x: snap(point.x), y: snap(point.y) };
  }

  /** Extrémité de mur : coin, milieu de côté ou centre de case. */
  function snapCorner(point) {
    const half = CELL / 2;
    return { x: Math.round(point.x / half) * half, y: Math.round(point.y / half) * half };
  }

  /** Distance lisible, dans l'unité de la scène. */
  function format(pixels, grid = DEFAULT_GRID, digits = 1) {
    return `${(pixels / CELL * (grid.unit ?? DEFAULT_GRID.unit)).toFixed(digits)} ${grid.label ?? DEFAULT_GRID.label}`.trim();
  }

  return { CELL, MEASURES, DEFAULT_GRID, distance, outline, snapToken, snapCorner, format };
});
