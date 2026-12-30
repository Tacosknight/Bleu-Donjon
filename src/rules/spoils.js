'use strict';
// Butin des vaincus, rangé dans `token.spoils` : { state, loot }.
//   ready : préparé par le MJ sur un monstre debout ; offer : proposé au MJ ; open : laissé aux héros ; none : rien.
// Avant l'accord du MJ, `loot` garde ce que lit Dwellers.readLoot ; ensuite, ce que rend Loot.fill. Un joueur ne reçoit que `open`.
const Dwellers = require('../../public/js/shared/dwellers');
const { distance } = require('./tactical');
const { heroesOf, isConcealed, tokenOfHero } = require('./party');
const { defeated } = require('./forms');
const { settingsOf } = require('./settings');
const { isFull, normalizeLoot, lootFor } = require('./loot');
const srd = require('./srd');

const STATES = ['ready', 'offer', 'open', 'none'], REACH = 120;
const isDown = token => token?.type !== 'player' && defeated(token);
const isOpen = token => isDown(token) && token.spoils?.state === 'open' && isFull(token.spoils.loot);
const reachOf = token => REACH + Math.max(0, (Number(token.size) || 40) - 50) / 2;

/** Lu d'un fichier : illisible, le butin est oublié. */
function normalizeSpoils(scene) {
  for (const token of scene.tokens || []) {
    if (token.spoils === undefined) continue;
    const { state, loot } = token.spoils || {};
    try {
      if (!STATES.includes(state) || token.type === 'player') throw new Error('Butin illisible.');
      token.spoils = { state, loot: state === 'open' ? normalizeLoot(loot) : Dwellers.readLoot(loot) };
    } catch { delete token.spoils; }
  }
}
/** Une copie se relève en pleine forme : elle ne garde que ce que le MJ lui avait préparé. */
function fresh(token) {
  if (token.spoils && token.spoils.state !== 'ready') delete token.spoils;
  return token;
}

/** Armes, armures et outils que porte une créature : [{ id, qty }]. */
async function gearOf(id) {
  const { gear } = await srd.find('creatures', id, 'en'), { items } = await srd.index('en');
  const byName = new Map([...items.values()].map(item => [item.name.toLowerCase(), item.id]));
  return (gear || '').split(', ').map(text => {
    const [, name, count] = /^(.*?)(?: \((\d+)\))?$/.exec(text), word = name.toLowerCase();
    return { id: byName.get(word) || byName.get(word.replace(/s$/, '')), qty: Number(count) || 1 };
  }).filter(item => item.id);
}
async function draw(room, token) {
  const npc = (room.sheets?.npcs || []).find(item => item.id === token.npcId);
  if (!npc?.srd || (room.map.bosses || []).some(boss => boss.tokenId === token.id)) return null;
  const { creatures, items } = await srd.index('en'), creature = creatures.get(npc.srd);
  return creature ? Dwellers.drawSpoils({ creature, gear: await gearOf(creature.id), catalogue: items }) : null;
}

/** Avant chaque commande : les monstres encore debout. */
const before = room => ({ sceneId: room.activeSceneId, epoch: room.epoch, standing: new Set((room.map?.tokens || []).filter(token => token.type !== 'player' && !isDown(token)).map(token => token.id)) });
/** Après : chaque monstre qui vient de tomber propose son butin au MJ, une seule fois. Rend vrai si quelque chose a changé. */
async function after(room, past, event) {
  if (!past || past.sceneId !== room.activeSceneId || past.epoch !== room.epoch || event === 'map:undo') return false;
  let changed = false;
  for (const token of room.map.tokens || []) {
    if (!past.standing.has(token.id) || !isDown(token)) continue;
    if (token.spoils?.state === 'ready') token.spoils.state = 'offer';
    else if (!token.spoils && settingsOf(room).spoils) {
      const loot = await draw(room, token).catch(error => { console.error('[Butin]', error.message); return null; }); // le coup porté compte quand même
      token.spoils = { state: loot ? 'offer' : 'none', loot };
    } else continue;
    changed = true;
  }
  return changed;
}

/** Sac laissé à la place d'un pion retiré, ou null. Un pion que toute la table ne voit pas n'en laisse pas : le sac le trahirait. */
function bagOf(token) {
  if (!isOpen(token) || isConcealed(token) || token.visibleTo) return null;
  return { name: 'Butin', description: token.name, icon: '🎒', x: token.x, y: token.y, size: 36, stateLabel: 'Ouvert', device: { kind: 'chest', who: 'free', on: true, actions: [] } };
}

/** Pourquoi un héros ne peut rien prendre ici, ou null. */
function barred(token) {
  if (!token || token.spoils?.state !== 'open') return 'Il n’y a rien à prendre ici.';
  if (!isDown(token)) return 'Ce monstre s’est relevé.';
  return isFull(token.spoils.loot) ? null : 'Il ne reste rien à prendre ici.';
}
/** Le héros de ce joueur qui fouille : comme pour un coffre, le plus proche, ou celui dont c'est le tour. */
function approach(room, identityId, { tokenId, slot }) {
  const { projectMap } = require('../security/projections');
  const token = room.map.tokens.find(item => item.id === tokenId);
  if (!token || !projectMap(room, { role: 'player', identityId }).tokens.some(item => item.id === tokenId)) throw new Error('Objet inaccessible.');
  const why = barred(token);
  if (why) throw new Error(why);
  const near = heroesOf(room, identityId).filter(hero => slot === undefined || hero.slot === slot).map(hero => ({ hero, token: tokenOfHero(room.map, hero) }))
    .filter(item => item.token && distance(item.token, token) <= reachOf(token)).sort((a, b) => distance(a.token, token) - distance(b.token, token));
  if (!near.length) throw new Error('Approchez-vous pour le fouiller.');
  const turn = room.map.currentTurn;
  return { body: token, ...(near.find(({ hero }) => turn && turn.type !== 'monster' && turn.slot === hero.slot) || near[0]) };
}
module.exports = { STATES, isDown, isOpen, reachOf, normalizeSpoils, fresh, before, after, bagOf, barred, approach, lootFor };
