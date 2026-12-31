'use strict';
// Ce qu'un joueur fait seul, et ce qu'il demande au MJ. Une demande garde la commande d'origine : rien ne change avant la réponse.
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { heroesOf, heroAt } = require('./party');
const { settingsOf } = require('./settings');
const { memberIdOf } = require('./members');
const { parseFormula } = require('./dice');
const { distanceToSegment } = require('./tactical');
const { rowOf } = require('./heroStrikes');
const srd = require('./srd');
const TurnActions = require('./turnActions');
const Devices = require('./devices');
const Puzzles = require('./puzzles');
const Spoils = require('./spoils');
const Shops = require('./shops');

const MAX_PENDING = 10, MAX_LINES = 8, DOOR_REACH = 120;
// Chaque commande permise à un joueur a sa place ici ; un test refuse une commande oubliée.
const GAINS = new Set(['inv:add_item', 'inv:update_qty', 'srd:give', 'spell:save', 'sheet:set', 'shop:sell']);
const ACTIONS = new Set(['dice:roll', 'spell:cast', 'form:take', 'map:toggle_door', 'map:toggle_torch', 'prop:use', 'prop:take', 'puzzle:play']);
const FREE = new Set(['char:create', 'char:rename', 'char:roll_stats', 'char:get_all', 'chat:message', 'chat:history', 'inv:remove_item', 'map:get_state', 'map:move_token', 'map:explore_fog', 'map:drag_token', 'campaign:sync',
  'turn:finish', 'map:measure', 'map:clear_measure', 'token:get_conditions_catalogue', 'scene:list', 'scene:trigger_teleporter', 'investigation:get', 'investigation:add_clue', 'investigation:add_deduction', 'investigation:add_link',
  'draw:stroke', 'draw:erase', 'draw:clear', 'dice:saved_list', 'dice:save', 'dice:delete', 'map:ping', 'prop:trigger_door', 'prop:export_investigation', 'history:list', 'safety:raise', 'journal:read', 'journal:save',
  'sheet:share', 'sheet:submit', 'request:cancel', 'spell:delete', 'spell:end', 'spell:hold', 'form:leave', 'boss:destroy', 'boss:aim', 'boss:close', 'lock:begin', 'lock:turn', 'lock:release', 'lock:leave', 'lock:roll', 'shop:buy', 'coins:give']);

const listOf = room => (room.requests ||= []);
const sheetSent = (room, slot) => listOf(room).some(item => item.what === 'sheet' && item.slot === slot);
const isDelta = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && Number.isInteger(value.delta);

/** Un gain : `null` s'il est libre, sinon la demande à déposer. */
async function gainOf(room, event, data, { roomManager, canUse, own }) {
  const target = event === 'sheet:set' || event === 'spell:save' ? data.target : { slot: Number(data.slot) };
  // Une fiche qui n'est pas la sienne : la commande répond elle-même.
  if (target?.npcId !== undefined || !own.some(hero => hero.slot === target?.slot)) return null;
  const { slot } = target, hero = heroAt(room, slot), free = hero.sheetOpen === true && !sheetSent(room, slot);
  let request = null;
  if (event === 'sheet:set') {
    const { steps } = roomManager.setSheetValues(room.id, { slot }, { changes: data.changes, expect: data.expect }, { canUse, dry: true });
    const asked = steps.filter(step => !step.free);
    if (!asked.length) return null;
    const expect = Object.fromEntries(steps.filter(({ key }) => !isDelta(data.changes[key])).map(({ key, before }) => [key, before]));
    request = { what: 'values', key: Object.keys(data.changes).toSorted().join(), data: { target: { slot }, changes: data.changes, expect }, lines: asked.slice(0, MAX_LINES).map(({ label, type, before, after }) => ({ label, type, before, after })) };
  } else if (event === 'spell:save') {
    const spell = roomManager.saveSpell(room.id, { slot }, data.spell, { canUse, dry: true }), former = (hero.spells || []).find(item => item.id === data.spell.id);
    if (former && isDeepStrictEqual(former, spell)) return null;
    const { soundId, ...input } = data.spell;
    request = { what: former ? 'spell-edit' : 'spell', ...(former && { key: former.id, was: structuredClone(former) }), title: spell.name, look: spell, data: { target: { slot }, spell: input } };
  } else if (event === 'inv:add_item') {
    if (typeof data.item?.name !== 'string' || !data.item.name.trim()) return null;
    const item = roomManager.readItem(data.item);
    request = { what: 'item', title: item.name, count: item.qty, data: { slot, item } };
  } else if (event === 'inv:update_qty') {
    const change = Math.trunc(Number(data.change ?? data.delta)), item = (hero.inventory || []).find(entry => String(entry.id) === String(data.itemId));
    if (!item || !(change > 0)) return null;
    request = { what: 'qty', key: String(item.id), title: item.name, lines: [{ label: item.name, type: 'number', before: item.qty, after: roomManager.itemCount(item.qty + change) }], data: { slot, itemId: item.id, change } };
  } else {
    if (!['spells', 'items'].includes(data.kind)) return null;
    const entry = await srd.find(data.kind, data.id, data.language);
    request = { what: data.kind === 'spells' ? 'srd-spell' : 'srd-item', key: entry.id, title: entry.name, data: { slot, kind: data.kind, id: data.id, language: srd.languageOf(data.language) } };
  }
  if (free) return null;
  if (hero.sheetOpen === true) throw new Error('Cette fiche attend la réponse du MJ. Annulez l’envoi pour la modifier.');
  return { kind: 'gain', slot, ...request };
}

