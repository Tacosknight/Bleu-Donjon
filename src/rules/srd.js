'use strict';
// Contenu 5E (SRD 5.2.1, CC-BY-4.0) : lecture des fichiers fournis et passage vers une fiche.
// Les fichiers de src/data/srd viennent des PDF officiels, français et anglais, avec les mêmes identifiants.
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const gzip = promisify(require('node:zlib').gzip);
const { CREATURE } = require('../../public/js/shared/sheet-rules');

const LANGUAGES = ['fr', 'en'];
const KINDS = ['creatures', 'spells', 'items'];
const directory = path.join(__dirname, '../data/srd');
const languageOf = value => (LANGUAGES.includes(value) ? value : 'fr');

// Lus au premier usage seulement : une table qui ne joue pas en 5E n'en paie pas le prix.
const files = new Map(), indexes = new Map();
const once = (store, key, make) => {
  if (!store.has(key)) store.set(key, make().catch(error => { store.delete(key); throw error; }));
  return store.get(key);
};
const file = language => once(files, language, async () => {
  const raw = await fs.readFile(path.join(directory, `${language}.json`));
  return { raw, packed: await gzip(raw, { level: 9 }), etag: `"${createHash('sha256').update(raw).digest('base64url').slice(0, 24)}"` };
});
const index = language => once(indexes, language, async () => {
  const data = JSON.parse((await file(language)).raw);
  return Object.fromEntries(KINDS.map(kind => [kind, new Map(data[kind].map(entry => [entry.id, entry]))]));
});
async function find(kind, id, language) {
  const entry = KINDS.includes(kind) && (await index(languageOf(language)))[kind].get(id);
  if (!entry) throw new Error('Contenu 5E introuvable.');
  return entry;
}

// --- Créature -> fiche de PNJ ---------------------------------------------------------------
const WORDS = {
  fr: {
    damage: name => `${name}, dégâts`, healing: name => `${name}, soins`, twoHands: name => `${name} à deux mains`, save: ability => `Sauvegarde de ${ability}`,
    sections: { Traits: 'traits', Actions: 'actions', 'Actions Bonus': 'bonus', 'Réactions': 'reactions', 'Actions Légendaires': 'legendaires' }
  },
  en: {
    damage: name => `${name}, damage`, healing: name => `${name}, healing`, twoHands: name => `${name}, two-handed`, save: ability => `${ability} save`,
    sections: { Traits: 'traits', Actions: 'actions', 'Bonus Actions': 'bonus', Reactions: 'reactions', 'Legendary Actions': 'legendaires' }
  }
};
const HIT = /^[^:.]{4,40}: ?\+(\d+)/; // « Corps à corps : +9 », « Melee Attack Roll: +9 »
const DICE = /\d+ \((\d+d\d+(?: ?[+−-] ?\d+)?)\)/g;
const tidy = dice => dice.replace(/ /g, '').replace('−', '-');
const short = (text, max) => {
  const flat = text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1), stop = cut.lastIndexOf('. ');
  return stop > max / 3 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};
