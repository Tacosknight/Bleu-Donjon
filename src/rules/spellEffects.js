'use strict';
// Effet d'un sort posé (`acts`) : dégâts, jet, état. Il agit en apparaissant, quand une créature y entre ou le traverse,
// et quand elle y finit son tour ; une fois par créature et par tour. Le serveur lance les dés ; les PV attendent le MJ,
// dans la même file que les attaques (`blows`). Tout se lit en comparant la partie avant et après une commande.
const { randomUUID } = require('node:crypto');
const Parts = require('../../public/js/shared/spell-parts');
const Rules = require('../../public/js/shared/sheet-rules');
const { isDown } = require('../../public/js/shared/bosses');
const { rollFormula } = require('./dice');
const { heroOfToken } = require('./party');
const { defenceOf } = require('./monsterAttacks');
const { turnKey } = require('./strikes');

const MAX_BLOWS = 20, DEFAULT_DC = 13;
const MOVES = new Set(['map:move_token', 'group:move']), ENDS = new Set(['turn:next', 'turn:finish']);
const follows = spell => !Parts.needsAim(spell.form);
/** Un simple terrain difficile ne touche personne : il ne fait que ralentir. */
const strikes = spell => Boolean(spell.acts?.damage || spell.acts?.effect);
const byHero = spell => spell.by?.slot !== undefined;

/** DD des sorts d'une fiche : son champ, ou le calcul 5E d'après sa meilleure caractéristique mentale. */
function spellDcOf(room, actor) {
  const template = Rules.templateFor(room.sheets?.templates, actor);
  const read = key => { try { const value = Rules.fieldAt(template, key) ? Rules.numberOf(template, actor, key) : null; return Number.isFinite(value) ? value : null; } catch { return null; } };
  const written = read('dd_sorts');
  if (written > 0) return Math.min(Parts.DC[1], written);
  const scores = ['intelligence', 'sagesse', 'charisme'].map(read).filter(value => value !== null), danger = /^\D*(\d+)(\/\d)?/.exec(String(actor?.values?.danger ?? ''));
  if (!scores.length || !danger) return DEFAULT_DC;
  const pb = 2 + Math.floor((Math.max(1, danger[2] ? 1 : Number(danger[1])) - 1) / 4);
  return Math.max(1, Math.min(Parts.DC[1], 8 + pb + Math.floor((Math.max(...scores) - 10) / 2)));
}
/** Un héros, une créature ou un boss lance pour s'en sortir. Sans jet demandé, il est touché. */
function defend(room, token, { save, dc = DEFAULT_DC, half, damage }) {
  if (!save) return { tokenId: token.id, die: null, natural: null, total: null, dc: null, out: 'hit' };
  const boss = (room.map.bosses || []).find(item => item.tokenId === token.id);
  const actor = token.type === 'player' ? heroOfToken(room, token) : (room.sheets?.npcs || []).find(npc => npc.id === token.npcId) || null;
  const { die, bonus } = defenceOf({ kind: 'save', save, dc }, Rules.templateFor(room.sheets?.templates, actor), actor), natural = rollFormula('1d20').total;
  // Un boss n'a qu'un DD : sa sauvegarde en découle.
  const total = natural + (boss ? Math.max(0, (Number(boss.dc) || DEFAULT_DC) - 8) : bonus);
  return { tokenId: token.id, die, natural, total, dc, out: total < dc ? 'hit' : half && damage ? 'half' : 'safe' };
}

/** Qui ce sort peut toucher. Une aura épargne celui qui la porte ; à terre, on n'a plus rien à perdre. */
function concerns(room, spell, token) {
  if (follows(spell) && token.id === spell.tokenId) return false;
  if (spell.acts.foes && (token.type === 'player') !== !byHero(spell)) return false;
  const vitals = token.type === 'player' ? heroOfToken(room, token) || token : token;
  return !(Number(vitals.maxHp) > 0 && isDown(vitals));
}
const placeOf = (map, spell) => { const carrier = follows(spell) && (map.tokens || []).find(token => token.id === spell.tokenId); return carrier ? { x: carrier.x, y: carrier.y } : { x: spell.x, y: spell.y }; };

