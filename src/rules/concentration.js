'use strict';
// Concentration : un lanceur ne tient qu'un sort posé à la fois. Une blessure demande un jet, que la table lance ;
// 0 PV, le sommeil ou le départ du pion y mettent fin. Tout se lit en comparant la partie avant et après une commande.
const { heroAt, tokenOfHero } = require('./party');
const { hasVitals } = require('./forms');

const MAX_CHECKS = 8;
/** Commandes qui changent des PV sans blesser : une forme prise ou quittée, une annulation. */
const HARMLESS = /^(form:|map:undo$)/;
const dcOf = damage => Math.min(30, Math.max(10, Math.floor(damage / 2)));
const held = room => (room?.map?.spells || []).filter(spell => spell.concentration);

/** Un héros est le même d'un pion à l'autre ; deux créatures d'un même modèle ne le sont pas. */
const keyOf = ({ by, tokenId }) => (by?.slot !== undefined ? `heros ${by.slot}` : `pion ${tokenId}`);
function casterOf(room, { by, tokenId }) {
  if (by?.slot === undefined) { const token = (room.map.tokens || []).find(item => item.id === tokenId); return { actor: token, token }; }
  const actor = heroAt(room, by.slot);
  return { actor, token: actor && tokenOfHero(room.map, actor) };
}
const known = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
/** Pourquoi ce lanceur ne peut pas se concentrer, ou null. */
function barred(room, spell) {
  const { actor, token } = casterOf(room, spell);
  if (!actor || !token) return 'absent';
  if (Number(actor.maxHp) > 0 && known(actor.hp) && Number(actor.hp) <= 0) return 'down';
  return (token.conditions || []).some(item => (item?.id ?? item) === 'asleep') ? 'asleep' : null;
}
const vitalsOf = actor => ({ hp: known(actor?.hp) ? Number(actor.hp) : null, maxHp: actor?.maxHp, form: hasVitals(actor?.form) ? actor.form.hp : 0 });

function before(room) {
  const spells = held(room);
  return spells.length ? { sceneId: room.activeSceneId, epoch: room.epoch, vitals: new Map(spells.map(spell => [spell.id, vitalsOf(casterOf(room, spell).actor)])) } : null;
}
/** Après une commande : retire les sorts rompus, qu'il rend, et note les jets à faire. `changed` : la partie a bougé. */
function after(room, past, event = '') {
  const ended = [], kept = new Set();
  let changed = false;
  // Le plus récent l'emporte.
  for (const spell of held(room).toReversed()) {
    const key = keyOf(spell);
    if (kept.has(key) || barred(room, spell)) { ended.push(spell); continue; }
    kept.add(key);
    const was = past && past.sceneId === room.activeSceneId && past.epoch === room.epoch && !HARMLESS.test(event) && past.vitals.get(spell.id);
    if (!was) continue;
    const now = vitalsOf(casterOf(room, spell).actor);
    // Un maximum corrigé n'est pas une blessure.
    const wound = was.form - now.form + (was.hp === null || now.hp === null || was.maxHp !== now.maxHp ? 0 : was.hp - now.hp);
    if (wound > 0) { spell.checks = [...spell.checks || [], dcOf(wound)].slice(-MAX_CHECKS); changed = true; }
  }
  if (ended.length) room.map.spells = room.map.spells.filter(spell => !ended.includes(spell));
  return { ended, changed: changed || ended.length > 0 };
}
/** Le sort que ce lanceur tient déjà. */
const heldBy = (room, caster) => held(room).find(spell => keyOf(spell) === keyOf(caster));
/** Pions dont chacun peut savoir qu'ils se concentrent : ni un PNJ à la fiche réservée, ni une créature déguisée. */
function openlyConcentrating(room) {
  return new Set(held(room).filter(spell => !spell.secret).map(spell => casterOf(room, spell).token).filter(token => token && !token.form?.secret).map(token => token.id));
}
/** `left` : nombre de jets que voyait celui qui répond. Un autre a pu répondre avant lui. */
function checkAnswer(spell, left) { if (left !== undefined && left !== (spell.checks || []).length) throw new Error('Ce jet de concentration a déjà sa réponse.'); }
function hold(spell, left) {
  checkAnswer(spell, left);
  if (!spell.checks?.length) throw new Error('Aucun jet de concentration à faire.');
  spell.checks = spell.checks.slice(1);
  if (!spell.checks.length) delete spell.checks;
}
module.exports = { MAX_CHECKS, dcOf, before, after, barred, heldBy, openlyConcentrating, checkAnswer, hold };
