'use strict';
const { randomInt, randomUUID } = require('node:crypto');
const Parts = require('../../public/js/shared/spell-parts');
const { readSpell } = require('../rules/spells');
const { tokenOfHero } = require('../rules/party');
const { spellDcOf } = require('../rules/spellEffects');
const { readDamage } = require('../../public/js/shared/own-attacks');

const LIMIT = 100000; // coordonnées de carte

/** Sorts des fiches. `target` : { slot } pour un héros, { npcId } pour un PNJ, comme pour la fiche. */
const spellMethods = {
  /** `gm` : lui seul choisit un son. Un joueur garde celui qui est posé. */
  saveSpell(roomId, target, input, { gm = false, canUse = () => true, dry = false } = {}) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, target), list = actor.spells || [];
    if (!input || typeof input !== 'object') throw new Error('Sort invalide.');
    const index = input.id === undefined ? -1 : list.findIndex(spell => spell.id === input.id);
    if (input.id !== undefined && index === -1) throw new Error('Ce sort n’existe plus.');
    if (index === -1 && list.length >= Parts.MAX_SPELLS) throw new Error(`${Parts.MAX_SPELLS} sorts maximum par fiche.`);
    if (input.acts?.damage) input = { ...input, acts: { ...input.acts, damage: readDamage(input.acts.damage) } };
    const before = list[index], next = readSpell({ ...before, ...input, soundId: gm && input.soundId !== undefined ? input.soundId : before?.soundId }, before);
    if (next.imageUrl && next.imageUrl !== before?.imageUrl && !canUse(next.imageUrl)) throw new Error('Image introuvable.');
    if (gm && next.soundId && next.soundId !== before?.soundId && !(room.sounds?.list || []).some(sound => sound.id === next.soundId && sound.kind === 'effect')) throw new Error('Choisissez un bruitage de la campagne.');
    if (dry) return next;
    actor.spells = index === -1 ? [...list, next] : list.with(index, next);
    this._touch(room);
    return next;
  },
  deleteSpell(roomId, target, spellId) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, target);
    if (!actor.spells?.some(spell => spell.id === spellId)) throw new Error('Ce sort n’existe plus.');
    actor.spells = actor.spells.filter(spell => spell.id !== spellId);
    this._touch(room);
  },
  /** Prépare un lancer. Rien n'est modifié dans la partie. */
  readCast(roomId, target, { spellId, to, more, tokenId }) {
    const room = this.getRoom(roomId), { actor, npc } = this.findActor(room, target), spell = (actor.spells || []).find(item => item.id === spellId);
    if (!spell) throw new Error('Ce sort n’existe plus.');
    const tokens = npc ? (room.map.tokens || []).filter(token => token.npcId === actor.id) : [tokenOfHero(room.map, actor)].filter(Boolean);
    const token = tokens.find(item => item.id === tokenId) || tokens[0];
    if (!token) throw new Error(`${actor.name} n’a pas de pion sur cette scène.`);
    const from = { x: token.x, y: token.y }, aimed = Parts.needsAim(spell.form);
    const outside = point => !Number.isFinite(point?.x) || !Number.isFinite(point?.y) || Math.abs(point.x) > LIMIT || Math.abs(point.y) > LIMIT, whole = ({ x, y }) => ({ x: Math.round(x), y: Math.round(y) });
    // Seule une chaîne a plusieurs cibles.
    const others = spell.form === 'chain' && more !== undefined ? more : [];
    if (!Array.isArray(others) || others.length >= Parts.MAX_TARGETS) throw new Error('Une chaîne touche quatre cibles au plus.');
    if (aimed && [to, ...others].some(outside)) throw new Error('Visez un point de la carte.');
    const { id, soundId, name, rounds, concentration, acts, ...look } = spell, secret = Boolean(npc && (!actor.sheetShared || token.form?.secret));
    // Un PNJ dont la fiche est cachée ne donne pas le nom de son sort.
    return { cast: { id: randomUUID(), seed: randomInt(0, 2 ** 32), ...look, name: secret ? null : name, ...(rounds > 0 && { stays: true }), tokenId: token.id, from, to: aimed ? whole(to) : from, ...(spell.form === 'chain' && { more: others.map(whole) }) }, soundId,
      lasting: rounds > 0 ? { spell: { ...look, name, rounds, concentration, ...(acts && { acts: acts.save ? { ...acts, dc: acts.dc ?? spellDcOf(room, actor) } : acts }) }, by: npc ? { npcId: actor.id } : { slot: actor.slot }, secret } : null };
  }
};
module.exports = { spellMethods };