/** Le geste que représente cette commande, et qui le fait. `null` : rien à compter. */
function actOf(room, event, data, { roomManager, own }) {
  const { map } = room;
  const mine = target => (target?.npcId === undefined && target?.tokenId === undefined ? own.find(hero => hero.slot === target?.slot) : null);
  if (event === 'dice:roll') {
    if (typeof data.formula !== 'string' || !own.length) return null;
    const label = typeof data.label === 'string' ? data.label.trim().slice(0, 60) : '', hero = own.find(item => label.startsWith(`${item.name}, `)) || own[0];
    const { formula } = parseFormula(data.formula), row = rowOf(room, hero, { formula, label });
    return row?.attack ? { hero, act: { kind: 'attack', name: row.name, spell: row.spell }, what: 'attack', title: row.name, data: { formula: data.formula, label, visibility: data.visibility } } : null;
  }
  if (event === 'spell:cast') {
    const hero = mine(data.target);
    if (!hero || !settingsOf(room).spells) return null;
    const { cast } = roomManager.readCast(room.id, { slot: hero.slot }, data), { spellId, to, more, tokenId } = data;
    return { hero, act: { kind: 'cast', name: cast.name }, what: 'cast', title: cast.name, data: { target: { slot: hero.slot }, spellId, to, more, tokenId } };
  }
  if (event === 'form:take') {
    const hero = mine(data.target), form = hero?.forms?.find(item => item.id === data.formId);
    return form ? { hero, act: { kind: 'form', name: form.name }, what: 'form', title: form.name, data: { target: { slot: hero.slot }, formId: form.id } } : null;
  }
  const tokens = (map.tokens || []).filter(token => token.type === 'player' && own.some(hero => hero.slot === token.slot)), heroOf = token => own.find(hero => hero.slot === token.slot);
  if (event === 'map:toggle_torch') {
    const token = tokens.find(item => item.id === data.tokenId);
    return token ? { hero: heroOf(token), what: 'torch', data: { tokenId: token.id } } : null;
  }
  const door = (map.walls || []).find(item => item.id === data.doorId);
  if (!door) return null;
  const reach = token => distanceToSegment(token, { x: door.x1, y: door.y1 }, { x: door.x2, y: door.y2 });
  const near = tokens.filter(token => reach(token) <= DOOR_REACH).toSorted((a, b) => reach(a) - reach(b));
  return near.length ? { hero: heroOf(near.find(token => TurnActions.isTurnOf(map, token)) || near[0]), what: 'door', data: { doorId: door.id } } : null;
}

/**
 * Avant une commande de joueur. Rend `{ request }` quand le MJ doit d'abord répondre, `{ done }` quand il faut
 * décompter une action une fois la commande passée, ou `null`. Lève une erreur quand c'est refusé d'office.
 */
