'use strict';
const { CELL, snapToken } = require('../../public/js/shared/grid');
const { distanceToSegment, intersects } = require('./tactical');

const REACH = 14; // cases explorées autour du centre
/**
 * Places d'un groupe autour d'un point : serrées, sans chevauchement, du même côté des murs.
 * Rend une place par taille, dans le même ordre. Faute de place libre, les murs ne comptent plus.
 */
function formation(map, sizes, center) {
  const walls = (map.walls || []).filter(wall => wall.blocksMovement !== false && !wall.isOpen).map(wall => [{ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }]);
  const taken = (map.tokens || []).map(({ x, y, size }) => ({ x, y, size: Number(size) || 40 }));
  const steps = Array.from({ length: 2 * REACH + 1 }, (_, index) => (index - REACH) * CELL);
  const around = steps.flatMap(x => steps.map(y => ({ x, y }))).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  const free = (spot, size) => taken.every(other => Math.max(Math.abs(other.x - spot.x), Math.abs(other.y - spot.y)) >= (other.size + size) / 2);
  const reachable = (spot, size) => walls.every(([a, b]) => distanceToSegment(spot, a, b) >= size / 2 && !intersects(center, spot, a, b));
  const places = [];
  // Les plus grands d'abord : ils trouvent plus difficilement une place.
  for (const index of sizes.map((_size, at) => at).sort((a, b) => sizes[b] - sizes[a])) {
    const size = sizes[index], spots = around.map(({ x, y }) => snapToken({ x: center.x + x, y: center.y + y }, size)).filter(spot => free(spot, size));
    const spot = spots.find(place => reachable(place, size)) || spots[0] || snapToken(center, size);
    taken.push({ ...spot, size });
    places[index] = spot;
  }
  return places;
}
module.exports = { formation };
