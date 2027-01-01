'use strict';
// Annulation des actions courantes du MJ. Pour chaque commande suivie, on garde les éléments
// avant et après ; annuler ne rétablit que ce qui a changé, et seulement si personne n'y a retouché.
const { isDeepStrictEqual } = require('node:util');
const { strikes } = require('../rules/spellEffects');

const MAX_ACTIONS = 30;
const TRACKED = {
  tokens: { 'map:move_token': 'déplacement', 'map:update_token': 'modification du pion', 'map:adjust_hp': 'PV de la créature', 'map:remove_token': 'pion retiré', 'map:add_token': 'pion ajouté',
    'map:duplicate_token': 'copies de pion', 'map:spawn_player_token': 'héros placé', 'map:spawn_all_players': 'héros placés', 'map:toggle_torch': 'torche', 'npc:place': 'PNJ placé', 'srd:place': 'créature posée', 'encounter:place': 'rencontre posée',
    'token:set_condition': 'état ajouté', 'token:remove_condition': 'état retiré', 'token:clear_conditions': 'états retirés',
    'group:move': 'déplacement du groupe', 'group:adjust_hp': 'PV du groupe', 'group:hide': 'visibilité du groupe', 'group:set_condition': 'état du groupe', 'group:remove_condition': 'état retiré du groupe',
    'form:take': 'métamorphose', 'monster:body': 'corps du monstre', 'monster:plan': 'suite d’attaques', 'monster:use': 'usage rendu', 'monster:own': 'attaque à vous', 'monster:own:remove': 'attaque supprimée', 'form:leave': 'forme reprise', 'form:hp': 'PV de la forme',
    'group:remove': 'groupe retiré', 'group:paste': 'groupe collé', 'spoils:set': 'butin du monstre', 'shop:set': 'boutique', 'shop:mode': 'ouverture de la boutique', 'shop:place': 'marchand posé' },
  walls: { 'map:add_wall': 'mur tracé', 'map:remove_wall': 'mur retiré', 'map:clear_walls': 'murs retirés', 'lock:set': 'serrure' },
  lights: { 'map:add_light': 'lumière posée', 'map:remove_light': 'lumière retirée', 'map:clear_lights': 'lumières retirées', 'map:update_light': 'réglage de la lumière' },
  zones: { 'map:add_zone': 'zone tracée', 'map:remove_zone': 'zone retirée', 'map:clear_zones': 'zones retirées', 'map:update_zone': 'réglage de la zone' },
  traps: { 'map:add_trap': 'piège posé', 'map:remove_trap': 'piège retiré', 'map:clear_traps': 'pièges retirés', 'map:update_trap': 'réglage du piège' },
  props: { 'prop:add': 'objet posé', 'prop:remove': 'objet retiré', 'prop:update': 'modification de l’objet', 'prop:use': 'mécanisme', 'prop:loot': 'contenu du coffre', 'prop:take': 'butin pris' },
  puzzles: { 'puzzle:play': 'énigme', 'puzzle:update': 'réglage de l’énigme', 'puzzle:reset': 'énigme remise au départ', 'puzzle:solve': 'énigme résolue' },
  images: { 'rooms:add': 'salles ajoutées', 'image:add': 'image posée', 'image:update': 'modification de l’image', 'image:remove': 'image retirée' },
  spells: { 'spell:cast': 'sort posé', 'spell:end': 'sort retiré', 'spell:reduce': 'sort diminué', 'spell:move': 'sort déplacé', 'spell:hold': 'concentration maintenue' },
  bosses: { 'boss:place': 'boss posé', 'boss:end': 'combat de boss terminé', 'boss:announce': 'attaque annoncée', 'boss:cancel': 'attaque annulée', 'boss:strike': 'attaque du boss', 'boss:hurt': 'dégâts au boss', 'boss:refuge': 'refuge', 'boss:sow': 'bourgeons semés', 'boss:burst': 'effet du boss', 'boss:defer': 'effet différé', 'boss:cut': 'objet retiré', 'boss:anchor': 'sablier déplacé', 'boss:arena': 'arène', 'boss:post': 'poteau', 'boss:steady': 'état du boss', 'boss:seal': 'moignon neutralisé' },
  charges: { 'monster:attack': 'attaque du monstre', 'monster:multi': 'attaques multiples', 'monster:release': 'attaque lâchée', 'monster:cancel': 'charge annulée' },
  blows: { 'monster:resolve': 'dégâts appliqués' },
  notes: { 'note:add': 'note ajoutée', 'note:update': 'note modifiée', 'note:remove': 'note retirée' },
  teleporters: { 'scene:add_teleporter': 'passage posé', 'scene:remove_teleporter': 'passage retiré' },
  characters: { 'char:update_vitals': 'PV ou énergie', 'char:update_full': 'fiche du héros', 'sheet:set': 'fiche', 'sheet:assign': 'modèle de fiche', 'spell:save': 'sort', 'spell:delete': 'sort supprimé', 'srd:give': 'don au héros', 'form:allow': 'forme permise', 'form:forbid': 'forme retirée', 'hero:level': 'niveau gagné', 'rest:short': 'repos court', 'rest:long': 'repos long', 'shop:buy': 'achat', 'shop:sell': 'vente', 'coins:give': 'don de pièces' },
  fallen: { 'xp:share': 'PX partagés', 'xp:drop': 'PX refusés' },
  npcs: { 'npc:save': 'PNJ', 'npc:delete': 'PNJ supprimé', 'npc:duplicate': 'copie de PNJ', 'srd:recruit': 'créature ajoutée' }
};
const COMMANDS = new Map(Object.entries(TRACKED).flatMap(([list, events]) => Object.entries(events).map(([event, label]) => [event, { list, label }])));
// Les PV d'un groupe touchent des pions et des fiches de héros ; une créature posée entre aussi dans le recueil ;
// un pion retiré emporte les sorts qui le suivent.
const ALSO = { 'monster:multi': ['blows', 'tokens'], 'monster:plan': ['npcs'], 'monster:attack': ['blows', 'tokens'], 'monster:release': ['blows', 'tokens'], 'monster:resolve': ['characters', 'tokens'], 'monster:body': ['npcs'], 'monster:own': ['npcs'], 'monster:own:remove': ['npcs'], 'rooms:add': ['walls', 'lights', 'notes', 'props', 'puzzles', 'traps', 'tokens', 'npcs'], 'prop:take': ['characters', 'tokens'], 'puzzle:play': ['walls', 'tokens', 'traps'], 'puzzle:solve': ['walls', 'tokens', 'traps'], 'prop:use': ['walls', 'tokens', 'traps'], 'boss:place': ['tokens', 'npcs'], 'boss:strike': ['blows'], 'boss:burst': ['blows'], 'boss:hurt': ['tokens'], 'map:remove_token': ['spells', 'props'], 'group:remove': ['spells', 'props'], 'group:adjust_hp': ['characters'], 'form:take': ['characters'], 'form:leave': ['characters'], 'form:hp': ['characters'], 'srd:place': ['npcs'], 'encounter:place': ['npcs'], 'xp:share': ['characters'], 'rest:long': ['tokens'], 'shop:buy': ['tokens'], 'shop:sell': ['tokens'] };
const listOf = (room, sceneId, list) => list === 'characters' ? room.characters : list === 'npcs' ? room.sheets?.npcs : room.scenes.find(s => s.id === sceneId)?.[list];

