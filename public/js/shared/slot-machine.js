'use strict';

// Machine à sous : contenu et mouvement des trois rouleaux. Le résultat est connu d'avance ; tout part
// de la même graine, donc les rouleaux s'arrêtent au même endroit sur chaque appareil.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotMachine = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const REELS = 3, PULL = 0.4;             // s avant que les rouleaux ne partent : le levier descend
  const STOPS = [2.3, 3.3, 4.9];           // arrêt de chaque rouleau
  const START = 0.4, SETTLE = 0.3, OVER = 0.2; // élan, temps du rebond et dépassement (en cases)
  const FAST = 17, SLOW = 3.2, WAIT = 1.3; // cases par seconde ; le dernier rouleau ralentit et fait attendre
  const SYMBOLS = ['sword', 'skull', 'crown', 'potion', 'dragon', 'key', 'shield', 'moon'];

  function hash(seed, reel, cell) {
    let t = (seed ^ Math.imul(reel + 1, 0x9e3779b1) ^ Math.imul(cell + 1, 0x85ebca6b)) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const eased = t => (t < START ? t * t / (2 * START) : t - START / 2);

  /** `tirage` : { first, last, number, seed }. Une case porte un nombre possible ou un symbole ; jamais un résultat. */
  function machine({ first, last, number, seed }) {
    const size = last - first + 1;
    const reels = STOPS.map((stop, reel) => {
      const end = eased(stop - PULL), waits = reel === REELS - 1;
      // Distance restante, en cases, quand il reste `left` secondes.
      const remaining = left => {
        if (left <= 0) return 0;
        if (left < SETTLE) return -OVER * Math.sin(left / SETTLE * Math.PI);
        const w = left - SETTLE;
        if (!waits) return w * FAST;
        return w < WAIT ? SLOW * w + (FAST - SLOW) * w * w / (2 * WAIT) : SLOW * WAIT + (FAST - SLOW) * WAIT / 2 + (w - WAIT) * FAST;
      };
      const final = Math.ceil(remaining(end)) + 3;
      return {
        stop, final,
        position: time => final - remaining(end - eased(Math.max(0, time - PULL))),
        cell(index) {
          if (index === final) return { number };
          const pick = hash(seed, reel, index), roll = hash(seed ^ 0x2545f491, reel, index);
          const other = first + Math.floor(roll * size);
          if (pick < 0.5 && other !== number) return { number: other };
          return { symbol: SYMBOLS[Math.floor(roll * SYMBOLS.length)] };
        }
      };
    });
    return { reels, duration: STOPS.at(-1) };
  }
  /** Levier : 0 en haut, 1 tiré. */
  function lever(time) {
    if (time < PULL) return Math.sin(time / PULL * Math.PI / 2) ** 2;
    const back = time - PULL;
    return Math.exp(-back * 5) * Math.cos(back * 9);
  }
  return { REELS, PULL, STOPS, SYMBOLS, machine, lever };
});