/** Dégâts de la première phrase chiffrée : « 12 (2d6 + 5) … plus 4 (1d8) … ». Une variante (« ou ») n'est pas ajoutée. */
function damageIn(text) {
  const sentence = text.replace(/—or [^—]+—|, ou \d+ \([^)]*\)[^,]*,(?= plus)/g, ' ').split(/\. (?=[A-ZÀ-Þ])/).find(part => /\d+ \(\d+d\d+/.test(part) && /dégâts|damage/i.test(part));
  if (!sentence) return '';
  const found = [];
  let end = null;
  for (const match of sentence.matchAll(DICE)) {
    if (end !== null && !/\bplus\b/.test(sentence.slice(end, match.index))) break;
    found.push(tidy(match[1]));
    end = match.index + match[0].length;
  }
  return found.join('+');
}
/** Lignes à lancer : le jet d'attaque, puis les dégâts. */
function attackRows(creature, language) {
  const rows = [], { sections } = WORDS[language];
  // Les actions d'abord : ce sont elles qu'on lance à chaque tour.
  const ordered = [...creature.sections].sort((a, b) => (sections[a.name] === 'traits') - (sections[b.name] === 'traits'));
  for (const { list } of ordered) for (const { name, text } of list) {
    const hit = HIT.exec(text), damage = damageIn(text);
    if (hit) rows.push({ name, note: short(text, 600), roll: `1d20+${hit[1]}` });
    if (damage) rows.push({ name: WORDS[language].damage(name), note: hit ? '' : short(text, 600), roll: damage });
  }
  return rows;
}
const ICONS = { beast: 'wolf', monstrosity: 'troll', humanoid: 'person', dragon: 'dragon', elemental: 'fire', fiend: 'imp', celestial: 'blessed', giant: 'troll', construct: 'statue', aberration: 'orb', fey: 'elf', swarm: 'bat', plant: 'swamp', ooze: 'acid', undead: 'skull' };
const NAMED = [['spider', 'spider'], ['bat', 'bat'], ['skeleton', 'skeleton'], ['zombie', 'skeleton'], ['ghost', 'ghost'], ['specter', 'ghost'], ['wraith', 'ghost'], ['goblin', 'goblin'], ['priest', 'priest'], ['mage', 'mask'], ['archmage', 'mask']];
const SIZES = [40, 40, 90, 140, 190];
/** PNJ prêt à ranger : la fiche « Créature 5E » remplie depuis le bloc de la créature. */
function creatureNpc(creature, language) {
  const { sections } = WORDS[language], [str, dex, con, int, wis, cha] = creature.abilities;
  const words = creature.id.split('-');
  const values = {
    genre: creature.type, danger: creature.challenge, constitution: con[0], sagesse: wis[0], ca: creature.ac, vitesse: creature.speed,
    initiative: creature.init, perception_passive: creature.passive, des_de_vie: creature.hd,
    ...Object.fromEntries(['for', 'dex', 'con', 'int', 'sag', 'cha'].map((key, at) => [`sauv_${key}`, creature.abilities[at][2]])),
    competences: [...(creature.skills || '').matchAll(/([^,;+−-]+) ([+−-]\d+)/g)].map(([, name, bonus]) => ({ name: name.trim(), note: '', roll: `1d20${bonus.replace('−', '-')}` })),
    sens: creature.senses || '', langues: creature.lang || '', materiel: creature.gear || '', vulnerabilites: creature.vuln || '', resistances: creature.res || '', immunites: creature.imm || '',
    attaques: attackRows(creature, language)
  };
  for (const { name, intro, list } of creature.sections) {
    values[sections[name]] = [intro, ...list.map(entry => `${entry.name}. ${entry.text.replace(/\*\*/g, '')}`)].filter(Boolean).join('\n\n');
  }
  return {
    name: creature.name, folder: '', templateId: CREATURE, srd: creature.id, icon: NAMED.find(([word]) => words.includes(word))?.[1] || ICONS[creature.kind] || 'pawn', color: '#dc2626',
    size: SIZES[creature.size], hp: creature.hp, maxHp: creature.hp, attributes: { force: str[0], dexterite: dex[0], intelligence: int[0], charisme: cha[0] }, values
  };
}

