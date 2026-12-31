'use strict';
// Automatisations et affichages réglables par campagne. Les valeurs par défaut
// reproduisent le comportement des versions sans réglages.
const DEFAULT_SETTINGS = {
  speedLimit: true,      // vitesse des héros limitée par le serveur
  traps: true,           // déclenchement et détection automatiques des pièges
  damage: true,          // dégâts et états appliqués par pièges et zones
  vision: true,          // vue des joueurs limitée par murs, lumière et brouillard
  hpBars: true,          // barres de PV sur les pions
  monsterHp: true,       // PV des créatures transmis aux joueurs
  severalHeroes: false,  // un joueur peut créer plusieurs héros
  movementPaused: false, // déplacements des joueurs suspendus
  sceneAmbience: true,   // musique et lumière prévues lancées au changement de scène
  moments: true,         // réussites critiques et chutes de héros soulignées
  spells: true,          // les joueurs peuvent lancer les effets de leurs sorts
  approvals: true,       // un joueur demande avant de gagner quelque chose
  turnActions: true,     // actions comptées en combat, réactions à demander
  spoils: true,          // un monstre vaincu propose son butin au MJ
  experience: true       // les PX des vaincus attendent le partage du MJ
};
const isFlag = (input, key) => Boolean(input) && typeof input === 'object' && typeof input[key] === 'boolean';

function normalizeSettings(input, base = DEFAULT_SETTINGS) {
  return Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map(key => [key, isFlag(input, key) ? input[key] : base[key]]));
}
const settingsOf = room => normalizeSettings(room?.settings);
module.exports = { DEFAULT_SETTINGS, normalizeSettings, settingsOf };
