'use strict';
// Énigmes : tirage, relecture et gestes. Ce que voit chacun est dans public/js/shared/puzzles.js.
const { randomUUID, randomInt } = require('node:crypto');
const Shared = require('../../public/js/shared/puzzles');
const { KINDS: FURNITURE } = require('../../public/js/shared/room-furniture');
const { MAX_ACTIONS, readAction, TARGETS } = require('./triggers');
const { distance } = require('./tactical');
const { heroesOf, tokenOfHero } = require('./party');
const { reachOf } = require('./devices');

const WHO = ['ask', 'free', 'gm'], SIGNS = 6, SEQUENCE = 4, MAX_TEXT = 500, MAX_PIECES = 40, MAX_WEIGHT = 99;
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const whole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
const list = (value, test, low = 1, high = MAX_PIECES) => Array.isArray(value) && value.length >= low && value.length <= high && value.every(test);
const fail = message => { throw new Error(message); };
const pick = items => items[randomInt(items.length)];
const shuffle = items => { const left = [...items]; return items.map(() => left.splice(randomInt(left.length), 1)[0]); };
const numbers = count => Array.from({ length: count }, (_item, at) => at);

function readActions(input) {
  if (!Array.isArray(input) || input.length > MAX_ACTIONS) fail('Énigme invalide.');
  const actions = input.map(readAction);
  if (actions.some(({ type }) => type === 'teleport')) fail('Une énigme ne déplace personne.');
  return actions;
}
function readSolution(kind, input) {
  const good = kind === 'slabs' ? list(input, sign => whole(sign, 0, SIGNS - 1), 2, 8) : kind === 'statues' ? list(input, turn => whole(turn, 0, 3)) : kind === 'beam' ? list(input, turn => turn === null || whole(turn, 0, 3))
    : whole(input?.base, 1, MAX_WEIGHT * 6) && list(input.weights, weight => whole(weight, 1, MAX_WEIGHT), 2, 6);
  if (!good) fail('Cette solution est illisible.');
  return kind === 'scales' ? { base: input.base, weights: [...input.weights] } : [...input];
}
function readTexts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Énigme invalide.');
  return Object.fromEntries(Object.entries(input).map(([index, text]) => {
    if (!whole(Number(index), 0, MAX_PIECES) || typeof text !== 'string' || text.length > MAX_TEXT) fail('Un indice tient en 500 caractères.');
    return [Number(index), text.trim()];
  }));
}
function readState(kind, input, solution) {
  const good = kind === 'slabs' ? list(input, sign => whole(sign, 0, SIGNS - 1), 0, solution.length) : kind === 'scales' ? list(input, side => [null, 'left', 'right'].includes(side)) && input.length === solution.weights.length
    : list(input, turn => whole(turn, 0, 3)) && input.length === solution.length;
  if (!good) fail('Énigme invalide.');
  return [...input];
}
function readPuzzle(input) {
  if (!input || typeof input !== 'object' || !isId(input.id) || typeof input.kind !== 'string' || !Object.hasOwn(Shared.KINDS, input.kind) || !WHO.includes(input.who)) fail('Énigme invalide.');
  const { id, kind, who } = input, solution = readSolution(kind, input.solution);
  if (!list(input.order ?? [], at => whole(at, -1, MAX_PIECES), 0) || !list(input.allowed ?? [], slot => whole(slot, 0, 1000), 0, 100)) fail('Énigme invalide.');
  return {
    id, kind, who, name: typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 80) : Shared.KINDS[kind].name, solved: input.solved === true, allowed: [...input.allowed ?? []],
    solution, state: readState(kind, input.state, solution), order: [...input.order ?? []], texts: readTexts(input.texts ?? {}), actions: readActions(input.actions ?? []), wrong: readActions(input.wrong ?? [])
  };
}
function readPiece(input, puzzles) {
  const puzzle = puzzles.find(({ id }) => id === input?.puzzle);
  if (!puzzle || ![...Shared.ROLES[puzzle.kind], 'clue'].includes(input.role) || !whole(input.index, 0, MAX_PIECES)) return null;
  return { puzzle: puzzle.id, role: input.role, index: input.index, ...(whole(input.sign, 0, SIGNS - 1) && { sign: input.sign }) };
}
/** Lue d'un fichier : illisible, une énigme disparaît et ses pièces redeviennent du décor. */
function normalizePuzzles(scene) {
  const seen = new Set();
  if (scene.puzzles !== undefined) scene.puzzles = (Array.isArray(scene.puzzles) ? scene.puzzles.slice(0, 64) : []).flatMap(input => { try { const puzzle = readPuzzle(input); return seen.has(puzzle.id) ? [] : (seen.add(puzzle.id), [puzzle]); } catch { return []; } });
  // Une énigme dont le MJ a retiré toutes les pièces n'existe plus.
  if (scene.puzzles) scene.puzzles = scene.puzzles.filter(({ id }) => (scene.props || []).some(prop => prop.piece?.puzzle === id));
  for (const prop of scene.props || []) if (prop.piece !== undefined && !(prop.piece = readPiece(prop.piece, scene.puzzles || []))) delete prop.piece;
}

