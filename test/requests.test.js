'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('../public/js/shared/sheet-rules');
const Requests = require('../src/rules/requests');
const TurnActions = require('../src/rules/turnActions');
const { MEMBER_EVENTS } = require('../src/security/authorization');
const { normalizeTemplate } = require('../src/state/sheets');
const { table, ok, refused, call, settle } = require('./support/table');

const BOLT = { name: 'Trait de feu', form: 'projectile', matter: 'fire', ending: 'mark', duration: 1 };
const asks = async (socket, event, data) => {
  const result = await call(socket, event, data);
  assert.equal(result.pending, true, `${event} aurait dû être une demande : ${JSON.stringify(result).slice(0, 200)}`);
  return result.requestId;
};
const answered = socket => socket.received.filter(({ event }) => event === 'request:answered').map(({ payload }) => payload);
/** Ada et Bob ont une fiche 5E verrouillée ; Ada a une épée, un sort de fiche et un sort composé. */
async function ready(t, options) {
  const made = await table(t, { asking: true, ...options }), { gm, room } = made;
  const ada = room.characters.find(c => c.name === 'Ada'), bob = room.characters.find(c => c.name === 'Bob');
  for (const { slot } of [ada, bob]) await ok(gm, 'sheet:assign', { target: { slot }, templateId: Rules.FIVE });
  await ok(gm, 'sheet:set', { target: { slot: ada.slot }, changes: { pv: { value: 10, max: 20 }, niveau: 3, attaques: [{ name: 'Épée', note: '', roll: '1d20+5' }, { name: 'Épée, dégâts', note: '', roll: '1d8+3' }], sorts: [{ name: 'Trait de feu', note: '', roll: '1d20+6' }] } });
  const { spellId } = await ok(gm, 'spell:save', { target: { slot: ada.slot }, spell: BOLT });
  return { ...made, hero: ada, other: bob, spellId, target: { slot: ada.slot } };
}
const fight = async ({ gm, room }, hero) => { await ok(gm, 'turn:roll_initiative'); await ok(gm, 'turn:set', { slot: hero.slot }); return room.map; };

test('chaque commande permise à un joueur est classée : libre, gain ou action', () => {
  const known = [Requests.FREE, Requests.GAINS, Requests.ACTIONS];
  for (const event of MEMBER_EVENTS) assert.equal(known.filter(set => set.has(event)).length, 1, `${event} doit être dans une seule liste de src/rules/requests.js`);
  for (const set of known) for (const event of set) assert.ok(MEMBER_EVENTS.has(event), `${event} n’est pas permis à un joueur`);
});

test('un champ dit ce qu’un joueur change seul', () => {
  const field = (type, more = {}) => ({ key: 'a', label: 'A', type, ...more }), free = (...args) => Rules.freeChange(...args);
  assert.deepEqual([field('text'), field('portrait'), field('number'), field('counter', { access: 'free' }), field('text', { access: 'ask' }), field('text', { gm: true, access: 'free' })].map(Rules.accessOf), ['free', 'free', 'ask', 'free', 'ask', 'gm']);
  const pv = field('counter');
  assert.deepEqual([{ value: 4, max: 9 }, { value: 9, max: 9 }, { value: 5, max: 9 }, { value: 4, max: 4 }].map(after => free(pv, { value: 5, max: 9 }, after)), [true, false, true, false]);
  const worn = field('list', { armor: true }), cap = { name: 'Bouclier', note: '', kind: 'shield', ac: 2, worn: false };
  assert.equal(free(worn, [cap], [{ worn: true, ac: 2, kind: 'shield', note: '', name: 'Bouclier' }]), true);
  assert.equal(free(worn, [cap], []), true);
  assert.equal(free(worn, [cap], [{ ...cap, ac: 9 }]), false);
  assert.equal(free(worn, [cap], [cap, cap]), false);
  const kept = normalizeTemplate({ id: 'essai', name: 'Essai', sections: [{ name: '', fields: [field('number', { access: 'free' }), field('text', { key: 'b', access: 'ask' }), field('text', { key: 'c', access: 'nimporte' })] }] });
  assert.deepEqual(Rules.fieldsOf(kept).map(item => item.access), ['free', 'ask', undefined]);
});

