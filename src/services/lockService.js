'use strict';
// Crochetage. Le serveur garde seul le bon angle, l'usure du crochet et le compte des essais ;
// l'appareil du joueur n'apprend que jusqu'où la serrure a tourné.
const { LEVELS, RANGE, TRIES, TURN_MS, PRESS_WEAR, isLevel, secretAngle, turnLimit } = require('../rules/locks');
const { heroesOf, tokenOfHero } = require('../rules/party');
const { distance, distanceToSegment } = require('../rules/tactical');
const { visible } = require('../security/projections');
const { runExclusive } = require('../security/authorization');
const Rules = require('../../public/js/shared/sheet-rules');
const { templateFor } = require('../state/sheets');

const DOOR_REACH = 120; // comme pour ouvrir une porte
const heroKey = hero => String(hero.id ?? hero.slot);

class LockService {
  constructor({ roomManager }) { this.roomManager = roomManager; this.sessions = new Map(); this.services = null; }

  /** `target` : { doorId } ou { propId }, sur la scène en cours. */
  find(room, target) {
    const door = target?.doorId !== undefined && (room.map.walls || []).find(wall => wall.id === target.doorId && wall.wallType === 'door');
    const prop = !door && target?.propId !== undefined && (room.map.props || []).find(item => item.id === target.propId);
    if (!door && !prop) throw new Error('Serrure introuvable.');
    const level = door ? door.lockLevel : prop.lock?.level;
    return { door, prop, level: isLevel(level) ? level : null, locked: door ? Boolean(door.isLocked) : Boolean(prop.lock?.locked), key: `${room.activeSceneId}|${door ? 'door' : 'prop'}|${(door || prop).id}` };
  }
  /** Ce que le serveur sait d'une serrure. Hors de l'état envoyé, hors des archives. */
  record(room, { key, level }) {
    const picks = (room.picks ||= {});
    if (picks[key]?.level !== level) picks[key] = { level, angle: secretAngle(), heroes: picks[key]?.heroes || {} };
    return picks[key];
  }
  /** Essais de ce héros. En combat, chacun de ses tours lui en rend trois. */
  tries(room, record, hero) {
    const turn = room.map.currentTurn, stamp = turn && turn.slot === hero.slot ? turn.timestamp : null;
    let entry = record.heroes[heroKey(hero)];
    if (!entry || (stamp && entry.turn !== stamp)) entry = record.heroes[heroKey(hero)] = { left: TRIES, wear: 0, turn: stamp };
    return entry;
  }
  /** Vérifie tout ce qui permet de crocheter maintenant. */
  check(room, identityId, target) {
    const lock = this.find(room, target);
    const reach = lock.door ? token => distanceToSegment(token, { x: lock.door.x1, y: lock.door.y1 }, { x: lock.door.x2, y: lock.door.y2 }) : token => distance(token, lock.prop);
    if (lock.prop && (lock.prop.hidden || !visible(room, { role: 'player', identityId }, lock.prop))) throw new Error('Serrure introuvable.');
    const near = heroesOf(room, identityId).map(hero => ({ hero, token: tokenOfHero(room.map, hero) })).filter(item => item.token).sort((a, b) => reach(a.token) - reach(b.token));
    if (!near.length || reach(near[0].token) > (lock.door ? DOOR_REACH : Number(lock.prop.interactionRadius) || DOOR_REACH)) throw new Error('Approchez-vous de la serrure.');
    if (!lock.locked) throw new Error('Cette serrure est déjà ouverte.');
    if (!lock.level) throw new Error('Cette serrure ne se crochète pas.');
    const turn = room.map.currentTurn, inReach = near.filter(item => reach(item.token) <= (lock.door ? DOOR_REACH : Number(lock.prop.interactionRadius) || DOOR_REACH));
    const { hero } = turn ? inReach.find(item => item.hero.slot === turn.slot) || {} : inReach[0];
    if (!hero) throw new Error('En combat, on crochète pendant son tour.');
    const record = this.record(room, lock), entry = this.tries(room, record, hero);
    if (entry.left <= 0) throw new Error(turn ? 'Vos trois crochets sont cassés. Réessayez à votre prochain tour.' : 'Vos trois crochets sont cassés. Demandez au MJ de vous en redonner.');
    return { lock, record, entry, hero };
  }
  save(room) { this.roomManager.triggerAutoSave(room.id); }

