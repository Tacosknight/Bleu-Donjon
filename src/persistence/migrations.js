'use strict';
const { normalizeFog } = require('../rules/fog');

// Une étape par changement de format : MIGRATIONS[n] fait passer une campagne de n à n + 1.
// Une étape publiée ne se modifie plus ; un nouveau format en ajoute une.
const MIGRATIONS = {
  // 1 → 2 (v1.5) : un fichier par campagne, brouillard fusionné en grille.
  1: room => {
    for (const scene of Array.isArray(room.scenes) ? room.scenes : []) if (scene && typeof scene === 'object') normalizeFog(scene);
    return room;
  }
};
const SCHEMA_VERSION = 1 + Object.keys(MIGRATIONS).length;

function migrate(room, from) {
  if (!Number.isSafeInteger(from) || from < 1) throw new Error('Version de campagne invalide.');
  if (from > SCHEMA_VERSION) throw new Error('Campagne enregistrée par une version plus récente de Foundry Lite.');
  for (let version = from; version < SCHEMA_VERSION; version++) room = MIGRATIONS[version](room);
  return room;
}
module.exports = { SCHEMA_VERSION, migrate };