/** Suites d'une commande qui ont pu changer depuis, sans empêcher de l'annuler. */
const onlyChecks = ({ fields }) => Boolean(fields?.every(([key]) => key === 'checks' || key === 'struck'));
function changesBetween(before, after) {
  const old = new Map(before.map((item, index) => [item.id, { item, index }]));
  const changes = [];
  for (const item of after) {
    const previous = old.get(item.id);
    old.delete(item.id);
    if (!previous) { changes.push({ id: item.id, added: true }); continue; }
    const fields = [...new Set([...Object.keys(previous.item), ...Object.keys(item)])].filter(key => !isDeepStrictEqual(previous.item[key], item[key]));
    if (fields.length) changes.push({ id: item.id, fields: fields.map(key => [key, previous.item[key], structuredClone(item[key])]) });
  }
  for (const [id, { item, index }] of old) changes.push({ id, removed: item, index });
  return changes;
}

class UndoService {
  constructor(roomManager) { this.roomManager = roomManager; this.stacks = new Map(); }
  key(roomId, identityId) { return `${roomId}|${identityId}`; }

  /** Avant la commande : copie des éléments qu'elle peut toucher, ou null si elle n'est pas suivie. */
  capture(event, data, room, identityId) {
    const command = COMMANDS.get(event);
    if (!command || !room || data.preview || room.access?.members[identityId]?.role !== 'mj') return null;
    const { label } = command, lists = [command.list === 'characters' && data.target?.npcId !== undefined ? 'npcs' : command.list, ...ALSO[event] || []];
    // Une blessure peut rompre une concentration, ou demander un jet.
    if (!lists.includes('spells') && room.map.spells?.some(spell => spell.concentration)) lists.push('spells');
    // Un sort posé peut agir à chaque déplacement : ce qu'il laisse au MJ s'annule avec lui.
    if (event === 'spell:cast' || room.map.spells?.some(strikes)) for (const list of ['spells', 'blows']) if (!lists.includes(list)) lists.push(list);
    // Des dégâts peuvent changer la phase d'un boss ; un pion retiré ou déplacé, annuler son attaque.
    if (!lists.includes('bosses') && room.map.bosses?.length) lists.push('bosses');
    // Un monstre retiré ou vaincu emporte sa charge.
    if (!lists.includes('charges') && room.map.charges?.length) lists.push('charges');
    return { label, sceneId: room.activeSceneId, epoch: room.epoch, before: lists.map(list => ({ list, items: structuredClone(listOf(room, room.activeSceneId, list) || []) })),
      order: event === 'map:remove_token' || event === 'group:remove' ? structuredClone(room.map.turnSystem?.turnOrder || []) : null };
  }