test('perdre est libre, gagner se demande ; l’accord applique, le refus ne change rien', async t => {
  const { gm, ada, bob, hero, target, room } = await ready(t);
  await ok(ada, 'sheet:set', { target, changes: { pv: { delta: -3 } } });
  await ok(ada, 'sheet:set', { target, changes: { carnet: 'Dette envers le passeur.' } });
  await ok(ada, 'sheet:set', { target, changes: { mort_echecs: { delta: 1 } } });
  assert.equal(hero.hp, 7);
  const heal = await asks(ada, 'sheet:set', { target, changes: { pv: { delta: 2 } } });
  // Deux clics sur « + » ne font qu'une demande, avec le total.
  assert.equal(await asks(ada, 'sheet:set', { target, changes: { pv: { delta: 3 } } }), heal);
  const strong = await asks(ada, 'sheet:set', { target, changes: { force: 20 } });
  assert.equal(hero.hp, 7);
  await settle(gm, ada, bob);
  assert.deepEqual(gm.view.state.requests.map(item => item.id), [heal, strong]);
  const [{ lines, by, name, hero: who }] = gm.view.state.requests;
  assert.deepEqual([lines, name, who], [[{ label: 'Points de vie', type: 'counter', before: { value: 7, max: 20 }, after: { value: 12, max: 20 } }], 'Ada', 'Ada']);
  assert.match(by, /^[0-9a-f]{16}$/);
  await refused(ada, 'request:answer', { ids: [heal], accept: true }, /MJ/);
  await ok(gm, 'request:answer', { ids: [heal], accept: true });
  await ok(gm, 'request:answer', { ids: [strong], accept: false });
  assert.equal(hero.hp, 12);
  assert.notEqual(hero.attributes.force, 20);
  await settle(gm, ada, bob);
  assert.deepEqual(answered(ada).map(({ accepted, labels }) => [accepted, labels]), [[true, ['Points de vie']], [false, ['Force']]]);
  assert.deepEqual([gm.view.state.requests, ada.view.state.requests, room.requests], [[], [], []]);
  // Un second MJ arrive trop tard.
  await refused(gm, 'request:answer', { ids: [heal], accept: true }, /plus de réponse/);
  // Rien de tout cela n'est arrivé chez Bob.
  assert.deepEqual([answered(bob).length, bob.view.state.requests], [0, []]);
});

test('objets, contenu 5E et pouvoirs passent par le MJ, dans des bornes raisonnables', async t => {
  const { gm, ada, bob, hero, target, spellId } = await ready(t), { slot } = hero, bag = () => hero.inventory.filter(item => ['Cape', 'Rubis'].includes(item.name)).map(item => [item.name, item.qty]);
  const cape = await asks(ada, 'inv:add_item', { slot, item: { id: 'choisi', name: 'Cape', qty: 1e9, desc: 'x'.repeat(9000), type: '<b>', secret: 1 } });
  await ok(gm, 'request:answer', { ids: [cape], accept: true });
  assert.deepEqual(bag(), [['Cape', 9999]]);
  const kept = hero.inventory.find(item => item.name === 'Cape');
  assert.deepEqual([kept.id === 'choisi', kept.desc.length, kept.type, 'secret' in kept], [false, 2000, 'item', false]);
  await ok(ada, 'inv:update_qty', { slot, itemId: kept.id, change: -9990 });
  const first = await asks(ada, 'inv:update_qty', { slot, itemId: kept.id, change: 1 });
  assert.equal(await asks(ada, 'inv:update_qty', { slot, itemId: kept.id, change: 1 }), first);
  await ok(gm, 'request:answer', { ids: [first], accept: true });
  assert.deepEqual(bag(), [['Cape', 11]]);
  await ok(ada, 'inv:remove_item', { slot, itemId: kept.id });
  await refused(bob, 'inv:add_item', { slot, item: { name: 'Vol' } }, /appartient/);
  const fireball = await asks(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'fr' });
  await ok(gm, 'request:answer', { ids: [fireball], accept: true });
  assert.ok(hero.values.sorts.some(row => /feu/i.test(row.name) && row.level === 3));
  // Un pouvoir : le son reste au MJ, même caché dans la demande.
  const made = await asks(ada, 'spell:save', { target, spell: { ...BOLT, name: 'Nova', soundId: 'son-du-mj' } });
  assert.equal(hero.spells.length, 1);
  await ok(gm, 'request:answer', { ids: [made], accept: true });
  assert.deepEqual(hero.spells.map(spell => [spell.name, spell.soundId]), [['Trait de feu', null], ['Nova', null]]);
  await refused(ada, 'spell:save', { target, spell: null });
  // Le MJ retouche le sort pendant que la demande attend : elle tombe, avec une raison.
  await asks(ada, 'spell:save', { target, spell: { id: spellId, size: 4 } });
  await ok(gm, 'spell:save', { target, spell: { id: spellId, name: 'Trait bleu' } });
  await settle(ada, gm);
  assert.deepEqual([gm.view.state.requests, answered(ada).at(-1).why], [[], 'Ce pouvoir a changé entre-temps.']);
  // Une valeur changée depuis : pareil au moment de l'accord.
  const armour = await asks(ada, 'sheet:set', { target, changes: { ca: 18 } });
  await ok(gm, 'sheet:set', { target, changes: { ca: 12 } });
  await refused(gm, 'request:answer', { ids: [armour], accept: true }, /modifié/);
  assert.equal(hero.values.ca, 12);
});

