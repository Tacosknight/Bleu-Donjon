'use strict';

// Initiative et tours de combat. Ces méthodes sont ajoutées au prototype de
// RoomManager. Un combattant est identifié par `id` : `player:<slot>` pour un
// héros, l'identifiant du pion pour une créature.
const { tickLasting, clearLasting } = require('../rules/lastingSpells');
const playerId = slot => `player:${slot}`;
const entryId = entry => entry.id || playerId(entry.slot);
const { randomInt } = require('node:crypto');
const { tokenOfHero: playerToken } = require('../rules/party');
const { hasVitals } = require('../rules/forms');
const Rules = require('../../public/js/shared/sheet-rules');
const { templateFor } = require('./sheets');
const d20 = () => randomInt(1, 21);
const defeated = token => Number(token?.maxHp) > 0 && Number(token.hp) <= 0 && !hasVitals(token.form);

function initiativeModifier(char, room) {
  const sheet = char && Rules.amount(templateFor(room, char), char, 'initiative');
  if (Number.isFinite(sheet)) return Math.max(-99, Math.min(99, sheet));
  const dexterity = Number(char?.attributes?.dexterite);
  return Number.isFinite(dexterity) ? Math.floor((dexterity - 10) / 2) : 0;
}

/** Habitant d'une salle dont le combat n'a pas commencé : il attend chez lui, hors de l'initiative. */
const waits = token => Boolean(token.squad) && !token.awake;
/** Tous les combattants possibles de la scène active : héros forgés, puis créatures. `all` : même celles qui attendent dans leur salle. */
function combatants(room, all = false) {
  const list = (room.characters || []).filter(c => c && c.created).map(char => {
    const token = playerToken(room.map, char);
    return { id: playerId(char.slot), type: 'player', slot: char.slot, tokenId: token?.id || null, name: char.name,
      icon: char.classIcon || char.raceIcon || '', color: char.color || '#ef4444', ...(token?.form && { name: token.name, icon: token.icon, color: token.color }), modifier: initiativeModifier(char, room), token };
  });
  for (const token of room.map.tokens || []) {
    if (token.type !== 'monster' || (!all && waits(token))) continue;
    list.push({ id: token.id, type: 'monster', slot: null, tokenId: token.id, name: token.name || 'Monstre',
      icon: token.icon || '', color: token.color || '#dc2626', modifier: Number(token.initiativeMod) || 0, token });
  }
  return list;
}
/** Une salle entre en combat dès qu'un héros voit l'un de ses habitants. */
function rouse(room) {
  const { visible } = require('../security/projections'), tokens = (room.map.tokens || []).filter(waits);
  const seen = new Set(tokens.filter(token => !(Array.isArray(token.visibleTo) && !token.visibleTo.length) && visible(room, { role: 'observer' }, token)).map(({ squad }) => squad));
  for (const token of tokens) if (seen.has(token.squad)) token.awake = true;
}
const toEntry = ({ token, ...entry }, roll) => ({ ...entry, roll, startX: token?.x ?? 0, startY: token?.y ?? 0 });
function rolled(combatant) { return toEntry(combatant, d20() + combatant.modifier); }

// L'ordre manuel est préservé : seul l'élément inséré cherche sa place.
function insertByRoll(order, entry) {
  const index = order.findIndex(other => other.roll < entry.roll);
  order.splice(index === -1 ? order.length : index, 0, entry);
}

function turnSystemOf(map) {
  if (!map.turnSystem || !Array.isArray(map.turnSystem.turnOrder)) map.turnSystem = { round: 1, turnOrder: [], currentIndex: 0, active: false };
  return map.turnSystem;
}

