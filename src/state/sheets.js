'use strict';
// Fiches : modèles de la campagne, valeurs des héros et recueil de PNJ.
// Les PV, l'énergie et les attributs restent à leur place d'avant la v2.0 ; le reste est dans `values`.
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { formation } = require('../rules/formation');
const Rules = require('../../public/js/shared/sheet-rules');
const { parseFormula } = require('../rules/dice');
const { heroAt } = require('../rules/party');
const { assetIds } = require('../services/imageUrls');
const { storedForm, storedForms } = require('../rules/forms');
const { readSpells, publicSpells } = require('../rules/spells');
const { isFight } = require('../rules/monsterAttacks');
const { readList: readOwn } = require('../../public/js/shared/own-attacks');

const MAX_TEMPLATES = 40, MAX_SECTIONS = 20, MAX_FIELDS = 150, MAX_NPCS = 500, MAX_ROWS = 80, MAX_LONG = 10000, MAX_VALUES = 200000;
const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const line = (value, label, max, required = false) => {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new Error(`${label} : texte attendu.`);
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length > max || (required && !clean)) throw new Error(`${label} : ${required && !clean ? 'texte manquant' : `${max} caractères maximum`}.`);
  return clean;
};
const integer = (value, label, min = -999999, max = 999999) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : nombre entier entre ${min} et ${max} attendu.`);
  return value;
};

/** Modèle vérifié et réduit aux champs connus. Un modèle reçu d'ailleurs passe par ici. */
function normalizeTemplate(input) {
  if (!input || typeof input !== 'object' || !ID.test(input.id) || !Array.isArray(input.sections)) throw new Error('Modèle de fiche invalide.');
  if (Rules.BUILTIN.some(t => t.id === input.id)) throw new Error('Un modèle fourni ne se modifie pas : copiez-le.');
  if (!input.sections.length || input.sections.length > MAX_SECTIONS) throw new Error(`Un modèle compte de 1 à ${MAX_SECTIONS} rubriques.`);
  const seen = new Set(), binds = new Set();
  const template = { id: input.id, name: line(input.name, 'Nom du modèle', 60, true), sections: input.sections.map(section => {
    if (!section || !Array.isArray(section.fields)) throw new Error('Rubrique invalide.');
    return { name: line(section.name, 'Nom de la rubrique', 60), fields: section.fields.map(raw => {
      const label = line(raw?.label, 'Nom du champ', 60, true), { key, type } = raw;
      if (!Object.hasOwn(Rules.TYPES, type)) throw new Error(`${label} : type inconnu.`);
      if (!Rules.validKey(key) || seen.has(key)) throw new Error(`${label} : identifiant invalide ou déjà pris.`);
      seen.add(key);
      const field = { key, label, type };
      if (raw.gm === true) field.gm = true;
      if (raw.secret === true) field.secret = true;
      if (!field.gm && ['free', 'ask'].includes(raw.access)) field.access = raw.access;
      if (type === 'text' && raw.multiline === true) field.multiline = true;
      if (type === 'number') {
        for (const name of ['min', 'max']) if (raw[name] !== undefined && raw[name] !== null) field[name] = integer(raw[name], `${label}, limite`);
        if (field.min > field.max) throw new Error(`${label} : le minimum dépasse le maximum.`);
        field.default = integer(raw.default ?? Math.max(field.min ?? 0, Math.min(field.max ?? 0, 0)), `${label}, valeur de départ`, field.min, field.max);
      }
      if (type === 'counter') {
        field.default = integer(raw.default ?? 0, `${label}, valeur de départ`, 0);
        if (raw.defaultMax !== undefined && raw.defaultMax !== null) field.defaultMax = integer(raw.defaultMax, `${label}, maximum`, field.default);
      }
      if (type === 'choice') {
        if (!Array.isArray(raw.options) || !raw.options.length || raw.options.length > 60) throw new Error(`${label} : de 1 à 60 choix attendus.`);
        field.options = [...new Set(raw.options.map(option => line(option, `${label}, choix`, 80, true)))];
      }
      if (type === 'list' && raw.rolls === true) field.rolls = true;
      else if (type === 'list' && raw.armor === true) field.armor = true;
      if (type === 'calc' || type === 'roll') field.formula = line(raw.formula, `${label}, formule`, 200, true);
      else if (['number', 'counter', 'check', 'choice'].includes(type) && raw.roll) field.roll = line(raw.roll, `${label}, jet`, 200);
      if (raw.bind) {
        const bind = Object.hasOwn(Rules.BINDS, raw.bind) && Rules.BINDS[raw.bind];
        if (!bind || !bind.types.includes(type)) throw new Error(`${label} : lien impossible.`);
        if (binds.has(raw.bind)) throw new Error(`« ${bind.name} » est déjà relié à un autre champ.`);
        if (field.secret) throw new Error(`${label} : un champ relié ne peut pas être caché aux joueurs.`);
        binds.add(raw.bind);
        field.bind = raw.bind;
      }
      if (type === 'portrait') {
        if (binds.has('portrait')) throw new Error('Un seul portrait par fiche.');
        if (field.secret) throw new Error('Le portrait ne peut pas être caché.');
        binds.add('portrait');
      }
      return field;
    }) };
  }) };
  if (!seen.size || seen.size > MAX_FIELDS) throw new Error(`Un modèle compte de 1 à ${MAX_FIELDS} champs.`);
  // Chaque formule est essayée sur une fiche neuve, où tout nombre vaut au moins 1.
  const trial = { values: {}, attributes: { force: 10, dexterite: 10, intelligence: 10, charisme: 10 }, hp: 1, maxHp: 1, energy: 1, maxEnergy: 1 };
  for (const field of Rules.fieldsOf(template)) {
    if (field.type === 'counter' && !field.bind) trial.values[field.key] = { value: 1, max: 1 };
    if (field.type === 'number' && !field.default && !(field.min > 1) && !(field.max < 1)) trial.values[field.key] = 1;
    if (field.type === 'check') trial.values[field.key] = true;
  }
  for (const field of Rules.fieldsOf(template)) {
    const formula = field.formula || field.roll;
    if (!formula) continue;
    try {
      if (!field.secret && Rules.refsIn(formula).some(key => Rules.fieldAt(template, key)?.secret)) throw new Error('un champ caché ne peut pas servir à un champ visible.');
      if (field.type === 'calc') { try { Rules.numberOf(template, trial, field.key); } catch (error) { if (error.message !== 'Division par zéro.') throw error; } }
      else {
        const ready = Rules.expand(template, trial, formula);
        // Un nombre de dés tiré de la fiche peut valoir 0 au départ : seule la forme compte ici.
        parseFormula(ready.replace(/(^|[+-])-?0+d/g, '$11d'));
      }
    } catch (error) { throw new Error(`${field.label} : ${error.message}`); }
  }
  return template;
}

/** Ligne d'un sort du SRD : son identifiant, son niveau et ce que gagne son jet à chaque niveau au-dessus. */
function spellPart(row) {
  if (!Number.isInteger(row?.level) || row.level < 1 || row.level > 9 || typeof row.spell !== 'string' || !/^[a-z0-9-]{1,60}$/.test(row.spell)) return {};
  return { spell: row.spell, level: row.level, ...(typeof row.up === 'string' && /^\d{1,2}(?:d\d{1,2})?$/.test(row.up) && { up: row.up }) };
}
/**
 * Fiche 5E : ce qui découle d'un changement. La classe d'armure suit les protections portées et la Dextérité ;
 * les emplacements suivent le type de lanceur et le niveau. Une valeur écrite dans la même demande l'emporte.
 */
function derive(template, before, draft, changed) {
  // Une valeur calculée n'écrit pas dans un champ réservé au MJ, et ne trahit pas un champ caché.
  const open = key => { const field = Rules.fieldAt(template, key); return field && !field.gm && !field.secret ? field : null; };
  const read = (actor, key) => { const field = Rules.fieldAt(template, key); return field && Rules.stored(field, actor); };
  const number = (actor, key) => { try { return Rules.numberOf(template, actor, key); } catch { return null; } };
  const made = [], armor = open('protections'), ca = open('ca'), dex = open('mod_dex') && number(draft, 'mod_dex');
  const wears = actor => read(actor, 'protections').some(row => row.worn);
  if (armor?.armor && ca?.type === 'number' && dex !== null && !changed.includes('ca') && (changed.includes('protections') || changed.includes('dexterite')) && (wears(before) || wears(draft))) {
    const value = Math.max(ca.min ?? 0, Math.min(ca.max ?? 99, Rules.armorClass(read(draft, 'protections'), dex)));
    if (value !== read(draft, 'ca')) made.push({ field: ca, before: read(draft, 'ca'), after: value });
  }
  const slots = open('lanceur')?.type === 'choice' && open('niveau') && (changed.includes('lanceur') || changed.includes('niveau')) && Rules.slotsFor(read(draft, 'lanceur'), number(draft, 'niveau') ?? 1);
  // Un héros sans magie n'a rien à recalculer ; quitter un type de lanceur efface ses emplacements.
  if (slots && (changed.includes('lanceur') || slots.some(Boolean))) for (const level of Rules.SLOT_LEVELS) {
    const field = open(Rules.slotKey(level)), max = slots[level - 1];
    if (field?.type !== 'counter' || changed.includes(field.key)) continue;
    const old = read(draft, field.key);
    if (old.max !== max) made.push({ field, before: old, after: { value: Math.max(0, Math.min(max, old.value + max - old.max)), max }, quiet: true });
  }
  return made;
}

/** Valeur d'un champ, vérifiée. `before` sert aux compteurs, dont on peut ne changer qu'une partie. */
function checkValue(field, value, before) {
  const { label } = field;
  switch (field.type) {
    case 'text':
      if (typeof value !== 'string' || value.length > (field.multiline ? MAX_LONG : 300)) throw new Error(`${label} : ${field.multiline ? MAX_LONG : 300} caractères maximum.`);
      return field.multiline ? value : value.replace(/\s+/g, ' ');
    case 'number': return integer(value, label, field.min, field.max);
    case 'check': if (typeof value !== 'boolean') throw new Error(`${label} : case invalide.`); return value;
    case 'choice': if (!field.options.includes(value)) throw new Error(`${label} : choix inconnu.`); return value;
    case 'counter': {
      if (!value || typeof value !== 'object') throw new Error(`${label} : compteur invalide.`);
      const max = value.max === undefined ? before.max : integer(value.max, `${label}, maximum`, 0);
      const wanted = value.delta !== undefined ? before.value + integer(value.delta, label) : value.value === undefined ? before.value : integer(value.value, label);
      return { value: Math.max(0, Math.min(max, wanted)), max };
    }
    case 'list':
      if (!Array.isArray(value) || value.length > MAX_ROWS) throw new Error(`${label} : ${MAX_ROWS} lignes maximum.`);
      return value.map(row => ({ name: line(row?.name, label, 120), note: line(row?.note, label, 600),
        ...(field.rolls && { roll: line(row?.roll, `${label}, jet`, 200), ...spellPart(row) }),
        ...(field.armor && { kind: Object.hasOwn(Rules.WORN, row?.kind) ? row.kind : 'other', ac: integer(row?.ac ?? 0, `${label}, valeur`, -20, 40), worn: row?.worn === true }) }));
    default: throw new Error(`${label} ne se remplit pas.`);
  }
}
/** Valeurs venues d'une archive ou d'une sauvegarde : on garde ce qui reste lisible, même sans champ correspondant. */
function cleanValues(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
  const kept = Object.fromEntries(Object.entries(values).filter(([key, value]) => Rules.validKey(key) && value !== undefined).slice(0, 2 * MAX_FIELDS));
  if (JSON.stringify(kept).length > MAX_VALUES) throw new Error('Fiche trop volumineuse.');
  return kept;
}
const typed = (field, value) => { try { return checkValue(field, value, Rules.defaultOf(field)); } catch { return undefined; } };
/** Écarte les valeurs d'une forme inattendue : elles bloqueraient l'affichage de la fiche. */
function fitValues(template, values) {
  const next = cleanValues(values);
  for (const field of Rules.fieldsOf(template)) if (Object.hasOwn(next, field.key)) {
    const value = typed(field, next[field.key]);
    if (value === undefined) delete next[field.key]; else next[field.key] = value;
  }
  return next;
}

/** PV, énergie et attributs de départ, selon les champs reliés du modèle. */
function startingCore(template) {
  const core = { hp: null, maxHp: null, energy: null, maxEnergy: null, attributes: {} };
  for (const field of Rules.fieldsOf(template)) {
    const bind = Rules.BINDS[field.bind];
    if (bind?.keys) { const { value, max } = Rules.defaultOf(field); core[bind.keys[0]] = value; core[bind.keys[1]] = max; }
    else if (bind?.attribute) core.attributes[field.bind] = field.default;
  }
  return core;
}

const sheetsOf = room => ({ templates: room?.sheets?.templates || [], offered: room?.sheets?.offered?.length ? room.sheets.offered : [Rules.CLASSIC], npcs: room?.sheets?.npcs || [] });
const templateFor = (room, actor) => Rules.templateFor(room?.sheets?.templates, actor);
const bareId = value => typeof value === 'string' && ID.test(value);
const finite = value => (Number.isFinite(value) ? value : null);

function normalizeNpc(npc, templates) {
  if (!npc || !bareId(npc.id)) throw new Error('PNJ invalide.');
  const templateId = Rules.templateOf(templates, npc.templateId) ? npc.templateId : Rules.GENERIC;
  const series = (Array.isArray(npc.series) ? npc.series : []).filter(item => bareId(item?.id) && Number.isInteger(item.count) && item.count >= 1 && item.count <= 10).slice(0, 10).map(({ id, count }) => ({ id, count }));
  return {
    id: npc.id, name: line(npc.name, 'Nom du PNJ', 80, true), folder: line(npc.folder, 'Dossier', 60), templateId,
    icon: typeof npc.icon === 'string' ? npc.icon.slice(0, 8) : '', color: COLOR.test(npc.color) ? npc.color : '#dc2626', size: Math.max(20, Math.min(400, Number(npc.size) || 40)),
    portraitUrl: typeof npc.portraitUrl === 'string' && assetIds(npc.portraitUrl).size ? npc.portraitUrl : null, sheetShared: npc.sheetShared === true,
    hp: finite(npc.hp), maxHp: finite(npc.maxHp), energy: finite(npc.energy), maxEnergy: finite(npc.maxEnergy),
    attributes: Object.fromEntries(Object.entries(npc.attributes || {}).filter(([key, value]) => Rules.BINDS[key]?.attribute && Number.isInteger(value))),
    values: fitValues(Rules.templateOf(templates, templateId), npc.values),
    ...(npc.spells?.length && { spells: readSpells(npc.spells) }),
    // Bloc 5E dont il vient, ou corps et force choisis par le MJ : ses attaques en dépendent.
    ...(bareId(npc.srd) && { srd: npc.srd }), ...(isFight(npc.fight) && { fight: { body: npc.fight.body, might: npc.fight.might } }),
    ...(npc.own?.length && { own: readOwn(npc.own) }), ...(series.length && { series })
  };
}
function normalizeSheets(input) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object' || !Array.isArray(input.templates) || input.templates.length > MAX_TEMPLATES || !Array.isArray(input.npcs) || input.npcs.length > MAX_NPCS) throw new Error('Fiches invalides.');
  const templates = input.templates.map(normalizeTemplate), npcs = input.npcs.map(npc => normalizeNpc(npc, templates));
  for (const list of [templates, npcs]) if (new Set(list.map(item => item.id)).size !== list.length) throw new Error('Fiches invalides : identifiant en double.');
  return { templates, offered: (Array.isArray(input.offered) ? input.offered : []).filter(id => Rules.templateOf(templates, id)), npcs };
}
/** Héros d'une sauvegarde ou d'une archive. Sans modèle, il date d'avant la v2.0 et ne change pas. */
function normalizeHeroSheet(hero, templates) {
  if (hero.templateId !== undefined && !Rules.templateOf(templates, hero.templateId)) hero.templateId = Rules.GENERIC;
  if (hero.values !== undefined) hero.values = fitValues(Rules.templateFor(templates, hero), hero.values);
  if (hero.spells !== undefined) hero.spells = readSpells(hero.spells);
  if (hero.form !== undefined) { const form = storedForm(hero.form); if (form) hero.form = form; else delete hero.form; }
  if (hero.forms !== undefined) hero.forms = storedForms(hero.forms);
  if (hero.sheetOpen !== true) delete hero.sheetOpen;
  if (!(Number.isInteger(hero.attacks) && hero.attacks > 1 && hero.attacks <= 4)) delete hero.attacks;
  hero.sheetShared = hero.sheetShared === true;
  if (!hero.sheetShared) delete hero.sheetShared;
  return hero;
}

// --- Ce que chacun reçoit -----------------------------------------------------------------
const withoutSecrets = template => ({ ...template, sections: template.sections.map(section => ({ ...section, fields: section.fields.filter(field => !field.secret) })).filter(section => section.fields.length) });
/** Valeurs lisibles par un joueur : champs du modèle, sauf ceux que le MJ garde pour lui. */
function readable(room, actor) {
  const values = actor.values || {};
  return Object.fromEntries(Rules.fieldsOf(templateFor(room, actor)).filter(field => !field.secret && Object.hasOwn(values, field.key)).map(field => [field.key, structuredClone(values[field.key])]));
}
/** Partie « fiche » d'un héros pour ce participant : la sienne, ou une fiche montrée. */
function heroSheetFor(room, hero, viewer) {
  const mine = Boolean(viewer.identityId) && viewer.role === 'player' && hero.ownerId === viewer.identityId;
  return { templateId: hero.templateId || Rules.CLASSIC, ...(mine && hero.sheetOpen && { sheetOpen: true }), ...(viewer.role !== 'screen' && hero.attacks && { attacks: hero.attacks }), ...(viewer.role !== 'screen' && { sheetShared: hero.sheetShared === true, ...((mine || hero.sheetShared) && { values: readable(room, hero), spells: publicSpells(hero.spells) }), ...(mine && structuredClone({ form: hero.form || null, forms: hero.forms || [] })) }) };
}
/** Fiche telle qu'un ordinateur « discret » du MJ la reçoit : sans les champs cachés aux joueurs. */
const discreetSheet = (room, actor) => (actor?.values ? { ...actor, values: readable(room, actor) } : actor);
/** `discreet` : seuls les PNJ montrés partent, les autres restent sur le téléphone du MJ. Les modèles restent entiers. */
function sheetsFor(room, viewer, discreet = false) {
  const { templates, offered, npcs } = sheetsOf(room);
  // Copie : l'état envoyé sert ensuite de référence pour calculer les différences.
  if (viewer.role === 'mj') return structuredClone({ templates, offered, npcs: discreet ? npcs.filter(npc => npc.sheetShared).map(npc => discreetSheet(room, npc)) : npcs });
  if (viewer.role === 'screen') return { templates: [], offered: [], npcs: [] };
  return { templates: templates.map(withoutSecrets), offered, npcs: npcs.filter(npc => npc.sheetShared).map(npc => {
    const { folder, sheetShared, srd, fight, own, series, ...shown } = npc;
    return { ...shown, values: readable(room, npc), spells: publicSpells(npc.spells, true) };
  }) };
}

const sheetMethods = {
  _sheets(room) { return (room.sheets ||= { templates: [], offered: [Rules.CLASSIC], npcs: [] }); },
  /** `target` : { slot } pour un héros, { npcId } pour un PNJ. */
  findActor(room, target) {
    const npc = target?.npcId !== undefined;
    const actor = npc ? sheetsOf(room).npcs.find(item => item.id === target.npcId) : heroAt(room, target?.slot);
    if (!actor) throw new Error('Fiche introuvable.');
    return { actor, npc };
  },
  /** `expect` : ce qu'affichait la fiche. Un texte changé entre-temps n'est pas écrasé. */
  setSheetValues(roomId, target, { changes, expect }, { gm = false, secrets = gm, canUse = () => true, dry = false } = {}) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, target), template = templateFor(room, actor);
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) throw new Error('Rien à enregistrer.');
    const next = [];
    for (const [key, value] of Object.entries(changes)) {
      const field = Rules.fieldAt(template, key);
      if (!field || (field.secret && !secrets)) throw new Error('Champ introuvable : le modèle de fiche a changé.');
      if (field.gm && !gm) throw new Error(`Seul le MJ modifie « ${field.label} ».`);
      const before = Rules.stored(field, actor);
      if (expect && Object.hasOwn(expect, key) && !isDeepStrictEqual(before, expect[key])) throw Object.assign(new Error(`« ${field.label} » vient d’être modifié par quelqu’un d’autre. Vérifiez, puis recommencez.`), { stale: true });
      let after = value;
      if (field.type === 'portrait') {
        const id = typeof value === 'string' && [...assetIds(value)][0];
        if (value !== null && value !== before && (!id || !Object.hasOwn(room.assets || {}, id) || !canUse(value))) throw new Error('Image introuvable.');
      } else after = checkValue(field, value, before);
      next.push({ field, before, after });
    }
    const draft = { ...actor, values: { ...actor.values } };
    for (const { field, after } of next) Rules.keep(field, draft, after);
    for (const made of derive(template, actor, draft, next.map(({ field }) => field.key))) { Rules.keep(made.field, draft, made.after); next.push(made); }
    if (JSON.stringify(draft.values).length > MAX_VALUES) throw new Error('Fiche trop volumineuse.');
    // Essai à blanc : ce que la demande changerait, et ce que le joueur peut faire seul.
    if (dry) return { steps: next.filter(({ field }) => Object.hasOwn(changes, field.key)).map(({ field, before, after }) => ({ key: field.key, label: field.label, type: field.type, before, after, free: Rules.freeChange(field, before, after) })) };
    Object.assign(actor, draft);
    this._touch(room);
    return { name: actor.name, changed: next.filter(({ quiet }) => !quiet).map(({ field, before, after }) => ({ label: field.label, type: field.type, before, after, ...(field.secret && { secret: true }) })) };
  },
  /** Change de modèle. Les valeurs sans champ correspondant restent, au cas où l'on reviendrait en arrière. */
  assignTemplate(roomId, target, templateId) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, target), template = Rules.templateOf(sheetsOf(room).templates, templateId);
    if (!template) throw new Error('Modèle introuvable.');
    const core = startingCore(template);
    actor.templateId = templateId;
    for (const key of ['hp', 'maxHp', 'energy', 'maxEnergy']) if (actor[key] === null || actor[key] === undefined) actor[key] = core[key];
    actor.attributes = { ...core.attributes, ...actor.attributes };
    // Une valeur d'un autre type sous le même nom ne peut pas s'afficher.
    actor.values = fitValues(template, actor.values);
    this._touch(room);
  },
  shareSheet(roomId, target, shared) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, target);
    if (typeof shared !== 'boolean') throw new Error('Choix invalide.');
    actor.sheetShared = shared;
    this._touch(room);
  },
  /** `create` : toujours un nouveau modèle, même si le fichier importé porte un identifiant connu. */
  saveTemplate(roomId, input, { create = false } = {}) {
    const room = this.getRoom(roomId), sheets = this._sheets(room);
    const template = normalizeTemplate({ ...input, ...(create && { id: `modele_${randomUUID()}` }) });
    const index = sheets.templates.findIndex(item => item.id === template.id);
    if (index === -1 && !create) throw new Error('Modèle introuvable.');
    if (index === -1 && sheets.templates.length >= MAX_TEMPLATES) throw new Error(`${MAX_TEMPLATES} modèles maximum par campagne.`);
    // Un type modifié rend certaines valeurs illisibles : elles sont écartées avant l'affichage.
    if (index === -1) sheets.templates.push(template); else sheets.templates[index] = template;
    for (const actor of [...room.characters, ...sheets.npcs]) if (actor.templateId === template.id) this.assignTemplate(roomId, actor.slot === undefined ? { npcId: actor.id } : { slot: actor.slot }, template.id);
    this._touch(room);
    return template;
  },
  deleteTemplate(roomId, templateId) {
    const room = this.getRoom(roomId), sheets = this._sheets(room);
    if (!sheets.templates.some(item => item.id === templateId)) throw new Error('Modèle introuvable.');
    const users = [...room.characters, ...sheets.npcs].filter(actor => actor.templateId === templateId);
    if (users.length) throw new Error(`Modèle utilisé par ${users.slice(0, 3).map(actor => actor.name).join(', ')}${users.length > 3 ? ` et ${users.length - 3} autres` : ''}. Changez d’abord leur modèle.`);
    sheets.templates = sheets.templates.filter(item => item.id !== templateId);
    sheets.offered = sheets.offered.filter(id => id !== templateId);
    this._touch(room);
  },
  offerTemplates(roomId, ids) {
    const room = this.getRoom(roomId);
    if (!Array.isArray(ids) || !ids.length || ids.some(id => !Rules.templateOf(sheetsOf(room).templates, id))) throw new Error('Proposez au moins un modèle aux joueurs.');
    this._sheets(room).offered = [...new Set(ids)];
    this._touch(room);
  },

  // --- PNJ ---------------------------------------------------------------------------------
  saveNpc(roomId, { npcId, fields = {}, templateId }) {
    const room = this.getRoom(roomId), sheets = this._sheets(room);
    const known = npcId !== undefined && this.findActor(room, { npcId }).actor;
    if (!known && sheets.npcs.length >= MAX_NPCS) throw new Error(`${MAX_NPCS} PNJ maximum par campagne.`);
    const template = Rules.templateOf(sheets.templates, known ? known.templateId : templateId || Rules.GENERIC);
    if (!template) throw new Error('Modèle introuvable.');
    const base = known || { id: `npc_${randomUUID()}`, templateId: template.id, values: {}, ...startingCore(template) };
    const { name, folder, icon, color, size } = { ...base, ...fields };
    const npc = normalizeNpc({ ...base, name, folder, icon, color, size }, sheets.templates);
    if (known) Object.assign(known, npc); else sheets.npcs.push(npc);
    this._touch(room);
    return known || npc;
  },
  /** Ajoute un PNJ déjà rempli, ou rend celui du même nom et du même modèle. */
  recruitNpc(roomId, ready) {
    const room = this.getRoom(roomId), sheets = this._sheets(room);
    const known = sheets.npcs.find(npc => npc.templateId === ready.templateId && npc.name === ready.name);
    if (known) return { npc: known, known: true };
    if (sheets.npcs.length >= MAX_NPCS) throw new Error(`${MAX_NPCS} PNJ maximum par campagne.`);
    const npc = normalizeNpc({ ...ready, id: `npc_${randomUUID()}` }, sheets.templates);
    sheets.npcs.push(npc);
    this._touch(room);
    return { npc, known: false };
  },
  duplicateNpc(roomId, npcId) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, { npcId }), sheets = this._sheets(room);
    if (sheets.npcs.length >= MAX_NPCS) throw new Error(`${MAX_NPCS} PNJ maximum par campagne.`);
    const copy = { ...structuredClone(actor), id: `npc_${randomUUID()}`, name: `${actor.name.slice(0, 72)} (copie)`, sheetShared: false };
    sheets.npcs.push(copy);
    this._touch(room);
    return copy;
  },
  removeNpc(roomId, npcId) {
    const room = this.getRoom(roomId);
    this.findActor(room, { npcId });
    room.sheets.npcs = room.sheets.npcs.filter(npc => npc.id !== npcId);
    this._touch(room);
  },
  checkPlace({ x, y, count }) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Position invalide.');
    integer(count, 'Nombre de pions', 1, 20);
  },
  npcToken(room, actor, { x, y }) {
    return { name: actor.name, imageUrl: actor.portraitUrl, icon: actor.icon || '👤', color: actor.color, size: actor.size, x, y,
      hp: actor.hp ?? 0, maxHp: actor.maxHp ?? 0, initiativeMod: Rules.amount(templateFor(room, actor), actor, 'initiative') ?? Math.floor(((actor.attributes.dexterite ?? 10) - 10) / 2) };
  },
  /** Le recueil a-t-il la place pour ces PNJ ? Rien n'entre si l'un d'eux n'y tient pas. */
  checkNpcs(roomId, list) {
    const { npcs } = this._sheets(this.getRoom(roomId));
    const fresh = list.filter(ready => !npcs.some(npc => npc.templateId === ready.templateId && npc.name === ready.name)).length;
    if (npcs.length + fresh > MAX_NPCS) throw new Error(`${MAX_NPCS} PNJ maximum par campagne.`);
  },
  /** Pose un ou plusieurs pions. Chacun garde ses propres PV ; la fiche reste commune. */
  placeNpc(roomId, npcId, { x, y, count = 1 }) {
    const room = this.getRoom(roomId), { actor } = this.findActor(room, { npcId });
    this.checkPlace({ x, y, count });
    const token = this.addToken(roomId, this.npcToken(room, actor, { x, y }));
    token.npcId = actor.id;
    return [token, ...(count > 1 ? this.duplicateToken(roomId, token.id, count - 1) : [])];
  },
  /** Pose un PNJ près d'un point, sans recouvrir les pions déjà là. */
  placeNpcNear(roomId, npcId, { x, y, count = 1 }) {
    const { map } = this.getRoom(roomId), before = [...map.tokens];
    const tokens = this.placeNpc(roomId, npcId, { x, y, count });
    const covers = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) < (a.size + (Number(b.size) || 40)) / 2;
    if (tokens.some(token => before.some(other => covers(token, other)))) {
      const places = formation({ ...map, tokens: before }, tokens.map(({ size }) => size), { x, y });
      tokens.forEach((token, at) => Object.assign(token, places[at]));
    }
    return tokens;
  },
  /** Pose toute une rencontre, ou rien. `group` : [{ ready, count }], des PNJ prêts à ranger. */
  placeEncounter(roomId, group, { x, y, hidden = false }) {
    for (const { count } of group) this.checkPlace({ x, y, count });
    const room = this.getRoom(roomId);
    this.checkNpcs(roomId, group.map(({ ready }) => ready));
    const places = formation(room.map, group.flatMap(({ ready, count }) => Array(count).fill(ready.size)), { x, y });
    const tokens = group.flatMap(({ ready, count }) => this.placeNpc(roomId, this.recruitNpc(roomId, ready).npc.id, { x, y, count }));
    tokens.forEach((token, at) => Object.assign(token, places[at], hidden && { visibleTo: [] }));
    this._touch(room);
    return tokens;
  }
};
/** PNJ à ranger dans la bibliothèque, avec son modèle s'il est propre à la campagne. */
function packNpc(room, npcId) {
  const npc = sheetsOf(room).npcs.find(item => item.id === npcId);
  if (!npc) throw new Error('PNJ introuvable.');
  // Les sons restent dans la campagne.
  const spells = npc.spells?.map(spell => ({ ...spell, soundId: null }));
  return { npc: { ...structuredClone(npc), sheetShared: false, ...(spells && { spells }) }, template: structuredClone(sheetsOf(room).templates.find(t => t.id === npc.templateId) || null) };
}
const validPack = data => { try { const template = data.template ? normalizeTemplate(data.template) : null; normalizeNpc(data.npc, template ? [template] : []); return true; } catch { return false; } };
/** Ajoute un PNJ de la bibliothèque. Le modèle n'est ajouté que s'il manque : celui de la campagne l'emporte. */
function unpackNpc(room, { npc, template }) {
  const { templates, offered, npcs } = sheetsOf(room);
  if (npcs.length >= MAX_NPCS) throw new Error(`${MAX_NPCS} PNJ maximum par campagne.`);
  const all = template && !templates.some(t => t.id === template.id) ? [...templates, normalizeTemplate(template)] : templates;
  if (all.length > MAX_TEMPLATES) throw new Error(`${MAX_TEMPLATES} modèles maximum par campagne.`);
  const copy = normalizeNpc({ ...npc, id: `npc_${randomUUID()}` }, all);
  return { sheets: { templates: all, offered, npcs: [...npcs, copy] }, npc: copy };
}
module.exports = { sheetMethods, normalizeTemplate, normalizeSheets, normalizeHeroSheet, startingCore, sheetsOf, sheetsFor, heroSheetFor, discreetSheet, templateFor, packNpc, validPack, unpackNpc };
