'use strict';
// Déclencheurs simples : entrer dans une zone envoie un message, agit sur une porte, déplace le pion ou révèle un élément.
const { pointInZone, segmentInZone } = require('./tactical');

const MAX_ACTIONS = 5;
const WHO = ['heroes', 'all'];
const DOOR_STATES = ['open', 'close', 'toggle'];
const AUDIENCES = ['all', 'hero', 'gm'];
const TARGETS = { token: 'tokens', trap: 'traps', area: 'zones', page: null }; // où chercher ce qui est révélé
const coordinate = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 16000;
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

function readAction(action) {
  switch (action?.type) {
    case 'message': {
      const text = typeof action.text === 'string' ? action.text.trim() : '';
      if (!text || text.length > 500) throw new Error('Message : 1 à 500 caractères attendus.');
      if (!AUDIENCES.includes(action.to)) throw new Error('Choisissez qui reçoit le message.');
      return { type: 'message', text, to: action.to };
    }
    case 'door':
      if (!isId(action.doorId)) throw new Error('Choisissez une porte sur la carte.');
      if (!DOOR_STATES.includes(action.state)) throw new Error('Action de porte inconnue.');
      return { type: 'door', doorId: action.doorId, state: action.state };
    case 'teleport':
      if (!coordinate(action.x) || !coordinate(action.y)) throw new Error('Choisissez l’arrivée sur la carte.');
      return { type: 'teleport', x: Math.round(action.x), y: Math.round(action.y) };
    case 'reveal':
      if (!Object.hasOwn(TARGETS, action.kind) || !isId(action.id)) throw new Error('Choisissez ce qui est révélé.');
      return { type: 'reveal', kind: action.kind, id: action.id };
    default: throw new Error('Action inconnue.');
  }
}
function readTrigger(input) {
  if (input === null) return null;
  if (!input || typeof input !== 'object' || !WHO.includes(input.who) || !Array.isArray(input.actions) || input.actions.length > MAX_ACTIONS) throw new Error('Déclencheur invalide.');
  return { enabled: input.enabled !== false, once: input.once === true, who: input.who, actions: input.actions.map(readAction) };
}
/** Déclencheur lu d'un fichier : illisible, il est retiré plutôt que de bloquer la partie. */
function normalizeTriggers(scene) {
  for (const zone of scene.zones || []) if (zone.trigger !== undefined) {
    try { zone.trigger = readTrigger(zone.trigger); } catch { zone.trigger = null; }
  }
}
/** Zones dont ce déplacement franchit le bord vers l'intérieur, traversées comprises. */
function entered(scene, token, from, to) {
  return (scene.zones || []).filter(zone => zone.trigger?.enabled && zone.trigger.actions.length && (zone.trigger.who === 'all' || token.type === 'player')
    && !pointInZone(from, zone) && segmentInZone(from, to, zone));
}
/** Copie de scène : les actions suivent les nouveaux identifiants ; celles dont la cible n'est pas copiée disparaissent. */
function remapTriggers(scene, remaps) {
  const follow = actions => actions.flatMap(action => {
    if (action.type === 'door') { const doorId = remaps.walls.get(action.doorId); return doorId ? [{ ...action, doorId }] : []; }
    if (action.type === 'reveal' && TARGETS[action.kind]) { const id = remaps[TARGETS[action.kind]].get(action.id); return id ? [{ ...action, id }] : []; }
    return [action];
  });
  for (const zone of scene.zones || []) if (zone.trigger) zone.trigger.actions = follow(zone.trigger.actions);
  for (const puzzle of scene.puzzles || []) Object.assign(puzzle, { actions: follow(puzzle.actions), wrong: follow(puzzle.wrong) });
  for (const prop of scene.props || []) if (prop.device) prop.device.actions = follow(prop.device.actions || []);
}

module.exports = { MAX_ACTIONS, readAction, readTrigger, normalizeTriggers, remapTriggers, entered, TARGETS };
