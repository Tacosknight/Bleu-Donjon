'use strict';
const LABELS = { name: 'nom', class: 'classe', hp: 'PV', maxHp: 'PV maximum', energy: 'énergie', maxEnergy: 'énergie maximum',
  initiativeMod: 'initiative', size: 'taille', locked: 'verrou', imageUrl: 'illustration' };
const same = (a, b) => Object.is(a ?? null, b ?? null);

/**
 * Refuse une modification fondée sur des valeurs dépassées. `expect` contient ce que
 * l'éditeur affichait à son ouverture ; l'erreur porte les valeurs actuelles.
 */
function assertUnchanged(target, expect) {
  if (!target || !expect || typeof expect !== 'object') return;
  const changed = Object.keys(LABELS).filter(key => Object.hasOwn(expect, key) && !same(target[key], expect[key]));
  if (!changed.length) return;
  const show = value => value == null || value === '' ? 'aucun' : typeof value === 'boolean' ? (value ? 'oui' : 'non') : value;
  const detail = changed.map(key => key === 'imageUrl' ? LABELS[key] : `${LABELS[key]} : ${show(expect[key])} → ${show(target[key])}`).join(', ');
  const error = new Error(`Modifié entre-temps (${detail}). Vérifiez, puis enregistrez à nouveau.`);
  error.current = Object.fromEntries(changed.map(key => [key, target[key] ?? null]));
  throw error;
}
module.exports = { assertUnchanged };