// --- Sort ou objet -> héros --------------------------------------------------------------------
// Les jets citent les champs de la fiche 5E : ils suivent le niveau et les caractéristiques du héros.
const SPELL_ATTACK = '1d20+[@dd_sorts-8]', SPELL_MOD = '[@dd_sorts-8-@maitrise]';
const HIGHER = /^\*\*(?:Emplacement de niveau|Amélioration de sort|Using a Higher|Cantrip Upgrade)/;
const plain = text => text.filter(part => !HIGHER.test(part) && !part.startsWith('|')).join(' ').replace(/\*\*/g, '');
const ROLL = /(?<![\dd])\d+d(?:4|6|8|10|12)(?: ?\+ ?\d+(?!\d*d\d))?(?![\dd])/g;
const OF_CASTER = /^ ?(?:\+|plus) (?:votre modificateur de caractéristique d’incantation|your spellcasting ability modifier)/;
const OF_LEVEL = /^ ?(?:\+|plus) (?:le niveau du sort|niveau du sort|the spell’s level)/;
/** Premier jet du texte, avec ce qui s'y ajoute : modificateur, niveau du sort, second type de dégâts. */
function firstRoll(text, level) {
  const [first, second] = text.matchAll(ROLL);
  if (!first) return null;
  const after = text.slice(first.index + first[0].length), before = text.slice(Math.max(0, first.index - 90), first.index).split(/\. /).at(-1);
  let roll = tidy(first[0]), up = '';
  if (OF_CASTER.test(after)) roll += `+${SPELL_MOD}`;
  else if (OF_LEVEL.test(after)) { roll += `+${level}`; up = '1'; }
  else if (second && /^ (?:dégâts [^.,;(]{2,25} et|[A-Z][a-z]+ damage and) $/.test(text.slice(first.index + first[0].length, second.index)) && !/^[^.,;]*(?:à la fin|at the end)/.test(text.slice(second.index))) roll += `+${tidy(second[0])}`;
  const harm = /^[^.]{0,20}(?:dégâts|damage)/.test(after) || /(?:dégâts|damage)[^.]*$/i.test(before);
  return { roll, up, healing: !harm && /(?:points de vie|Hit Points)/.test(`${before} ${after.slice(0, 20)}`) };
}
// « Les dégâts augmentent de 1d6 par niveau d'emplacement au-delà du 3e », et sa forme anglaise.
const SLOT_TEXT = /(?:Emplacement de niveau supérieur|Using a Higher-Level Spell Slot)\.[\s\S]*/;
const GAIN = /(?:augmentent(?: chacun)? de|increases? by) (\d+(?:d\d+)?)(?= (?:par|for|et ceux|and the damage))/, BOTH = /augmentent chacun de|Fire damage and the Radiant damage increase/;
const GIVES = /(?:recevez|You gain) (\d+) (?:points de vie temporaires supplémentaires|additional Temporary)/;
/** Ce qu'ajoute chaque niveau d'emplacement au premier jet, si le texte le dit pour ce même dé. */
function gainOf(text, roll) {
  const part = SLOT_TEXT.exec(text)?.[0] || '', flat = GIVES.exec(part)?.[1], gain = GAIN.exec(part)?.[1];
  if (flat) return flat;
  if (!gain?.includes('d') || !roll.includes(gain.slice(gain.indexOf('d')))) return '';
  return BOTH.test(part) ? `${2 * parseInt(gain, 10)}${gain.slice(gain.indexOf('d'))}` : gain;
}
const CANTRIP = /(?:Amélioration de sort mineur|Cantrip Upgrade)\.[^]*?5 \(2(d\d+)\)/;
/** Sort mineur : un dé de plus aux niveaux 5, 11 et 17 du héros. */
const growing = (text, roll) => { const die = CANTRIP.exec(text)?.[1]; return die && new RegExp(`^1${die}(?!\\d)`).test(roll) ? roll.replace('1', '[1+(@niveau+1)/6]') : roll; };

const SPELL_HIT = /attaques? de sort|spell attack(?! modifier)/i;
const SAVE = /jets? de sauvegarde (?:de |d’)(Force|Dextérité|Constitution|Intelligence|Sagesse|Charisme)|(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/;
/**
 * Lignes de la liste « Sorts » : l'attaque si le sort en demande une, puis le premier jet de dégâts ou de soins.
 * `grows` : la fiche connaît le niveau du héros, un sort mineur peut donc le suivre.
 */
function spellRows(spell, language, grows = true) {
  const text = spell.text.join(' '), body = plain(spell.text), words = WORDS[language], save = SAVE.exec(body);
  const head = [spell.type.replace(/ \(.*/, ''), spell.time, spell.range, spell.components.replace(/ \(.*/, ''), spell.duration, save && words.save(save[1] || save[2])].filter(Boolean).join(', ');
  const note = `${head}. ${short(text, 598 - head.length)}`, hit = SPELL_HIT.exec(body);
  // Les dégâts d'une attaque sont annoncés après elle.
  const found = (hit && firstRoll(body.slice(hit.index), spell.level)) || firstRoll(body, spell.level);
  if (found && !spell.level && grows) found.roll = growing(text, found.roll);
  const cast = spell.level ? { spell: spell.id, level: spell.level } : {}, up = spell.level && found ? found.up || gainOf(text, found.roll) : '';
  if (!hit) return [{ name: spell.name, note, roll: found?.roll || '', ...cast, ...(up && { up }) }];
  return [{ name: spell.name, note, roll: SPELL_ATTACK, ...cast }, ...(found ? [{ name: words[found.healing ? 'healing' : 'damage'](spell.name), note: '', roll: found.roll, ...cast, ...(up && { up }) }] : [])];
}

const RANGED = /à distance|Ranged/, FINESSE = /Finesse/, VERSATILE = /(?:Polyvalente|Versatile) \((\d+d\d+)\)/, WEAPON = /^\*\*(?:Dégâts :|Damage:)\*\* (\d+(?:d\d+)?) /;
/** Lignes « Attaques et dégâts » d'une arme. `better` : la meilleure caractéristique du héros, pour une arme de finesse. */
function weaponRows(item, language, better = 'for') {
  const words = WORDS[language], text = item.text.join(' '), dice = WEAPON.exec(item.text[0] || '')?.[1];
  if (!dice) return [];
  const mod = `@mod_${FINESSE.test(text) ? better : RANGED.test(item.type) ? 'dex' : 'for'}`, both = VERSATILE.exec(text)?.[1];
  return [
    { name: item.name, note: short(item.text.join('. '), 600), roll: `1d20+${mod}+@maitrise` },
    { name: words.damage(item.name), note: '', roll: `${dice}+${mod}` },
    ...(both ? [{ name: words.damage(words.twoHands(item.name)), note: '', roll: `${both}+${mod}` }] : [])
  ];
}
/** Autre objet : une ligne seulement si son texte annonce un jet de dégâts ou de soins (acide, potion de guérison). */
const USED = /(?<![\dd])(\d+d\d+(?: ?\+ ?\d+)?) (?:points de vie|Hit Points|dégâts|(?:[A-Z][a-z]+ )?damage)/;
function itemRows(item, language, better) {
  if (item.category === 'weapon') return weaponRows(item, language, better);
  const roll = (item.category === 'gear' || item.form === 'potion') && USED.exec(plain(item.text))?.[1];
  return roll ? [{ name: item.name, note: short(plain(item.text), 600), roll: tidy(roll) }] : [];
}
const ARMOR = /^\*\*(?:Classe d’armure :|Armor Class:)\*\* (\+?)(\d+)( \+ [^(]+)?(\(max 2\))?/;
// Objets magiques dont le texte donne une armure ou un bonus précis. Les autres dépendent de l'armure choisie.
const MAGIC_ARMOR = {
  'glamoured-studded-leather': ['light', 13], 'elven-chain': ['medium', 14], 'dragon-scale-mail': ['medium', 15], 'dwarven-plate': ['heavy', 20], 'armor-of-invulnerability': ['heavy', 18], 'plate-armor-of-etherealness': ['heavy', 18],
  'armor-1-2-or-3': ['other', 1], 'demon-armor': ['other', 1], 'shield-1-2-or-3': ['shield', 3], 'shield-of-the-cavalier': ['shield', 4],
  'animated-shield': ['shield', 2], 'arrow-catching-shield': ['shield', 2], 'shield-of-missile-attraction': ['shield', 2], 'spellguard-shield': ['shield', 2], 'sentinel-shield': ['shield', 2],
  'ring-of-protection': ['other', 1], 'cloak-of-protection': ['other', 1], 'scarab-of-protection': ['other', 1], 'bracers-of-defense': ['other', 2]
};
/** Ligne « Armures et protections », ou `null` si l'objet ne change pas la classe d'armure. */
function armorRow(item) {
  const row = (kind, ac) => ({ name: item.name, note: short(item.category === 'armor' ? item.text.join('. ') : plain(item.text), 600), kind, ac, worn: false });
  if (MAGIC_ARMOR[item.id]) return row(...MAGIC_ARMOR[item.id]);
  const [, plus, ac, dex, max] = (item.category === 'armor' && ARMOR.exec(item.text[0])) || [];
  return ac ? row(plus ? 'shield' : max ? 'medium' : dex ? 'light' : 'heavy', Number(ac)) : null;
}
const ITEM_ICONS = { weapon: '⚔', armor: '🛡', gear: '🎒', tool: '🔨', magic: '✨' };
const FORM_ICONS = { ring: '💍', potion: '🧪', scroll: '📜', staff: '🪄', wand: '🪄', rod: '🪄', weapon: '⚔', armor: '🛡' };
function inventoryItem(item) {
  const text = item.text.filter(part => !part.startsWith('|')).join(' ');
  return { name: item.name, desc: `${item.type}. ${short(text, 500)}`.trim(), qty: 1, icon: FORM_ICONS[item.form] || ITEM_ICONS[item.category] };
}
/** Identifiant d'une créature d'après son nom, français ou anglais ; null si elle n'est pas dans le SRD. */
async function creatureNamed(name) {
  const wanted = String(name || '').trim().toLowerCase();
  for (const language of LANGUAGES) for (const entry of (await index(language)).creatures.values()) if (entry.name.toLowerCase() === wanted) return entry.id;
  return null;
}
module.exports = { damageIn, creatureNamed, LANGUAGES, languageOf, file, index, find, creatureNpc, attackRows, spellRows, itemRows, armorRow, inventoryItem, short };
