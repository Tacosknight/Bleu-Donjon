'use strict';
// Lancement en un double-clic : prépare le dossier, démarre le serveur, puis ouvre le navigateur quand la table répond.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const french = /^fr/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
const say = (fr, en) => console.log(french ? fr : en);
const failure = (fr, en) => new Error(french ? fr : en);

function createSettings() {
  const file = path.join(ROOT, '.env'), example = path.join(ROOT, '.env.example');
  if (!fs.existsSync(file) && fs.existsSync(example)) fs.copyFileSync(example, file);
}
/** Le npm livré avec ce Node.js ; à défaut, celui de l'ordinateur. */
function npmCommand() {
  const bin = path.dirname(fs.realpathSync(process.execPath));
  const cli = [path.join(bin, 'node_modules/npm/bin/npm-cli.js'), path.join(bin, '../lib/node_modules/npm/bin/npm-cli.js')].find(file => fs.existsSync(file));
  return cli ? { file: process.execPath, args: [cli], shell: false } : { file: 'npm', args: [], shell: process.platform === 'win32' };
}
/** Installe les dépendances au premier lancement et après une mise à jour du projet. */
function installPackages() {
  const lock = fs.readFileSync(path.join(ROOT, 'package-lock.json')), stamp = path.join(ROOT, 'node_modules', '.bleu-donjon-lock');
  try { if (fs.readFileSync(stamp).equals(lock)) return; } catch { /* jamais installées, ou installées à la main */ }
  say('Installation des composants (une seule fois par version)...', 'Installing components (once per version)...');
  const npm = npmCommand();
  // Les outils de test ne sont gardés que s'ils sont déjà là.
  const omit = fs.existsSync(path.join(ROOT, 'node_modules', '@playwright')) ? [] : ['--omit=dev'];
  const PATH = `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH || process.env.Path || ''}`;
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));
  const { status } = spawnSync(npm.file, [...npm.args, 'install', ...omit, '--no-audit', '--no-fund', '--loglevel=error'], { cwd: ROOT, stdio: 'inherit', shell: npm.shell, env: { ...env, PATH } });
  if (status !== 0) throw failure('Les composants n’ont pas pu être installés. Vérifiez votre connexion à internet, puis relancez.', 'The components could not be installed. Check your internet connection, then start again.');
  fs.writeFileSync(stamp, lock);
}
/** Vrai si un Bleu Donjon répond déjà à cette adresse. */
async function answers(port) {
  try {
    const health = await (await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(1500) })).json();
    return health.status === 'ok' && typeof health.instance === 'string';
  } catch { return false; }
}
const isFree = port => new Promise(resolve => {
  const probe = net.createServer();
  probe.once('error', () => resolve(false));
  probe.listen(port, () => probe.close(() => resolve(true)));
});
/** Le port voulu ; s'il sert à un autre programme, le premier libre parmi les dix suivants. */
async function freePort(wanted) {
  for (let port = wanted; port <= wanted + 10 && port < 65536; port++) if (await isFree(port)) return port;
  throw failure(`Les ports ${wanted} à ${wanted + 10} sont tous occupés. Changez PORT dans le fichier .env.`, `Ports ${wanted} to ${wanted + 10} are all in use. Change PORT in the .env file.`);
}
function openBrowser(url) {
  if (process.env.BLEU_DONJON_NO_BROWSER) return;
  const [file, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  const child = spawn(file, args, { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => say(`Ouvrez ${url} dans votre navigateur.`, `Open ${url} in your browser.`));
  child.unref();
}

async function launch() {
  process.chdir(ROOT);
  createSettings();
  installPackages();
  require('dotenv').config({ quiet: true });
  const wanted = Number(process.env.PORT || 3000);
  if (await answers(wanted)) {
    say('Bleu Donjon est déjà lancé : ouverture du navigateur.', 'Bleu Donjon is already running: opening the browser.');
    return openBrowser(`http://localhost:${wanted}`);
  }
  const port = await freePort(wanted), url = `http://localhost:${port}`;
  if (port !== wanted) {
    say(`Le port ${wanted} est occupé par un autre programme : Bleu Donjon utilise le ${port}.`, `Port ${wanted} is used by another program: Bleu Donjon uses ${port}.`);
    process.env.PORT = String(port);
    process.env.ALLOWED_ORIGINS = [process.env.ALLOWED_ORIGINS, url].filter(Boolean).join(',');
  }
  // Fermer la fenêtre enregistre la partie, comme Ctrl+C.
  process.on('SIGHUP', () => process.emit('SIGTERM'));
  await require('../../server').main();
  for (let tries = 0; !(await answers(port)); tries++) {
    if (tries === 40) throw failure('Le serveur ne répond pas.', 'The server does not answer.');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  say('\nLa table est ouverte. Gardez cette fenêtre pendant la partie ; fermez-la pour arrêter.', '\nThe table is open. Keep this window during the game; close it to stop.');
  openBrowser(url);
}
if (require.main === module) launch().catch(error => { console.error(`\n[!] ${error.message}`); process.exit(1); });
module.exports = { answers, freePort };