const methods = {
  _setCurrentTurn(room, entry) {
    const system = turnSystemOf(room.map);
    system.currentIndex = Math.max(0, system.turnOrder.findIndex(e => entryId(e) === entryId(entry)));
    system.active = true;
    const token = entry.type === 'monster'
      ? (room.map.tokens || []).find(t => t.id === entry.tokenId)
      : playerToken(room.map, entry);
    room.map.currentTurn = {
      id: entryId(entry), type: entry.type || 'player', tokenId: token?.id || null, slot: entry.slot ?? null,
      name: entry.name, icon: entry.icon, color: entry.color, roll: entry.roll, round: system.round,
      orderIndex: system.currentIndex, totalPlayers: system.turnOrder.length,
      startX: token ? token.x : 0, startY: token ? token.y : 0, timestamp: new Date().toISOString()
    };
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(room.id);
    return room.map.currentTurn;
  },

  _turnResult(room, isNewRound = false, effects = { expiredConditions: [], updatedTokens: [], endedSpells: [] }) {
    const system = turnSystemOf(room.map);
    return { round: system.round, turnOrder: system.turnOrder, currentTurn: room.map.currentTurn, isNewRound, ...effects };
  },

  /** Durées d'états : les héros à la fin de leur tour, les créatures en fin de manche. */
  _tickConditions(roomId, tokens, effects) {
    for (const token of tokens) {
      const result = this.decrementTokenConditions(roomId, token.id);
      if (result.expired.length) effects.expiredConditions.push(...result.expired);
      if (result.token) effects.updatedTokens.push(result.token);
    }
  },
  _endActiveTurn(roomId, room, effects) {
    const turn = room.map.currentTurn;
    if (!turn || turn.type === 'monster') return;
    const token = playerToken(room.map, turn);
    if (token) this._tickConditions(roomId, [token], effects);
  },
  _endRound(roomId, room, effects) {
    this._tickConditions(roomId, (room.map.tokens || []).filter(t => t.type === 'monster' && t.conditions?.length), effects);
    effects.endedSpells.push(...tickLasting(room.map));
  },

  /** Lance (ou relance) l'initiative : d20 + modificateur pour chaque combattant. */
  startNewRound(roomId, decrementPreviousPlayer = true) {
    const room = this.getRoom(roomId);
    const system = turnSystemOf(room.map);
    const effects = { expiredConditions: [], updatedTokens: [], endedSpells: [] };
    rouse(room);
    const present = combatants(room).filter(c => c.type === 'player' || !defeated(c.token));
    if (!present.length) { this.endCombat(roomId); return null; }
    if (room.map.currentTurn) {
      if (decrementPreviousPlayer) this._endActiveTurn(roomId, room, effects);
      this._endRound(roomId, room, effects);
    }
    const order = [];
    for (const combatant of present) insertByRoll(order, rolled(combatant));
    room.map.turnSystem = { round: room.map.currentTurn ? (Number(system.round) || 0) + 1 : 1, turnOrder: order, currentIndex: 0, active: true, excluded: [] };
    this._setCurrentTurn(room, order[0]);
    return this._turnResult(room, true, effects);
  },

  /** Les habitants d'une salle entrent en combat : l'initiative est lancée, ou ils rejoignent celle en cours sans prendre le tour. */
  engageSquad(roomId, squad) {
    const room = this.getRoom(roomId), group = typeof squad === 'string' && squad ? (room.map.tokens || []).filter(token => token.squad === squad) : [];
    if (!group.length) throw new Error('Cette salle n’a plus d’habitants.');
    for (const token of group) token.awake = true;
    if (!room.map.currentTurn) return this.startNewRound(roomId);
    const system = turnSystemOf(room.map), known = new Set(system.turnOrder.map(entryId));
    const fresh = combatants(room).filter(({ id, token }) => group.includes(token) && !known.has(id) && !defeated(token));
    if (!fresh.length) throw new Error('Ces habitants sont déjà en combat.');
    for (const combatant of fresh) insertByRoll(system.turnOrder, rolled(combatant));
    system.excluded = (system.excluded || []).filter(id => !fresh.some(combatant => combatant.id === id));
    this._syncTurn(room);
    return this._turnResult(room);
  },

  /** Donne la main à un combattant précis (slot de héros ou identifiant). */
  setTurn(roomId, target) {
    const room = this.getRoom(roomId);
    const id = typeof target === 'string' && !/^\d+$/.test(target) ? target : playerId(Number(target));
    const system = turnSystemOf(room.map);
    let entry = system.turnOrder.find(e => entryId(e) === id);
    if (!entry) {
      const combatant = combatants(room, true).find(c => c.id === id);
      if (!combatant) throw new Error('Combattant introuvable.');
      if (combatant.token && waits(combatant.token)) combatant.token.awake = true;
      entry = rolled(combatant);
      insertByRoll(system.turnOrder, entry);
      system.excluded = (system.excluded || []).filter(e => e !== id);
    }
    this._setCurrentTurn(room, entry);
    return this._turnResult(room);
  },

  /** Passe au combattant suivant ; l'ordre est conservé d'une manche à l'autre. */
  nextTurn(roomId) {
    const room = this.getRoom(roomId);
    const system = turnSystemOf(room.map);
    const effects = { expiredConditions: [], updatedTokens: [], endedSpells: [] };
    const merge = result => {
      if (!result) return null;
      return { ...result, expiredConditions: [...effects.expiredConditions, ...result.expiredConditions], updatedTokens: [...effects.updatedTokens, ...result.updatedTokens], endedSpells: [...effects.endedSpells, ...result.endedSpells] };
    };
    this._endActiveTurn(roomId, room, effects);
    rouse(room);
    const present = new Map(combatants(room).map(c => [c.id, c]));
    if (!present.size) { this.endCombat(roomId); return null; }
    const playable = entry => present.has(entryId(entry)) && (entry.slot != null || !defeated(present.get(entryId(entry)).token));
    const old = system.turnOrder;
    if (!old.some(playable)) return merge(this.startNewRound(roomId, false));

    const following = old.slice(system.currentIndex + 1).find(playable);
    system.turnOrder = old.filter(entry => present.has(entryId(entry)))
      .map(entry => toEntry(present.get(entryId(entry)), entry.roll));
    if (following) {
      this._setCurrentTurn(room, system.turnOrder.find(e => e.id === entryId(following)));
      return this._turnResult(room, false, effects);
    }
    this._endRound(roomId, room, effects);
    // Les renforts arrivés pendant la manche entrent dans l'ordre à la suivante.
    const known = new Set([...system.turnOrder.map(e => e.id), ...(system.excluded || [])]);
    for (const combatant of present.values()) if (!known.has(combatant.id) && !defeated(combatant.type === 'monster' && combatant.token)) insertByRoll(system.turnOrder, rolled(combatant));
    system.round = (Number(system.round) || 0) + 1;
    this._setCurrentTurn(room, system.turnOrder.find(playable));
    return this._turnResult(room, true, effects);
  },

  /** Revient au combattant précédent. Les durées d'états écoulées ne sont pas restituées. */
  previousTurn(roomId) {
    const room = this.getRoom(roomId);
    const system = turnSystemOf(room.map);
    if (!room.map.currentTurn || !system.turnOrder.length) throw new Error('Aucun combat en cours.');
    if (system.currentIndex > 0) this._setCurrentTurn(room, system.turnOrder[system.currentIndex - 1]);
    else {
      if (system.round <= 1) throw new Error('Début du combat : aucun tour précédent.');
      system.round--;
      this._setCurrentTurn(room, system.turnOrder.at(-1));
    }
    return this._turnResult(room);
  },

  /** Termine le combat : les héros redeviennent libres d'explorer. */
  endCombat(roomId) {
    const room = this.getRoom(roomId);
    room.map.currentTurn = null;
    for (const token of room.map.tokens || []) delete token.awake;
    room.map.turnSystem = { round: 1, turnOrder: [], currentIndex: 0, active: false };
    const endedSpells = clearLasting(room.map);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(room.id);
    return this._turnResult(room, false, { expiredConditions: [], updatedTokens: [], endedSpells });
  },

  /** Ajuste l'ordre : `{ roll }` fixe un score, `{ move: ±1 }` décale, `{ remove: true }` retire. */
  editInitiative(roomId, id, { roll, move, remove } = {}) {
    const room = this.getRoom(roomId);
    const system = turnSystemOf(room.map);
    const index = system.turnOrder.findIndex(e => entryId(e) === id);
    if (index === -1) throw new Error('Combattant absent de l’initiative.');
    if (remove) {
      system.excluded = [...(system.excluded || []), id];
      this._dropFromInitiative(room, id);
      return this._turnResult(room);
    }
    const [entry] = system.turnOrder.splice(index, 1);
    if (move === 1 || move === -1) {
      system.turnOrder.splice(Math.max(0, Math.min(system.turnOrder.length, index + move)), 0, entry);
    } else {
      if (!Number.isInteger(roll) || Math.abs(roll) > 999) { system.turnOrder.splice(index, 0, entry); throw new Error('Score d’initiative invalide.'); }
      entry.roll = roll;
      insertByRoll(system.turnOrder, entry);
    }
    this._syncTurn(room);
    return this._turnResult(room);
  },

  /** L'ordre du tour montre les combattants tels qu'ils sont sur la carte, métamorphose comprise. */
  _labelTurns(room) {
    const { turnSystem, currentTurn, tokens } = room.map;
    for (const entry of [...turnSystem?.turnOrder || [], currentTurn].filter(Boolean)) {
      const token = entry.type === 'monster' ? (tokens || []).find(t => t.id === entry.tokenId) : playerToken(room.map, entry);
      if (token) Object.assign(entry, { name: token.name, icon: token.icon || '', color: token.color || entry.color });
    }
  },
  // Recale l'index et l'affichage du tour actif sans le relancer (le budget de
  // déplacement dépend de `timestamp`).
  _syncTurn(room) {
    const system = turnSystemOf(room.map);
    const turn = room.map.currentTurn;
    const index = turn ? system.turnOrder.findIndex(e => entryId(e) === entryId(turn)) : -1;
    if (index !== -1) {
      const { roll, name, icon, color } = system.turnOrder[index];
      system.currentIndex = index;
      Object.assign(turn, { roll, name, icon, color, orderIndex: index, totalPlayers: system.turnOrder.length });
    }
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(room.id);
  },
  _dropFromInitiative(room, id) {
    const system = turnSystemOf(room.map);
    const index = system.turnOrder.findIndex(e => entryId(e) === id);
    if (index === -1) return;
    const wasActive = room.map.currentTurn && entryId(room.map.currentTurn) === id;
    system.turnOrder.splice(index, 1);
    if (!wasActive) return this._syncTurn(room);
    if (!system.turnOrder.length) { this.endCombat(room.id); return; }
    if (index >= system.turnOrder.length) system.round++;
    this._setCurrentTurn(room, system.turnOrder[index] || system.turnOrder[0]);
  }
};

module.exports = { turnMethods: methods, combatants, initiativeModifier };
