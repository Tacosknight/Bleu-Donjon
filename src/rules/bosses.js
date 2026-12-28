'use strict';
// Combat de boss : ce qui se passe entre deux commandes. L'état est rangé dans la scène, les PV sur le pion.
const Bosses = require('../../public/js/shared/bosses');

const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
const isCell = cell => Array.isArray(cell) && cell.length === 2 && cell.every(n => Number.isInteger(n) && n >= -400 && n <= 4000);
const cellsIn = (list, max) => (Array.isArray(list) ? list : []).filter(isCell).slice(0, max).map(([x, y]) => [x, y]);
const MAX_CELLS = 400, MAX_REFUGES = 60;
const whole = (value, min, max, fallback) => (Number.isInteger(value) && value >= min && value <= max ? value : fallback);

/** Boss lus d'un fichier. Un jet en cours ne survit pas à un rechargement illisible : le MJ relance l'attaque. */
function readBosses(list) {
  return (Array.isArray(list) ? list : []).filter(item => item && isId(item.id) && isId(item.tokenId) && Object.hasOwn(Bosses.BOSSES, item.key)).slice(0, 1).map(item => {
    const { key } = item, base = Bosses.BOSSES[key], level = Object.hasOwn(Bosses.LEVELS, item.level) ? item.level : 'standard', cool = {};
    for (const { id } of base.attacks) if (Number.isInteger(item.cool?.[id])) cool[id] = item.cool[id];
    const entry = {
      id: item.id, key, tokenId: item.tokenId, level, ac: whole(item.ac, 0, 99, base.ac), bonus: whole(item.bonus, -20, 40, base.bonus), dc: whole(item.dc, 0, 60, base.dc),
      phase: item.phase === 2 ? 2 : 1, facing: base.guard && Number.isFinite(item.facing) ? item.facing : null, arena: isCell(item.arena) ? [...item.arena] : [0, 0], refuges: cellsIn(item.refuges, MAX_REFUGES),
      cool, turn: whole(item.turn, 0, 1e6, 0), acted: item.acted === true, legend: item.legend === true, window: null, struck: null, pending: null, result: null
    };
    if (Number.isInteger(item.window?.slot)) entry.window = { slot: item.window.slot, guarded: item.window.guarded === true };
    if (Number.isInteger(item.struck)) entry.struck = item.struck;
    const { pending, result } = item, ids = tokens => (Array.isArray(tokens) ? tokens : []).filter(Number.isInteger).slice(0, 64);
    if (Bosses.attackOf(key, pending?.attack) && Number.isFinite(pending.x) && Number.isFinite(pending.y)) entry.pending = {
      attack: pending.attack, cells: cellsIn(pending.cells, MAX_CELLS), safe: cellsIn(pending.safe, MAX_CELLS), x: pending.x, y: pending.y, ready: pending.ready === true, played: ids(pending.played),
      angle: Number.isFinite(pending.angle) ? pending.angle : 0, aim: Number.isFinite(pending.aim?.x) && Number.isFinite(pending.aim?.y) ? { x: pending.aim.x, y: pending.aim.y } : null
    };
    if (Bosses.attackOf(key, result?.attack) && Number.isInteger(result.damage) && Array.isArray(result.rows)) entry.result = {
      attack: result.attack, damage: whole(result.damage, 0, 9999, 0), formula: typeof result.formula === 'string' ? result.formula.slice(0, 40) : '',
      rows: result.rows.filter(row => isId(row?.tokenId)).slice(0, 64).map(row => ({ tokenId: row.tokenId, ...(Number.isInteger(row.roll) && { roll: row.roll, natural: whole(row.natural, 1, 20, 10), ac: Number.isInteger(row.ac) ? row.ac : null }) }))
    };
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
    if (boss.pending) notes.push({ type: 'cancelled', boss, attack: boss.pending.attack, pendingCells: boss.pending.cells, why });
    boss.pending = null;
    boss.result = null;
  };
  if (!token) { cancel('gone'); map.bosses = []; return notes; }
  const same = past && past.sceneId === room.activeSceneId && past.epoch === room.epoch;
  if (same && event !== 'map:undo') {
    const limit = Bosses.limitOf(token);
    // Un seul coup ne traverse pas la limite : le surplus est perdu, et dit au MJ.
    if (boss.phase === 1 && past.phase === 1 && limit > 0 && past.hp > limit && hpOf(token) <= limit) {
      const excess = limit - hpOf(token);
      token.hp = limit;
      boss.phase = 2;
      cancel('phase');
      notes.push({ type: 'phase', boss, excess });
    }
    const turn = map.currentTurn, key = turnKey(turn);
    if (past.turn && !turn) { cancel('combat'); Object.assign(boss, { acted: false, legend: false, window: null, struck: null }); }
    else if (turn && key !== past.turn?.key && FORWARD.has(event)) {
      const { slot = null } = past.turn || {};
      boss.window = slot === null ? null : { slot, guarded: boss.struck === slot };
      boss.struck = null;
      if (slot !== null && boss.pending && !boss.pending.played.includes(slot)) boss.pending.played.push(slot);
      if (turn.tokenId === boss.tokenId) {
        Object.assign(boss, { turn: boss.turn + 1, acted: false, legend: false, window: null });
        if (boss.pending) boss.pending.ready = true;
      }
    }
  }
  if (isDown(token)) cancel('down');
  else if (asleep(token)) cancel('asleep');
  else if (boss.pending && (boss.pending.x !== token.x || boss.pending.y !== token.y)) cancel('moved');
  return notes.length || JSON.stringify(boss) !== mark ? notes : null;
}

/** Ce que chacun peut savoir d'un boss. Sans chiffre, ni visée, ni dégâts déjà lancés. */
const publicBoss = ({ id, key, tokenId, phase, facing, pending }) => ({ id, key, tokenId, phase, facing, pending: pending && { attack: pending.attack, cells: pending.cells, safe: pending.safe, ready: pending.ready } });
/** `tokens` : pions que ce participant voit. `sees` : voit-il ce point ? */
function bossFor(boss, token, { tokens, sees }) {
  const shown = tokens.some(item => item.id === boss.tokenId) && !token?.form?.secret, here = cells => cells.filter(cell => sees(Bosses.centerOf(cell)));
  const pending = boss.pending && { cells: here(boss.pending.cells), safe: here(boss.pending.safe), ready: boss.pending.ready, ...(shown && { attack: boss.pending.attack }) };
  if (!shown) return pending?.cells.length ? { id: boss.id, pending } : null;
  // Par vingtièmes : la barre ne donne pas les PV exacts.
  return { ...publicBoss(boss), pending: pending?.cells.length ? pending : null, bars: Bosses.bars(boss, token).map(share => Math.ceil(share * 20) / 20) };
}
module.exports = { readBosses, before, after, tokenOf, publicBoss, bossFor, MAX_REFUGES };
