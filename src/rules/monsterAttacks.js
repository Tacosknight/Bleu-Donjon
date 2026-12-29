'use strict';
// Attaques d'un monstre : celles de son bloc 5E, lues telles quelles, puis de quoi en faire au moins trois.
// Les chiffres sont toujours lus dans le texte anglais, où 5 pieds font une case ; le nom et le texte suivent la langue.
const srd = require('./srd');
const Rules = require('../../public/js/shared/sheet-rules');
const { average, diceFor, strengthOf, chains } = require('../../public/js/shared/own-attacks');
const { attacks: ADDED, bodies: BODIES, creatures: BODY_OF } = require('../data/monster-attacks.json');

const LEAST = 3, CHARGED_FROM = 2; // attaques au moins ; indice de danger à partir duquel l'une d'elles se charge
const SAVES = { Strength: 'STR', Dexterity: 'DEX', Constitution: 'CON', Intelligence: 'INT', Wisdom: 'WIS', Charisma: 'CHA' };
const ABILITIES = Object.values(SAVES);
const EFFECTS = { Prone: 'prone', Restrained: 'restrained', Grappled: 'restrained', Poisoned: 'poisoned', Blinded: 'blinded', Charmed: 'charmed', Frightened: 'frightened', Paralyzed: 'paralyzed', Petrified: 'paralyzed', Stunned: 'paralyzed', Unconscious: 'asleep', Incapacitated: 'confused' };
const SECTIONS = { Actions: 'actions', 'Bonus Actions': 'bonus', Reactions: 'reactions', 'Legendary Actions': 'legendary' };
const HIT = /^([^:.]{4,40}): ?\+(\d+)/, SAVE = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+)/;
const HARMLESS = /^(Heart Sight|Deflect Missile)/; // un jet, mais pas une attaque
const cells = feet => Math.max(1, Math.round(Number(feet) / 5));
const TYPES = 'Bludgeoning|Piercing|Slashing|Acid|Cold|Fire|Force|Lightning|Necrotic|Poison|Psychic|Radiant|Thunder';

// Geste joué sur la carte, d'après le nom anglais : le premier qui convient.
const ACTS = [
  ['web', /\bweb\b|rope|infernal chain/i], ['swallow', /swallow|engulf/i], ['swarm', /^(bites|beaks|swarm)/i], ['gaze', /gaze|glare|visage|dominate|charm|panache|mockery|banish|giggling|consume memories|weight of years|nightmare$|scare|possession|command|corrupting/i],
  ['shoot', /bow\b|crossbow|pistol|spike|spittle|dart|burst$.*thorn|thorn burst|hail of bark|bone bow/i], ['throw', /rock|boulder|toss|lob|javelin|harpoon|hammer throw|launch|fling/i],
  ['tentacle', /tentacle|pseudopod|slime|whip|vine|tendril|snake hair|^chain$|beard/i], ['grip', /constrict|crush$|smother|attach|grab|grapple|pummel/i], ['tail', /tail$|tail stinger/i], ['sting', /sting|proboscis/i],
  ['bite', /bite|beak|kiss|gouge/i], ['roar', /roar|moan|screech|bellow|cacophony|war cry|horror nimbus|luring/i], ['charge', /charge|leap|swoop/i], ['gore', /gore|\bram\b|tusk|horn$/i], ['stomp', /hooves|trample/i],
  ['burst', /thunderclap|cloud|miasma|spores|ink|storm$|cold gale|freezing|scorching|disrupt life|holy burst|radiant teleport|whirlwind|vortex|whelm|lightning storm|insects/i],
  ['bolt', /arcane burst|eldritch|\bray\b|hurl flame|flame$|bolt|lightning strike|thundercloud|thunderbolt|wisp|poison burst|slaying|negative energy|^shock$/i],
  ['claw', /claw|talon|rend|scratch|shred|pincer|rake|foreleg|grasping hands/i], ['touch', /touch|drain|swipe|burn$|life|grave strike/i],
  ['blade', /sword|blade|scimitar|axe|sickle|glaive|slash$|arm$|dagger/i], ['thrust', /spear|pike|rapier|fork|lance/i], ['slam', /slam|fist|mace|club|hammer|cudgel|morningstar|staff|bash|pummel/i], ['touch', /antennae/i]
];
const actOf = (name, zone) => (zone === 'cone' && !/visage|gaze/i.test(name) ? (/roar|bellow/i.test(name) ? 'roar' : 'breath') : zone === 'line' ? 'ray' : ACTS.find(([, pattern]) => pattern.test(name))?.[0]);