test('dix demandes au plus ; annuler, joueur absent, réglage coupé, autres participants', async t => {
  const { gm, ada, hero, room, app } = await ready(t), { slot } = hero, ids = [];
  for (let n = 0; n < Requests.MAX_PENDING; n++) ids.push(await asks(ada, 'inv:add_item', { slot, item: { name: `Objet ${n}` } }));
  await refused(ada, 'inv:add_item', { slot, item: { name: 'De trop' } }, /10 demandes/);
  await refused(gm, 'request:cancel', { id: ids[0] });
  await ok(ada, 'request:cancel', { id: ids[0] });
  // La partie relue garde ses demandes, sans ce qui est illisible.
  const again = Requests.readRequests([...JSON.parse(JSON.stringify(room.requests)), { id: 'x' }, { ...room.requests[0], event: 'map:add_wall' }, null]);
  assert.equal(again.length, 9);
  // Joueur parti : un gain se donne quand même.
  ada.disconnect();
  await ok(gm, 'request:answer', { ids: ids.slice(1), accept: true });
  assert.equal(hero.inventory.filter(item => /^Objet/.test(item.name)).length, 9);
  assert.equal(app.services.roomManager.getRoom('table').requests.length, 0);
});

test('demandes invisibles pour un observateur et l’écran de table', async t => {
  const { ada, hero, room } = await ready(t);
  await asks(ada, 'inv:add_item', { slot: hero.slot, item: { name: 'SECRET-RUBIS' } });
  assert.deepEqual(['observer', 'screen'].map(role => Requests.requestsFor(room, { role, identityId: hero.ownerId })), [[], []]);
  assert.ok(!JSON.stringify(Requests.requestsFor(room, { role: 'mj' })).includes(hero.ownerId));
});

test('fiche neuve : ouverte, envoyée, verrouillée, rouverte', async t => {
  const { gm, ada, bob, hero, target } = await ready(t), { slot } = hero;
  await refused(ada, 'sheet:lock', { slot, locked: false }, /MJ/);
  await refused(ada, 'sheet:submit', { slot }, /verrouillée/);
  await ok(gm, 'sheet:lock', { slot, locked: false });
  await ok(ada, 'sheet:set', { target, changes: { force: 17, niveau: 4 } });
  await ok(ada, 'spell:save', { target, spell: { ...BOLT, name: 'Libre' } });
  await ok(ada, 'inv:add_item', { slot, item: { name: 'Corde' } });
  await refused(bob, 'sheet:submit', { slot }, /vôtre/);
  await ok(ada, 'sheet:submit', { slot });
  await settle(gm, ada, bob);
  const [sent] = gm.view.state.requests;
  assert.equal(sent.what, 'sheet');
  assert.deepEqual([ada, bob].map(socket => socket.view.state.characters.find(c => c.slot === slot).sheetOpen), [true, undefined]);
  await refused(ada, 'sheet:set', { target, changes: { force: 18 } }, /attend la réponse/);
  await ok(ada, 'sheet:set', { target, changes: { pv: { delta: -1 } } });
  await ok(gm, 'request:answer', { ids: [sent.id], accept: true });
  await asks(ada, 'sheet:set', { target, changes: { force: 18 } });
  assert.equal(hero.attributes.force, 17);
});