async function gate(room, event, data, { role, identityId, roomManager, canUse }) {
  if (role !== 'player' || !room || (!GAINS.has(event) && !ACTIONS.has(event))) return null;
  const settings = settingsOf(room), own = heroesOf(room, identityId);
  if (event === 'prop:use' || event === 'prop:take' || event === 'puzzle:play') return deviceGate(room, event, data, { identityId, settings });
  // Une vente attend toujours le MJ, même quand la table a coupé les autres demandes.
  if (event === 'shop:sell') {
    const { token, hero, item, qty, price } = await Shops.saleOf(room, identityId, data);
    return { request: { kind: 'gain', event, slot: hero.slot, what: 'sale', key: `${token.id}|${item.id}`, title: item.name, count: qty, shop: token.name, data: { tokenId: token.id, slot: hero.slot, itemId: item.id, qty, price, language: srd.languageOf(data.language) } } };
  }
  if (GAINS.has(event)) {
    const request = settings.approvals ? await gainOf(room, event, data, { roomManager, canUse, own }) : null;
    return request && { request: { ...request, event } };
  }
  const { map } = room;
  if (!settings.turnActions || !map.currentTurn) return null;
  const found = actOf(room, event, data, { roomManager, own });
  if (!found) return null;
  const { hero, act, ...rest } = found, turn = map.currentTurn;
  const cost = act ? TurnActions.costOf(map, hero, act) : TurnActions.isTurnOf(map, hero) ? 'free' : TurnActions.reactionOf(map, hero) ? 'spent' : 'reaction';
  if (cost === 'free') return null;
  if (cost === 'spent') throw new Error('Ce n’est pas votre tour, et votre réaction de cette manche est déjà utilisée.');
  if (cost !== 'reaction' && cost !== 'over') return { done: () => { if (map.currentTurn === turn) TurnActions.pay(map, hero, act, cost); } };
  if (cost === 'reaction' && listOf(room).some(item => item.reason === 'reaction' && item.slot === hero.slot)) throw new Error('Votre réaction attend déjà la réponse du MJ.');
  return { request: { kind: 'action', event, slot: hero.slot, reason: cost, ...rest, act: act || { kind: rest.what }, scene: room.activeSceneId, turn: turn.timestamp } };
}

/** Actionner un mécanisme, vider un coffre ou toucher à une énigme : le MJ choisit pour chacun s'il faut demander. En combat, comme pour une porte. */
function deviceGate(room, event, data, { identityId, settings }) {
  const { map } = room, isPuzzle = event === 'puzzle:play', takes = event === 'prop:take', onBody = takes && data.tokenId !== undefined;
  const { prop, hero, puzzle, body } = onBody ? Spoils.approach(room, identityId, data) : (isPuzzle ? Puzzles : Devices).approach(room, identityId, data, takes ? Devices.emptyFor : undefined), turn = map.currentTurn;
  let reason = (isPuzzle ? Puzzles.needsYes(puzzle, hero.slot) : !takes && prop.device.who === 'ask') ? 'ask' : null;
  if (turn && settings.turnActions && !TurnActions.isTurnOf(map, hero)) {
    if (TurnActions.reactionOf(map, hero)) throw new Error('Ce n’est pas votre tour, et votre réaction de cette manche est déjà utilisée.');
    if (listOf(room).some(item => item.reason === 'reaction' && item.slot === hero.slot)) throw new Error('Votre réaction attend déjà la réponse du MJ.');
    reason = 'reaction';
  }
  return reason && { request: { kind: 'action', event, slot: hero.slot, reason, ...(isPuzzle ? { what: 'puzzle', key: puzzle.id, title: puzzle.name } : { what: takes ? 'loot' : 'device', key: (body || prop).id, title: (body || prop).name }), data: { ...(body ? { tokenId: body.id } : { propId: prop.id }), slot: hero.slot, ...(isPuzzle && { weight: data.weight, to: data.to }), ...(takes && { key: data.key, language: data.language }) }, act: { kind: 'device' }, scene: room.activeSceneId, turn: turn?.timestamp } };
}

