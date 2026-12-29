'use strict';
const { heroesOf } = require('../rules/party');
const { isDiscreet } = require('../security/discreet');
const { settingsOf } = require('../rules/settings');
const { checkRoom, placeLasting, findLasting, endLasting, reduceLasting, moveLasting } = require('../rules/lastingSpells');
const Concentration = require('../rules/concentration');
const { witnessesOf } = require('../security/projections');
const HeroStrikes = require('../rules/heroStrikes');
const { strikes } = require('../rules/spellEffects');
const { heroAt } = require('../rules/party');

const PAUSE = 700; // ms entre deux lancers d'un même appareil

/** Sorts composés sur une fiche, puis lancés sur la carte. Un lancer ne change aucune règle ; un sort qui dure reste posé sur la scène. */
function registerSpellHandlers(io, socket, { roomManager, assetService, sounds, casts }) {
  const on = (event, action) => socket.on(event, (data, callback) => {
    try {
      const room = roomManager.getRoom(socket.data.roomId), viewer = { role: socket.data.user?.role, identityId: socket.data.identityId }, gm = viewer.role === 'mj';
      const { target } = data || {};
      if (!gm && (viewer.role !== 'player' || target?.npcId !== undefined || !heroesOf(room, viewer.identityId).some(hero => hero.slot === target?.slot))) throw new Error('Cette fiche n’est pas la vôtre.');
      if (gm && target?.npcId !== undefined && isDiscreet(socket, room) && !roomManager.findActor(room, target).actor.sheetShared) throw new Error('Ce PNJ est sur votre téléphone.');
      callback?.({ success: true, ...action(room, data, { gm, viewer }) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  on('spell:save', (room, { target, spell }, { gm, viewer }) => ({ spellId: roomManager.saveSpell(room.id, target, spell, { gm, canUse: url => gm || assetService.visible(room, viewer, url) }).id }));
  on('spell:delete', (room, { target, spellId }) => { roomManager.deleteSpell(room.id, target, spellId); });
  let last = 0;
  on('spell:cast', (room, { target, ...aim }, { gm }) => {
    if (!gm && !settingsOf(room).spells) throw new Error('Le MJ a coupé les effets de sorts.');
    if (Date.now() - last < PAUSE) throw new Error('Un instant : le sort précédent part encore.');
    const { cast, soundId, lasting } = roomManager.readCast(room.id, target, aim);
    // Un seul sort à concentration par lanceur : le nouveau remplace l'ancien.
    const caster = { by: lasting?.by, tokenId: cast.tokenId }, former = lasting?.spell.concentration ? Concentration.heldBy(room, caster) : null;
    if (lasting?.spell.concentration) {
      const why = Concentration.barred(room, caster);
      if (why) throw new Error(why === 'asleep' ? 'Un lanceur endormi ne peut pas se concentrer.' : 'Un lanceur à 0 PV ne peut pas se concentrer.');
    }
    if (lasting && !former) checkRoom(room);
    last = Date.now();
    let sound = null;
    try { if (soundId && sounds.find(room, soundId).kind === 'effect') sound = sounds.play(room, soundId); } catch { /* bruitage supprimé depuis : le son d'origine le remplace */ }
    if (cast.imageUrl) casts.show(room.id, cast.imageUrl);
    io.to(room.id).emit('spell:cast', { ...cast, ...(sound && { sound: { url: sound.url, volume: sound.volume, output: sound.output } }) });
    if (target?.slot !== undefined && !(lasting && strikes(lasting.spell)) && HeroStrikes.cast(room, heroAt(room, target.slot), cast)) roomManager._touch(room);
    if (!lasting) return;
    // Ici seulement, le lancer laisse une trace : le sort reste posé sur la scène.
    if (former) { io.to(room.id).emit('spell:ended', { spell: former }); endLasting(room, former.id); }
    placeLasting(room, { cast, ...lasting }, witnessesOf(room, cast.tokenId));
    roomManager._touch(room);
    return { stays: true };
  });
  /** Commandes sur un sort posé : `spellId` est celui de la carte, pas de la fiche. */
  const onPlaced = (event, action) => socket.on(event, (data, callback) => {
    try {
      const room = roomManager.getRoom(socket.data.roomId), role = socket.data.user?.role, spell = role === 'mj' || role === 'player' ? findLasting(room, data?.spellId) : null;
      const own = role === 'player' && heroesOf(room, socket.data.identityId).some(hero => hero.slot === spell.by.slot);
      if (role !== 'mj' && !own) throw new Error('Ce sort n’est plus sur la carte.'); // même réponse qu'un sort inconnu : il ne se devine pas
      action(room, spell, data, role);
      roomManager._touch(room);
      callback?.({ success: true });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  onPlaced('spell:hold', (room, spell, { left }) => Concentration.hold(spell, left));
  onPlaced('spell:end', (room, spell, { left }) => { Concentration.checkAnswer(spell, left); io.to(room.id).emit('spell:ended', { spell }); endLasting(room, spell.id); });
  onPlaced('spell:reduce', (room, spell, { rounds, size }, role) => {
    if (role !== 'mj') throw new Error('Seul le MJ diminue un sort.');
    reduceLasting(room, spell.id, { rounds, size });
  });
  onPlaced('spell:move', (room, spell, { x, y, angle }, role) => {
    if (role !== 'mj') throw new Error('Seul le MJ déplace un sort.');
    moveLasting(room, spell.id, { x, y, angle });
  });
}
module.exports = registerSpellHandlers;
