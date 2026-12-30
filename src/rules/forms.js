'use strict';
const { randomUUID } = require('node:crypto');
const { landing } = require('../state/landing');
const { formation } = require('./formation');
const { distanceToSegment } = require('./tactical');

// Métamorphose. Une créature range sa forme sur son pion, un héros sur sa fiche : elle le suit de scène en scène.
// Le pion porte réellement l'apparence prise ; celle d'origine attend dans `before`, que seul le MJ reçoit.
const MAX_FORMS = 20, MAX_HP = 9999, NAME = 60;
const LOOK = ['name', 'icon', 'color', 'imageUrl', 'size'];
const IMAGE = /^\/api\/assets\/[0-9a-f-]{36}\?roomId=[^\s"'<>]+$/;
const whole = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`);
  return value;
};
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Forme décrite par le MJ. `hp` absent : elle arrive avec tous ses PV. `maxHp` à 0 : l'apparence seule change. */
function readForm(input) {
  if (!isObject(input)) throw new Error('Forme invalide.');
  const { name, icon, color, imageUrl = null, size, maxHp = 0, hp = maxHp } = input;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > NAME) throw new Error(`Nom de la forme : ${NAME} caractères maximum attendus.`);
  if (icon !== undefined && (typeof icon !== 'string' || icon.length > 16)) throw new Error('Icône invalide.');
  if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Couleur invalide.');
  if (imageUrl !== null && (typeof imageUrl !== 'string' || !IMAGE.test(imageUrl))) throw new Error('Image de la forme invalide.');
  const most = whole(maxHp, 0, MAX_HP, 'PV de la forme');
  return { id: randomUUID(), name: name.trim(), icon: icon?.trim() || 'pawn', color: color || '#dc2626', imageUrl, size: whole(size, 20, 400, 'Taille'), maxHp: most, hp: whole(hp, 0, most, 'PV restants') };
}
const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
/** Forme lue dans une sauvegarde ou une archive : `null` si elle est illisible. */
function storedForm(input) {
  try { return { ...readForm(input), id: isId(input.id) ? input.id : randomUUID(), ...(input.secret === true && { secret: true }) }; }
  catch { return null; }
}
const storedForms = list => (Array.isArray(list) ? list : []).map(storedForm).filter(Boolean).slice(0, MAX_FORMS);

const hasVitals = form => Boolean(form && form.maxHp > 0);
/** Le porteur encaisse avec les PV de sa forme. Rend ce qui reste pour les vrais PV ; à 0, `form` disparaît. */
function absorb(bearer, damage) {
  const { form } = bearer;
  if (!hasVitals(form) || !(damage > 0)) return damage;
  if (damage < form.hp) { bearer.form = { ...form, hp: form.hp - damage }; return 0; }
  delete bearer.form;
  return damage - form.hp;
}

/** Une place pour la nouvelle taille : la même si possible, sinon la plus proche hors des murs. */
function room(map, token, size) {
  const spot = landing(map, token.x, token.y, size);
  const walled = size > token.size && (map.walls || []).some(w => w.blocksMovement !== false && !w.isOpen && distanceToSegment(spot, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }) < size / 2);
  return walled ? formation({ ...map, tokens: map.tokens.filter(t => t !== token) }, [size], { x: token.x, y: token.y })[0] : spot;
}
const pick = item => Object.fromEntries(LOOK.filter(key => item[key] !== undefined).map(key => [key, item[key]]));
/** Remet exactement l'apparence gardée : un champ qui n'existait pas disparaît. */
const wear = (token, look) => { for (const key of LOOK) if (Object.hasOwn(look, key)) token[key] = look[key]; else delete token[key]; return token; };
/** Rend au pion son apparence d'origine, et sa place s'il n'a pas bougé. */
function undress(map, token) {
  const { before } = token;
  delete token.form;
  delete token.before;
  if (!before) return token;
  const { from, to, ...look } = before, still = from && to && token.x === to.x && token.y === to.y;
  const spot = still ? from : landing(map, token.x, token.y, look.size);
  return Object.assign(wear(token, look), { x: spot.x, y: spot.y });
}
function dress(map, token, form) {
  if (token.before) undress(map, token);
  const before = pick(token), from = { x: token.x, y: token.y }, to = form.size === token.size ? from : room(map, token, form.size);
  Object.assign(token, pick(form), { name: form.secret ? form.name : `${form.name} (${before.name})`, x: to.x, y: to.y, form: { ...form }, before: { ...before, from, to: { x: to.x, y: to.y } } });
  return token;
}
/** Copie d'un pion sans sa métamorphose. */
function plain(token) {
  if (!token.form && !token.before) return token;
  const { form, before, ...copy } = token;
  return before ? wear(copy, before) : copy;
}
/** Le pion d'un héros suit la forme rangée sur sa fiche. */
function follow(map, token, hero) {
  if (!hero.form) return token.form || token.before ? undress(map, token) : token;
  if (token.form?.id !== hero.form.id) return dress(map, token, hero.form);
  token.form = { ...hero.form };
  return token;
}
/** Pions d'une sauvegarde : une forme sans apparence d'origine ne pourrait plus se défaire. */
function normalizeTokens(tokens) {
  for (const token of tokens || []) {
    if (token?.form === undefined && token?.before === undefined) continue;
    const form = storedForm(token.form), { before } = token, sound = isObject(before) && typeof before.name === 'string' && Number.isFinite(before.size);
    if (form && sound) { token.form = form; continue; }
    if (sound) wear(token, before);
    delete token.form;
    delete token.before;
  }
}
/** Créature à 0 PV. Sous une forme qui a ses propres PV, elle tient encore. */
const defeated = token => Number(token?.maxHp) > 0 && Number(token.hp) <= 0 && !hasVitals(token.form);
module.exports = { defeated, MAX_FORMS, readForm, storedForm, storedForms, hasVitals, absorb, dress, undress, plain, follow, normalizeTokens };
