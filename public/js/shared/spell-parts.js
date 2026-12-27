'use strict';

// Briques d'un sort : ce qu'on peut choisir, et les limites. Partagé par le serveur et le navigateur.
// Un sort n'est qu'une image animée : rien ici ne touche aux règles ni aux résultats.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpellParts = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const FORMS = { circle: 'Cercle', projectile: 'Projectile', ray: 'Rayon', cone: 'Cône', wall: 'Mur', aura: 'Aura', self: 'Sur soi', teleport: 'Téléportation' };
  // Deux tons par matière : le corps, puis le cœur plus clair.
  const MATTERS = {
    none: { name: 'Aucune : runes neutres', colors: ['#c9d8e2', '#ffffff'] },
    fire: { name: 'Feu', colors: ['#f2621f', '#ffd98a'] },
    ice: { name: 'Glace', colors: ['#6fc3ee', '#f1fbff'] },
    lightning: { name: 'Foudre', colors: ['#7f8cff', '#f3f1ff'] },
    brambles: { name: 'Ronces', colors: ['#4c8436', '#b9dc83'] },
    stone: { name: 'Pierre', colors: ['#8a7f72', '#d9d0c2'] },
    water: { name: 'Eau', colors: ['#2f8fd0', '#bfe9fb'] },
    wind: { name: 'Vent', colors: ['#a5cfc9', '#f3fffb'] },
    light: { name: 'Lumière', colors: ['#f3cf5b', '#fffdf0'] },
    shadow: { name: 'Ombre', colors: ['#2b1d3d', '#8a6bb0'] },
    poison: { name: 'Poison', colors: ['#7bb32e', '#dcf39a'] },
    blood: { name: 'Sang', colors: ['#a3141e', '#ff8a86'] },
    arcane: { name: 'Arcane', colors: ['#a455f0', '#f0d6ff'] }
  };
  const ENDINGS = { none: 'Aucun', explosion: 'Explosion', wave: 'Onde', heal: 'Soin', bind: 'Entrave', summon: 'Invocation', vanish: 'Disparition', mark: 'Trace au sol' };
  const SIZE = [1, 12], DURATION = [1, 10]; // cases, secondes
  const MAX_SPELLS = 40, MAX_NAME = 60;
  /** Sort tel qu'il naît, sans aucun réglage : un cercle de runes neutre. */
  const NEUTRAL = Object.freeze({ name: '', form: 'circle', matter: 'none', ending: 'none', color: null, size: 3, duration: 2, imageUrl: null });
  const COLOR = /^#[0-9a-f]{6}$/i;
  /** Formes lancées sur soi : elles n'ont pas de cible à viser. */
  const needsAim = form => form !== 'aura' && form !== 'self';

  /** Ne garde que des réglages connus. Une valeur absente ou étrangère reprend celle de `base`. */
  function readParts(input, base = NEUTRAL) {
    const raw = input && typeof input === 'object' ? input : {};
    const among = (key, choices) => (Object.hasOwn(choices, raw[key]) ? raw[key] : base[key]);
    const within = (key, [min, max]) => (Number.isInteger(raw[key]) && raw[key] >= min && raw[key] <= max ? raw[key] : base[key]);
    return {
      form: among('form', FORMS), matter: among('matter', MATTERS), ending: among('ending', ENDINGS),
      color: raw.color === null || COLOR.test(raw.color) ? raw.color : base.color,
      size: within('size', SIZE), duration: within('duration', DURATION)
    };
  }
  const mix = (hex, other, k) => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + parseInt(other.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
  /** Les deux tons à employer : ceux de la matière, ou la couleur choisie et sa version claire. */
  const colorsOf = spell => (spell.color ? [spell.color, mix(spell.color, '#ffffff', 0.7)] : MATTERS[spell.matter].colors);
  const describe = spell => [FORMS[spell.form], spell.matter !== 'none' && MATTERS[spell.matter].name.toLowerCase(), spell.ending !== 'none' && ENDINGS[spell.ending].toLowerCase()].filter(Boolean).join(', ');
  return { FORMS, MATTERS, ENDINGS, SIZE, DURATION, MAX_SPELLS, MAX_NAME, NEUTRAL, needsAim, readParts, colorsOf, describe, mix };
});
