'use strict';
// Mécanismes : un objet de la carte qu'un héros actionne. Un coffre s'ouvre, un levier agit sur une porte,
// une trappe emmène le héros, un portail peut emmener toute la table. Rangé dans `prop.device`.
const { KINDS: FURNITURE } = require('../../public/js/shared/room-furniture');
const { MAX_ACTIONS, readAction, TARGETS } = require('./triggers');
const { distance } = require('./tactical');
const { heroesOf, tokenOfHero } = require('./party');
const { isFull, normalizeLoot } = require('./loot');

const KINDS = ['chest', 'lever', 'trapdoor', 'portal'], WHO = ['ask', 'free', 'gm'], REACH = 120;
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

/** { kind, who, on, actions, scene } ou null. `scene` : où mène un portail vers une autre scène. */
function readDevice(input) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object' || !KINDS.includes(input.kind) || !WHO.includes(input.who ?? 'ask')) throw new Error('Mécanisme invalide.');
  const actions = input.actions ?? [];
  if (!Array.isArray(actions) || actions.length > MAX_ACTIONS) throw new Error('Mécanisme invalide.');
  if (input.scene !== undefined && input.scene !== null && (input.kind !== 'portal' || !isId(input.scene))) throw new Error('Choisissez une scène d’arrivée.');
  return { kind: input.kind, who: input.who ?? 'ask', on: input.on === true, actions: actions.map(readAction), ...(input.scene && { scene: input.scene }) };
}
/** Meuble du plan que montre cet objet : { kind, w, h, turn }, ou null. */
function readLook(input) {
  const kind = input && typeof input.kind === 'string' && Object.hasOwn(FURNITURE, input.kind) ? FURNITURE[input.kind] : null;
  if (!kind || ![[input.w, kind.wide], [input.h, kind.tall], [input.turn, [0, 3]]].every(([n, [low, high]]) => Number.isInteger(n) && n >= low && n <= high)) return null;
  return { kind: input.kind, w: input.w, h: input.h, turn: input.turn };
}
/** Lu d'un fichier : illisible, un mécanisme redevient un simple objet. */
function normalizeDevices(scene) {
  for (const prop of scene.props || []) {
    if (prop.device !== undefined) { try { prop.device = readDevice(prop.device); } catch { prop.device = null; } }
    if (prop.loot !== undefined) prop.loot = normalizeLoot(prop.loot);
    if (prop.look !== undefined && !(prop.look = readLook(prop.look))) delete prop.look;
  }
}

/** La cible de cette action est-elle encore là ? */
const aimed = (room, action) => (action.type === 'door' ? (room.map.walls || []).some(wall => wall.id === action.doorId && wall.wallType === 'door')
  : action.type === 'reveal' && TARGETS[action.kind] ? (room.map[TARGETS[action.kind]] || []).some(item => item.id === action.id) : true);
const leads = (room, device) => Boolean(device.scene) && device.scene !== room.activeSceneId && (room.scenes || []).some(scene => scene.id === device.scene);
/** Ce mécanisme fait-il quelque chose ? Sinon, il reste un décor. */
function isReady(room, prop) {
  const { device } = prop;
  return Boolean(device) && ((device.kind === 'chest' && Boolean(prop.revealedDoc || prop.lock || isFull(prop.loot))) || leads(room, device) || device.actions.some(action => aimed(room, action)));
}
/** Pourquoi un joueur ne peut pas l'actionner, ou null. */
function blockedFor(room, prop) {
  if (!prop?.device || prop.hidden || !isReady(room, prop)) return 'Ce mécanisme ne répond pas.';
  if (prop.device.who === 'gm') return 'Seul le MJ actionne ce mécanisme.';
  if (prop.lock?.locked) return 'C’est verrouillé.';
  if (prop.device.kind === 'chest' && prop.device.on) return 'Ce coffre est déjà ouvert.';
  return null;
}
/** Pourquoi un joueur ne peut rien prendre dans ce coffre, ou null. */
function emptyFor(_room, prop) {
  if (!prop?.device || prop.hidden || prop.device.kind !== 'chest' || !prop.device.on) return 'Ce coffre est fermé.';
  return isFull(prop.loot) ? null : 'Ce coffre est vide.';
}
/** Ce qu'un joueur en sait : sa nature, son état, et s'il peut l'actionner. Jamais son effet. */
const deviceFor = (room, prop) => ({ kind: prop.device.kind, on: prop.device.on, ...(blockedFor(room, prop) ? {} : { can: true, ...(prop.device.who === 'ask' && { ask: true }) }) });

/** Un grand meuble se touche depuis son bord. */
const reachOf = prop => (Number(prop.interactionRadius) || REACH) + (prop.look ? Math.max(0, Math.max(prop.look.w, prop.look.h) - 1) * 25 : 0);
/** Le héros de ce joueur qui actionne : le plus proche, ou celui dont c'est le tour. `slot` : un héros précis. */
function approach(room, identityId, { propId, slot }, barred = blockedFor) {
  const { visible } = require('../security/projections');
  const prop = (room.map.props || []).find(item => item.id === propId);
  if (!prop || prop.hidden || !visible(room, { role: 'player', identityId }, prop)) throw new Error('Objet inaccessible.');
  const why = barred(room, prop);
  if (why) throw new Error(why);
  const near = heroesOf(room, identityId).filter(hero => slot === undefined || hero.slot === slot).map(hero => ({ hero, token: tokenOfHero(room.map, hero) }))
    .filter(({ token }) => token && distance(token, prop) <= reachOf(prop)).sort((a, b) => distance(a.token, prop) - distance(b.token, prop));
  if (!near.length) throw new Error('Approchez-vous pour l’actionner.');
  const turn = room.map.currentTurn;
  return { prop, ...(near.find(({ hero }) => turn && turn.type !== 'monster' && turn.slot === hero.slot) || near[0]) };
}
module.exports = { KINDS, WHO, REACH, readDevice, readLook, normalizeDevices, isReady, leads, blockedFor, emptyFor, deviceFor, reachOf, approach };
