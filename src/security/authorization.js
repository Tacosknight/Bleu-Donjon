'use strict';
const Concentration = require('../rules/concentration');
const BossRules = require('../rules/bosses');
const Strikes = require('../rules/strikes');
const SpellEffects = require('../rules/spellEffects');
const { captureBefore } = require('./commandJournal');
const { heroesOf } = require('../rules/party');
const { settingsOf } = require('../rules/settings');
const Spoils = require('../rules/spoils');
const Fallen = require('../rules/fallen');
const Requests = require('../rules/requests');
const MEMBER_EVENTS = new Set([
  'char:create', 'char:rename', 'char:roll_stats', 'char:get_all', 'chat:message', 'chat:history',
  'inv:add_item', 'inv:remove_item', 'inv:update_qty', 'map:get_state', 'map:move_token', 'map:explore_fog', 'map:drag_token', 'campaign:sync',
  'turn:finish', 'map:measure', 'map:clear_measure', 'map:toggle_door', 'map:toggle_torch',
  'token:get_conditions_catalogue', 'scene:list', 'scene:trigger_teleporter', 'investigation:get',
  'investigation:add_clue', 'investigation:add_deduction', 'investigation:add_link',
  'draw:stroke', 'draw:erase', 'draw:clear', 'dice:roll', 'dice:saved_list', 'dice:save', 'dice:delete', 'map:ping', 'prop:trigger_door', 'prop:use', 'prop:take', 'puzzle:play', 'prop:export_investigation', 'history:list', 'safety:raise',
  'journal:read', 'journal:save', 'sheet:set', 'sheet:share', 'sheet:submit', 'request:cancel', 'spell:save', 'spell:delete', 'spell:cast', 'spell:end', 'spell:hold', 'srd:give', 'form:take', 'form:leave', 'shop:buy', 'shop:sell', 'coins:give',
  'boss:destroy', 'boss:aim', 'boss:close', 'lock:begin', 'lock:turn', 'lock:release', 'lock:leave', 'lock:roll'
]);
// Un observateur lit et écrit dans le chat ; un écran de table ne fait que recevoir.
const SCREEN_EVENTS = new Set(['campaign:sync', 'map:get_state', 'token:get_conditions_catalogue']);
const OBSERVER_EVENTS = new Set([...SCREEN_EVENTS, 'char:get_all', 'chat:message', 'chat:history', 'scene:list', 'investigation:get', 'history:list', 'dice:saved_list', 'safety:raise', 'journal:read']);
const BOOTSTRAP = new Set(['room:create', 'room:create_example', 'room:join']);
// One command queue per server instance: gameplay and its journal finish before
// the next command can observe or mutate the campaigns.
const commandQueues = new WeakMap();
const commands = new WeakMap(); // connexion → ses commandes, pour rejouer celle que le MJ accepte
/** À n'appeler que depuis une commande : elle est déjà dans la file. */
const replay = (socket, event, data) => commands.get(socket.data).get(event)([data], true);
function authorize(event, socket, data, services) {
  const { sessions, roomService, roomManager } = services;
  if (services.closing) throw new Error('Arrêt du serveur en cours.');
  const identityId = sessions.fromRequest(socket.request);
  if (!identityId || identityId !== socket.data.identityId) throw new Error('Session expirée. Reconnectez-vous.');
  if (event.startsWith('room:create') && services.internet.isRelayed(socket.request) && !roomService.isMaster(identityId)) throw new Error('Par Internet, on rejoint une table : seul un MJ de ce serveur peut en créer.');
  if (BOOTSTRAP.has(event)) return;
  const roomId = socket.data.roomId;
  if (!roomId || (data?.roomId && data.roomId !== roomId)) throw new Error('Accès à cette campagne refusé.');
  const role = roomService.roleOf(socket);
  if (!role) throw new Error('Appartenance révoquée.');
  socket.data.user.role = role;
  const room = roomManager.rooms.get(roomId);
  if (room?._restoring) throw new Error('Restauration en cours.');
  if (data?.epoch && data.epoch !== room.epoch) throw new Error('État périmé. Rechargez la campagne.');
  // La scène a pu changer pendant que la commande voyageait : elle visait l'ancienne.
  if (data?.onScene && room && data.onScene !== room.activeSceneId) throw new Error('La scène vient de changer : action annulée.');
  if (role === 'mj') return;
  if (role === 'screen' && !SCREEN_EVENTS.has(event)) throw new Error('Cet écran ne fait qu’afficher la table.');
  if (role === 'observer' && !OBSERVER_EVENTS.has(event)) throw new Error('Un observateur ne peut pas agir sur la table.');
  if (!MEMBER_EVENTS.has(event)) throw new Error('Action réservée au MJ.');
  const heroes = heroesOf(room, identityId);
  if ((event.startsWith('inv:') || event === 'srd:give') && !heroes.some(c => c.slot === Number(data.slot))) throw new Error(event === 'srd:give' ? 'Ce héros n’est pas le vôtre.' : 'Cet inventaire ne vous appartient pas.');
  if (event === 'char:create' && heroes.length && !heroes.some(c => !c.created) && !settingsOf(room).severalHeroes) throw new Error('Vous possédez déjà un personnage. Le MJ peut en autoriser plusieurs dans les réglages.');
  if (event === 'investigation:add_clue' && (data?.isSealed || data?.clue?.isSealed)) throw new Error('Action réservée au MJ.');
  const publicClue = id => room.investigation?.clues?.some(c => c.id === id && !c.hidden && !c.isSealed);
  if (event === 'investigation:add_deduction' && !publicClue(data.clueId)) throw new Error('Indice inaccessible.');
  if (event === 'investigation:add_link' && (!publicClue(data.link?.fromId) || !publicClue(data.link?.toId))) throw new Error('Indice inaccessible.');
  if (event === 'prop:export_investigation' || event === 'prop:trigger_door') {
    const { projectMap } = require('./projections');
    const visible = projectMap(room, { role: 'player', identityId });
    if (!visible.props.some(p => p.id === data.propId)) throw new Error('Objet inaccessible.');
  }
}
function installGuard(socket, services, project = value => value, afterCommand = async () => {}) {
  const originalOn = socket.on.bind(socket);
  socket.on = function on(event, handler) {
    if (!event.includes(':')) return originalOn(event, handler);
    /** `granted` : le MJ vient d'accepter cette commande, déjà dans la file. Mêmes contrôles, sans redemander. */
    const perform = async (args, granted = false) => {
      const callback = typeof args.at(-1) === 'function' ? args.pop() : null;
      const data = args[0] && typeof args[0] === 'object' ? args[0] : {};
      let result;
      let replied = false;
      const reply = value => {
        if (replied) return;
        replied = true; result = value;
        if (callback) callback(project(value, socket));
      };
      try {
        if (JSON.stringify(data).length > 256000) throw new Error('Message trop volumineux.');
        const now = Date.now();
        if (!socket.data.rate || now - socket.data.rate.start >= 1000) socket.data.rate = { start: now, count: 0 };
        if (!granted && ++socket.data.rate.count > 100) throw new Error('Trop de commandes.');
        authorize(event, socket, data, services);
        delete data.role; delete data.isMJ;
        if (socket.data.roomId && !BOOTSTRAP.has(event)) data.roomId = socket.data.roomId;
        if (event.startsWith('chat:') || event.startsWith('dice:')) data.sender = socket.data.user?.username;
        if (event.startsWith('investigation:')) {
          data.author = socket.data.user?.username; data.authorRole = socket.data.user?.role;
          for (const key of ['clue', 'deduction']) if (data[key] && typeof data[key] === 'object') {
            data[key].author = data.author; data[key].authorRole = data.authorRole;
          }
        }
        const room = services.roomManager.rooms.get(socket.data.roomId);
        const gate = granted || !room ? null : await Requests.gate(room, event, data, { role: socket.data.user?.role, identityId: socket.data.identityId, roomManager: services.roomManager,
          canUse: url => services.assetService.visible(room, { role: socket.data.user?.role, identityId: socket.data.identityId }, url) });
        if (gate?.request) {
          const { id } = Requests.file(room, gate.request, { identityId: socket.data.identityId, name: socket.data.user?.username });
          services.roomManager._touch(room);
          reply({ success: false, pending: true, requestId: id, error: 'Demande envoyée au MJ.' });
          await afterCommand({ event: 'request:filed', data: {}, result: { success: true }, before: null });
          return result;
        }
        // Une réponse du MJ rejoue une commande qui fait déjà tout ce suivi : rien à compter deux fois.
        const watched = event === 'request:answer' ? null : room;
        const before = captureBefore(event, data, room);
        const undoable = services.undo?.capture(event, data, room, socket.data.identityId);
        const fighting = watched && BossRules.before(watched);
        const charging = watched && Strikes.before(watched);
        const concentrating = watched && Concentration.before(watched);
        const burning = watched && SpellEffects.before(watched);
        const standing = watched && Spoils.before(watched);
        if (args.length === 0) await handler(reply);
        else await handler(data, reply);
        // Limite de phase, tour du boss, annonce devenue impossible : au même endroit, pour tous les dégâts.
        if (gate?.done && result?.success === true) { gate.done(); services.roomManager._touch(room); }
        const notes = watched ? BossRules.after(room, fighting, event) : null;
        if (notes) {
          for (const note of notes) services.live?.bossEvent(room.id, note);
          services.roomManager._touch(room);
        }
        // Attaques des monstres : une charge part au tour du monstre, ou s'arrête avec lui.
        const strikes = watched ? Strikes.after(room, charging, event) : null;
        if (strikes) {
          for (const note of strikes) services.live?.monsterEvent(room.id, note);
          services.roomManager._touch(room);
        }
        // Une blessure peut rompre un sort : fait ici, une seule fois, pour toutes les façons de perdre des PV.
        const { ended, changed } = watched ? Concentration.after(room, concentrating, event) : { ended: [] };
        if (changed) {
          for (const spell of ended) services.live?.spellEnded(room.id, spell);
          services.roomManager._touch(room);
        }
        // Un sort posé agit sur qui y entre, le traverse ou y finit son tour. Un sort rompu à l'instant n'agit plus.
        for (const note of watched ? SpellEffects.after(room, burning, event, result) : []) {
          services.live?.monsterEvent(room.id, note);
          services.roomManager._touch(room);
        }
        // Un monstre tombe : ses PX sont comptés et son butin est proposé au MJ, quelle que soit la cause.
        if (watched && [Fallen.after(room, standing, event), await Spoils.after(room, standing, event)].some(Boolean)) services.roomManager._touch(room);
        const dropped = Requests.prune(room);
        if (dropped.length) {
          for (const { item, why } of dropped) services.live?.requestAnswered(room.id, item, false, why);
          services.roomManager._touch(room);
        }
        if (undoable) services.undo.commit(undoable, result, room, socket.data.identityId);
        try { await afterCommand({ event, data, result, before }); }
        catch (error) {
          services.roomManager.lastPersistenceError = error;
          services.roomManager.onPersistenceError(error);
        }
      } catch (error) { reply({ success: false, error: error.message }); }
      return result;
    };
    if (!commands.has(socket.data)) commands.set(socket.data, new Map());
    commands.get(socket.data).set(event, perform);
    return originalOn(event, (...args) => {
      const execute = () => perform(args);
      const previous = commandQueues.get(services) || Promise.resolve();
      const pending = previous.then(execute, execute);
      commandQueues.set(services, pending.catch(() => {}));
      return pending;
    });
  };
}
/** Pour les requêtes HTTP : même file que les commandes de jeu, jamais au milieu de l'une d'elles. */
function runExclusive(services, action) {
  const previous = commandQueues.get(services) || Promise.resolve();
  const pending = previous.then(action, action);
  commandQueues.set(services, pending.catch(() => {}));
  return pending;
}
module.exports = { replay, authorize, installGuard, runExclusive, MEMBER_EVENTS, drainCommands: services => commandQueues.get(services) || Promise.resolve() };