// --- Tirage ----------------------------------------------------------------------------------------
/** Solution et position de départ, tirées ensemble. Rend null si ces pièces ne peuvent pas former l'énigme. */
function draw(kind, props, walls) {
  const of = role => props.filter(({ piece }) => piece.role === role).sort((a, b) => a.piece.index - b.piece.index);
  if (kind === 'slabs') {
    const signs = [...new Set(of('slab').map(({ piece }) => piece.sign))];
    if (signs.length < 2) return null;
    return { solution: shuffle(signs).slice(0, SEQUENCE), state: [] };
  }
  if (kind === 'statues') {
    const count = of('statue').length;
    if (count < 2) return null;
    const solution = numbers(count).map(() => randomInt(4)), off = randomInt(count);
    return { solution, state: solution.map((turn, at) => (at === off ? (turn + 1 + randomInt(3)) % 4 : randomInt(4))) };
  }
  if (kind === 'scales') {
    const count = Math.min(6, of('weight').length);
    if (count < 2 || !of('scales').length) return null;
    const weights = shuffle(numbers(9)).slice(0, count).map(n => n + 1), used = shuffle(numbers(count)).slice(0, count > 3 ? 2 + randomInt(2) : 2);
    return { solution: { base: used.reduce((sum, at) => sum + weights[at], 0), weights }, state: weights.map(() => null) };
  }
  const [source] = of('source'), [crystal] = of('crystal'), mirrors = of('mirror');
  if (!source || !crystal || !mirrors.length) return null;
  const layout = { source: { x: source.x, y: source.y, turn: source.look.turn }, crystal, mirrors }, found = Shared.routes(layout, walls), clues = Math.max(1, of('clue').length);
  const size = route => route.filter(turn => turn !== null).length, short = found.filter(route => size(route) > 0 && size(route) <= clues), able = short.length ? short : found.filter(route => size(route) > 0);
  if (!able.length) return null;
  const most = Math.max(...able.map(size)), solution = pick(able.filter(route => size(route) === most));
  // Jamais résolue d'avance.
  for (let n = 0; n < 200; n++) {
    const state = mirrors.map(() => randomInt(4));
    if (!Shared.trace({ ...layout, mirrors: mirrors.map(({ x, y }, at) => ({ x, y, turn: state[at] })) }, walls).hit) return { solution, state };
  }
  return null;
}
/** Quel indice va sur quel socle. */
function orderOf(kind, solution, props) {
  if (kind === 'scales') return [];
  const facts = kind === 'beam' ? solution.filter(turn => turn !== null).length : solution.length, clues = props.filter(({ piece }) => piece.role === 'clue').length;
  return shuffle(numbers(Math.max(facts, clues)).map(at => (at < facts ? at : -1))).slice(0, clues);
}
/** Énigme prête à jouer, d'après ses pièces déjà placées, ou null. */
function create({ kind, who = 'ask', actions = [] }, props, walls) {
  const drawn = draw(kind, props, walls);
  return drawn && readPuzzle({ id: `puzzle_${randomUUID()}`, kind, who, actions, ...drawn, order: orderOf(kind, drawn.solution, props) });
}
const propsOf = (map, puzzle) => Shared.piecesOf(map, puzzle);
/** Une nouvelle solution. Les indices écrits par le MJ restent. */
function redraw(map, puzzle) {
  const drawn = draw(puzzle.kind, propsOf(map, puzzle), map.walls || []);
  if (!drawn) fail('Ces pièces ne peuvent plus former l’énigme.');
  Object.assign(puzzle, drawn, { solved: false, allowed: [], order: orderOf(puzzle.kind, drawn.solution, propsOf(map, puzzle)) });
}
/** Remet au départ, sans changer la solution. */
function restart(map, puzzle) {
  const { kind, solution } = puzzle;
  if (kind === 'slabs') puzzle.state = [];
  else if (kind === 'scales') puzzle.state = solution.weights.map(() => null);
  else for (let n = 0; n < 200; n++) { puzzle.state = solution.map(() => randomInt(4)); if (!Shared.isDone(map, puzzle)) break; }
  Object.assign(puzzle, { solved: false, allowed: [] });
}
/** Position qui résout l'énigme. */
function finish(puzzle) {
  const { kind, solution, state } = puzzle;
  puzzle.state = kind === 'scales' ? Shared.balance(solution) : kind === 'beam' ? solution.map((turn, at) => turn ?? state[at]) : [...solution];
  puzzle.solved = true;
}
/** Réglages du MJ. Une erreur ne change rien. */
function update(map, puzzle, fields = {}) {
  const next = {}, { kind } = puzzle;
  if (fields.who !== undefined) { if (!WHO.includes(fields.who)) fail('Énigme invalide.'); next.who = fields.who; }
  if (fields.name !== undefined) { if (typeof fields.name !== 'string' || !fields.name.trim()) fail('Donnez un nom à cette énigme.'); next.name = fields.name.trim().slice(0, 80); }
  if (fields.actions !== undefined) next.actions = readActions(fields.actions);
  if (fields.wrong !== undefined) next.wrong = readActions(fields.wrong);
  if (fields.texts !== undefined) next.texts = readTexts(fields.texts);
  if (fields.solution !== undefined) {
    const solution = readSolution(kind, fields.solution), count = kind === 'scales' ? solution.weights.length : solution.length;
    if (kind === 'slabs') { const signs = new Set(propsOf(map, puzzle).map(({ piece }) => piece.sign)); if (solution.some((sign, at) => !signs.has(sign) || solution.indexOf(sign) !== at)) fail('Choisissez des signes différents, présents sur les dalles.'); }
    else if (count !== (kind === 'scales' ? puzzle.solution.weights.length : puzzle.solution.length)) fail('Cette solution est illisible.');
    if (kind === 'scales' && !Shared.balance(solution)) fail('Aucun choix de poids n’équilibre cette balance.');
    if (kind === 'beam') {
      const layout = Shared.layoutOf(map, puzzle);
      if (!layout) fail('Ces pièces ne peuvent plus former l’énigme.');
      const { hit, touched } = Shared.trace({ ...layout, mirrors: layout.mirrors.map((mirror, at) => ({ ...mirror, turn: solution[at] })) }, map.walls || []);
      if (!hit) fail('Avec ces positions, le rayon n’atteint pas le cristal.');
      solution.forEach((_turn, at) => { if (!touched.includes(at)) solution[at] = null; });
    }
    if (JSON.stringify(solution) !== JSON.stringify(puzzle.solution)) {
      Object.assign(next, { solution, order: orderOf(kind, solution, propsOf(map, puzzle)), solved: false });
      if (kind === 'slabs' || kind === 'scales') next.state = kind === 'slabs' ? [] : solution.weights.map(() => null);
      Object.assign(puzzle, next);
      if (Shared.isDone(map, puzzle)) restart(map, puzzle);
    }
  }
  Object.assign(puzzle, next.state ? next : { ...next, state: puzzle.state });
}

