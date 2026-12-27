'use strict';

// Ce que la race et la classe changent en jeu. Partagé par le serveur et le navigateur.
// Les règles suivent des identifiants : renommer une classe sur une fiche ne change pas ses effets.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HeroTraits = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const RACES = {
    humain: {}, drakeide: {},
    elfe: { darkvision: true, perception: 2 },
    'demi-elfe': { darkvision: true, perception: 2 },
    nain: { darkvision: true, slow: true },
    gnome: { darkvision: true, slow: true, perception: 1 },
    halfelin: { slow: true },
    'demi-orc': { darkvision: true },
    tieffelin: { darkvision: true },
    gobelin: { darkvision: true }
  };
  const CLASSES = {
    guerrier: {}, mage: {}, paladin: {},
    rodeur: { fast: true, perception: 3 },
    voleur: { fast: true, perception: 2 },
    clerc: { perception: 2 }
  };
  // Les mêmes, saisis depuis l'interface anglaise.
  const ENGLISH = {
    human: 'humain', elf: 'elfe', 'half-elf': 'demi-elfe', dwarf: 'nain', halfling: 'halfelin', 'half-orc': 'demi-orc', dragonborn: 'drakeide', tiefling: 'tieffelin', goblin: 'gobelin',
    fighter: 'guerrier', ranger: 'rodeur', rogue: 'voleur', cleric: 'clerc'
  };
  const key = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '-');
  /** Identifiant porté exactement par ce nom : « Rôdeur » → rodeur. */
  const named = (table, text) => {
    const id = Object.hasOwn(ENGLISH, key(text)) ? ENGLISH[key(text)] : key(text);
    return Object.hasOwn(table, id) ? id : null;
  };
  /** À défaut d'identifiant : un nom connu contenu dans le texte, comme avant la v1.9 (« Elfe des bois »). */
  const guess = (table, text) => Object.keys(table).sort((a, b) => b.length - a.length).find((id) => key(text).includes(id)) || null;
  const idOf = (table, id, text) => (typeof id === 'string' && Object.hasOwn(table, id) ? id : guess(table, text));
  const raceIdOf = (hero) => idOf(RACES, hero?.raceId, hero?.race);
  const classIdOf = (hero) => idOf(CLASSES, hero?.classId, hero?.class || hero?.vocation);

  /** { darkvision, speed en pixels du monde, perception } */
  function of(hero) {
    const race = RACES[raceIdOf(hero)] || {}, job = CLASSES[classIdOf(hero)] || {};
    return { darkvision: Boolean(race.darkvision), speed: race.slow ? 250 : job.fast ? 350 : 300, perception: (race.perception || 0) + (job.perception || 0) };
  }
  return { of, raceIdOf, classIdOf, classNamed: (text) => named(CLASSES, text), raceNamed: (text) => named(RACES, text) };
});
