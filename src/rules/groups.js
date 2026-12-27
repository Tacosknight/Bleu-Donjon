'use strict';
const { CELL } = require('../../public/js/shared/grid');

/** Décalage d'un groupe : par cases entières si la scène est aimantée, pour garder sa forme. */
function shiftOf(map, { x, y }) {
  const round = value => map.grid?.snap ? Math.round(value / CELL) * CELL : Math.round(value);
  return { x: round(x), y: round(y) };
}
module.exports = { shiftOf };