// --- Jeu --------------------------------------------------------------------------------------------
/** Une pièce que la vue n'atteint pas, comme une statue, se voit par ses côtés. */
function pointsOf(prop) {
  if (!prop.look || FURNITURE[prop.look.kind].stops !== 'H') return [prop];
  const [w, h] = (prop.look.turn % 2 ? [prop.look.h, prop.look.w] : [prop.look.w, prop.look.h]).map(n => n * 25 + 4), { x, y } = prop;
  return [{ x, y: y - h }, { x: x + w, y }, { x, y: y + h }, { x: x - w, y }];
}
const puzzleOf = (map, prop) => (prop?.piece && (map.puzzles || []).find(({ id }) => id === prop.piece.puzzle)) || null;
/** Pourquoi un joueur ne peut pas y toucher, ou null. `gm` : pour le MJ, qui touche à tout. */
function blockedFor(room, prop, { gm = false } = {}) {
  const puzzle = puzzleOf(room.map, prop);
  if (!puzzle || prop.hidden || ['clue', 'source', 'crystal'].includes(prop.piece.role) || !Shared.isWhole(room.map, puzzle)) return 'Cette pièce ne bouge pas.';
  if (puzzle.solved) return 'Cette énigme est déjà résolue.';
  return puzzle.who === 'gm' && !gm ? 'Seul le MJ touche à cette énigme.' : null;
}
const allow = (map, id, slot) => { const puzzle = (map.puzzles || []).find(item => item.id === id); if (puzzle && !puzzle.allowed.includes(slot)) puzzle.allowed.push(slot); };
const needsYes = (puzzle, slot) => puzzle.who === 'ask' && !puzzle.allowed.includes(slot);
/** Le héros de ce joueur qui agit : le plus proche, ou celui dont c'est le tour. */
function approach(room, identityId, { propId, slot }) {
  const { visible } = require('../security/projections');
  const prop = (room.map.props || []).find(item => item.id === propId);
  if (!prop || prop.hidden || !pointsOf(prop).some(point => visible(room, { role: 'player', identityId }, point))) fail('Objet inaccessible.');
  const why = blockedFor(room, prop);
  if (why) fail(why);
  const near = heroesOf(room, identityId).filter(hero => slot === undefined || hero.slot === slot).map(hero => ({ hero, token: tokenOfHero(room.map, hero) }))
    .filter(({ token }) => token && distance(token, prop) <= reachOf(prop)).sort((a, b) => distance(a.token, prop) - distance(b.token, prop));
  if (!near.length) fail('Approchez-vous pour y toucher.');
  const turn = room.map.currentTurn;
  return { prop, puzzle: puzzleOf(room.map, prop), ...(near.find(({ hero }) => turn && turn.type !== 'monster' && turn.slot === hero.slot) || near[0]) };
}
/** Joue un geste. Rend 'solved', 'wrong' ou 'moved'. */
function play(map, puzzle, { piece }, { weight, to } = {}) {
  const { state, solution } = puzzle;
  let wrong = false;
  if (piece.role === 'slab') {
    if (state.includes(piece.sign)) return 'moved';
    wrong = solution[state.length] !== piece.sign;
    puzzle.state = wrong ? [] : [...state, piece.sign];
  } else if (piece.role === 'weight' || piece.role === 'scales') {
    const index = piece.role === 'weight' ? piece.index : weight;
    if (!whole(index, 0, state.length - 1) || ![null, 'left', 'right'].includes(to)) fail('Choisissez un poids et un plateau.');
    puzzle.state = state.map((side, at) => (at === index ? to : side));
  } else if (piece.role === 'statue' || piece.role === 'mirror') puzzle.state = state.map((turn, at) => (at === piece.index ? (turn + 1) % 4 : turn));
  else fail('Cette pièce ne bouge pas.');
  if (!wrong && Shared.isDone(map, puzzle)) puzzle.solved = true;
  return puzzle.solved ? 'solved' : wrong ? 'wrong' : 'moved';
}
/** Ce qu'un participant sait d'une pièce. L'indice ne part que chez qui est assez près pour le lire. */
function pieceFor(room, prop, { eyes, heroes, sees }) {
  const { map } = room, puzzle = puzzleOf(map, prop);
  if (!puzzle) return null;
  const out = Shared.stateOf(map, puzzle, prop.piece);
  if (!blockedFor(room, prop) && heroes.length) Object.assign(out, { can: true, ...(heroes.every(({ slot }) => needsYes(puzzle, slot)) && { ask: true }) });
  if (eyes.some(token => distance(token, prop) <= reachOf(prop))) { const clue = Shared.clueOf(map, puzzle, prop.piece); if (clue) out.clue = clue; }
  if (puzzle.kind === 'beam') {
    const { points } = Shared.beamOf(map, puzzle);
    // Un trait n'est montré que s'il passe là où l'on voit.
    out.beam = points.slice(1).map((end, at) => [points[at], end]).filter(([a, b]) => [0.02, 0.25, 0.5, 0.75, 0.98].some(k => sees({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })));
  }
  return out;
}
/** Cette énigme fait-elle quelque chose une fois résolue ? */
const isLinked = (room, { actions }) => actions.some(action => (action.type === 'door' ? (room.map.walls || []).some(wall => wall.id === action.doorId && wall.wallType === 'door')
  : action.type === 'reveal' && TARGETS[action.kind] ? (room.map[TARGETS[action.kind]] || []).some(item => item.id === action.id) : true));

module.exports = { WHO, readPuzzle, normalizePuzzles, create, redraw, restart, finish, update, pointsOf, puzzleOf, blockedFor, allow, needsYes, approach, play, pieceFor, isLinked };
