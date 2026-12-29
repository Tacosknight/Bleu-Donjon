'use strict';
// Sorts posés sur une scène pour plusieurs manches : leur vie et ce que chacun en voit. Leur effet est dans spellEffects.js.
const { randomUUID } = require('node:crypto');
const Parts = require('../../public/js/shared/spell-parts');
const { CELL } = require('../../public/js/shared/grid');
const { assetIds } = require('../services/imageUrls');
const { pointsOn } = require('./sceneImages');

const MAX_LASTING = 8; // par scène
const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const isId = value => typeof value === 'string' && ID.test(value);
const isPlace = value => Number.isFinite(value) && Math.abs(value) <= 100000;
const follows = spell => !Parts.needsAim(spell.form);
/** Orientation donnée à qui n'a pas vu le lanceur : la vraie le désignerait. */
const strayAngle = seed => (seed % 8) * Math.PI / 4;

/** Jets de concentration en attente : leurs DD. */
function checksOf({ checks }, { concentration }) {
  const list = concentration && Array.isArray(checks) ? checks.filter(dc => Number.isInteger(dc) && dc >= 10 && dc <= 30).slice(0, 8) : [];
  return list.length ? { checks: list } : {};
}
/** Qui ce sort a déjà touché pendant ce tour. */
const struckOf = ({ struck }, { acts }) => (acts && typeof struck?.turn === 'string' && struck.turn.length <= 80 && Array.isArray(struck.ids) ? { struck: { turn: struck.turn, ids: struck.ids.filter(isId).slice(0, 200) } } : {});
/** Sorts lus d'un fichier : une entrée illisible est écartée. */
const readLasting = list => (Array.isArray(list) ? list : []).filter(item => item && isId(item.id) && Parts.LASTING.includes(item.form) && isPlace(item.x) && isPlace(item.y)).slice(0, MAX_LASTING).map(item => {
  const { duration, ...look } = Parts.readParts(item);
  return {
    id: item.id, name: typeof item.name === 'string' ? item.name.slice(0, Parts.MAX_NAME) : '', ...look, rounds: Math.max(1, look.rounds),
    x: Math.round(item.x), y: Math.round(item.y), angle: Number.isFinite(item.angle) ? item.angle : 0, seed: Number.isInteger(item.seed) && item.seed >= 0 ? item.seed : 0,
    tokenId: isId(item.tokenId) ? item.tokenId : null, by: isId(item.by?.npcId) ? { npcId: item.by.npcId } : Number.isInteger(item.by?.slot) ? { slot: item.by.slot } : {},
    imageUrl: typeof item.imageUrl === 'string' && assetIds(item.imageUrl).size === 1 ? item.imageUrl : null,
    seenBy: (Array.isArray(item.seenBy) ? item.seenBy : []).filter(who => typeof who === 'string').slice(0, 64), ...(item.secret && { secret: true }), ...(item.turned === true && { turned: true }), ...checksOf(item, look), ...struckOf(item, look)
  };
}).filter((item, i, all) => all.findIndex(other => other.id === item.id) === i);

