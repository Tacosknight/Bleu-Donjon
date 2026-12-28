'use strict';
// Combat de boss : ce qui se passe entre deux commandes. L'état est rangé dans la scène, les PV sur le pion.
const Bosses = require('../../public/js/shared/bosses');
const { readBoss } = require('../../public/js/shared/own-attacks');

const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
const isCell = cell => Array.isArray(cell) && cell.length === 2 && cell.every(n => Number.isInteger(n) && n >= -400 && n <= 4000);
const cellsIn = (list, max) => (Array.isArray(list) ? list : []).filter(isCell).slice(0, max).map(([x, y]) => [x, y]);
const MAX_CELLS = 1200, MAX_REFUGES = 60, MAX_MARKS = { seed: 4, echo: 2 };
const whole = (value, min, max, fallback) => (Number.isInteger(value) && value >= min && value <= max ? value : fallback);

const ownOf = item => { try { return readBoss(item.own); } catch { return null; } };
/** Boss lus d'un fichier. Avant la v2.24, un jet pouvait attendre dans `result` : il est oublié, le MJ relance l'attaque. */
function readBosses(list) {
  return (Array.isArray(list) ? list : []).filter(item => item && isId(item.id) && isId(item.tokenId) && (item.key === Bosses.OWN ? ownOf(item) : Object.hasOwn(Bosses.BOSSES, item.key))).slice(0, 1).map(item => {
    const { key } = item, own = key === Bosses.OWN ? ownOf(item) : null, base = own || Bosses.BOSSES[key], level = Object.hasOwn(Bosses.LEVELS, item.level) ? item.level : 'standard', cool = {};
    for (const { id } of base.attacks) if (Number.isInteger(item.cool?.[id])) cool[id] = item.cool[id];
    const entry = {
      id: item.id, key, ...(own && { own }), tokenId: item.tokenId, level, ac: whole(item.ac, 0, 99, base.ac), bonus: whole(item.bonus, -20, 40, base.bonus), dc: whole(item.dc, 0, 60, base.dc),
      phase: whole(item.phase, 1, base.phases || 2, 1), facing: base.guard && Number.isFinite(item.facing) ? item.facing : null, arena: isCell(item.arena) ? [...item.arena] : [0, 0], refuges: cellsIn(item.refuges, MAX_REFUGES),
      cool, turn: whole(item.turn, 0, 1e6, 0), acted: item.acted === true, legend: item.legend === true, window: null, struck: null, cut: null, echoed: item.echoed === true, marks: [], pending: null
    };
    if (Number.isInteger(item.window?.slot)) entry.window = { slot: item.window.slot, guarded: item.window.guarded === true, cut: item.window.cut === true };
    if (Number.isInteger(item.cut)) entry.cut = item.cut;
    if (Number.isInteger(item.struck)) entry.struck = item.struck;
    const { pending } = item, ids = tokens => (Array.isArray(tokens) ? tokens : []).filter(Number.isInteger).slice(0, 64);
    if (Bosses.attackOf(entry, pending?.attack) && Number.isFinite(pending.x) && Number.isFinite(pending.y)) entry.pending = {
      attack: pending.attack, cells: cellsIn(pending.cells, MAX_CELLS), safe: cellsIn(pending.safe, MAX_CELLS), x: pending.x, y: pending.y, ready: pending.ready === true, played: ids(pending.played),
      angle: Number.isFinite(pending.angle) ? pending.angle : 0, aim: Number.isFinite(pending.aim?.x) && Number.isFinite(pending.aim?.y) ? { x: pending.aim.x, y: pending.aim.y } : null
    };
    for (const mark of Array.isArray(item.marks) ? item.marks : []) {
      const attack = Bosses.attackOf(entry, mark?.attack), kind = attack?.shape === 'seeds' ? 'seed' : attack?.echo ? 'echo' : null;
      if (!isId(mark?.id) || !kind || attack.id !== mark.attack || !isCell(mark.cell) || Bosses.marksOf(entry, kind).length >= MAX_MARKS[kind]) continue;
      entry.marks.push({ id: mark.id, kind, attack: mark.attack, cell: [...mark.cell], cells: cellsIn(mark.cells, MAX_CELLS), ready: mark.ready === true, played: ids(mark.played) });
    }
    return entry;
  });
}

const { tokenOf, hpOf, isDown, asleep } = Bosses;

const turnKey = turn => (turn ? `${turn.id ?? turn.slot}|${turn.round}` : null);
function before(room) {
  const boss = room?.map?.bosses?.[0];
  if (!boss) return null;
  const { currentTurn } = room.map;
  return { sceneId: room.activeSceneId, epoch: room.epoch, hp: hpOf(tokenOf(room.map, boss)), phase: boss.phase, turn: currentTurn && { key: turnKey(currentTurn), slot: currentTurn.type === 'monster' ? null : currentTurn.slot } };
}
/** Tours qui avancent. Revenir en arrière ne rend pas une action au boss. */
const FORWARD = new Set(['turn:next', 'turn:finish', 'turn:set', 'turn:edit', 'turn:roll_initiative']);

