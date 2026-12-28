'use strict';
// Quand un héros attaque : l'ennemi visé et les PV à lui retirer se préparent dans la même file que les attaques des
// monstres (`blows`), et le MJ n'a plus qu'à valider. Rien n'est jamais retiré sans lui.
const { randomUUID } = require('node:crypto');
const Bosses = require('../../public/js/shared/bosses');
const Rules = require('../../public/js/shared/sheet-rules');
const { tokenOfHero } = require('./party');
const { armorClassOf } = require('./monsterAttacks');

const MAX_BLOWS = 20;
const HEALS = /soins?\b|healing|guérison/i, D20 = /(^|[+-])\d*d20(?!\d)/, CENT = /d(100(?!\d)|%)/;
const enemies = map => (map.tokens || []).filter(token => token.type !== 'player' && !(Number(token.maxHp) > 0 && Bosses.isDown(token)));
/** CA d'un ennemi, si sa fiche en a une. */
function armorOf(room, token) {
  const boss = (room.map.bosses || []).find(item => item.tokenId === token.id), npc = (room.sheets?.npcs || []).find(item => item.id === token.npcId);
  const ac = boss ? boss.ac : npc && !token.form ? armorClassOf(Rules.templateFor(room.sheets.templates, npc), npc) : null;
  return Number.isInteger(ac) ? ac : null;
}
const nearest = (map, from) => enemies(map).toSorted((a, b) => Bosses.reachTo(from, a) - Bosses.reachTo(from, b) || Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
const openOf = (map, slot) => (map.blows || []).find(blow => blow.slot === slot);
function put(room, blow) { room.map.blows = [...(room.map.blows || []).filter(item => item.slot !== blow.slot), blow].slice(-MAX_BLOWS); }
const rowsFor = (room, tokens, lost) => tokens.map(token => { const ac = armorOf(room, token); return { tokenId: token.id, lost, ...(ac !== null && { ac }) }; });

// Avantage, désavantage, dés doublés d'un coup critique ou sort lancé plus haut : le jet reste celui de la fiche.
const plain = formula => formula.replace(/(^|[+-])2d20k[hl]1/, '$11d20');
const doubled = formula => formula.replace(/(^|[+-])(\d+)d(?=\d)/g, (_all, sign, count) => `${sign}${count * 2}d`);
/** Vrai si ce jet est bien celui que donne la ligne de la fiche. */
function matches(room, hero, row, formula) {
  const template = Rules.templateFor(room.sheets?.templates, hero);
  try {
    return Array.from({ length: row.up ? 10 : 1 }, (_, steps) => Rules.expand(template, hero, Rules.raise(row.roll, row.up, steps)).toLowerCase()).some(ready => ready === plain(formula) || doubled(ready) === formula);
  } catch { return false; }
}
/** Ligne de la fiche dont vient ce jet : son nom, si c'est le jet d'attaque ou celui des dégâts, et si la formule est la sienne. */
function rowOf(room, hero, { formula, label }) {
  const name = label.startsWith(`${hero.name}, `) ? label.slice(hero.name.length + 2) : label, attack = D20.test(formula);
  if (HEALS.test(name) || CENT.test(formula)) return null;
  for (const [key, rows] of Object.entries(hero.values || {})) {
    if (!Array.isArray(rows) || key === 'competences' || (attack && !['attaques', 'sorts'].includes(key))) continue;
    const row = rows.find(item => item?.name && item.roll && name.startsWith(String(item.name).trim().slice(0, 40)) && D20.test(item.roll) === attack);
    if (row) return { name: String(row.name).trim().replace(/, (dégâts|damage)$/i, '').slice(0, 80), attack, spell: key === 'sorts', exact: matches(room, hero, row, formula) };
  }
  return null;
}
/** Ce que ce jet représente : `kind` 'attack' ou 'damage', `byHand` s'il ne vient pas tel quel de la fiche. Ou null. */
function kindOf(room, hero, { formula, label }) {
  const name = label.startsWith(`${hero.name}, `) ? label.slice(hero.name.length + 2) : label, attack = D20.test(formula);
  if (HEALS.test(name) || CENT.test(formula)) return null;
  const row = rowOf(room, hero, { formula, label });
  if (row) return { kind: attack ? 'attack' : 'damage', byHand: !row.exact };
  // Dés lancés à la main pendant son tour : des dégâts, presque toujours.
  return !attack && room.map.currentTurn && room.map.currentTurn.slot === hero.slot ? { kind: 'damage', byHand: true } : null;
}
/** Un héros vient de lancer des dés. Rend vrai si le MJ a quelque chose à régler. */
function rolled(room, hero, roll) {
  const { map } = room, token = hero && tokenOfHero(map, hero), found = token && kindOf(room, hero, roll);
  if (!found) return false;
  const { kind } = found, byHand = found.byHand && { byHand: true };
  const open = openOf(map, hero.slot), name = (roll.label.startsWith(`${hero.name}, `) ? roll.label.slice(hero.name.length + 2) : roll.label).slice(0, 80);
  if (kind === 'attack') {
    const target = open?.cast && open.total === undefined ? null : nearest(map, token), rows = target ? rowsFor(room, [target], 0) : open?.rows;
    if (!rows?.length) return false;
    put(room, { id: randomUUID(), slot: hero.slot, tokenId: token.id, name, formula: '', type: null, total: roll.total, natural: roll.natural ?? null, rows: rows.map(row => ({ ...row, lost: 0 })), ...(!target && { cast: true }), ...byHand });
    return true;
  }
  if (open && !open.formula) { Object.assign(open, { name: open.name || name, formula: roll.formula, rows: open.rows.map(row => ({ ...row, lost: roll.total })), ...byHand }); return true; }
  const target = nearest(map, token);
  if (!target) return false;
  put(room, { id: randomUUID(), slot: hero.slot, tokenId: token.id, name, formula: roll.formula, type: null, rows: rowsFor(room, [target], roll.total), ...byHand });
  return true;
}

const AIDS = new Set(['heal', 'bless', 'summon', 'vanish']), ALONE = new Set(['self', 'teleport', 'aura', 'dome']);
/** Ennemis pris dans un sort, d'après la forme que la table voit. */
function caught(map, { form, size, from, to, more = [], ending }) {
  const foes = enemies(map), half = token => (Number(token.size) || 40) / 2, radius = size * 25, near = (token, point, reach) => Math.hypot(token.x - point.x, token.y - point.y) <= reach + half(token);
  if (form === 'cone') {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    return foes.filter(token => near(token, from, radius * 2) && Math.abs(Math.atan2(Math.sin(Bosses.angleTo(from, token) - angle), Math.cos(Bosses.angleTo(from, token) - angle))) <= 0.47 + Math.asin(Math.min(1, half(token) / Math.max(1, Math.hypot(token.x - from.x, token.y - from.y)))));
  }
  const single = ['volley', 'tether', 'weapon', 'chain', 'ray', 'crescent'].includes(form) || (form === 'projectile' && ending !== 'explosion');
  if (!single) return foes.filter(token => near(token, to, radius));
  return [...new Set([to, ...more].map(point => foes.filter(token => near(token, point, 25)).toSorted((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))[0]).filter(Boolean))];
}
/** Un héros vient de lancer un sort sur des ennemis : ils attendent les dégâts, ou reçoivent ceux déjà lancés. */
function cast(room, hero, spell) {
  const { map } = room, token = hero && tokenOfHero(map, hero);
  if (!token || !spell.to || AIDS.has(spell.ending) || ALONE.has(spell.form)) return false;
  const targets = caught(map, spell).slice(0, 64), open = openOf(map, hero.slot);
  if (!targets.length) return false;
  if (open && !open.cast) { Object.assign(open, { cast: true, name: spell.name || open.name, rows: rowsFor(room, targets, open.rows[0]?.lost || 0) }); return true; }
  put(room, { id: randomUUID(), slot: hero.slot, tokenId: token.id, name: spell.name || '', formula: '', type: null, cast: true, rows: rowsFor(room, targets, 0) });
  return true;
}
/** Le nom d'attaque à montrer à la table. `once` : des dégâts, que le jet d'attaque a peut-être déjà annoncés. */
function named(room, hero, roll) {
  const token = hero && tokenOfHero(room.map, hero), row = token && rowOf(room, hero, roll);
  return row ? { tokenId: token.id, name: row.name, once: !row.attack } : null;
}
module.exports = { rowOf, rolled, named, cast, armorOf };
