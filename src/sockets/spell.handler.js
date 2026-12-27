'use strict';
const { heroesOf } = require('../rules/party');
const { isDiscreet } = require('../security/discreet');
const { settingsOf } = require('../rules/settings');

const PAUSE = 700; // ms entre deux lancers d'un même appareil

/** Sorts composés sur une fiche, puis lancés sur la carte. Un lancer ne modifie jamais la partie. */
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
    const { cast, soundId } = roomManager.readCast(room.id, target, aim);
    last = Date.now();
    let sound = null;
    try { if (soundId && sounds.find(room, soundId).kind === 'effect') sound = sounds.play(room, soundId); } catch { /* bruitage supprimé depuis : le son d'origine le remplace */ }
    if (cast.imageUrl) casts.show(room.id, cast.imageUrl);
    io.to(room.id).emit('spell:cast', { ...cast, ...(sound && { sound: { url: sound.url, volume: sound.volume, output: sound.output } }) });
  });
}
module.exports = registerSpellHandlers;
