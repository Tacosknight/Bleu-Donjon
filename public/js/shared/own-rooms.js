'use strict';

// Salles dessinées par le MJ : lecture stricte, passage à la forme du catalogue et contrôle des chemins. Lu par l'éditeur et par le serveur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./room-furniture'), require('./room-list'));
  else root.OwnRooms = factory(root.RoomFurniture, root.RoomList);
})(typeof self !== 'undefined' ? self : this, (Furniture, List) => {
  const { KINDS, spanOf, put } = Furniture;
  const MODULE = 24, GAP = [11, 12], SIZES = [12, 16, 20], MAX = { name: 80, play: 1000, pieces: 150, lights: 16, reach: [1, 14] };
  const count = length => Array.from({ length }, (_, at) => at);
  const startOf = size => (MODULE - size) / 2;

  /** Grille d'une salle : '#' mur, '.' sol, 'H' et 'L' meubles. Les quatre couloirs d'entrée sont toujours là. */
  function gridOf(size, isWall, items) {
    const start = startOf(size), core = n => n >= start && n < MODULE - start;
    const grid = count(MODULE).map(y => count(MODULE).map(x => (core(x) && core(y) ? (isWall(x, y) ? '#' : '.') : GAP.includes(x) || GAP.includes(y) ? '.' : '#')));
    for (const { stops, cells } of items) if (stops) for (const [x, y] of cells) grid[y][x] = stops;
    return grid;
  }

  const whole = (value, [low, high]) => Number.isInteger(value) && value >= low && value <= high;
  const fail = message => { throw new Error(message); };
  /** Une phrase écrite par le MJ, sans caractère invisible. */
  const words = (value, max, lines) => (typeof value === 'string' ? value.replace(lines ? /[^\P{C}\n]/gu : /\p{C}/gu, ' ').trim().slice(0, max) : '');
  /**
   * { name, category, size, floor: ['..#…', …], pieces: [{ kind, x, y, w, h, turn }], lights: [[x, y, portée]], play }
   * `floor` : une ligne par rangée du cœur ; meubles et feux sont en cases du module. Une erreur dit ce qui ne va pas.
   */
  function readRoom(input) {
    if (!input || typeof input !== 'object') fail('Cette salle est illisible.');
    const { size, floor, pieces, lights } = input, name = words(input.name, MAX.name).replace(/\s+/g, ' ');
    if (!name) fail('Donnez un nom à cette salle.');
    if (!SIZES.includes(size) || !Array.isArray(floor) || floor.length !== size || !floor.every(row => typeof row === 'string' && row.length === size && /^[.#]+$/.test(row))) fail('Le sol de cette salle est illisible.');
    if (!floor.some(row => row.includes('.'))) fail('Dessinez au moins une case de sol.');
    if (!Array.isArray(pieces) || !Array.isArray(lights)) fail('Cette salle est illisible.');
    if (pieces.length > MAX.pieces) fail('Cette salle a trop de meubles : 150 au maximum.');
    if (lights.length > MAX.lights) fail('Cette salle a trop de feux : 16 au maximum.');
    const start = startOf(size), isFloor = (x, y) => floor[y - start]?.[x - start] === '.';
    return {
      name, category: typeof input.category === 'string' && Object.hasOwn(List.CATEGORIES, input.category) ? input.category : '', size, floor: [...floor],
      pieces: pieces.map(piece => {
        const kind = piece && typeof piece.kind === 'string' && Object.hasOwn(KINDS, piece.kind) && KINDS[piece.kind];
        if (!kind || !whole(piece.w, kind.wide) || !whole(piece.h, kind.tall) || (kind.square && piece.w !== piece.h) || !whole(piece.turn, [0, 3]) || !whole(piece.x, [0, MODULE - 1]) || !whole(piece.y, [0, MODULE - 1])) fail('Un meuble de cette salle est illisible.');
        const ready = { kind: piece.kind, x: piece.x, y: piece.y, w: piece.w, h: piece.h, turn: piece.turn }, [w, h] = spanOf(ready);
        for (const dy of count(h)) for (const dx of count(w)) if (!isFloor(ready.x + dx, ready.y + dy)) fail('Un meuble de cette salle est dans un mur.');
        return ready;
      }),
      lights: lights.map(light => {
        if (!Array.isArray(light) || light.length !== 3 || !light.every(Number.isFinite) || !whole(light[2], MAX.reach)) fail('Un feu de cette salle est illisible.');
        const [x, y] = light.map(n => Math.round(n * 10) / 10);
        if (!isFloor(Math.floor(x), Math.floor(y))) fail('Un feu de cette salle est dans un mur.');
        return [x, y, light[2]];
      }),
      play: words(input.play, MAX.play, true)
    };
  }

  // L'eau d'abord, puis ce qui est au sol, les ponts, et le reste par-dessus.
  const layer = ({ kind }) => (kind === 'river' ? 0 : KINDS[kind].stops === '' ? 1 : KINDS[kind].stops === '.' ? 2 : 3);
  const made = new WeakMap();
  /** Forme du catalogue d'une salle déjà lue. */
  function compile(room) {
    if (made.has(room)) return made.get(room);
    const { size, floor, pieces, lights, name, category, play } = room, start = startOf(size);
    const items = [...pieces].sort((a, b) => layer(a) - layer(b)).map(({ kind, x, y, w, h, turn }) => put(kind, x, y, w, h, turn));
    const ready = { name, category, size, start, items, lights, play, about: '', variant: '', own: true, grid: gridOf(size, (x, y) => floor[y - start][x - start] === '#', items) };
    made.set(room, ready);
    return ready;
  }
  /** Copie modifiable d'une salle du catalogue : murs, meubles et feux, sans les gravures du sol. */
  function fromList(id, name = List.ROOMS[id].name) {
    const { size, category, cut = [], items, lights, play } = List.ROOMS[id], start = startOf(size), walls = new Set(cut.map(String));
    return {
      name, category, size, floor: count(size).map(y => count(size).map(x => (walls.has(`${x + start},${y + start}`) ? '#' : '.')).join('')),
      pieces: items.flatMap(item => item.pieces.map(piece => ({ ...piece }))), lights: lights.map(light => light.slice(0, 3)), play
    };
  }
  const blank = size => ({ name: '', category: '', size, floor: count(size).map(() => '.'.repeat(size)), pieces: [], lights: [], play: '' });

  // --- Chemins ---------------------------------------------------------------------------------
  const SIDES = ['N', 'E', 'S', 'W'], mouths = { N: [11, 0], E: [23, 11], S: [11, 23], W: [0, 11] };
  /** Cases atteintes par un pion de `span` cases de côté ; sa case est celle de son coin haut gauche. */
  function walk(grid, from, span) {
    const free = (x, y) => x >= 0 && y >= 0 && x + span <= MODULE && y + span <= MODULE && count(span).every(dy => count(span).every(dx => grid[y + dy][x + dx] === '.'));
    const seen = new Set(), queue = free(...from) ? [from] : [];
    if (queue.length) seen.add(from.join());
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const next = [x + dx, y + dy], key = next.join(); if (!seen.has(key) && free(...next)) { seen.add(key); queue.push(next); } }
    }
    return seen;
  }
  const mouthOf = (side, span) => mouths[side].map((n, axis) => (n === 23 && (side === 'E' ? axis === 0 : axis === 1) ? MODULE - span : n));
  /** Le plus grand groupe d'ouvertures reliées : { reached, joined }. */
  function best(grid, sides, span) {
    let found = { reached: new Set(), joined: [] };
    for (const side of sides) {
      if (found.joined.includes(side)) continue;
      const reached = walk(grid, mouthOf(side, span), span), joined = sides.filter(other => reached.has(mouthOf(other, span).join()));
      if (joined.length > found.joined.length || (joined.length === found.joined.length && reached.size > found.reached.size)) found = { reached, joined };
    }
    return found;
  }
  /**
   * Ce qui gêne la circulation, pour les ouvertures `sides` : `cut`, celles qui ne rejoignent pas les autres ; `tight`, celles qu'un pion de deux cases
   * n'atteint pas ; `lost`, les cases de sol sans accès.
   */
  function troubles({ grid, start }, sides = SIDES) {
    const one = best(grid, sides, 1), two = best(grid, one.joined, 2), lost = [];
    for (let y = start; y < MODULE - start; y++) for (let x = start; x < MODULE - start; x++) if (grid[y][x] === '.' && !one.reached.has(`${x},${y}`)) lost.push([x, y]);
    // Une salle murée de partout : aucune ouverture n'atteint le cœur.
    const inside = [...one.reached].some(key => key.split(',').every(n => n >= start && n < MODULE - start));
    return { cut: inside ? sides.filter(side => !one.joined.includes(side)) : [...sides], tight: one.joined.filter(side => !two.joined.includes(side)), lost };
  }
  return { MODULE, GAP, SIZES, SIDES, MAX, startOf, gridOf, readRoom, compile, fromList, blank, troubles };
});
