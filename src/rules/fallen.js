'use strict';
// Vaincus d'une scène, rangés dans `scene.fallen` : [{ id, name, xp }], l'identifiant étant celui du pion.
// La liste attend que le MJ partage leurs PX ou y renonce. Les joueurs n'en reçoivent rien.
const { xpOf } = require('../../public/js/shared/encounters');
const { MAX_XP } = require('../../public/js/shared/progress');
const { isDown } = require('./spoils');
const { settingsOf } = require('./settings');

const MAX_FALLEN = 300;
/** Lu d'un fichier : une ligne illisible est oubliée. */
function normalizeFallen(scene) {
  if (scene.fallen === undefined) return;
  const seen = new Set();
  scene.fallen = (Array.isArray(scene.fallen) ? scene.fallen : []).filter(item => {
    const sound = typeof item?.id === 'string' && item.id.length <= 80 && !seen.has(item.id) && typeof item.name === 'string' && Number.isInteger(item.xp) && item.xp >= 0 && item.xp <= MAX_XP;
    if (sound) seen.add(item.id);
    return sound;
  }).slice(-MAX_FALLEN).map(({ id, name, xp }) => ({ id, name: name.slice(0, 120), xp }));
}
/** PX écrits sur la fiche d'un monstre ; 0 quand elle n'en dit rien. */
function worth(room, token) {
  const npc = (room.sheets?.npcs || []).find(item => item.id === token.npcId);
  return Math.min(MAX_XP, xpOf(npc?.values?.danger));
}
/** Après une commande, avec les monstres debout avant elle (`Spoils.before`). Rend vrai si la liste a changé. */
function after(room, past, event) {
  const { map } = room, { tokens = [] } = map, was = (map.fallen || []).length;
  // Relevé, ou coup annulé : il ne compte plus. Un pion retiré de la carte reste compté.
  if (was) { const up = new Set(tokens.filter(token => !isDown(token)).map(token => token.id)); map.fallen = map.fallen.filter(item => !up.has(item.id)); }
  let changed = (map.fallen || []).length !== was;
  if (!past || past.sceneId !== room.activeSceneId || past.epoch !== room.epoch || event === 'map:undo' || !settingsOf(room).experience) return changed;
  for (const token of tokens) {
    if (!past.standing.has(token.id) || !isDown(token) || map.fallen?.some(item => item.id === token.id)) continue;
    map.fallen = [...map.fallen || [], { id: token.id, name: (token.before?.name || token.name || '').slice(0, 120), xp: worth(room, token) }].slice(-MAX_FALLEN);
    changed = true;
  }
  return changed;
}
module.exports = { normalizeFallen, after };