test('réglages coupés : tout redevient comme avant', async t => {
  const made = await ready(t), { gm, ada, bob, hero, target, spellId, other } = made;
  await ok(gm, 'campaign:update_settings', { settings: { approvals: false, turnActions: false } });
  await fight(made, other);
  await ok(ada, 'sheet:set', { target, changes: { force: 18 } });
  await ok(ada, 'inv:add_item', { slot: hero.slot, item: { name: 'Corde' } });
  for (let n = 0; n < 4; n++) await ok(ada, 'dice:roll', { formula: '1d20+5', label: 'Ada, Épée' });
  await ok(ada, 'spell:cast', { target, spellId, to: { x: 300, y: 200 } });
  await settle(bob);
});

test('un tour : action, action bonus, puis surplus sur demande', async t => {
  const made = await ready(t), { gm, ada, bob, hero, target, spellId } = made, map = await fight(made, hero), used = () => map.currentTurn.used;
  const strike = () => call(ada, 'dice:roll', { formula: '1d20+5', label: 'Ada, Épée' });
  // Sans attaque, les dés restent libres.
  await ok(ada, 'dice:roll', { formula: '1d20+2', label: 'Ada, Dextérité' });
  assert.equal(used(), undefined);
  // Le sort sur la carte et son jet comptent une fois.
  await ok(ada, 'spell:cast', { target, spellId, to: { x: 300, y: 200 } });
  await ok(ada, 'dice:roll', { formula: '1d20+6', label: 'Ada, Trait de feu' });
  assert.deepEqual(used(), { action: true });
  assert.equal((await strike()).success, true);
  assert.deepEqual(used(), { action: true, bonus: true });
  await ok(ada, 'dice:roll', { formula: '1d8+3', label: 'Ada, Épée, dégâts' });
  await settle(bob);
  assert.deepEqual([bob.view.state.map.currentTurn.used, bob.view.state.map.currentTurn.last], [{ action: true, bonus: true }, undefined]);
  // Troisième geste : une demande. Le MJ accepte, le jet part de chez Ada.
  const over = (await strike()).requestId, before = ada.received.filter(({ event }) => event === 'dice:result').length;
  await ok(gm, 'request:answer', { ids: [over], accept: true });
  await settle(ada, gm);
  assert.equal(ada.received.filter(({ event }) => event === 'dice:result').length, before + 1);
  // Le MJ rend l'action, et règle deux attaques par action.
  await ok(gm, 'turn:attacks', { slot: hero.slot, count: 2 });
  await refused(gm, 'turn:attacks', { slot: hero.slot, count: 9 });
  await refused(ada, 'turn:give', { slot: hero.slot, what: 'action' });
  await ok(gm, 'turn:give', { slot: hero.slot, what: 'action' });
  assert.deepEqual([(await strike()).success, (await strike()).success, (await strike()).pending], [true, true, true]);
  // Le tour passe : la demande tombe, le compteur repart de zéro.
  await ok(gm, 'turn:next');
  await settle(ada, gm);
  assert.deepEqual([gm.view.state.requests, answered(ada).at(-1).why, map.currentTurn.used], [[], 'Le tour est passé.', undefined]);
});

