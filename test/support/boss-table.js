'use strict';
const assert = require('node:assert/strict');
const Bosses = require('../../public/js/shared/bosses');
const { table, ok } = require('./table');

const at = ([x, y]) => ({ x: x * 50 + 25, y: y * 50 + 25 }), keys = cells => cells.map(Bosses.keyOf).sort();
/** Table avec un boss au milieu (case 16, 16), Ada et Bob, et l'initiative : Ada, Bob, le boss. C'est à lui. */
async function fight(t, key, options = {}) {
  const joined = await table(t), { gm, room, hero } = joined, slotOf = name => room.characters.find(c => c.name === name).slot;
  const bob = (await ok(gm, 'map:spawn_player_token', { slot: slotOf('Bob'), ...at([4, 18]) })).token;
  const { bossId, tokenId } = await ok(gm, 'boss:place', { key, ...at([16, 16]), ...options });
  const place = (id, cell) => ok(gm, 'map:move_token', { tokenId: id, ...at(cell) });
  await place(hero.id, [4, 4]);
  await ok(gm, 'turn:roll_initiative', {});
  const rank = id => ({ [`player:${slotOf('Ada')}`]: 0, [`player:${slotOf('Bob')}`]: 1 })[id] ?? 2;
  room.map.turnSystem.turnOrder.sort((a, b) => rank(a.id) - rank(b.id));
  const state = () => room.map.bosses[0], next = () => ok(gm, 'turn:next', {}), turnOf = name => ok(gm, 'turn:set', { id: name === 'boss' ? tokenId : `player:${slotOf(name)}` });
  await turnOf('boss');
  /** Un tour de table complet, jusqu'au boss. */
  const round = async () => { for (let i = 0; i < 3; i++) await next(); assert.equal(room.map.currentTurn.tokenId, tokenId); };
  const settleBlows = async () => { for (const { id, rows } of [...room.map.blows || []]) await ok(gm, 'monster:resolve', { blowId: id, lost: Object.fromEntries(rows.map(row => [row.tokenId, 0])) }); };
  return { ...joined, bob, bossId, tokenId, state, next, turnOf, slotOf, place, round, settleBlows, blows: () => room.map.blows || [], token: () => room.map.tokens.find(item => item.id === tokenId) };
}
module.exports = { fight, at, keys };
