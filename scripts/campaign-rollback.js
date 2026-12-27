'use strict';
// Retour à la v1.4 ou antérieure : réécrit rooms.json depuis les campagnes actuelles.
const fs = require('node:fs/promises');
const path = require('node:path');
const CampaignRepository = require('../src/persistence/CampaignRepository');
const { openMigrated } = require('../src/persistence/CampaignStore');

const usage = 'Usage : node scripts/campaign-rollback.js --data-directory DIR [--apply]\nServeur arrêté uniquement. Sans --apply, rien n’est modifié.';

async function main(argv) {
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return; }
  const apply = argv.includes('--apply');
  const rest = argv.filter(arg => arg !== '--apply');
  if (rest.length !== 2 || rest[0] !== '--data-directory' || rest[1].startsWith('--') || argv.length - rest.length > 1) throw new Error('Arguments invalides.');
  const directory = path.resolve(rest[1]);
  const root = path.join(directory, 'campaigns');
  const migrated = await openMigrated(directory);
  if (!migrated) throw new Error('Aucune campagne au format v1.5 dans ce répertoire.');
  const { store, rooms } = migrated;
  if (store.problems.length) throw new Error('Certaines campagnes sont illisibles : corrigez-les ou déplacez leur dossier avant le retour.');
  const names = Object.keys(rooms);
  console.log(`${names.length} campagne(s) : ${names.join(', ') || 'aucune'}`);
  if (!apply) { console.log('Simulation : aucun fichier modifié.'); return; }

  const repository = new CampaignRepository(path.join(directory, 'rooms.json'), { retention: Number.MAX_SAFE_INTEGER });
  const { revision } = await repository.load();
  await repository.save({ schemaVersion: 1, revision: revision + 1, rooms: { ...rooms } });
  const aside = path.join(directory, `campaigns.retour-${Date.now()}`);
  await fs.rename(root, aside);
  console.log(`rooms.json est à jour. Le dossier v1.5, messages compris, est conservé dans ${aside}. Installez maintenant l’ancienne version.`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(`Erreur : ${error.message}\n${usage}`);
  process.exitCode = 1;
});