/** Dépose une demande. Deux demandes sur la même valeur n'en font qu'une. */
function file(room, request, { identityId, name }) {
  const list = listOf(room);
  const twin = request.key !== undefined && list.find(item => item.ownerId === identityId && item.event === request.event && item.slot === request.slot && item.key === request.key);
  if (twin) {
    if (request.what === 'qty') { request.data.change += twin.data.change; request.lines[0].after += twin.data.change; }
    if (request.what === 'spell-edit') request.data.spell = { ...twin.data.spell, ...request.data.spell };
    if (request.what === 'values') {
      const [key, ...others] = Object.keys(request.data.changes), past = twin.data.changes[key], next = request.data.changes[key];
      if (!others.length && isDelta(past) && isDelta(next)) {
        next.delta += past.delta;
        const [line] = request.lines;
        line.after = { ...line.after, value: Math.min(line.after.max, line.before.value + next.delta) };
      }
    }
    Object.assign(twin, request);
    return twin;
  }
  if (list.filter(item => item.ownerId === identityId).length >= MAX_PENDING) throw new Error(`${MAX_PENDING} demandes attendent déjà le MJ. Laissez-lui le temps de répondre.`);
  const kept = { id: randomUUID(), ...request, ownerId: identityId, name, at: new Date().toISOString() };
  list.push(kept);
  return kept;
}
/** Pourquoi une demande ne peut plus être accordée, ou `null`. */
function lapsed(room, item) {
  const hero = heroAt(room, item.slot);
  if (!hero || hero.ownerId !== item.ownerId) return 'Ce héros a changé de main.';
  if (item.kind === 'action') {
    const late = item.scene !== room.activeSceneId ? 'La scène a changé.' : (item.turn ?? null) !== (room.map.currentTurn?.timestamp ?? null) ? 'Le tour est passé.' : null;
    const barred = { device: Devices.blockedFor, loot: Devices.emptyFor, puzzle: Puzzles.blockedFor }[item.what];
    if (item.data.tokenId !== undefined && item.what === 'loot') return late || Spoils.barred((room.map.tokens || []).find(token => token.id === item.data.tokenId));
    return late || (barred ? barred(room, (room.map.props || []).find(prop => prop.id === item.data.propId)) : null);
  }
  if (item.what === 'sale') return Shops.lapsed(room, item);
  if (item.what === 'spell-edit' && !isDeepStrictEqual((hero.spells || []).find(spell => spell.id === item.was.id), item.was)) return 'Ce pouvoir a changé entre-temps.';
  if (item.what === 'sheet' && hero.sheetOpen !== true) return 'La fiche est déjà verrouillée.';
  return null;
}
/** Retire les demandes devenues sans objet. Rend `[{ item, why }]`. */
function prune(room) {
  if (!room?.requests?.length) return [];
  const gone = room.requests.map(item => ({ item, why: lapsed(room, item) })).filter(({ why }) => why);
  if (gone.length) room.requests = room.requests.filter(item => !gone.some(other => other.item === item));
  return gone;
}
const take = (room, id) => { const item = listOf(room).find(entry => entry.id === id); if (item) room.requests = room.requests.filter(entry => entry !== item); return item || null; };

/** Ce que chacun reçoit : tout pour le MJ, les siennes pour un joueur, rien pour les autres. */
function requestsFor(room, { role, identityId }) {
  if (role !== 'mj' && role !== 'player') return [];
  return (room.requests || []).filter(item => role === 'mj' || item.ownerId === identityId).map(({ id, kind, what, reason, slot, title, count, lines, name, at, ownerId, look, shop, data }) => structuredClone({
    id, kind, what, slot, name, at, by: memberIdOf(room.id, ownerId), hero: heroAt(room, slot)?.name || '', ...(reason && { reason }), ...(title && { title }), ...(count && { count }), ...(lines && { lines }), ...(look && { spell: look }), ...(what === 'sale' && { shop, price: data.price })
  }));
}
/** Relit ce qui vient du disque : une demande illisible est oubliée. */
function readRequests(input) {
  return (Array.isArray(input) ? input : []).filter(item => item && typeof item.id === 'string' && typeof item.ownerId === 'string' && Number.isInteger(item.slot) && item.data && typeof item.data === 'object'
    && (item.what === 'sheet' || (item.kind === 'gain' && GAINS.has(item.event)) || (item.kind === 'action' && ACTIONS.has(item.event)))).slice(0, 200);
}
module.exports = { GAINS, ACTIONS, FREE, MAX_PENDING, gate, file, lapsed, prune, take, requestsFor, readRequests };
