'use strict';

// Modèles de fiche : champs, calculs et jets. Partagé par le serveur et le navigateur.
// Un modèle décrit des champs ; une fiche (héros ou PNJ) n'en garde que les valeurs, par clé.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SheetRules = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const CLASSIC = 'bd-classique', GENERIC = 'bd-generique', FIVE = 'bd-5e', CREATURE = 'bd-5e-creature';
  const TYPES = { text: 'Texte', number: 'Nombre', counter: 'Compteur', check: 'Case à cocher', choice: 'Choix dans une liste', list: 'Lignes à remplir', calc: 'Valeur calculée', roll: 'Jet', portrait: 'Portrait' };
  // Champs reliés au reste de l'application : pion, initiative, pièges, anciennes fiches.
  const BINDS = {
    hp: { name: 'Points de vie du pion', types: ['counter'], keys: ['hp', 'maxHp'] },
    energy: { name: 'Énergie', types: ['counter'], keys: ['energy', 'maxEnergy'] },
    initiative: { name: 'Modificateur d’initiative', types: ['number', 'calc'] },
    perception: { name: 'Perception passive', types: ['number', 'calc'] },
    force: { name: 'Attribut Force', types: ['number'], attribute: true },
    dexterite: { name: 'Attribut Dextérité', types: ['number'], attribute: true },
    intelligence: { name: 'Attribut Intelligence', types: ['number'], attribute: true },
    charisme: { name: 'Attribut Charisme', types: ['number'], attribute: true }
  };
  // Noms qu'un filtre de sécurité ou une sauvegarde retirerait.
  const RESERVED = /^(?:password|access|auth|session|sessions|socketid|owner|ownerid|owners|snapshots|history|library|revision|generation|epoch|constructor|prototype|recoveryhash|invitations|savedrolls|identityid|secretnotes|gmnotes|notes|shown|action|total|whisper|visibility)$/;
  const KEY = /^[a-z][a-z0-9_]{0,39}$/;
  const validKey = key => typeof key === 'string' && KEY.test(key) && !RESERVED.test(key);
  function keyFor(label, taken = []) {
    let base = String(label || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 32) || 'champ';
    if (RESERVED.test(base)) base += '_fiche';
    let key = base;
    for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
    return key;
  }

  const fieldsOf = template => (template?.sections || []).flatMap(section => section.fields);
  const fieldAt = (template, key) => fieldsOf(template).find(field => field.key === key);
  const boundTo = (template, bind) => fieldsOf(template).find(field => field.bind === bind);
  const defaultOf = field => {
    if (field.type === 'number') return field.default ?? 0;
    if (field.type === 'counter') return { value: field.default ?? 0, max: field.defaultMax ?? field.default ?? 0 };
    if (field.type === 'check') return false;
    if (field.type === 'choice') return field.options[0] ?? '';
    return field.type === 'list' ? [] : field.type === 'portrait' ? null : '';
  };
  /** Valeur enregistrée, sinon celle du modèle. Un ancien héros garde ses PV et attributs à leur place d'origine. */
  function stored(field, actor) {
    const bind = BINDS[field.bind];
    if (field.type === 'portrait') return actor.portraitUrl || null;
    if (bind?.keys) return { value: Number(actor[bind.keys[0]]) || 0, max: Number(actor[bind.keys[1]]) || 0 };
    if (bind?.attribute) return Number(actor.attributes?.[field.bind] ?? field.default ?? 8);
    const value = actor.values?.[field.key];
    return value === undefined || value === null ? defaultOf(field) : value;
  }

  /** Qui change ce champ : 'gm' le MJ seul, 'ask' le joueur avec son accord, 'free' le joueur seul. */
  const accessOf = field => (field.gm ? 'gm' : ['free', 'ask'].includes(field.access) ? field.access : ['text', 'portrait'].includes(field.type) ? 'free' : 'ask');
  /** Un joueur peut-il faire ce changement seul ? Perdre, dépenser, retirer, ou porter ce qu'on possède : toujours. */
  function freeChange(field, before, after) {
    if (accessOf(field) === 'free') return true;
    if (field.type === 'counter') return after.max === before.max && after.value <= before.value;
    if (field.type !== 'list') return JSON.stringify(before) === JSON.stringify(after);
    const bare = ({ worn, ...row }) => JSON.stringify(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1))), left = before.map(bare);
    return after.every(row => { const at = left.indexOf(bare(row)); if (at === -1) return false; left.splice(at, 1); return true; });
  }

  /** Range une valeur là où `stored` la lit. */
  function keep(field, actor, value) {
    const bind = BINDS[field.bind];
    if (field.type === 'portrait') actor.portraitUrl = value;
    else if (bind?.keys) { actor[bind.keys[0]] = value.value; actor[bind.keys[1]] = value.max; }
    else if (bind?.attribute) actor.attributes = { ...actor.attributes, [field.bind]: value };
    else actor.values = { ...actor.values, [field.key]: value };
  }

  /** Calcul entier : nombres, @champs, + − × ÷ et parenthèses. La division arrondit à l'inférieur. */
  function calculate(text, lookup) {
    const source = String(text).replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    let at = 0, depth = 0;
    const wrong = () => new Error(`Calcul incorrect : « ${text} ».`);
    const atom = () => {
      if (++depth > 60) throw wrong();
      let result;
      const sign = source[at];
      if (sign === '-' || sign === '+') { at++; result = (sign === '-' ? -1 : 1) * atom(); }
      else if (sign === '(') { at++; result = sum(); if (source[at++] !== ')') throw wrong(); }
      else {
        const match = /^(?:(\d{1,7})|@([a-z][a-z0-9_]*(?:\.max)?))/.exec(source.slice(at));
        if (!match) throw wrong();
        at += match[0].length;
        result = match[1] !== undefined ? Number(match[1]) : lookup(match[2]);
      }
      depth--;
      return result;
    };
    const product = () => {
      let result = atom();
      while (source[at] === '*' || source[at] === '/') {
        const divide = source[at++] === '/', other = atom();
        if (divide && other === 0) throw new Error('Division par zéro.');
        result = divide ? Math.floor(result / other) : result * other;
      }
      return result;
    };
    const sum = () => {
      let result = product();
      while (source[at] === '+' || source[at] === '-') result = source[at++] === '+' ? result + product() : result - product();
      return result;
    };
    const result = sum();
    if (at !== source.length || !Number.isFinite(result) || Math.abs(result) > 1e6) throw wrong();
    return result;
  }
  const refsIn = text => [...String(text || '').matchAll(/@([a-z][a-z0-9_]*)/g)].map(match => match[1]);

  /** Nombre que vaut un champ dans un calcul ou un jet. */
  function numberOf(template, actor, ref, trail = []) {
    const [key, part] = ref.split('.'), field = fieldAt(template, key);
    if (!field) throw new Error(`Champ inconnu : @${key}.`);
    if (trail.includes(key)) throw new Error(`Le calcul de « ${field.label} » tourne en rond.`);
    if (part && field.type !== 'counter') throw new Error(`@${ref} : seul un compteur a un maximum.`);
    if (field.type === 'calc') return calculate(field.formula, next => numberOf(template, actor, next, [...trail, key]));
    const value = stored(field, actor);
    if (field.type === 'counter') return part ? value.max : value.value;
    if (field.type === 'check') return value ? 1 : 0;
    if (field.type === 'number') return value;
    if (field.type === 'choice' && /^-?\d{1,6}$/.test(value)) return Number(value);
    throw new Error(`« ${field.label} » n’est pas un nombre.`);
  }
  /** Formule prête à lancer : `[calcul]` et `@champ` deviennent des nombres. */
  function expand(template, actor, formula) {
    const number = ref => numberOf(template, actor, ref);
    let ready = String(formula).replace(/\[([^\]]*)\]/g, (_all, text) => calculate(text, number))
      .replace(/@([a-z][a-z0-9_]*(?:\.max)?)/g, (_all, ref) => number(ref))
      .replace(/\s+/g, '').replace(/−/g, '-').replace(/[+-]{2,}/g, signs => (signs.split('-').length % 2 ? '+' : '-')).replace(/^\+/, '').replace(/(?<=.)[+-]0+(?=$|[+-])/g, '');
    // Les bonus qui se suivent n'en font plus qu'un : 1d20+3+2 s'écrit 1d20+5.
    for (let match; (match = /([+-]\d+)([+-]\d+)(?![\dd])/.exec(ready));) {
      const total = Number(match[1]) + Number(match[2]);
      ready = ready.slice(0, match.index) + (total ? `${total > 0 ? '+' : ''}${total}` : '') + ready.slice(match.index + match[0].length);
    }
    return ready;
  }
  const amount = (template, actor, bind) => {
    const field = boundTo(template, bind);
    if (!field) return null;
    try { return numberOf(template, actor, field.key); } catch { return null; }
  };

  // --- 5E : armure, emplacements de sorts, niveaux supérieurs ----------------------------------
  // Ce que porte un héros : la Dextérité compte en entier, jusqu'à 2, ou pas du tout.
  const WORN = { light: 'Armure légère', medium: 'Armure intermédiaire', heavy: 'Armure lourde', shield: 'Bouclier', other: 'Autre bonus' };
  /** Classe d'armure : la meilleure armure portée, sinon 10 + Dextérité, plus le meilleur bouclier et les autres bonus. */
  function armorClass(rows, dex) {
    const worn = rows.filter(row => row.worn), best = list => Math.max(...list);
    const suits = worn.filter(row => ['light', 'medium', 'heavy'].includes(row.kind)).map(({ kind, ac }) => ac + (kind === 'light' ? dex : kind === 'medium' ? Math.min(2, dex) : 0));
    const shields = worn.filter(row => row.kind === 'shield').map(row => row.ac);
    const total = (suits.length ? best(suits) : 10 + dex) + (shields.length ? best(shields) : 0) + worn.filter(row => row.kind === 'other').reduce((sum, row) => sum + row.ac, 0);
    return Math.max(0, Math.min(99, total));
  }
  const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
  const CASTERS = {
    Aucun: () => [],
    'Lanceur complet (barde, clerc, druide, ensorceleur, magicien)': level => FULL[level - 1],
    'Demi-lanceur (paladin, rôdeur)': level => FULL[Math.ceil(level / 2) - 1],
    Occultiste: level => { const slots = Array(Math.min(5, Math.ceil(level / 2))).fill(0); slots[slots.length - 1] = level < 2 ? 1 : level < 11 ? 2 : level < 17 ? 3 : 4; return slots; }
  };
  const BY_HAND = 'Réglage à la main', SLOT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9], slotKey = level => `empl_${level}`;
  /** Emplacements par niveau de sort, ou `null` si la fiche les laisse à la main. */
  const slotsFor = (caster, level) => (Object.hasOwn(CASTERS, caster) ? SLOT_LEVELS.map(at => CASTERS[caster](Math.max(1, Math.min(20, level)))[at - 1] || 0) : null);
  /** Jet d'un sort lancé `steps` niveaux au-dessus du sien. `up` : ce qu'il gagne à chaque niveau, « 1d6 » ou « 5 ». */
  function raise(roll, up, steps) {
    if (!up || !(steps > 0) || !roll) return roll;
    const [, count, , sides] = /^(\d+)(d(\d+))?$/.exec(up) || [];
    if (!count) return roll;
    if (!sides) return `${roll}+${count * steps}`;
    const first = /^(\d+)d(\d+)(?!\d)/.exec(roll);
    return first?.[2] === sides ? `${Number(first[1]) + count * steps}d${sides}${roll.slice(first[0].length)}` : `${roll}+${count * steps}d${sides}`;
  }

  // --- Modèles livrés ------------------------------------------------------------------
  const f = (key, label, type, more = {}) => ({ key, label, type, ...more });
  const mod = key => `[(@${key}-10)/2]`;
  const ABILITIES = [['force', 'Force', 'for'], ['dexterite', 'Dextérité', 'dex'], ['constitution', 'Constitution', 'con'], ['intelligence', 'Intelligence', 'int'], ['sagesse', 'Sagesse', 'sag'], ['charisme', 'Charisme', 'cha']];
  const SKILLS = [['Acrobaties', 'dex'], ['Arcanes', 'int'], ['Athlétisme', 'for'], ['Discrétion', 'dex'], ['Dressage', 'sag'], ['Escamotage', 'dex'], ['Histoire', 'int'], ['Intimidation', 'cha'], ['Intuition', 'sag'],
    ['Investigation', 'int'], ['Médecine', 'sag'], ['Nature', 'int'], ['Perception', 'sag'], ['Persuasion', 'cha'], ['Religion', 'int'], ['Représentation', 'cha'], ['Survie', 'sag'], ['Tromperie', 'cha']];
  const BUILTIN = [
    { id: CLASSIC, name: 'Bleu Donjon', builtin: true, sections: [
      { name: 'Attributs', fields: ['force', 'dexterite', 'intelligence', 'charisme'].map(key => f(key, BINDS[key].name.slice(9), 'number', { bind: key, gm: true, min: 1, max: 30, default: 8, roll: `1d20+${mod(key)}` })) },
      { name: 'État', fields: [f('pv', 'Points de vie', 'counter', { bind: 'hp', gm: true, default: 10 }), f('energie', 'Énergie', 'counter', { bind: 'energy', gm: true, default: 4 })] },
      { name: 'À propos', fields: [f('portrait', 'Portrait', 'portrait'), f('histoire', 'Histoire et notes', 'text', { multiline: true })] }
    ] },
    { id: GENERIC, name: 'Générique', builtin: true, sections: [
      { name: 'Identité', fields: [f('portrait', 'Portrait', 'portrait'), f('concept', 'Concept', 'text'), f('description', 'Description', 'text', { multiline: true })] },
      { name: 'État', fields: [f('sante', 'Santé', 'counter', { bind: 'hp', default: 10 }), f('reserve', 'Réserve', 'counter', { bind: 'energy', default: 3 }), f('initiative', 'Initiative', 'number', { bind: 'initiative', min: -20, max: 20 })] },
      { name: 'Traits', fields: [['corps', 'Corps'], ['esprit', 'Esprit'], ['social', 'Social']].map(([key, label]) => f(key, label, 'number', { min: -20, max: 100, roll: `1d20+@${key}` })) },
      { name: 'Compétences et actions', fields: [f('competences', 'Compétences', 'list', { rolls: true }), f('actions', 'Actions', 'list', { rolls: true })] },
      { name: 'Notes', fields: [f('carnet', 'Notes', 'text', { multiline: true })] }
    ] },
    { id: FIVE, name: '5E minimal', builtin: true, sections: [
      { name: 'Identité', fields: [f('portrait', 'Portrait', 'portrait'), f('classe', 'Classe', 'text', { access: 'ask' }), f('niveau', 'Niveau', 'number', { min: 1, max: 20, default: 1 }), f('px', 'Expérience (PX)', 'number', { min: 0, max: 999999, default: 0 }), f('espece', 'Espèce', 'text'), f('historique', 'Historique', 'text')] },
      { name: 'Caractéristiques', fields: [
        ...ABILITIES.map(([key, label]) => f(key, label, 'number', { min: 1, max: 30, default: 10, roll: `1d20+${mod(key)}`, ...(BINDS[key] && { bind: key }) })),
        ...ABILITIES.map(([key, label, short]) => f(`mod_${short}`, `Mod. ${label}`, 'calc', { formula: `(@${key}-10)/2` }))
      ] },
      { name: 'Combat', fields: [
        f('pv', 'Points de vie', 'counter', { bind: 'hp', default: 10 }), f('ca', 'Classe d’armure', 'number', { min: 0, max: 99, default: 10 }), f('vitesse', 'Vitesse (m)', 'number', { min: 0, max: 99, default: 9 }),
        f('initiative', 'Initiative', 'calc', { bind: 'initiative', formula: '@mod_dex' }), f('maitrise', 'Bonus de maîtrise', 'calc', { formula: '2+(@niveau-1)/4' }),
        f('perception_passive', 'Perception passive', 'calc', { bind: 'perception', formula: '10+@mod_sag+@perception*@maitrise' }),
        f('des_de_vie', 'Dés de vie', 'counter', { default: 1 }), f('mort_reussites', 'Mort : réussites', 'counter', { access: 'free', default: 0, defaultMax: 3 }), f('mort_echecs', 'Mort : échecs', 'counter', { access: 'free', default: 0, defaultMax: 3 }), f('mort', 'Jet contre la mort', 'roll', { formula: '1d20' }),
        f('protections', 'Armures et protections', 'list', { armor: true }),
        f('attaques', 'Attaques et dégâts', 'list', { rolls: true })
      ] },
      { name: 'Jets de sauvegarde', fields: ABILITIES.map(([, label, short]) => f(`sauv_${short}`, label, 'check', { roll: `1d20+@mod_${short}+[@sauv_${short}*@maitrise]` })) },
      { name: 'Compétences', fields: SKILLS.map(([label, short]) => { const key = keyFor(label); return f(key, label, 'check', { roll: `1d20+@mod_${short}+[@${key}*@maitrise]` }); }) },
      { name: 'Emplacements de sorts', fields: [f('lanceur', 'Type de lanceur', 'choice', { options: [...Object.keys(CASTERS), BY_HAND] }), ...SLOT_LEVELS.map(level => f(slotKey(level), `Niveau ${level}`, 'counter', { default: 0 }))] },
      { name: 'Magie et capacités', fields: [f('dd_sorts', 'DD des sorts', 'number', { min: 0, max: 99 }), f('sorts', 'Sorts', 'list', { rolls: true }), f('capacites', 'Capacités', 'text', { multiline: true, access: 'ask' })] },
      { name: 'Notes', fields: [f('carnet', 'Notes', 'text', { multiline: true })] }
    ] },
    // Les nombres d'une créature sont ceux de son bloc : rien n'est recalculé.
    { id: CREATURE, name: 'Créature 5E', builtin: true, sections: [
      { name: 'Identité', fields: [f('portrait', 'Portrait', 'portrait'), f('genre', 'Type', 'text'), f('danger', 'Facteur de puissance', 'text')] },
      { name: 'Combat', fields: [
        f('pv', 'Points de vie', 'counter', { bind: 'hp', default: 10 }), f('des_de_vie', 'Dés de vie', 'text'), f('ca', 'Classe d’armure', 'number', { min: 0, max: 99, default: 10 }), f('vitesse', 'Vitesse', 'text'),
        f('initiative', 'Initiative', 'number', { bind: 'initiative', min: -20, max: 40, roll: '1d20+@initiative' }), f('perception_passive', 'Perception passive', 'number', { bind: 'perception', min: 0, max: 99, default: 10 }),
        f('attaques', 'Attaques et dégâts', 'list', { rolls: true })
      ] },
      { name: 'Caractéristiques', fields: ABILITIES.map(([key, label]) => f(key, label, 'number', { min: 1, max: 30, default: 10, roll: `1d20+${mod(key)}`, ...(BINDS[key] && { bind: key }) })) },
      { name: 'Jets de sauvegarde', fields: ABILITIES.map(([, label, short]) => f(`sauv_${short}`, label, 'number', { min: -20, max: 40, roll: `1d20+@sauv_${short}` })) },
      { name: 'Actions', fields: [['traits', 'Traits'], ['actions', 'Actions'], ['bonus', 'Actions Bonus'], ['reactions', 'Réactions'], ['legendaires', 'Actions Légendaires']].map(([key, label]) => f(key, label, 'text', { multiline: true })) },
      { name: 'Détails', fields: [f('competences', 'Compétences', 'list', { rolls: true }), ...[['vulnerabilites', 'Vulnérabilités'], ['resistances', 'Résistances'], ['immunites', 'Immunités'], ['sens', 'Sens'], ['langues', 'Langues'], ['materiel', 'Matériel']].map(([key, label]) => f(key, label, 'text'))] },
      { name: 'Notes', fields: [f('carnet', 'Notes', 'text', { multiline: true })] }
    ] }
  ];
  const templateOf = (custom, id) => BUILTIN.find(t => t.id === id) || (custom || []).find(t => t.id === id) || null;
  /** Modèle d'une fiche. Sans modèle : un héros d'avant la v2.0. */
  const templateFor = (custom, actor) => templateOf(custom, actor?.templateId || CLASSIC) || templateOf(null, GENERIC);
  return { accessOf, freeChange, WORN, BY_HAND, SLOT_LEVELS, slotKey, slotsFor, armorClass, raise, CLASSIC, GENERIC, FIVE, CREATURE, TYPES, BINDS, BUILTIN, validKey, keyFor, fieldsOf, fieldAt, boundTo, defaultOf, stored, keep, calculate, refsIn, numberOf, expand, amount, templateOf, templateFor };
});