/** Attaque écrite dans le bloc, ou null si l'entrée n'en est pas une. `text` : anglais. */
function readEntry({ name, text }, section) {
  const hit = HIT.exec(text), save = !hit && SAVE.exec(text);
  if ((!hit && !save) || HARMLESS.test(name)) return null;
  const bare = name.replace(/ \(.*/, ''), damage = srd.damageIn(text) || /(?:Hit|Failure): (\d+) [A-Z]/.exec(text)?.[1] || '';
  const attack = { id: bare.toLowerCase().replace(/[^a-z]+/g, '_'), section, kind: hit ? 'hit' : 'save', damage, type: new RegExp(`(${TYPES}) damage`).exec(text)?.[1].toLowerCase() || null, shape: 'single', range: 1 };
  if (hit) {
    const reach = /reach (\d+) ft/.exec(text), range = /range (\d+)(?:\/(\d+))? ft/.exec(text);
    Object.assign(attack, { bonus: Number(hit[2]), range: cells(range?.[1] || reach?.[1] || 5), ...(range?.[2] && { far: cells(range[2]) }), ...(range && !reach && { ranged: true }), ...(range && reach && { reach: cells(reach[1]) }) });
  } else {
    const rule = text.slice(save.index), cone = /(\d+)-foot Cone/.exec(rule), line = /(\d+)-foot-long, (\d+)-foot-wide Line/.exec(rule), around = /(\d+)-foot Emanation/.exec(rule);
    const disc = /(\d+)-foot-radius(?:, \d+-foot-high)? (?:Sphere|Cylinder)/.exec(rule), far = /within (\d+) feet/.exec(rule.split('Failure')[0]) || /within (\d+) feet/.exec(text);
    Object.assign(attack, { save: SAVES[save[1]], dc: Number(save[2]), ...(/Success: Half damage/.test(rule) && { half: true }) },
      cone ? { shape: 'cone', range: cells(cone[1]), arc: 60 } : line ? { shape: 'line', range: cells(line[1]), width: cells(line[2]) } : around ? { shape: 'ring', range: cells(around[1]) }
        : disc ? { shape: 'disc', radius: cells(disc[1]), range: cells(far?.[1] || 60) } : { range: cells(far?.[1] || 5) });
  }
  const effect = [...text.slice(text.search(/Hit:|Failure:/)).matchAll(/has the (\w+)(?:(?:,| and) (\w+))* condition/g)].map(match => EFFECTS[match[1]]).find(Boolean);
  const again = /Recharge (\d)/.exec(name), uses = /\((\d+)\/Day\b/.exec(name);
  return { ...attack, act: actOf(bare, attack.shape), ...(effect && { effect }), ...(again && { charged: true, recharge: Number(again[1]) }), ...(uses && { uses: Number(uses[1]) }) };
}

// Les deux langues ne rangent pas les entrées dans le même ordre : une attaque se reconnaît à ses chiffres et à ses types de dégâts.
const WORDS = {
  en: { hit: HIT, save: /^[A-Z][a-z]+ Saving Throw/, dc: /DC (\d+)/, ranged: /^Ranged/, types: Object.fromEntries(TYPES.split('|').map(type => [type, new RegExp(`${type} damage`)])) },
  fr: { hit: HIT, save: /^JS/, dc: /DD (\d+)/, ranged: /^À distance/, types: { Bludgeoning: /contondant/i, Piercing: /perforant/i, Slashing: /tranchant/i, Acid: /acide/i, Cold: /froid/i, Fire: /feu/i, Force: /dégâts de force/i, Lightning: /foudre/i, Necrotic: /nécrotique/i, Poison: /poison/i, Psychic: /psychique/i, Radiant: /radiant/i, Thunder: /tonnerre/i } }
};
function signature(text, language) {
  const { hit, save, dc, ranged, types } = WORDS[language], bonus = hit.exec(text)?.[2], dice = (text.match(/\d+d\d+(?: ?[+−-] ?\d+)?/g) || []).map(part => part.replace(/ /g, '').replace('−', '-')).sort();
  return [bonus ? `+${bonus}` : save.test(text) ? 'jet' : 'texte', bonus ? '' : dc.exec(text)?.[1], ranged.test(text), dice, Object.keys(types).filter(type => types[type].test(text))].join('|');
}
/** Entrée de la langue affichée qui correspond à celle-ci ; à égalité de chiffres, les types de dégâts départagent. */
function twin(entry, list, language) {
  if (language === 'en') return entry;
  const wanted = signature(entry.text, 'en'), numbers = key => key.slice(0, key.lastIndexOf('|')), near = list.filter(({ text }) => numbers(signature(text, language)) === numbers(wanted));
  return near.length > 1 ? near.find(({ text }) => signature(text, language) === wanted) : near[0];
}

// Taille des zones, en cases, selon celle de la créature.
const SPAN = { cone: [2, 3, 4, 6, 8], line: [4, 6, 8, 12, 16], around: [1, 2, 2, 3, 4], spot: [1, 1, 2, 3, 4] };
/** Attaque ajoutée, réglée pour cette créature. `base` : { damage, type, bonus, reach, size, dcOf }. */
function made(id, base, language) {
  const { fr, en, text, act, save, by, zone, range, type, effect, charged } = ADDED[id], size = Math.max(0, Math.min(4, base.size));
  const target = base.damage * strengthOf(ADDED[id]), span = SPAN[zone]?.[size];
  const shape = { cone: { shape: 'cone', range: span, arc: 60 }, line: { shape: 'line', range: span, width: size > 2 ? 2 : 1 }, around: { shape: 'ring', range: span }, spot: { shape: 'disc', radius: span, range: range || 6 } }[zone] || { shape: 'single', range: Math.max(range || 1, base.reach) };
  return {
    id, added: true, section: 'actions', name: language === 'en' ? en : fr, text: text[language === 'en' ? 'en' : 'fr'], act, kind: save ? 'save' : 'hit', ...(save ? { save, dc: base.dcOf(by) } : { bonus: base.bonus }),
    ...shape, damage: diceFor(target, base.flat), type: type === 'own' ? base.type || 'bludgeoning' : type, ...(effect && { effect }), ...(charged && { charged: true })
  };
}
/** Complète une liste : d'abord les gestes que la créature n'a pas, puis une attaque chargée si elle est redoutable. */
function complete(list, body, base, language, needsCharge) {
  const { base: first, extra } = BODIES[body], acts = new Set(list.map(({ act }) => act)), names = new Set(list.map(({ name }) => name.toLowerCase())), all = [...list];
  const free = (list.length ? extra : [first, ...extra]).filter(id => !names.has(ADDED[id][language === 'en' ? 'en' : 'fr'].toLowerCase()) && !list.some(item => item.id === id));
  const order = [...free.filter(id => !acts.has(ADDED[id].act)), ...free.filter(id => acts.has(ADDED[id].act))];
  while (all.length < LEAST && order.length) all.push(made(order.shift(), base, language));
  if (needsCharge && !all.some(item => item.charged)) { const id = order.find(key => ADDED[key].charged); if (id) all.push(made(id, base, language)); }
  return all;
}

const COUNTS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }, NUMBER = Object.keys(COUNTS).join('|');
/**
 * Suite décrite par « Multiattack », en anglais : [{ any, count }], `any` étant les attaques au choix. `ids` : nom anglais → identifiant.
 * Seule la première possibilité est lue ; ce qui ne s'enchaîne pas (un souffle, un sort) reste au rappel écrit.
 */
function groupsOf(text, ids) {
  const first = text.split(/, or it makes| or uses | It can replace/)[0].replace(/if (?:it|available).*$/, ''), groups = [];
  const named = words => words.replace(/^either /, '').split(/, or | or |, and | and |, /).map(name => ids.get(name.trim())).filter(Boolean);
  const push = (any, count) => { if (any.length) groups.push({ any, count }); };
  const every = new RegExp(`(${NUMBER}) (?:other )?attacks, using ([^.]+?)(?: in any combination|$)|(${NUMBER}) ([A-Z][\\w’ -]*?) attacks?|as many ([A-Z]\\w+) attacks|uses ([^.]+?)(?=, and (?:it )?(?:makes|uses)|$|\\.)`, 'g');
  for (const [, many, choice, number, what, heads, use] of first.matchAll(every)) {
    if (many) push(named(choice), COUNTS[many]);
    else if (number) push(named(what), COUNTS[number]);
    else if (heads) push(named(heads), 5); // une hydre a cinq têtes
    else push(named(use.replace(/ twice$/, '')), / twice$/.test(use) ? 2 : 1);
  }
  return groups;
}

const known = new Map();
/** Attaques d'une créature 5E : { body, attacks, multi, groups }. `multi` : le rappel de ses attaques multiples ; `groups` : la même chose, prête à lancer. */
async function creatureAttacks(id, language) {
  const lang = srd.languageOf(language), key = `${lang}|${id}`;
  if (known.has(key)) return known.get(key);
  const [source, shown] = await Promise.all([srd.find('creatures', id, 'en'), srd.find('creatures', id, lang)]), list = [], pb = Number(/PB \+(\d+)/.exec(source.challenge)?.[1]) || 2;
  let multi = null, chained = '';
  const ids = new Map();
  source.sections.forEach((section, at) => section.list.forEach(entry => {
    const others = shown.sections[at].list;
    if (section.name === 'Traits') return;
    if (/^Multiattack/.test(entry.name)) { chained = entry.text; multi = others.find(({ name }) => /^(Multiattack|Attaques multiples)/.test(name))?.text.replace(/\*\*/g, '') || null; return; }
    const attack = readEntry(entry, SECTIONS[section.name]);
    if (!attack) return;
    const { name, text } = twin(entry, others, lang), key = list.some(item => item.id === attack.id) ? `${attack.id}_${list.length}` : attack.id;
    list.push({ ...attack, id: key, name, text: text.replace(/\*\*/g, '') });
    if (chains(list.at(-1)) && !ids.has(entry.name.replace(/ \(.*/, ''))) ids.set(entry.name.replace(/ \(.*/, ''), key);
  }));
  // Elle se mesure à sa meilleure attaque ordinaire ; sans aucune attaque, elle ne fait presque pas mal.
  const usual = list.filter(item => item.damage && !item.charged && !item.uses && item.section === 'actions'), main = (usual.some(item => item.kind === 'hit') ? usual.filter(item => item.kind === 'hit') : usual).toSorted((a, b) => average(b.damage) - average(a.damage))[0];
  const mods = Object.fromEntries(ABILITIES.map((ability, i) => [ability, source.abilities[i][1]])), mightiest = Math.max(mods.STR, mods.DEX);
  const base = {
    damage: main ? average(main.damage) : 1, flat: Math.max(0, mightiest), type: main?.type, bonus: main?.bonus ?? Math.max(0, pb + mightiest), size: source.size,
    reach: Math.max(1, ...list.filter(item => item.kind === 'hit' && !item.ranged).map(item => item.reach || item.range)), dcOf: ability => 8 + pb + mods[ability]
  };
  const body = BODY_OF[id], ready = { body, multi, groups: groupsOf(chained, ids), force: { damage: base.damage, flat: base.flat, bonus: base.bonus, dc: 8 + pb + Math.max(...Object.values(mods)) }, attacks: complete(list, body, base, lang, crOf(source.cr) >= CHARGED_FROM) };
  known.set(key, ready);
  return ready;
}
const crOf = value => { const [top, bottom = 1] = String(value).split('/').map(Number); return top / bottom; };

// --- Monstres faits à la main -------------------------------------------------------------------
const MIGHT = { weak: { bonus: 3, damage: 4, dc: 11, flat: 1 }, medium: { bonus: 5, damage: 9, dc: 13, flat: 3 }, strong: { bonus: 7, damage: 16, dc: 15, flat: 4 }, dread: { bonus: 10, damage: 27, dc: 18, flat: 6 } };
const BODY_BY_ICON = { wolf: 'canine', troll: 'giant', dragon: 'dragon', fire: 'fire', imp: 'devil', statue: 'golem', orb: 'mind', bat: 'swarm', swamp: 'tree', acid: 'ooze', spider: 'spider', skeleton: 'corpse', ghost: 'spirit', goblin: 'goblin', priest: 'priest', mask: 'mage' };
const isFight = input => Object.hasOwn(BODIES, input?.body) && Object.hasOwn(MIGHT, input?.might);
/** Corps et force d'un monstre sans bloc 5E, devinés tant que le MJ ne les a pas choisis. */
const guess = ({ icon, maxHp }) => ({ body: BODY_BY_ICON[icon] || 'brute', might: !(maxHp > 20) ? 'weak' : maxHp <= 60 ? 'medium' : maxHp <= 140 ? 'strong' : 'dread' });
const sizeOf = token => [45, 90, 140, 190].findIndex(limit => (Number(token.size) || 40) < limit + 1) + 1 || 4;
function handAttacks({ body, might }, token, language) {
  const { dc, ...force } = MIGHT[might], size = sizeOf(token);
  return { body, might, multi: null, groups: [], force: MIGHT[might], attacks: complete([], body, { ...force, size, reach: size > 1 ? 2 : 1, dcOf: () => dc }, language, might !== 'weak') };
}
const bodies = language => Object.entries(BODIES).map(([id, body]) => [id, body[language === 'en' ? 'en' : 'fr']]).toSorted((a, b) => a[1].localeCompare(b[1], language));

// --- Le dé du héros -----------------------------------------------------------------------------
const SAVE_FIELD = { STR: 'sauv_for', DEX: 'sauv_dex', CON: 'sauv_con', INT: 'sauv_int', WIS: 'sauv_sag', CHA: 'sauv_cha' };
const ATTRIBUTE = { STR: 'force', DEX: 'dexterite', INT: 'intelligence', CHA: 'charisme' };
/** Classe d'armure écrite sur une fiche, ou null : le modèle classique n'en a pas. */
function armorClassOf(template, actor) { try { const ac = actor && Rules.numberOf(template, actor, 'ca'); return Number.isInteger(ac) ? ac : null; } catch { return null; } }
/**
 * Ce que le héros lance pour s'en sortir : { die, bonus, dc }. Contre un jet d'attaque, sa CA devient un bonus d'esquive :
 * d20 + (CA − 10) contre 12 + bonus du monstre, soit exactement les chances des règles officielles.
 */
function defenceOf(attack, template, hero) {
  const modifier = ability => { const score = hero?.attributes?.[ATTRIBUTE[ability]]; return Number.isFinite(score) ? Math.floor((score - 10) / 2) : 0; };
  if (attack.kind === 'hit') { const ac = armorClassOf(template, hero); return { die: 'dodge', bonus: Number.isInteger(ac) ? ac - 10 : modifier('DEX'), dc: attack.bonus + 12 }; }
  if (attack.save === 'PER') { const passive = hero ? Rules.amount(template, hero, 'perception') : null; return { die: 'perception', bonus: Number.isInteger(passive) ? passive - 10 : 0, dc: attack.dc }; }
  let bonus = null;
  const roll = hero && Rules.fieldAt(template, SAVE_FIELD[attack.save])?.roll;
  try { if (roll) bonus = Rules.calculate(Rules.expand(template, hero, roll).replace(/^1d20/, '0'), () => 0); } catch { /* modèle retouché : la caractéristique suffit */ }
  return { die: { DEX: 'dodge', STR: 'strength', CON: 'endurance' }[attack.save] || 'will', bonus: Number.isInteger(bonus) ? bonus : modifier(attack.save), dc: attack.dc };
}

module.exports = { creatureAttacks, handAttacks, guess, isFight, bodies, armorClassOf, defenceOf, average, strengthOf, MIGHT, ADDED, BODIES, BODY_OF };