  begin(socket, room, target) {
    this.leave(socket);
    const { lock, entry, hero } = this.check(room, socket.data.identityId, target);
    this.prune(room);
    this.sessions.set(socket.id, { socket, roomId: room.id, target: lock.door ? { doorId: lock.door.id } : { propId: lock.prop.id }, turning: null });
    this.save(room);
    const { name, strain } = LEVELS[lock.level];
    return { name: lock.door ? 'Porte verrouillée' : lock.prop.name, level: name, hero: hero.name, left: entry.left, wear: entry.wear, strain, turnMs: TURN_MS, range: RANGE };
  }
  session(socket, room) {
    const session = this.sessions.get(socket.id);
    if (!session || session.roomId !== room.id) throw new Error('Reprenez le crochetage depuis la serrure.');
    return session;
  }
  /** Le joueur force la serrure avec le crochet à cet angle. La suite se joue à l'horloge du serveur. */
  turn(socket, room, angle) {
    const session = this.session(socket, room);
    if (!Number.isFinite(angle) || Math.abs(angle) > RANGE) throw new Error('Angle invalide.');
    this.settle(session);
    const { lock, record, entry } = this.check(room, socket.data.identityId, session.target);
    const limit = turnLimit(lock.level, record.angle, angle), reach = TURN_MS * limit;
    if (limit < 1) entry.wear = Math.min(1, entry.wear + PRESS_WEAR);
    const turning = session.turning = { at: Date.now(), limit, reach, strain: LEVELS[lock.level].strain, entry };
    const after = limit === 1 ? reach : reach + (1 - entry.wear) * turning.strain;
    turning.timer = setTimeout(() => runExclusive(this.services, () => this.finish(session, turning)), after);
    turning.timer.unref();
    return { limit, wear: entry.wear };
  }
  /** Compte ce que le crochet a souffert depuis la pression. */
  settle(session) {
    const { turning } = session;
    if (!turning) return;
    clearTimeout(turning.timer);
    session.turning = null;
    if (turning.limit < 1) turning.entry.wear = Math.min(1, turning.entry.wear + Math.max(0, Date.now() - turning.at - turning.reach) / turning.strain);
  }
  release(socket, room) {
    const session = this.session(socket, room), { turning } = session;
    this.settle(session);
    if (!turning) return {};
    if (turning.entry.wear >= 1) this.snap(session, room, turning.entry);
    this.save(room);
    return { wear: turning.entry.wear, left: turning.entry.left };
  }
  finish(session, turning) {
    const room = this.roomManager.rooms.get(session.roomId);
    if (session.turning !== turning || !room || this.sessions.get(session.socket.id) !== session) return;
    this.settle(session);
    try {
      if (turning.limit < 1) return this.snap(session, room, turning.entry);
      // Le tour a pu passer, ou le MJ déplacer le pion, pendant que la serrure tournait.
      const { lock, hero } = this.check(room, session.socket.data.identityId, session.target);
      this.open(room, lock, hero);
      session.socket.emit('lock:opened', {});
      this.leave(session.socket);
    } catch (error) { session.socket.emit('lock:stopped', { error: error.message }); }
  }
  snap(session, room, entry) {
    entry.wear = 0;
    entry.left = Math.max(0, entry.left - 1);
    this.save(room);
    session.socket.emit('lock:broken', { left: entry.left, wait: entry.left ? null : room.map.currentTurn ? 'turn' : 'gm' });
  }
  /** Ouvre la porte ou le coffre, et la porte que ce coffre actionne. */
  open(room, { door, prop, key }, hero) {
    const free = item => Object.assign(item, { isLocked: false, isOpen: true, blocksLight: false, blocksMovement: false });
    if (door) free(door);
    else {
      Object.assign(prop.lock, { locked: false });
      // Un mécanisme n'est que déverrouillé : l'actionner suit ensuite le choix du MJ.
      if (prop.device) prop.stateLabel = 'Déverrouillé';
      else {
        prop.stateLabel = 'Ouvert';
        if (prop.lock.reveal && prop.revealedDoc) prop.isDocRevealed = true;
        const linked = prop.linkedDoorId && (room.map.walls || []).find(wall => wall.id === prop.linkedDoorId);
        if (linked) free(linked);
      }
    }
    delete room.picks?.[key];
    this.save(room);
    this.onOpen(room, `${hero.name} a crocheté ${door ? 'une porte' : `« ${prop.name} »`}.`);
  }
  /** Jet de dé à la place du mini-jeu : il coûte un essai, et s'ajoute à la Dextérité si la fiche en a une. */
  rollFormula(room, hero) {
    const dexterity = Rules.amount(templateFor(room, hero), hero, 'dexterite'), bonus = Number.isFinite(dexterity) ? Math.floor((dexterity - 10) / 2) : 0;
    return `1d20${bonus ? `${bonus > 0 ? '+' : ''}${bonus}` : ''}`;
  }
  roll(socket, room, rollDice) {
    const session = this.session(socket, room);
    this.settle(session);
    const { lock, entry, hero } = this.check(room, socket.data.identityId, session.target), result = rollDice(this.rollFormula(room, hero), hero);
    const opened = result.total >= LEVELS[lock.level].dc;
    if (opened) { this.open(room, lock, hero); this.leave(socket); }
    else { entry.left--; entry.wear = 0; this.save(room); }
    return { opened, left: entry.left, wait: opened || entry.left ? null : room.map.currentTurn ? 'turn' : 'gm' };
  }
  leave(socket) {
    const session = this.sessions.get(socket.id);
    if (session) { this.settle(session); this.sessions.delete(socket.id); }
  }

