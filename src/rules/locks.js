'use strict';
// Serrures : difficulté, et résistance selon l'angle du crochet. Le bon angle ne quitte jamais le serveur.
const { randomInt } = require('node:crypto');

// half : demi-largeur, en degrés, de la zone où la serrure cède ; spread : au-delà, étendue où elle tourne un peu ;
// strain : millisecondes qu'un crochet neuf tient en forçant ; dc : score à atteindre aux dés.
const LEVELS = {
  easy: { name: 'Très facile', half: 15, spread: 60, strain: 3200, dc: 8 },
  simple: { name: 'Facile', half: 10, spread: 48, strain: 2600, dc: 11 },
  medium: { name: 'Moyenne', half: 6.5, spread: 38, strain: 2000, dc: 14 },
  hard: { name: 'Difficile', half: 4, spread: 28, strain: 1500, dc: 17 },
  master: { name: 'Maître', half: 2.5, spread: 20, strain: 1100, dc: 20 }
};
const RANGE = 90;       // le crochet va de -90° à 90°
const TRIES = 3;
const TURN_MS = 700;    // temps d'un tour complet de la serrure
const PRESS_WEAR = 0.08; // ce que coûte chaque pression ratée : essayer tous les angles d'affilée casse le crochet
const isLevel = value => typeof value === 'string' && Object.hasOwn(LEVELS, value);
const secretAngle = () => randomInt(-170, 171) / 2;

/** Part du tour que la serrure accepte, de 0 à 1. Arrondie : elle guide la main sans donner l'angle. */
function turnLimit(level, secret, angle) {
  const { half, spread } = LEVELS[level], gap = Math.abs(angle - secret);
  if (gap <= half) return 1;
  return Math.max(0, Math.min(0.95, Math.round((1 - (gap - half) / spread) * 20) / 20));
}
/** Serrure d'un objet : { level, locked, reveal }, ou null. */
function readLock(raw) {
  if (!raw || typeof raw !== 'object' || !isLevel(raw.level)) return null;
  return { level: raw.level, locked: raw.locked !== false, reveal: raw.reveal === true };
}
module.exports = { LEVELS, RANGE, TRIES, TURN_MS, PRESS_WEAR, isLevel, secretAngle, turnLimit, readLock };