function before(room) {
  const { map } = room || {};
  if (!map) return null;
  const spells = (map.spells || []).filter(strikes);
  return {
    sceneId: room.activeSceneId, epoch: room.epoch, known: new Set((map.spells || []).map(({ id }) => id)), turn: map.currentTurn ? { key: turnKey(map.currentTurn), tokenId: map.currentTurn.tokenId } : null,
    spells: new Map(spells.map(spell => [spell.id, { spell: { ...spell }, at: placeOf(map, spell) }])), tokens: spells.length ? new Map((map.tokens || []).map(({ id, x, y, size }) => [id, { id, x, y, size }])) : new Map()
  };
}
/** Une fois par tour : note qui vient d'être touché, et écarte qui l'a déjà été. */
function fresh(spell, key, tokens) {
  if (!key) { delete spell.struck; return tokens; }
  const ids = spell.struck?.turn === key ? spell.struck.ids : [], left = tokens.filter(token => !ids.includes(token.id));
  if (left.length) spell.struck = { turn: key, ids: [...ids, ...left.map(({ id }) => id)] };
  return left;
}
/** Le sort touche ces pions : ce que la table voit, et ce que le MJ doit régler. */
function strike(room, spell, tokens, key, at) {
  const { map } = room, { acts } = spell, rows = tokens.map(token => defend(room, token, acts)), struck = rows.filter(row => row.out !== 'safe' && (row.out === 'hit' || acts.damage));
  const total = acts.damage ? Math.max(0, rollFormula(acts.damage).total) : 0, lostBy = out => (out === 'half' ? Math.floor(total / 2) : total);
  if (struck.length) {
    // Les touchés d'un même sort, pendant un même tour, se règlent ensemble.
    const open = (map.blows || []).find(blow => blow.spellId === spell.id && (blow.turn ?? null) === key), known = open ? [...open.rows] : [];
    for (const row of struck) {
      const next = { tokenId: row.tokenId, out: row.out, die: row.die, total: row.total, lost: lostBy(row.out) }, i = known.findIndex(item => item.tokenId === row.tokenId);
      if (i === -1) known.push(next); else known[i] = { ...next, out: known[i].out === 'hit' ? 'hit' : next.out, lost: Math.min(9999, known[i].lost + next.lost) };
    }
    if (open) open.rows = known.slice(0, 64);
    else map.blows = [...map.blows || [], { id: randomUUID(), spellId: spell.id, tokenId: spell.tokenId || spell.id, turn: key, name: spell.name, formula: acts.damage || '', type: null, ...(acts.effect && { effect: acts.effect }), rows: known.slice(0, 64) }].slice(-MAX_BLOWS);
  }
  const spot = ({ id }) => { const { x, y, size } = map.tokens.find(token => token.id === id); return { x, y, size: Number(size) || 40 }; };
  return { type: 'spell', spellId: spell.id, matter: spell.matter, color: spell.color, at, size: spell.size, targets: rows.map(row => ({ ...row, ...spot({ id: row.tokenId }) })) };
}

/** Après une commande : rend les annonces à faire. `result` : sa réponse, qui dit où un pion s'est arrêté avant un passage. */
function after(room, past, event = '', result = null) {
  if (!past || !room.map || past.sceneId !== room.activeSceneId || past.epoch !== room.epoch || event === 'map:undo') return [];
  const { map } = room, notes = [], now = map.currentTurn ? turnKey(map.currentTurn) : null, tokens = map.tokens || [], hit = (spell, targets, key, at) => { const left = fresh(spell, key, targets); if (left.length) notes.push(strike(room, spell, left, key, at)); };
  // Fin de tour d'abord, avec les sorts d'alors : celui qui s'éteint en fin de manche touche une dernière fois.
  if (past.turn && ENDS.has(event) && past.turn.key !== now) {
    const last = tokens.find(token => token.id === past.turn.tokenId);
    if (last) for (const { spell: old, at } of past.spells.values()) {
      const spell = (map.spells || []).find(({ id }) => id === old.id) || old;
      if (concerns(room, spell, last) && Parts.covers(spell, last, { at })) hit(spell, [last], past.turn.key, at);
    }
  }
  for (const spell of (map.spells || []).filter(strikes)) {
    const was = past.spells.get(spell.id), at = placeOf(map, spell);
    // Un sort qui n'avait pas d'effet à la commande d'avant n'apparaît pas pour autant.
    if (!was && past.known.has(spell.id)) continue;
    const reached = tokens.filter(token => {
      if (!concerns(room, spell, token)) return false;
      if (!was) return Parts.covers(spell, token, { at });
      const old = past.tokens.get(token.id);
      if (!old || Parts.covers(was.spell, old, { at: was.at })) return false;
      if (Parts.covers(spell, token, { at })) return true;
      if (!MOVES.has(event)) return false;
      // Le trajet compte aussi, vu depuis le sort s'il suit un pion.
      const stop = result?.token?.id === token.id ? { ...result.token, size: token.size } : token;
      return Parts.covers(spell, stop, { at, from: { x: old.x - was.at.x + at.x, y: old.y - was.at.y + at.y } });
    });
    if (reached.length) hit(spell, reached, now, at);
  }
  return notes;
}

/** Une annonce, réduite à ce que ce participant voit. Un sort qui réagit sans raison visible trahirait un pion caché. */
function noteFor(note, { tokens }) {
  const targets = note.targets.flatMap(target => {
    const token = tokens.find(item => item.id === target.tokenId);
    if (!token) return [];
    const { dc, ...shown } = target;
    // Le jet d'une créature dirait ses bonus.
    return [token.type === 'player' ? shown : { ...shown, natural: null, total: null }];
  });
  return targets.length ? { type: note.type, spellId: note.spellId, matter: note.matter, color: note.color, targets } : null;
}
module.exports = { before, after, noteFor, spellDcOf, strikes };
