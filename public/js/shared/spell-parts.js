'use strict';

// Briques d'un sort : ce qu'on peut choisir, et les limites. Partagé par le serveur et le navigateur.
// Un sort est une image animée. S'il reste sur la carte, il peut aussi porter un effet (`acts`), que le serveur applique.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpellParts = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const FORMS = { circle: 'Cercle', projectile: 'Projectile', ray: 'Rayon', cone: 'Cône', wall: 'Mur', aura: 'Aura', self: 'Sur soi', teleport: 'Téléportation', volley: 'Volée', dome: 'Dôme', sky: 'Colonne du ciel', weapon: 'Arme spectrale', square: 'Carré', guardians: 'Gardiens', chain: 'Chaîne', rain: 'Pluie', vortex: 'Vortex', crescent: 'Croissant', tether: 'Lien', cloud: 'Nuage' };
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
    arcane: { name: 'Arcane', colors: ['#a455f0', '#f0d6ff'] },
    force: { name: 'Force', en: 'Force', colors: ['#1fc9bb', '#e4fffb'] },
    thunder: { name: 'Tonnerre', colors: ['#b9784f', '#ffe6cf'] },
    mind: { name: 'Esprit', colors: ['#f0569f', '#d3f2ff'] },
    spirit: { name: 'Spectre', en: 'Spectre', colors: ['#86bfa0', '#f3fff8'] },
    web: { name: 'Toile', colors: ['#c3c9cd', '#ffffff'] },
    tentacles: { name: 'Tentacules', colors: ['#5e2a52', '#e29cc4'] },
    insects: { name: 'Insectes', colors: ['#4d4522', '#e6cf62'] },
    crystal: { name: 'Cristal', colors: ['#1f9a62', '#d9ffe8'] },
    sand: { name: 'Sable', colors: ['#c8923a', '#f8e6b4'] },
    mist: { name: 'Brume', colors: ['#8fa6b8', '#f4fafd'] },
    music: { name: 'Musique', colors: ['#3a66cf', '#ffe28f'] },
    metal: { name: 'Métal', colors: ['#7f8b98', '#ffffff'] }
  };
  const ENDINGS = { none: 'Aucun', explosion: 'Explosion', wave: 'Onde', heal: 'Soin', bind: 'Entrave', summon: 'Invocation', vanish: 'Disparition', mark: 'Trace au sol', bless: 'Bénédiction', shatter: 'Rupture', target: 'Cible marquée', pull: 'Aspiration', ash: 'Cendres', freeze: 'Congélation', petrify: 'Pétrification', sleep: 'Sommeil', dazzle: 'Éblouissement', corrupt: 'Corruption', slash: 'Tranchage' };
  // Rangement des choix : [nom de la famille, clés]. Ce qui n'y figure pas vient en tête, sans titre.
  const FAMILIES = {
    form: [['Attaque', ['projectile', 'volley', 'ray', 'chain', 'tether', 'cone', 'crescent', 'weapon']], ['Zone', ['circle', 'square', 'wall', 'dome', 'sky', 'rain', 'vortex', 'cloud']], ['Soi et déplacement', ['aura', 'guardians', 'self', 'teleport']]],
    matter: [['Éléments', ['fire', 'ice', 'lightning', 'thunder', 'water', 'wind', 'mist']], ['Minéral', ['stone', 'sand', 'crystal', 'metal']], ['Nature et corps', ['brambles', 'web', 'tentacles', 'insects', 'poison', 'blood']], ['Magie', ['arcane', 'force', 'light', 'shadow', 'mind', 'spirit', 'music']]],
    ending: [['Choc', ['explosion', 'wave', 'shatter', 'slash', 'dazzle', 'ash']], ['Aide', ['heal', 'bless']], ['Contrôle', ['bind', 'target', 'pull', 'mark']], ['Altération', ['freeze', 'petrify', 'sleep', 'corrupt']], ['Passage', ['summon', 'vanish']]]
  };
  // Sorts connus, prêts à lancer : [nom du SRD 5.2.1, forme, matière, effet final, taille, durée, couleur, manches, anglais, concentration, effet du sort posé].
  // `en`, ici et dans MATTERS : mot qui a déjà un autre sens dans l'interface (la Force d'un héros, soigner).
  const PRESETS = [
    ['Attaque', [['Boule de feu', 'projectile', 'fire', 'explosion', 8, 2], ['Projectile magique', 'volley', 'force', 'none', 2, 1], ['Rayon ardent', 'volley', 'fire', 'explosion', 1, 1], ['Éclair', 'ray', 'lightning', 'none', 3, 1], ['Désintégration', 'ray', 'force', 'ash', 2, 1, '#5fd13a']]],
    ['Foudre et ciel', [['Chaîne d’éclairs', 'chain', 'lightning', 'explosion', 2, 1], ['Appel de la foudre', 'sky', 'lightning', 'explosion', 3, 1], ['Rayon de lune', 'sky', 'light', 'none', 2, 5, '#a9c4ff', 10, undefined, true, { damage: '2d10', save: 'CON', half: true }], ['Colonne de flamme', 'sky', 'fire', 'explosion', 4, 2], ['Vague tonnante', 'square', 'thunder', 'wave', 3, 1]]],
    ['Protection et soin', [['Bouclier', 'dome', 'force', 'none', 2, 2, null, 1], ['Bénédiction', 'chain', 'light', 'bless', 1, 1], ['Soins', 'circle', 'light', 'heal', 2, 2, null, 0, 'Cure Wounds'], ['Contresort', 'ray', 'arcane', 'shatter', 2, 1], ['Globe d’invulnérabilité', 'dome', 'arcane', 'none', 4, 6, null, 10, undefined, true]]],
    ['Contrôle et présence', [['Esprits gardiens', 'guardians', 'spirit', 'none', 6, 10, null, 20, undefined, true, { damage: '3d8', save: 'WIS', half: true, slow: true, foes: true }], ['Arme spirituelle', 'weapon', 'light', 'none', 2, 3, null, 10, undefined, true], ['Toile d’araignée', 'square', 'web', 'bind', 4, 4, null, 20, undefined, true, { effect: 'restrained', save: 'DEX', slow: true }], ['Marque du chasseur', 'projectile', 'blood', 'target', 2, 3], ['Foulée brumeuse', 'teleport', 'wind', 'vanish', 2, 1]]],
    ['Zones qui agissent', [['Mur de feu', 'wall', 'fire', 'none', 12, 4, null, 10, undefined, true, { damage: '5d8', save: 'DEX', half: true }], ['Barrière de lames', 'wall', 'metal', 'none', 12, 4, null, 20, undefined, true, { damage: '6d10', save: 'DEX', half: true, slow: true }], ['Brume mortelle', 'cloud', 'poison', 'none', 8, 4, null, 20, undefined, true, { damage: '5d8', save: 'CON', half: true }], ['Fléau d’insectes', 'cloud', 'insects', 'none', 8, 4, null, 20, undefined, true, { damage: '4d10', save: 'CON', half: true, slow: true }], ['Tentacules noirs', 'square', 'tentacles', 'bind', 4, 4, null, 10, undefined, true, { damage: '3d6', effect: 'restrained', save: 'STR', slow: true }], ['Graisse', 'square', 'sand', 'none', 2, 2, '#7a6a3a', 10, undefined, false, { effect: 'prone', save: 'DEX', slow: true }]]]
  ].map(([family, spells]) => [family, spells.map(([name, form, matter, ending, size, duration, color = null, rounds = 0, en, concentration = false, acts]) => ({ name, en, form, matter, ending, size, duration, color, rounds, ...(concentration && { concentration }), ...(acts && { acts }) }))]);
  const MAX_TARGETS = 4; // cibles d'une chaîne
  const SIZE = [1, 12], DURATION = [1, 10], ROUNDS = [0, 20]; // cases, secondes, manches
  /** Formes qui peuvent rester sur la carte plusieurs manches. Les autres ne font que passer. */
  const LASTING = ['circle', 'square', 'wall', 'dome', 'sky', 'rain', 'vortex', 'cloud', 'weapon', 'aura', 'guardians', 'self'];
  const MAX_SPELLS = 40, MAX_NAME = 60;
  /** Sort tel qu'il naît, sans aucun réglage : un cercle de runes neutre. */
  const NEUTRAL = Object.freeze({ name: '', form: 'circle', matter: 'none', ending: 'none', color: null, size: 3, duration: 2, rounds: 0, imageUrl: null });
  // Effet d'un sort posé : { damage, save, dc, half, effect, slow, foes }. Rien n'est gardé de ce qui ne sert pas.
  const SAVES = ['DEX', 'STR', 'CON', 'WIS', 'INT', 'CHA'];
  const EFFECTS = ['prone', 'restrained', 'poisoned', 'blinded', 'frightened', 'charmed', 'paralyzed', 'asleep', 'burning', 'cursed', 'confused'];
  const DC = [1, 40], DAMAGE = /^\d{1,3}(d\d{1,3})?([+-]\d{1,3}(d\d{1,3})?){0,6}$/;
  function readActs(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const damage = typeof raw.damage === 'string' && raw.damage.length <= 40 && DAMAGE.test(raw.damage) ? raw.damage : '', effect = EFFECTS.includes(raw.effect) ? raw.effect : null, slow = raw.slow === true;
    if (!damage && !effect && !slow) return null;
    const save = (damage || effect) && SAVES.includes(raw.save) ? raw.save : null;
    return {
      ...(damage && { damage }), ...(effect && { effect }), ...(slow && { slow }), ...(raw.foes === true && { foes: true }),
      ...(save && { save, ...(Number.isInteger(raw.dc) && raw.dc >= DC[0] && raw.dc <= DC[1] && { dc: raw.dc }), ...(damage && raw.half === true && { half: true }) })
    };
  }
  const COLOR = /^#[0-9a-f]{6}$/i;
  /** Formes lancées sur soi : elles n'ont pas de cible à viser. */
  const needsAim = form => !['aura', 'self', 'guardians'].includes(form);

  /** Ne garde que des réglages connus. Une valeur absente ou étrangère reprend celle de `base`. */
  function readParts(input, base = NEUTRAL) {
    const raw = input && typeof input === 'object' ? input : {};
    const among = (key, choices) => (Object.hasOwn(choices, raw[key]) ? raw[key] : base[key]);
    const within = (key, [min, max]) => (Number.isInteger(raw[key]) && raw[key] >= min && raw[key] <= max ? raw[key] : base[key]);
    const form = among('form', FORMS), rounds = LASTING.includes(form) ? within('rounds', ROUNDS) : 0, acts = rounds > 0 ? readActs(raw.acts === undefined ? base.acts : raw.acts) : null;
    return {
      form, matter: among('matter', MATTERS), ending: among('ending', ENDINGS),
      color: raw.color === null || COLOR.test(raw.color) ? raw.color : base.color,
      size: within('size', SIZE), duration: within('duration', DURATION), rounds,
      // Elle n'a de sens que pour un sort qui reste.
      ...(rounds > 0 && (typeof raw.concentration === 'boolean' ? raw.concentration : base.concentration) && { concentration: true }),
      ...(acts && { acts })
    };
  }
  const CASE = 50;
  /** Le pion `token` est-il dans ce sort posé, ou le traverse-t-il en venant de `from` ? `at` : centre du sort. Le bord d'un pion ne suffit pas. */
  function covers(spell, token, { from = token, at = spell } = {}) {
    const half = (Number(token.size) || 40) / 2, margin = Math.max(half / 2, half - 10), radius = spell.size * CASE / 2;
    const a = { x: from.x - at.x, y: from.y - at.y }, b = { x: token.x - at.x, y: token.y - at.y };
    if (!['wall', 'square'].includes(spell.form)) {
      const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy, t = long ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / long)) : 0;
      return Math.hypot(a.x + dx * t, a.y + dy * t) <= radius + margin;
    }
    // Dans le repère du sort, le trajet est coupé par les quatre bords.
    const cos = Math.cos(spell.angle || 0), sin = Math.sin(spell.angle || 0), turn = p => [p.x * cos + p.y * sin, p.y * cos - p.x * sin];
    const p = turn(a), q = turn(b), sides = [(spell.form === 'wall' ? 10 : radius) + margin, radius + margin];
    let enter = 0, leave = 1;
    for (const i of [0, 1]) {
      const move = q[i] - p[i];
      if (!move) { if (Math.abs(p[i]) > sides[i]) return false; continue; }
      const cuts = [(-sides[i] - p[i]) / move, (sides[i] - p[i]) / move];
      enter = Math.max(enter, Math.min(...cuts));
      leave = Math.min(leave, Math.max(...cuts));
    }
    return enter <= leave;
  }
  /** Ce sort ralentit-il ce héros ? `slow` : tel que le serveur le dit à un joueur. */
  const slowsHero = (spell, token) => (spell.slow === true || Boolean(spell.acts?.slow && !(spell.acts.foes && spell.by?.slot !== undefined))) && !(!needsAim(spell.form) && spell.tokenId === token.id);
  const mix = (hex, other, k) => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + parseInt(other.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
  /** Les deux tons à employer : ceux de la matière, ou la couleur choisie et sa version claire. */
  const colorsOf = spell => (spell.color ? [spell.color, mix(spell.color, '#ffffff', 0.7)] : MATTERS[spell.matter].colors);
  const describe = spell => [FORMS[spell.form], spell.matter !== 'none' && MATTERS[spell.matter].name.toLowerCase(), spell.ending !== 'none' && ENDINGS[spell.ending].toLowerCase()].filter(Boolean).join(', ');
  return { FORMS, MATTERS, ENDINGS, FAMILIES, PRESETS, MAX_TARGETS, SIZE, DURATION, ROUNDS, LASTING, MAX_SPELLS, MAX_NAME, NEUTRAL, SAVES, EFFECTS, DC, needsAim, readActs, covers, slowsHero, readParts, colorsOf, describe, mix };
});