test('hors de son tour : une réaction à demander, une seule par manche', async t => {
  const made = await ready(t), { gm, ada, hero, other, target, spellId } = made, map = await fight(made, other);
  const cast = () => call(ada, 'spell:cast', { target, spellId, to: { x: 300, y: 200 } }), casts = () => ada.received.filter(({ event }) => event === 'spell:cast').length;
  await ok(ada, 'dice:roll', { formula: '1d20+2', label: 'Ada, Sagesse' });
  const first = (await cast()).requestId;
  await refused(ada, 'dice:roll', { formula: '1d20+5', label: 'Ada, Épée' }, /attend déjà/);
  await ok(gm, 'request:answer', { ids: [first], accept: false });
  assert.equal(casts(), 0);
  const second = (await cast()).requestId;
  await ok(gm, 'request:answer', { ids: [second], accept: true });
  await settle(ada);
  assert.equal(casts(), 1);
  // Son jet d'attaque fait partie du même geste ; le suivant est refusé.
  await ok(ada, 'dice:roll', { formula: '1d20+6', label: 'Ada, Trait de feu' });
  await refused(ada, 'dice:roll', { formula: '1d20+5', label: 'Ada, Épée' }, /réaction/);
  await settle(gm);
  assert.deepEqual(gm.view.state.requests, []);
  assert.ok(TurnActions.reactionOf(map, hero));
  await ok(gm, 'turn:give', { slot: hero.slot, what: 'reaction' });
  const third = await asks(ada, 'dice:roll', { formula: '1d20+5', label: 'Ada, Épée' });
  // Joueur parti : son action ne part pas sans lui.
  ada.disconnect();
  await refused(gm, 'request:answer', { ids: [third], accept: true }, /connecté/);
  map.turnSystem.reactions = { [hero.slot]: { round: map.turnSystem.round, last: null } };
  map.turnSystem.round++;
  assert.equal(TurnActions.reactionOf(map, hero), null);
});

test('porte et torche : libres à son tour, réaction sinon', async t => {
  const made = await ready(t), { gm, ada, hero, other, room } = made, map = await fight(made, hero), token = map.tokens.find(item => item.slot === hero.slot);
  const { wall } = await ok(gm, 'map:add_wall', { wall: { x1: 220, y1: 150, x2: 220, y2: 250, wallType: 'door' } }), doorId = wall?.id || room.map.walls.at(-1).id;
  await ok(ada, 'map:toggle_torch', { tokenId: token.id });
  await ok(ada, 'map:toggle_door', { doorId });
  assert.equal(map.currentTurn.used, undefined);
  await ok(gm, 'turn:set', { slot: other.slot });
  const open = map.walls.find(item => item.id === doorId).isOpen, id = await asks(ada, 'map:toggle_door', { doorId });
  await ok(gm, 'request:answer', { ids: [id], accept: true });
  assert.notEqual(map.walls.find(item => item.id === doorId).isOpen, open);
  await refused(ada, 'map:toggle_torch', { tokenId: token.id }, /réaction/);
});

test('un jet fait main au nom d’une attaque se voit ; un signal porte le nom de son auteur', async t => {
  const { gm, ada, bob, hero, room } = await ready(t);
  await ok(gm, 'map:add_token', { token: { type: 'monster', name: 'Loup', x: 250, y: 200, hp: 20, maxHp: 20 } });
  const blow = async (formula, label) => { room.map.blows = []; await ok(ada, 'dice:roll', { formula, label }); return Boolean(room.map.blows[0]?.byHand); };
  const flags = [];
  for (const formula of ['1d20+5', '2d20kh1+5', '1d20+99', '2d20kl1+5']) flags.push(await blow(formula, 'Ada, Épée'));
  for (const formula of ['1d8+3', '2d8+3', '1d1000+99']) flags.push(await blow(formula, 'Ada, Épée, dégâts'));
  assert.equal(String(flags), String([false, false, true, false, false, false, true]));
  ada.emit('map:ping', { x: 1, y: 1, author: 'Le MJ' });
  await call(ada, 'draw:stroke', { stroke: { isEphemeral: true, author: 'Le MJ', points: [{ x: 200, y: 200 }, { x: 210, y: 200 }] } });
  await settle(ada, bob, gm);
  assert.equal(gm.received.find(({ event }) => event === 'map:ping').payload.ping.author, 'Ada');
  assert.equal(gm.received.find(({ event }) => event === 'draw:stroke').payload.stroke.author, 'Ada');
  assert.ok(hero);
});