  /** Après la commande : retient ce qui a réellement changé. */
  commit(captured, result, room, identityId) {
    // Un héros qui prend un passage change la scène de toute la table : rien d'annulable simplement.
    if (!captured || result?.success !== true || room.activeSceneId !== captured.sceneId) return;
    const { before, order, ...action } = captured;
    action.parts = before.map(({ list, items }) => ({ list, changes: changesBetween(items, listOf(room, action.sceneId, list) || []) })).filter(({ changes }) => changes.length);
    if (!action.parts.length) return;
    if (order) action.initiative = order.map((entry, index) => ({ entry, index })).filter(({ entry }) => action.parts[0].changes.some(c => c.removed && c.id === entry.id));
    const key = this.key(room.id, identityId);
    const stack = this.stacks.get(key) || [];
    stack.push(action);
    if (stack.length > MAX_ACTIONS) stack.shift();
    this.stacks.set(key, stack);
  }

  /** Oublie toutes les actions d'une campagne. */
  forget(roomId) { for (const key of this.stacks.keys()) if (key.startsWith(`${roomId}|`)) this.stacks.delete(key); }

  undo(roomId, identityId) {
    const room = this.roomManager.getRoom(roomId);
    const stack = this.stacks.get(this.key(roomId, identityId)) || [];
    // Une restauration remplace toute la partie : les actions d'avant n'ont plus de sens.
    while (stack.length && stack.at(-1).epoch !== room.epoch) stack.pop();
    const action = stack.pop();
    if (!action) throw new Error('Rien à annuler.');
    const parts = action.parts.map(part => ({ ...part, items: listOf(room, action.sceneId, part.list) }));
    if (parts.some(({ items }) => !items)) throw new Error(`Annulation impossible (${action.label}) : la scène n’existe plus.`);
    const find = (items, id) => items.find(item => item.id === id);
    const settled = (list, items, change) => list === 'blows' && Boolean(change.fields) && !find(items, change.id);
    const conflict = parts.some(({ list, items, changes }) => changes.some(change => {
      // Une réponse à un jet de concentration n'empêche pas de rendre les PV.
      if (onlyChecks(change) || settled(list, items, change)) return false; // ni des PV déjà réglés
      const current = find(items, change.id);
      if (change.removed) return Boolean(current);
      if (change.added) return false; // déjà retiré : rien à faire
      return !current || change.fields.some(([key, , after]) => !isDeepStrictEqual(current[key], after));
    }));
    if (conflict) throw new Error(`Annulation abandonnée (${action.label}) : l’élément a changé depuis.`);

    const scene = room.scenes.find(s => s.id === action.sceneId);
    for (const { list, items, changes } of parts) for (const change of changes.toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
      if ((onlyChecks(change) || settled(list, items, change)) && !find(items, change.id)) continue;
      if (change.removed) items.splice(Math.min(change.index, items.length), 0, structuredClone(change.removed));
      else if (change.added) {
        const index = items.findIndex(item => item.id === change.id);
        if (index !== -1) items.splice(index, 1);
        if (list === 'tokens' && scene === room.map) this.roomManager._dropFromInitiative(room, change.id);
      } else for (const [key, before] of change.fields) {
        if (before === undefined) delete find(items, change.id)[key];
        else find(items, change.id)[key] = structuredClone(before);
      }
    }
    const turnOrder = scene?.turnSystem?.turnOrder;
    if (turnOrder && scene.currentTurn) for (const { entry, index } of action.initiative || []) turnOrder.splice(Math.min(index, turnOrder.length), 0, structuredClone(entry));
    if (scene === room.map) this.roomManager._syncTurn(room);
    else this.roomManager._touch(room);
    return { label: action.label, scene: !['characters', 'npcs'].includes(action.parts[0].list) && scene !== room.map ? scene.name : null, remaining: stack.length };
  }
}
module.exports = { UndoService };