function checkRoom(room) { if ((room.map.spells || []).length >= MAX_LASTING) throw new Error(`${MAX_LASTING} sorts qui durent au plus par scène : retirez-en un.`); }
/** Pose le sort qui vient d'être lancé. `seenBy` : ceux qui voyaient le lanceur à cet instant. */
function placeLasting(room, { cast, spell, by, secret }, seenBy) {
  checkRoom(room);
  const { from, to } = cast, distance = Math.hypot(to.x - from.x, to.y - from.y);
  const [entry] = readLasting([{ ...spell, id: cast.id || randomUUID(), seed: cast.seed, x: to.x, y: to.y, angle: distance > 1 ? Math.atan2(to.y - from.y, to.x - from.x) : -Math.PI / 2, tokenId: cast.tokenId, by, secret, seenBy }]);
  (room.map.spells ||= []).push(entry);
  return entry;
}
function findLasting(room, id) {
  const spell = (room.map.spells || []).find(item => item.id === id);
  if (!spell) throw new Error('Ce sort n’est plus sur la carte.');
  return spell;
}
function endLasting(room, id) { const spell = findLasting(room, id); room.map.spells = room.map.spells.filter(item => item !== spell); return spell; }
/** Le MJ diminue : jamais plus qu'avant, jamais moins d'une manche ou d'une case. */
function reduceLasting(room, id, changes) {
  const spell = findLasting(room, id), next = {};
  for (const key of ['rounds', 'size']) {
    if (changes?.[key] === undefined) continue;
    if (!Number.isInteger(changes[key]) || changes[key] < 1 || changes[key] > spell[key]) throw new Error('Un sort posé peut seulement diminuer.');
    next[key] = changes[key];
  }
  return Object.assign(spell, next);
}
/** Le MJ déplace, et peut pivoter. Un pivot est son choix : il ne dit plus rien du lanceur, chacun peut donc le voir. */
function moveLasting(room, id, { x, y, angle } = {}) {
  const spell = findLasting(room, id);
  if (follows(spell)) throw new Error('Ce sort suit son pion : déplacez le pion.');
  if (!isPlace(x) || !isPlace(y)) throw new Error('Visez un point de la carte.');
  if (angle !== undefined && !Number.isFinite(angle)) throw new Error('Orientation invalide.');
  return Object.assign(spell, { x: Math.round(x), y: Math.round(y) }, angle !== undefined && { angle: Math.atan2(Math.sin(angle), Math.cos(angle)), turned: true });
}
/** Fin de manche. Rend les sorts terminés. */
function tickLasting(scene) {
  const spells = scene.spells || [];
  for (const spell of spells) spell.rounds--;
  if (spells.length) scene.spells = spells.filter(spell => spell.rounds > 0);
  return spells.filter(spell => spell.rounds <= 0);
}
function clearLasting(scene) { const ended = scene.spells || []; if (ended.length) scene.spells = []; return ended; }
/** Un sort qui suit un pion part avec lui. */
function dropOrphans(scene) { if (scene.spells?.length) scene.spells = scene.spells.filter(spell => !follows(spell) || (scene.tokens || []).some(token => token.id === spell.tokenId)); }

/** Points de la zone : en voir un suffit. `near` : aussi le point le plus proche de chaque héros. */
function reachOf(spell, near) {
  const side = spell.size * CELL, wall = spell.form === 'wall', turned = wall || spell.form === 'square';
  const points = pointsOn({ x: spell.x, y: spell.y, w: wall ? 20 : side, h: side, rotation: turned ? spell.angle * 180 / Math.PI : 0 }, near);
  return turned ? points : points.filter(point => Math.hypot(point.x - spell.x, point.y - spell.y) <= side / 2 + 1);
}
/**
 * Un sort posé tel que ce participant peut le connaître, ou null. `witness` : il voyait le lanceur au moment du lancer.
 * Ni la place du lanceur, ni son pion quand il n'est pas suivi, ni la liste des témoins ne sortent d'ici.
 */
function lastingFor(spell, { mine, witness, tokens, sees, near }) {
  const attached = follows(spell), seen = attached ? tokens.some(token => token.id === spell.tokenId) : reachOf(spell, near).some(sees);
  if (!seen && !mine) return null;
  const { id, seed, form, matter, ending, color, size, imageUrl, rounds, name, tokenId, x, y, acts } = spell, slow = Boolean(acts?.slow && !(acts.foes && spell.by?.slot !== undefined));
  return {
    id, seed, form, matter, ending, color, size, imageUrl, angle: witness || mine || spell.turned ? spell.angle : strayAngle(seed), name: mine || (witness && !spell.secret) ? name : null,
    ...(attached ? { tokenId } : { x, y }), ...(slow && { slow }), ...(mine && { mine: true, rounds, ...(acts && { acts: { ...acts } }), ...(spell.concentration && { concentration: true, by: { ...spell.by }, checks: spell.checks || [] }) }), ...(!seen && { unseen: true })
  };
}
module.exports = { MAX_LASTING, readLasting, checkRoom, placeLasting, findLasting, endLasting, reduceLasting, moveLasting, tickLasting, clearLasting, dropOrphans, lastingFor };
