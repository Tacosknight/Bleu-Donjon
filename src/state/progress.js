'use strict';
// Expérience, montée de niveau et repos. Tout est vérifié avant le premier changement : un refus ne laisse rien à moitié fait.
const { randomInt } = require('node:crypto');
const Rules = require('../../public/js/shared/sheet-rules');
const Progress = require('../../public/js/shared/progress');
const { heroAt } = require('../rules/party');
const { templateFor } = require('./sheets');

const roll = sides => randomInt(1, sides + 1);
const whole = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`);
  return value;
};
/** Héros choisis, sans doublon. */
function heroesFrom(room, slots) {
  if (!Array.isArray(slots) || !slots.length || new Set(slots).size !== slots.length) throw new Error('Choisissez au moins un héros.');
  return slots.map(slot => {
    const hero = heroAt(room, slot);
    if (!hero) throw new Error('Héros introuvable.');
    return { hero, state: Progress.read(templateFor(room, hero), hero) };
  });
}
/** Un repos ne se prend pas au milieu d'un combat. */
function atPeace(room) { if (room.map.currentTurn) throw new Error('Terminez le combat avant de vous reposer.'); }

const progressMethods = {
  /** Remplit des compteurs de la fiche jusqu'au maximum, ou les vide. */
  _fill(roomId, hero, keys, to = 'max') {
    const room = this.getRoom(roomId), template = templateFor(room, hero);
    const changes = Object.fromEntries(keys.flatMap(key => {
      const field = Rules.fieldAt(template, key);
      if (field?.type !== 'counter') return [];
      const { value, max } = Rules.stored(field, hero), wanted = to === 'max' ? max : 0;
      return value === wanted ? [] : [[key, { value: wanted }]];
    }));
    if (Object.keys(changes).length) this.setSheetValues(roomId, { slot: hero.slot }, { changes }, { gm: true });
  },
  /** `ids` : les vaincus que montrait l'écran du MJ. Un autre MJ a pu partager avant lui. */
  _checkFallen(room, ids) {
    const now = (room.map.fallen || []).map(item => item.id);
    if (!Array.isArray(ids) || ids.length !== now.length || ids.some((id, at) => id !== now[at])) throw new Error('La liste des vaincus a changé entre-temps. Vérifiez, puis recommencez.');
  },
  /** Partage `total` PX à parts égales, et vide la liste des vaincus. */
  shareXp(roomId, { total, slots, ids = [] }) {
    const room = this.getRoom(roomId);
    this._checkFallen(room, ids);
    whole(total, 1, Progress.MAX_XP, 'PX à partager');
    const chosen = heroesFrom(room, slots);
    const without = chosen.find(({ state }) => state.xp === null);
    if (without) throw new Error(`La fiche de ${without.hero.name} n’a pas de champ « Expérience ».`);
    const each = Progress.share(total, chosen.length);
    if (!each) throw new Error('Il n’y a pas assez de PX pour tous ces héros.');
    for (const { hero, state } of chosen) {
      const { max = Progress.MAX_XP } = Rules.fieldAt(templateFor(room, hero), 'px');
      this.setSheetValues(roomId, { slot: hero.slot }, { changes: { px: Math.min(max, state.xp + each) } }, { gm: true });
    }
    room.map.fallen = [];
    this._touch(room);
    return { each, heroes: chosen.map(({ hero }) => hero.name) };
  },
  dropFallen(roomId, { ids }) {
    const room = this.getRoom(roomId);
    this._checkFallen(room, ids);
    room.map.fallen = [];
    this._touch(room);
  },
  /** Niveau suivant : PV, dés de vie, et emplacements de sorts par la fiche. `level` : celui que le MJ a accepté. */
  levelUp(roomId, { slot, level, hp }) {
    const room = this.getRoom(roomId), [{ hero, state }] = heroesFrom(room, [slot]);
    if (state.level === null) throw new Error(`La fiche de ${hero.name} n’a pas de champ « Niveau ».`);
    if (state.level >= Progress.MAX_LEVEL) throw new Error(`${hero.name} est déjà au niveau ${Progress.MAX_LEVEL}.`);
    if (level !== state.level + 1) throw new Error('Ce niveau a déjà été donné.');
    whole(hp, 0, 100, 'PV gagnés');
    const { dice } = state, most = dice && Math.max(dice.max + 1, level);
    this.setSheetValues(roomId, { slot }, { changes: { niveau: level, ...(dice && { des_de_vie: { value: dice.value + most - dice.max, max: most } }) } }, { gm: true });
    // Un héros à terre ne se relève pas en montant de niveau.
    if (hero.hp > 0) hero.hp += hp;
    hero.maxHp += hp;
    this.syncPlayerTokens(roomId);
    this._touch(room);
    return { name: hero.name, level };
  },
  /** `heroes` : [{ slot, dice, die }] pour qui a des dés de vie, [{ slot, hp }] pour les autres fiches. */
  restShort(roomId, { heroes }, random = roll) {
    const room = this.getRoom(roomId);
    atPeace(room);
    if (!Array.isArray(heroes)) throw new Error('Choisissez au moins un héros.');
    const chosen = heroesFrom(room, heroes.map(item => item?.slot)).map(({ hero, state }, at) => {
      const { dice = 0, die = state.die, hp = 0 } = heroes[at];
      if (!state.dice) return { hero, state, dice: 0, hp: whole(hp, 0, 9999, 'PV rendus') };
      if (!Progress.DICE.includes(die)) throw new Error('Dé de vie invalide.');
      return { hero, state, die, dice: whole(dice, 0, Math.min(100, state.dice.value), `Dés de vie de ${hero.name}`) };
    });
    const healed = chosen.map(({ hero, state, dice, die, hp = 0 }) => {
      // Chaque dé rend au moins 1 PV, même avec une Constitution faible.
      const total = dice ? Array.from({ length: dice }, () => Math.max(1, random(die) + state.con)).reduce((sum, value) => sum + value, 0) : hp;
      const before = hero.hp;
      hero.hp = Math.min(hero.maxHp, hero.hp + total);
      if (dice) this.setSheetValues(roomId, { slot: hero.slot }, { changes: { des_de_vie: { delta: -dice } } }, { gm: true });
      if (state.pact) this._fill(roomId, hero, Rules.SLOT_LEVELS.map(Rules.slotKey));
      return { slot: hero.slot, name: hero.name, hp: hero.hp - before, dice, left: dice ? state.dice.value - dice : null };
    });
    this.syncPlayerTokens(roomId);
    this._touch(room);
    return healed;
  },
  /** `foes` : les monstres retrouvent aussi leurs attaques à usage limité. */
  restLong(roomId, { slots, foes = false }) {
    const room = this.getRoom(roomId);
    atPeace(room);
    if (typeof foes !== 'boolean') throw new Error('Choix invalide.');
    const chosen = heroesFrom(room, slots);
    for (const { hero } of chosen) {
      hero.hp = hero.maxHp;
      hero.energy = hero.maxEnergy;
      this._fill(roomId, hero, ['des_de_vie', ...Rules.SLOT_LEVELS.map(Rules.slotKey)]);
      this._fill(roomId, hero, ['mort_reussites', 'mort_echecs'], 'zero');
    }
    if (foes) this.newDay(roomId);
    this.syncPlayerTokens(roomId);
    this._touch(room);
    return chosen.map(({ hero }) => hero.name);
  }
};
module.exports = { progressMethods };
