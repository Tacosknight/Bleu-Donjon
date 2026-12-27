'use strict';
const HeroTraits = require('../../public/js/shared/hero-traits');
// Qui joue quoi. Un héros est désigné par son `slot`, numéro stable qui ne dépend ni du
// nombre de héros ni de leur ordre ; un joueur peut en avoir plusieurs.
const MAX_PLAYERS = 12;
const MAX_HEROES = 24;
const MAX_SPECTATORS = 12;

// mj : le propriétaire et ses co-MJ. observer : regarde et peut écrire. screen : écran de table, muet.
const ROLES = ['mj', 'player', 'observer', 'screen'];
const isSpectator = role => role === 'observer' || role === 'screen';
const isConcealed = token => Boolean(token.hidden || token.invisible || (token.conditions || []).some(c => c === 'invisible' || c?.id === 'invisible' || c?.type === 'invisible'));
const same = (a, b) => Boolean(a && b && String(a).toLowerCase() === String(b).toLowerCase());

const heroesOf = (room, identityId) => identityId ? (room?.characters || []).filter(c => c?.ownerId === identityId) : [];
const heroAt = (room, slot) => slot === null || slot === undefined || slot === '' ? null : (room?.characters || []).find(c => c && c.slot === Number(slot)) || null;
const nextSlot = room => (room.characters || []).reduce((max, c) => Math.max(max, Number(c.slot) + 1 || 0), 0);

/** Données anciennes ou importées : chaque héros a un numéro entier, et un seul le porte. */
function repairSlots(characters) {
  const taken = new Set();
  const unsure = characters.filter(c => !Number.isInteger(c.slot) || c.slot < 0 || taken.has(c.slot) || !taken.add(c.slot));
  for (const hero of unsure) {
    hero.slot = nextSlot({ characters: characters.filter(c => taken.has(c.slot)) });
    taken.add(hero.slot);
  }
  return characters;
}

/**
 * Race et classe d'un héros enregistré avant la v1.9 : l'identifiant manquant se déduit du nom, et un nom connu
 * écrit sur la fiche l'emporte, comme les règles le lisaient alors. Ensuite, seul l'identifiant compte.
 */
function stableIds(hero) {
  const raceId = HeroTraits.raceNamed(hero.race) || HeroTraits.raceIdOf(hero), classId = HeroTraits.classNamed(hero.class) || HeroTraits.classIdOf(hero);
  if (raceId) hero.raceId = raceId;
  if (classId) hero.classId = classId;
  return hero;
}

/** Héros d'un pion. Le nom ne sert qu'aux vieux pions sans numéro. */
function heroOfToken(room, token) {
  if (token?.type !== 'player') return null;
  return heroAt(room, token.slot) || (token.slot == null ? (room.characters || []).find(c => same(c?.name, token.name)) || null : null);
}
function tokenOfHero(map, hero) {
  const tokens = (map?.tokens || []).filter(t => t.type === 'player');
  return tokens.find(t => t.slot === hero.slot) || tokens.find(t => t.slot == null && same(t.name, hero.name));
}
/** Pions par lesquels ce participant voit la carte : ses héros, ou tout le groupe pour un spectateur. */
function eyesOf(room, viewer) {
  const tokens = (room?.map?.tokens || []).filter(t => t.type === 'player');
  if (isSpectator(viewer?.role)) return tokens.filter(t => !isConcealed(t));
  const slots = new Set(heroesOf(room, viewer?.identityId).map(c => c.slot));
  return tokens.filter(t => slots.has(t.slot));
}
module.exports = { MAX_PLAYERS, MAX_HEROES, MAX_SPECTATORS, ROLES, isSpectator, isConcealed, heroesOf, heroAt, nextSlot, repairSlots, stableIds, heroOfToken, tokenOfHero, eyesOf };
