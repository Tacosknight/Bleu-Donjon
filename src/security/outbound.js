'use strict';
const { projectMap, visible, spellSeen } = require('./projections');
const { tokenOf } = require('../rules/bosses');
const { noteFor } = require('../rules/strikes');
const SpellEffects = require('../rules/spellEffects');
const { centerOf } = require('../../public/js/shared/bosses');
const { castFor } = require('../rules/spells');
const { heroesOf } = require('../rules/party');
const { heroSheetFor, discreetSheet } = require('../state/sheets');
const { isDiscreet, isPrivate, isPrivateEntry, maskSecrets } = require('./discreet');
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && Object.hasOwn(o, k)).map(k => [k, structuredClone(o[k])]));
const CHARACTER = ['id','slot','name','title','created','raceId','race','raceIcon','classId','class','classIcon','hp','maxHp','energy','maxEnergy','attributes','stats','color','inventory','portraitUrl','imageUrl','movementSpeed','speed','perception'];
const CLUE = ['id','type','title','content','author','authorRole','color','x','y','image','status','isSealed','sealedBy','unsealedBy','unsealedAt','deductions','createdAt','updatedAt'];
const SCREEN_EVENTS = new Set(['hero:attack', 'boss:event', 'monster:event', 'campaign:authoritative', 'map:token_dragged', 'map:ping', 'map:measured', 'scene:switched', 'room:restored', 'campaign:settings_updated', 'screen:framed', 'sound:effect', 'sound:hush', 'table:moment', 'dice:result', 'spell:ended', 'spell:cast', 'table:spin']);
function safeClue(c) {
  if (!c || c.hidden) return null;
  const out = pick(c, CLUE);
  if (c.isSealed) { delete out.content; delete out.image; delete out.deductions; }
  return out;
}
function stripPrivate(value, retainGameSecrets = false) {
  if (Array.isArray(value)) return value.map(item => stripPrivate(item, retainGameSecrets));
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (/^(access|password|recoveryHash|sessions|invitations|savedRolls|picks|ownerId|identityId|socketId|__proto__|constructor|prototype)$/.test(key) || (key === 'secretNotes' && !retainGameSecrets)) continue;
    result[key] = stripPrivate(item, retainGameSecrets);
  }
  return result;
}
/** Retire des héros les valeurs que leur modèle cache aux joueurs. */
const withoutHidden = (room, value) => ({ ...value, ...(value.characters && { characters: value.characters.map(hero => discreetSheet(room, hero)) }), ...(value.character && { character: discreetSheet(room, value.character) }) });
function project(value, socket, roomManager, event = '') {
  if (!value || typeof value !== 'object') return value;
  const room = roomManager.rooms.get(socket.data.roomId);
  const viewer = { role: socket.data.user?.role, identityId: socket.data.identityId };
  // L'écran de table est vu de tous : il ne reçoit que ce qu'il affiche, jamais les messages.
  if (viewer.role === 'screen' && event && !SCREEN_EVENTS.has(event)) return null;
  // L'écran de table partage l'identité du MJ : un jet privé ou caché s'arrête ici.
  if (viewer.role === 'screen' && event === 'dice:result' && value?.visibility !== 'public') return null;
  if (!room) return stripPrivate(value);
  if (event === 'sound:effect' && value.output === 'screen' && viewer.role !== 'screen') return null;
  if (event === 'spell:cast') {
    const { sound, ...cast } = value, heard = sound && (sound.output !== 'screen' || viewer.role === 'screen') ? { sound } : {};
    if (viewer.role === 'mj') return { ...cast, ...heard };
    const { tokens } = projectMap(room, viewer), shown = castFor(cast, { seesCaster: tokens.some(token => token.id === cast.tokenId), sees: point => visible(room, viewer, point) });
    return shown && { ...shown, ...heard };
  }
  // La fin d'un sort posé ne s'apprend que si on le voyait.
  if (event === 'spell:ended') {
    const seen = viewer.role === 'mj' || spellSeen(room, viewer, value.spell);
    return seen && !seen.unseen ? { id: value.spell.id } : null;
  }
  // Boss : chacun n'apprend que ce qui se passe là où il voit. L'origine et le sens d'une attaque ne vont qu'à qui voit le boss.
  if (event === 'boss:event') {
    const { boss, excess, ...note } = value, gm = viewer.role === 'mj', { tokens } = gm ? room.map : projectMap(room, viewer), token = tokens.find(item => item.id === boss.tokenId), sees = gm || Boolean(token && !tokenOf(room.map, boss)?.form?.secret);
    const here = cells => (gm ? cells : cells.filter(cell => visible(room, viewer, centerOf(cell))));
    const seen = { type: note.type, id: boss.id, ...(note.cells && { cells: here(note.cells), safe: here(note.safe) }), ...(note.why && { why: sees ? note.why : 'lost' }), ...(sees && { key: boss.key, tokenId: boss.tokenId, attack: note.attack, ...(note.look && { look: note.look }), ...(note.phase && { phase: note.phase }), from: note.from, aim: note.aim, angle: note.angle }) };
    // Un bourgeon coupé ou un sablier brisé se voit sur sa case. D'une éclosion, chacun voit les bourgeons de son côté.
    if (note.type === 'cut') return gm || visible(room, viewer, centerOf(note.cell)) ? { type: note.type, id: boss.id, kind: note.kind, cell: note.cell, ...(note.name && { name: note.name }) } : null;
    // Une tête coupée, neutralisée ou revenue se voit avec le boss ; un poteau brisé, sur sa case.
    if (note.type === 'head') return sees ? { type: note.type, id: boss.id, tokenId: boss.tokenId, head: note.head, state: note.state, ...(note.name && { name: note.name }) } : null;
    if (note.post && (gm || visible(room, viewer, centerOf(note.post)))) seen.post = note.post;
    if (note.spots) seen.spots = here(note.spots);
    // Le dé d'un héros se voit avec lui, jamais ce qu'il fallait atteindre.
    if (note.targets) seen.targets = note.targets.filter(target => gm || tokens.some(item => item.id === target.tokenId)).map(({ dc, ...target }) => target);
    if (note.type === 'phase' && gm && !isDiscreet(socket, room)) seen.excess = excess;
    if (sees) return seen;
    return (note.type === 'strike' ? seen.cells.length || seen.targets?.length : note.type === 'cancelled' && here(note.pendingCells || []).length) ? seen : null;
  }
  // Le nom d'une attaque de héros : à qui voit son pion.
  if (event === 'hero:attack') return viewer.role === 'mj' || projectMap(room, viewer).tokens.some(token => token.id === value.tokenId) ? value : null;
  if (event === 'monster:event') {
    if (viewer.role === 'mj' && !isDiscreet(socket, room)) return value;
    if (value.type === 'spell') return SpellEffects.noteFor(value, { tokens: viewer.role === 'mj' ? room.map.tokens : projectMap(room, viewer).tokens });
    // Le PC sans secrets du MJ voit toute la carte, mais pas les chiffres.
    const veiled = Boolean(room.map.tokens.find(token => token.id === value.tokenId)?.form?.secret);
    return noteFor(value, viewer.role === 'mj' ? { tokens: room.map.tokens, sees: () => true, veiled } : { tokens: projectMap(room, viewer).tokens, sees: point => visible(room, viewer, point), veiled });
  }
  if (viewer.role === 'mj') {
    const all = stripPrivate(value, true);
    if (!isDiscreet(socket, room)) return all;
    return (event === 'chat:broadcast' ? isPrivateEntry(value) : event && isPrivate(value)) ? null : withoutHidden(room, maskSecrets(all));
  }
  if (event === 'screen:framed' && viewer.role !== 'screen') return null;
  // La projection de la carte est coûteuse : calculée une seule fois, et seulement si besoin.
  let projected;
  const mapView = () => (projected ||= projectMap(room, viewer));
  const privateEvents = /^(scene:(created|updated|deleted)|library:|room:snapshot:)/;
  if (privateEvents.test(event)) return null;
  if (event === 'history:entry' && value.audience !== 'all') return null;
  if (event === 'chat:broadcast' && !value.id) return null;
  const visibleClues = (room.investigation?.clues || []).filter(c => !c.hidden);
  const visibleClueIds = new Set(visibleClues.map(c => c.id));
  const linkVisible = link => visibleClueIds.has(link.fromId) && visibleClueIds.has(link.toId);
  if (event.startsWith('investigation:') && value.clueId && !visibleClueIds.has(value.clueId)) return null;
  if (value.link && !linkVisible(value.link)) return null;
  if (event === 'investigation:link_deleted') return null;
  if (event.startsWith('scene:teleporter_')) return null;
  // Glisser en direct : la position n'est transmise qu'à ceux qui voient cet endroit.
  if (event === 'map:token_dragged') {
    if (!mapView().tokens.some(t => t.id === value.tokenId)) return null;
    return value.end || visible(room, viewer, value) ? stripPrivate(value) : { tokenId: value.tokenId, end: true };
  }
  // Règle ou gabarit : montré seulement à qui en voit les deux bouts, sinon effacé de son écran.
  if (event === 'map:measured') {
    const seen = !value.end && visible(room, viewer, { x: value.startX, y: value.startY }) && visible(room, viewer, { x: value.currentX, y: value.currentY });
    return seen ? stripPrivate(value) : { id: value.id, end: true };
  }
  const sheet = viewer.role === 'screen' ? CHARACTER.filter(k => k !== 'inventory') : CHARACTER;
  const hero = c => ({ ...pick(c, sheet), ...heroSheetFor(room, c, viewer) });
  const walk = (input, key = '') => {
    if (input == null || typeof input !== 'object') return input;
    if (key === 'map' || key === 'scene') return structuredClone(mapView());
    if (key === 'room') return { id: room.id, users: stripPrivate(input.users || []) };
    if (key === 'character') return hero(input);
    if (key === 'characters') return input.map(hero);
    if (key === 'scenes') return [{ id: room.activeSceneId, name: room.map.name }];
    if (key === 'clue') return safeClue(input);
    if (key === 'clues') return input.map(safeClue).filter(Boolean);
    if (key === 'investigation') {
      const clues = (input.clues || []).map(safeClue).filter(Boolean);
      const ids = new Set(clues.map(c => c.id));
      return { clues, links: stripPrivate((input.links || []).filter(l => ids.has(l.fromId) && ids.has(l.toId))) };
    }
    if (key === 'expiredConditions') return input.filter(c => mapView().tokens.some(t => t.id === c.tokenId)).map(c => pick(c, ['id', 'name', 'tokenId', 'tokenName']));
    if (key === 'currentTurn') return mapView().currentTurn;
    if (key === 'turnOrder') return mapView().turnSystem?.turnOrder || [];
    if (key === 'zone') return mapView().zones.find(z => z.id === input.id) || null;
    if (key === 'zones') return mapView().zones;
    if (key === 'prop') return mapView().props.find(p => p.id === input.id) || null;
    if (key === 'props') return mapView().props;
    if (key === 'token') return mapView().tokens.find(t => t.id === input.id) || null;
    if (key === 'tokens' || key === 'updatedTokens' || key === 'transportedTokens') return input.map(t => mapView().tokens.find(p => p.id === t.id)).filter(Boolean);
    if (key === 'trap') return mapView().traps.find(t => t.id === input.id) || null;
    if (key === 'traps') return mapView().traps;
    if (Array.isArray(input)) return input.map(v => walk(v));
    const out = {};
    for (const [k, item] of Object.entries(input)) {
      if (viewer.role === 'screen' && k === 'investigation') continue;
      if (/^(access|password|recoveryHash|sessions|invitations|savedRolls|secretNotes|ownerId|identityId|socketId|__proto__|constructor|prototype)$/.test(k)) continue;
      if (k === 'ownSlots') { out[k] = heroesOf(room, viewer.identityId).map(c => c.slot); continue; }
      if (k === 'revealedDoc' && !input.isDocRevealed) continue;
      if ((k === 'content' || k === 'image' || k === 'deductions') && input.isSealed) continue;
      out[k] = walk(item, k);
    }
    return out;
  };
  for (const [key, list] of [['tokenId', 'tokens'], ['trapId', 'traps'], ['propId', 'props'], ['zoneId', 'zones']]) {
    if (value[key] && !mapView()[list].some(item => item.id === value[key])) return null;
  }
  if (value.clue?.hidden) return null;
  const safe = walk(value);
  // Élément posé sans que ce participant le voie : même un message vide lui apprendrait la pose.
  if (event.endsWith('_added') && ['token', 'trap', 'prop', 'zone'].some(key => value[key] && !safe[key])) return null;
  return safe;
}
function createOutbound(io, roomManager, roomService, sessions, record = (_target, _event, payload) => payload) {
  function send(target, excluded, event, payload, identities = null) {
    for (const socket of io.sockets.sockets.values()) {
      if (excluded === socket.id || (target && !socket.rooms.has(target) && target !== socket.id)) continue;
      if (identities && !identities.has(socket.data.identityId)) continue;
      if (sessions && sessions.fromRequest(socket.request) !== socket.data.identityId) continue;
      const role = roomService.roleOf(socket);
      if (!role) continue;
      socket.data.user.role = role;
      const safe = project(payload, socket, roomManager, event);
      if (safe !== null) socket.emit(event, safe);
    }
  }
  return {
    to: target => ({ emit: (event, payload) => send(target, null, event, record(target, event, payload, null)) }),
    // Destinataires choisis par le serveur : messages et jets privés.
    toIdentities: (target, ids) => ({ emit: (event, payload) => send(target, null, event, record(target, event, payload, [...new Set(ids)]), new Set(ids)) }),
    in: target => ({ fetchSockets: () => io.in(target).fetchSockets() }),
    emit: () => { throw new Error('Global broadcasts are forbidden'); },
    socketFor(socket) {
      return new Proxy(socket, { get(target, key) {
        if (key === 'to') return destination => ({ emit: (event, payload) => send(destination, socket.id, event, payload) });
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    }
  };
}
module.exports = { project, createOutbound, stripPrivate };
