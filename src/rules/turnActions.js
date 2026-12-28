'use strict';
// Ce qu'un héros a déjà fait pendant son tour. Le compteur vit dans `currentTurn` : il repart de zéro à chaque tour.
// Les réactions vivent dans `turnSystem`, avec la manche où elles ont servi.
const MAX_ATTACKS = 4;
const same = (a, b) => Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const attacksOf = hero => (Number.isInteger(hero?.attacks) ? Math.max(1, Math.min(MAX_ATTACKS, hero.attacks)) : 1);
const isTurnOf = (map, hero) => Boolean(map.currentTurn) && map.currentTurn.type !== 'monster' && map.currentTurn.slot === hero.slot;
const reactionOf = (map, hero) => { const kept = map.turnSystem?.reactions?.[hero.slot]; return kept && kept.round === map.turnSystem.round ? kept : null; };
/** Un sort montré sur la carte et son jet d'attaque sont un seul geste, dans un ordre ou dans l'autre. */
const pairs = (past, act) => Boolean(past) && past.kind !== act.kind && [past, act].every(({ kind }) => kind === 'attack' || kind === 'cast') && (same(past.name, act.name) || (past.kind === 'attack' ? past.spell : act.spell));

/** `act` : { kind: 'attack' | 'cast' | 'form', name, spell }. Rend 'pair', 'attack', 'action', 'bonus', 'over', ou hors du tour 'reaction', 'spent'. */
function costOf(map, hero, act) {
  if (!isTurnOf(map, hero)) {
    const used = reactionOf(map, hero);
    return !used ? 'reaction' : pairs(used.last, act) ? 'pair' : 'spent';
  }
  const { used = {}, last } = map.currentTurn;
  if (pairs(last, act)) return 'pair';
  if (act.kind === 'attack' && !act.spell && used.attacks > 0 && used.attacks < attacksOf(hero)) return 'attack';
  return !used.action ? 'action' : !used.bonus ? 'bonus' : 'over';
}
/** L'action a eu lieu : elle est décomptée. */
function pay(map, hero, act, cost) {
  const last = cost === 'pair' ? null : { kind: act.kind, name: act.name || '', ...(act.spell && { spell: true }) };
  if (!isTurnOf(map, hero)) {
    if (cost === 'reaction') map.turnSystem.reactions = { ...map.turnSystem.reactions, [hero.slot]: { round: map.turnSystem.round, last } };
    else if (cost === 'pair' && reactionOf(map, hero)) reactionOf(map, hero).last = null;
    return;
  }
  const turn = map.currentTurn, used = { ...turn.used };
  if (cost === 'action') { used.action = true; if (act.kind === 'attack' && !act.spell) used.attacks = 1; }
  if (cost === 'attack') used.attacks++;
  if (cost === 'bonus') used.bonus = true;
  turn.used = used;
  if (last) turn.last = last; else delete turn.last;
}
/** Le MJ rend, ou reprend, une action, une action bonus ou une réaction. */
function toggle(map, hero, what) {
  if (!map.currentTurn) throw new Error('Aucun combat en cours.');
  if (what === 'reaction') {
    const reactions = { ...map.turnSystem.reactions };
    if (reactionOf(map, hero)) delete reactions[hero.slot]; else reactions[hero.slot] = { round: map.turnSystem.round, last: null };
    map.turnSystem.reactions = reactions;
    return;
  }
  if (!['action', 'bonus'].includes(what)) throw new Error('Choix invalide.');
  if (!isTurnOf(map, hero)) throw new Error('Ce n’est plus le tour de ce héros.');
  const used = { ...map.currentTurn.used, [what]: !map.currentTurn.used?.[what] };
  if (what === 'action') delete used.attacks;
  map.currentTurn.used = used;
  delete map.currentTurn.last;
}
module.exports = { MAX_ATTACKS, attacksOf, isTurnOf, reactionOf, costOf, pay, toggle };