  // --- MJ -------------------------------------------------------------------------------------
  /** Essais entamés sur cette serrure, sans l'angle. */
  status(room, target) {
    const lock = this.find(room, target), record = room.picks?.[lock.key];
    return { level: lock.level, locked: lock.locked, heroes: room.characters.filter(hero => record?.heroes[heroKey(hero)]).map(hero => ({ name: hero.name, left: record.heroes[heroKey(hero)].left })) };
  }
  restore(room, target) {
    const record = room.picks?.[this.find(room, target).key];
    if (record) record.heroes = {};
    this.save(room);
  }
  setDoor(room, target, { level, locked }) {
    const { door, key } = this.find(room, target);
    if (!door) throw new Error('Porte introuvable.');
    if (level !== undefined && level !== null && !isLevel(level)) throw new Error('Difficulté inconnue.');
    if (level !== undefined) { if (level) door.lockLevel = level; else delete door.lockLevel; }
    if (typeof locked === 'boolean' && locked !== Boolean(door.isLocked)) {
      door.isLocked = locked;
      // Une porte qu'on verrouille se referme ; une nouvelle serrure repart de zéro.
      if (locked) { Object.assign(door, { isOpen: false, blocksLight: true, blocksMovement: true }); delete room.picks?.[key]; }
    }
    this.save(room);
    return door;
  }
  /** Oublie les serrures d'éléments retirés. */
  prune(room) {
    const known = new Set((room.scenes || []).flatMap(scene => [...(scene.walls || []).map(wall => `${scene.id}|door|${wall.id}`), ...(scene.props || []).map(prop => `${scene.id}|prop|${prop.id}`)]));
    for (const key of Object.keys(room.picks || {})) if (!known.has(key)) delete room.picks[key];
  }
}
module.exports = { LockService };