/**
 * Après une commande : limite de phase, tour du boss, attaque annoncée devenue impossible. Rend ce que la table doit apprendre :
 * [{ type: 'phase', excess }, { type: 'cancelled', attack, why }], ou `null` si rien n'a bougé.
 */
function after(room, past, event = '') {
  const { map } = room, boss = map?.bosses?.[0], notes = [];
  if (!boss) return null;
  const token = tokenOf(map, boss), mark = JSON.stringify(boss), cancel = why => {
    if (boss.pending) notes.push({ type: 'cancelled', boss, attack: boss.pending.attack, ...lookOf(boss, boss.pending.attack), pendingCells: boss.pending.cells, why });
    boss.pending = null;
  };
  if (!token) { cancel('gone'); map.bosses = []; return notes; }
  const same = past && past.sceneId === room.activeSceneId && past.epoch === room.epoch;
  if (same && event !== 'map:undo') {
    const phases = Bosses.phasesOf(boss), limit = Bosses.limitOf(token, boss.phase, phases);
    // Un seul coup ne traverse pas la limite : le surplus est perdu, et dit au MJ.
    if (boss.phase < phases && past.phase === boss.phase && limit > 0 && past.hp > limit && hpOf(token) <= limit) {
      const excess = limit - hpOf(token);
      token.hp = limit;
      boss.phase++;
      cancel('phase');
      notes.push({ type: 'phase', boss, phase: boss.phase, excess });
    }
    const turn = map.currentTurn, key = turnKey(turn);
    if (past.turn && !turn) { cancel('combat'); Object.assign(boss, { acted: false, legend: false, window: null, struck: null, cut: null, echoed: false, marks: [] }); }
    else if (turn && key !== past.turn?.key && FORWARD.has(event)) {
      const { slot = null } = past.turn || {};
      boss.window = slot === null ? null : { slot, guarded: boss.struck === slot, cut: boss.cut === slot };
      boss.struck = boss.cut = null;
      for (const waiting of [boss.pending, ...boss.marks]) if (slot !== null && waiting && !waiting.played.includes(slot)) waiting.played.push(slot);
      if (turn.tokenId === boss.tokenId) {
        Object.assign(boss, { turn: boss.turn + 1, acted: false, legend: false, window: null, echoed: false });
        for (const waiting of [boss.pending, ...boss.marks]) if (waiting) waiting.ready = true;
      }
    }
  }
  if (isDown(token)) { cancel('down'); boss.marks = []; }
  else if (asleep(token)) cancel('asleep');
  else if (boss.pending && (boss.pending.x !== token.x || boss.pending.y !== token.y)) cancel('moved');
  return notes.length || JSON.stringify(boss) !== mark ? notes : null;
}

/** Ce que chacun peut savoir d'un boss. Sans chiffre, ni visée, ni dégâts déjà lancés. */
const publicMark = ({ id, kind, cell, cells, ready }) => ({ id, kind, cell, cells, ready });
const publicBoss = boss => { const { id, key, tokenId, phase, facing, pending, marks = [] } = boss; return { ...(marks.length && { marks: marks.map(publicMark) }), ...(phase >= 2 && Bosses.baseOf(boss)?.hedge && { arena: boss.arena }), id, key, tokenId, phase, facing, pending: pending && { attack: pending.attack, ...lookOf(boss, pending.attack), cells: pending.cells, safe: pending.safe, ready: pending.ready } }; };
/** D'une attaque composée par le MJ, ce que voit la table : son nom et son animation. Celles des boss fournis sont connues de tous. */
function lookOf(boss, id) {
  const attack = boss.own && Bosses.attackOf(boss, id);
  return attack ? { look: { name: attack.name, act: attack.act || null, shape: attack.shape, type: attack.type || null } } : {};
}
/** `tokens` : pions que ce participant voit. `sees` : voit-il ce point ? */
function bossFor(boss, token, { tokens, sees }) {
  const shown = tokens.some(item => item.id === boss.tokenId) && !token?.form?.secret, here = cells => cells.filter(cell => sees(Bosses.centerOf(cell)));
  const pending = boss.pending && { cells: here(boss.pending.cells), safe: here(boss.pending.safe), ready: boss.pending.ready, ...(shown && { attack: boss.pending.attack, ...lookOf(boss, boss.pending.attack) }) };
  // Un objet se voit avec sa case ; son danger, case par case.
  const marks = (boss.marks || []).map(({ cell, cells, ...mark }) => ({ ...publicMark(mark), ...(sees(Bosses.centerOf(cell)) ? { cell } : { cell: null }), cells: here(cells) })).filter(({ cell, cells }) => cell || cells.length);
  const ground = marks.length ? { marks } : {};
  if (!shown) return pending?.cells.length || marks.length ? { id: boss.id, pending: pending?.cells.length ? pending : null, ...ground } : null;
  // Par vingtièmes : la barre ne donne pas les PV exacts.
  return { ...publicBoss({ ...boss, marks: [] }), ...ground, pending: pending?.cells.length ? pending : null, bars: Bosses.bars(boss, token).map(share => Math.ceil(share * 20) / 20) };
}
module.exports = { readBosses, before, after, tokenOf, publicBoss, lookOf, bossFor, MAX_REFUGES };
