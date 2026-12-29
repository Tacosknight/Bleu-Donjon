'use strict';
// Sorts d'une fiche : enregistrement, et ce que chaque participant voit d'un lancer.
const { randomUUID } = require('node:crypto');
const Parts = require('../../public/js/shared/spell-parts');
const { assetIds } = require('../services/imageUrls');

const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const SOUND = /^[0-9a-f-]{36}$/;
const nameOf = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, Parts.MAX_NAME) : '');
const imageOf = value => (typeof value === 'string' && assetIds(value).size ? value : null);

/** Sort vérifié, réduit aux réglages connus. */
function readSpell(raw, base = Parts.NEUTRAL) {
  return { id: typeof raw?.id === 'string' && ID.test(raw.id) ? raw.id : `sort_${randomUUID()}`, name: nameOf(raw?.name) || 'Sort sans nom', ...Parts.readParts(raw, base), imageUrl: imageOf(raw?.imageUrl), soundId: typeof raw?.soundId === 'string' && SOUND.test(raw.soundId) ? raw.soundId : null };
}
/** Sorts d'une sauvegarde ou d'une archive : l'inconnu est écarté, sans bloquer la fiche. */
function readSpells(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(item => item && typeof item === 'object').map(item => readSpell(item)).filter(spell => !seen.has(spell.id) && seen.add(spell.id)).slice(0, Parts.MAX_SPELLS);
}
/** Pour un joueur : il sait qu'un son est posé, pas lequel. `foe` : sort d'une créature, son effet chiffré reste au MJ. */
const publicSpells = (list, foe = false) => (list || []).map(({ soundId, acts, ...spell }) => ({ ...spell, ...(acts && !foe && { acts }), hasSound: Boolean(soundId) }));

const LEAVES_CASTER = new Set(['projectile', 'volley', 'ray', 'cone', 'crescent']);
/** Dernier point vu en allant de `from` vers `to`. */
function lastSeen(from, to, sees) {
  const steps = Math.min(60, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 25));
  let seen = from;
  for (let i = 1; i <= steps; i++) {
    const point = { x: Math.round(from.x + (to.x - from.x) * i / steps), y: Math.round(from.y + (to.y - from.y) * i / steps) };
    if (!sees(point)) break;
    seen = point;
  }
  return seen;
}
/**
 * Chaîne : un saut n'est montré que si ses deux bouts sont vus. `null` dans `more` marque une coupure,
 * une seule quel que soit le nombre de cibles cachées ; `loose` : la première cible vue n'est pas reliée au lanceur.
 */
function chainFor(cast, { seesCaster, sees }) {
  const points = [cast.to, ...(cast.more || [])].map(point => (sees(point) ? point : null)), path = points.filter((point, i) => point || points[i - 1]);
  while (path.length && !path.at(-1)) path.pop();
  const loose = !points[0], [to = null, ...more] = path;
  if (!to) return seesCaster ? { ...cast, to: null, more: [], ending: 'none', imageUrl: null } : null;
  if (seesCaster) return { ...cast, to, more, ...(loose && { loose }) };
  const { tokenId, name, ...rest } = cast;
  return { ...rest, to, more, from: null, angle: (cast.seed % 8) * Math.PI / 4 };
}
/**
 * Un lancer tel que ce spectateur peut le voir, ou null. `seesCaster` : le pion du lanceur est sur sa carte ;
 * `sees` : cet endroit est dans sa vue. Ni un lanceur caché ni une cible hors de vue ne doivent se deviner.
 */
function castFor(cast, { seesCaster, sees }) {
  if (cast.form === 'chain') return chainFor(cast, { seesCaster, sees });
  // Lancé sur soi : le montrer sans le pion dirait où se tient le lanceur.
  if (!seesCaster && !Parts.needsAim(cast.form)) return null;
  const seesTarget = sees(cast.to);
  if (!seesCaster && !seesTarget) return null;
  if (!seesCaster) {
    // L'orientation désignerait le lanceur : elle est tirée au sort.
    const { tokenId, name, ...rest } = cast;
    return { ...rest, from: null, angle: (cast.seed % 8) * Math.PI / 4 };
  }
  if (seesTarget) return cast;
  return { ...cast, to: LEAVES_CASTER.has(cast.form) ? lastSeen(cast.from, cast.to, sees) : null, ending: 'none', imageUrl: null };
}
module.exports = { readSpell, readSpells, publicSpells, castFor };
