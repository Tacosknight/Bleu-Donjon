'use strict';

// Énigmes des salles : dalles à toucher dans l'ordre, balance, statues à tourner, rayon de lumière. Lu par le navigateur et par le serveur.
// Une énigme est rangée dans `scene.puzzles` ; chacune de ses pièces est un objet de la carte, avec `prop.piece = { puzzle, role, index }`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Puzzles = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const KINDS = {
    slabs: { name: 'Dalles à symboles' }, scales: { name: 'Balance' }, statues: { name: 'Statues tournantes' }, beam: { name: 'Rayon de lumière' }
  };
  // `clue` : un socle gravé. Dans l'énigme de la balance, les socles portent les poids.
  const ROLES = { slabs: ['slab'], scales: ['scales', 'weight'], statues: ['statue'], beam: ['source', 'mirror', 'crystal'] };
  const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // nord, est, sud, ouest
  const LEAN = [[Math.SQRT1_2, -Math.SQRT1_2], [1, 0], [Math.SQRT1_2, Math.SQRT1_2], [0, 1]]; // miroir : / — \ |
  const BOUNCES = 32, NEAR = 12, FAR = 16000;
  const same = (a, b) => a.length === b.length && a.every((item, at) => item === b[at]);

  // --- Rayon -----------------------------------------------------------------------------------
  /** Où ce rayon, qui suit une ligne ou une colonne, coupe ce mur : la distance, ou Infinity. */
  function wallAt({ x, y }, [dx, dy], wall) {
    const ex = wall.x2 - wall.x1, ey = wall.y2 - wall.y1, across = dx * ey - dy * ex;
    if (Math.abs(across) < 1e-9) return Infinity;
    const ox = wall.x1 - x, oy = wall.y1 - y, far = (ox * ey - oy * ex) / across, along = (ox * dy - oy * dx) / across;
    return far > 0.5 && along >= -1e-9 && along <= 1 + 1e-9 ? far : Infinity;
  }
  const stopsLight = wall => wall.blocksLight !== false && !(wall.wallType === 'door' && wall.isOpen);
  /**
   * Suit le rayon. `source` : { x, y, turn } ; `mirrors` : [{ x, y, turn }] ; `turn` null : pas encore choisi.
   * Rend { points, hit, touched, open } : le tracé, s'il atteint le cristal, les miroirs touchés, et le premier non choisi.
   */
  function trace({ source, mirrors, crystal }, walls) {
    const solid = walls.filter(stopsLight), points = [{ x: source.x, y: source.y }], touched = [];
    let at = points[0], step = STEP[source.turn];
    for (let n = 0; n <= BOUNCES; n++) {
      let near = Math.min(FAR, ...solid.map(wall => wallAt(at, step, wall))), found = null;
      for (const target of [crystal, source, ...mirrors]) {
        const ox = target.x - at.x, oy = target.y - at.y, ahead = ox * step[0] + oy * step[1];
        if (ahead > 0.5 && ahead < near && Math.abs(ox * step[1] - oy * step[0]) <= NEAR) [near, found] = [ahead, target];
      }
      at = { x: Math.round(at.x + step[0] * near), y: Math.round(at.y + step[1] * near) };
      points.push(at);
      if (found === crystal) return { points, hit: true, touched };
      const index = mirrors.indexOf(found);
      if (index < 0) break;
      if (!touched.includes(index)) touched.push(index);
      if (found.turn === null) return { points, hit: false, touched, open: index };
      const [mx, my] = LEAN[found.turn], dot = step[0] * mx + step[1] * my;
      if (Math.abs(dot) > 0.99) break; // pris par la tranche
      step = [Math.round(2 * dot * mx - step[0]), Math.round(2 * dot * my - step[1])];
    }
    return { points, hit: false, touched };
  }
  /** Positions qui mènent le rayon au cristal ; null : ce miroir ne sert pas. */
  function routes(layout, walls, most = 200) {
    const found = [], near = walls.filter(stopsLight);
    let tries = 0;
    const next = turns => {
      if (found.length >= most || ++tries > 6000) return;
      const { hit, open } = trace({ ...layout, mirrors: layout.mirrors.map((mirror, at) => ({ ...mirror, turn: turns[at] })) }, near);
      if (hit) found.push(turns);
      else if (open !== undefined) for (const turn of [0, 1, 2, 3]) next(turns.map((old, at) => (at === open ? turn : old)));
    };
    next(layout.mirrors.map(() => null));
    return found;
  }

  // --- Lecture d'une énigme ----------------------------------------------------------------------
  const piecesOf = (map, puzzle, role) => (map.props || []).filter(prop => prop.piece?.puzzle === puzzle.id && (!role || prop.piece.role === role)).sort((a, b) => a.piece.index - b.piece.index);
  /** Toutes ses pièces sont-elles encore là ? */
  function isWhole(map, puzzle) {
    const { solution, kind } = puzzle, count = role => new Set(piecesOf(map, puzzle, role).map(prop => prop.piece.index)).size;
    if (kind === 'slabs') return solution.every(sign => piecesOf(map, puzzle, 'slab').some(prop => prop.piece.sign === sign));
    if (kind === 'statues') return count('statue') === solution.length;
    if (kind === 'scales') return count('scales') === 1 && count('weight') === solution.weights.length;
    return count('source') === 1 && count('crystal') === 1 && count('mirror') === solution.length;
  }
  const layoutOf = (map, puzzle) => {
    const [source] = piecesOf(map, puzzle, 'source'), [crystal] = piecesOf(map, puzzle, 'crystal');
    return source && crystal && { source: { x: source.x, y: source.y, turn: source.look?.turn || 0 }, crystal: { x: crystal.x, y: crystal.y }, mirrors: piecesOf(map, puzzle, 'mirror').map(prop => ({ x: prop.x, y: prop.y, turn: puzzle.state[prop.piece.index] ?? 0 })) };
  };
  const beamOf = (map, puzzle) => { const layout = layoutOf(map, puzzle); return layout ? trace(layout, map.walls || []) : { points: [], hit: false, touched: [] }; };
  const loadOf = ({ state, solution: { base, weights } }) => { const sum = side => weights.reduce((total, weight, at) => total + (state[at] === side ? weight : 0), 0); return { left: base + sum('left'), right: sum('right') }; };
  /** La position actuelle est-elle la bonne ? */
  function isDone(map, puzzle) {
    const { kind, state, solution } = puzzle;
    if (kind === 'slabs') return state.length === solution.length;
    if (kind === 'statues') return same(state, solution);
    if (kind === 'scales') { const { left, right } = loadOf(puzzle); return left === right; }
    return beamOf(map, puzzle).hit;
  }
  /** Des poids qui équilibrent la balance, ou null. */
  function balance({ base, weights }) {
    for (let mask = 1; mask < 3 ** weights.length; mask++) {
      const sides = weights.map((_weight, at) => [null, 'right', 'left'][Math.floor(mask / 3 ** at) % 3]);
      if (sides.reduce((total, side, at) => total + (side === 'right' ? weights[at] : side === 'left' ? -weights[at] : 0), 0) === base) return sides;
    }
    return null;
  }

  /** Lieu d'une pièce parmi les autres : 'NO', 'E'… quand cela suffit à la désigner, sinon son numéro. */
  function labelsOf(props) {
    const x = props.reduce((sum, prop) => sum + prop.x, 0) / props.length, y = props.reduce((sum, prop) => sum + prop.y, 0) / props.length;
    const spots = props.map(prop => ['E', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'][(Math.round(Math.atan2(prop.y - y, prop.x - x) / (Math.PI / 4)) + 8) % 8]);
    return props.length > 1 && new Set(spots).size === spots.length ? spots : null;
  }
  /** Ce que disent les indices, dans l'ordre : un par élément utile de la solution. */
  function factsOf(map, puzzle) {
    const { kind, solution } = puzzle;
    if (kind === 'slabs') return solution.map((sign, at) => ({ type: 'slab', rank: at + 1, sign }));
    if (kind === 'statues') { const spots = labelsOf(piecesOf(map, puzzle, 'statue')); return solution.map((turn, at) => ({ type: 'statue', number: at + 1, ...(spots && { spot: spots[at] }), turn })); }
    if (kind === 'beam') return solution.flatMap((turn, at) => (turn === null ? [] : [{ type: 'mirror', number: at + 1, turn }]));
    return solution.weights.map(weight => ({ type: 'weight', weight }));
  }
  /** Indice de ce socle : { text } écrit par le MJ, un fait tiré de la solution, ou null. */
  function clueOf(map, puzzle, { role, index }) {
    // Le poids imposé se lit sur la balance même.
    if (role === 'scales') return { type: 'base', weight: puzzle.solution.base };
    if (role !== 'clue' && role !== 'weight') return null;
    const text = puzzle.texts?.[index];
    if (text !== undefined) return text ? { text } : null;
    const facts = factsOf(map, puzzle);
    if (role === 'weight') return facts[index] || null;
    return facts[puzzle.order[index]] || null;
  }
  /** État d'une pièce, sans rien de la solution. */
  function stateOf(map, puzzle, { role, index, sign }) {
    const base = { kind: puzzle.kind, role, solved: puzzle.solved };
    if (role === 'slab') return { ...base, sign, on: puzzle.solved ? puzzle.solution.includes(sign) : puzzle.state.includes(sign) };
    if (role === 'statue') { const spots = labelsOf(piecesOf(map, puzzle, 'statue')); return { ...base, number: index + 1, ...(spots && { spot: spots[index] }), turn: puzzle.state[index] }; }
    if (role === 'mirror') return { ...base, number: index + 1, turn: puzzle.state[index] };
    if (role === 'crystal') return { ...base, on: puzzle.solved };
    if (role === 'weight') return { ...base, index, sign, at: puzzle.state[index] };
    if (role === 'scales') { const { left, right } = loadOf(puzzle); return { ...base, tilt: Math.sign(right - left), weights: piecesOf(map, puzzle, 'weight').map(({ piece }) => ({ index: piece.index, sign: piece.sign, at: puzzle.state[piece.index] })) }; }
    return base;
  }
  return { KINDS, ROLES, STEP, trace, routes, piecesOf, isWhole, layoutOf, beamOf, isDone, balance, factsOf, clueOf, stateOf };
});
