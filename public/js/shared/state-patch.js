'use strict';

// Différence entre deux états JSON, pour n'envoyer que ce qui a changé.
// Partagé par le serveur (diff) et le navigateur (apply).
//
//   { v }        remplace la valeur
//   { o, d }     objet : champs à modifier, champs à retirer
//   { i, a, r }  liste d'éléments à identifiant : modifiés, ajoutés à la fin, retirés
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StatePatch = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  /** Index par identifiant, ou null si la liste ne s'y prête pas. */
  function byId(list) {
    const index = new Map();
    for (const item of list) {
      if (!isObject(item) || typeof item.id !== 'string' || index.has(item.id)) return null;
      index.set(item.id, item);
    }
    return index;
  }

  function diffLists(before, after) {
    const old = byId(before), next = byId(after);
    if (!old || !next || !before.length || !after.length) return null;
    const r = before.filter(item => !next.has(item.id)).map(item => item.id);
    const a = after.filter(item => !old.has(item.id));
    // L'ordre compte (dessin, initiative) : s'il a bougé, toute la liste est renvoyée.
    const order = [...before.filter(item => next.has(item.id)), ...a];
    if (order.some((item, index) => item.id !== after[index].id)) return null;
    const i = {};
    for (const item of after) {
      const patch = old.has(item.id) && diff(old.get(item.id), item);
      if (patch) i[item.id] = patch;
    }
    const patch = {};
    if (Object.keys(i).length) patch.i = i;
    if (a.length) patch.a = a;
    if (r.length) patch.r = r;
    return patch;
  }

  /** Renvoie la modification à appliquer, ou undefined si rien n'a changé. */
  function diff(before, after) {
    if (before === after || (before == null && after === undefined)) return undefined;
    if (Array.isArray(before) && Array.isArray(after)) {
      if (before.length === after.length && before.every((item, index) => diff(item, after[index]) === undefined)) return undefined;
      return diffLists(before, after) || { v: after };
    }
    if (!isObject(before) || !isObject(after)) return Object.is(before, after) ? undefined : { v: after ?? null };
    const o = {}, d = [];
    for (const key of Object.keys(after)) {
      if (after[key] === undefined) continue;
      const patch = has(before, key) && before[key] !== undefined ? diff(before[key], after[key]) : { v: after[key] };
      if (patch) o[key] = patch;
    }
    for (const key of Object.keys(before)) if (before[key] !== undefined && after[key] === undefined) d.push(key);
    const patch = {};
    if (Object.keys(o).length) patch.o = o;
    if (d.length) patch.d = d;
    return patch.o || patch.d ? patch : undefined;
  }

  /** Applique une modification sans toucher à l'état d'origine. */
  function apply(state, patch) {
    if (!patch) return state;
    if (has(patch, 'v')) return patch.v;
    if (patch.o || patch.d) {
      const result = { ...state };
      for (const key of patch.d || []) delete result[key];
      for (const [key, change] of Object.entries(patch.o || {})) if (key !== '__proto__') result[key] = apply(result[key], change);
      return result;
    }
    const removed = new Set(patch.r);
    return [
      ...state.filter(item => !removed.has(item.id)).map(item => patch.i && has(patch.i, item.id) ? apply(item, patch.i[item.id]) : item),
      ...(patch.a || [])
    ];
  }

  return { diff, apply };
});
