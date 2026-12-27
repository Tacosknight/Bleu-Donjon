'use strict';
// Essai du lanceur comme sur un ordinateur neuf : Node.js est retiré du PATH, puis la table doit répondre.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { answers } = require('./launch');

const ROOT = path.join(__dirname, '..', '..'), windows = process.platform === 'win32', port = 3456;
const hasNode = folder => fs.existsSync(path.join(folder, windows ? 'node.exe' : 'node'));
/** Sous Linux et macOS, node partage souvent son dossier avec les outils du système : un dossier de liens le remplace. */
function pathWithoutNode() {
  const folders = (process.env.PATH || process.env.Path).split(path.delimiter).filter(Boolean);
  if (windows) return folders.filter(folder => !hasNode(folder)).join(path.delimiter);
  const links = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sans-node-'));
  for (const folder of folders.filter(hasNode)) for (const tool of fs.readdirSync(folder)) {
    if (!['node', 'npm', 'npx', 'corepack'].includes(tool) && !fs.existsSync(path.join(links, tool))) try { fs.symlinkSync(path.join(folder, tool), path.join(links, tool)); } catch { /* lien déjà rompu */ }
  }
  return [...folders.filter(folder => !hasNode(folder)), links].join(path.delimiter);
}
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH')), PATH: pathWithoutNode(), PORT: String(port), ALLOWED_ORIGINS: `http://localhost:${port}`, UPDATE_CHECK: 'false', BLEU_DONJON_NO_BROWSER: '1', BLEU_DONJON_NO_PAUSE: '1' };
const start = () => windows ? spawn('cmd', ['/c', 'start.bat'], { cwd: ROOT, env, stdio: 'inherit' }) : spawn('/bin/sh', [process.platform === 'darwin' ? 'start.command' : 'start.sh'], { cwd: ROOT, env, stdio: 'inherit', detached: true });
const ended = child => new Promise(resolve => (child.exitCode === null ? child.once('exit', resolve) : resolve(child.exitCode)));

(async () => {
  if (fs.existsSync(path.join(ROOT, '.runtime'))) throw new Error('Retirez d’abord le dossier .runtime.');
  const server = start(), limit = Date.now() + 5 * 60000;
  while (!(await answers(port))) {
    if (server.exitCode !== null || Date.now() > limit) throw new Error('La table ne répond pas.');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const runtime = path.join(ROOT, '.runtime', 'node', ...(windows ? ['node.exe'] : ['bin', 'node']));
  if (!fs.existsSync(runtime)) throw new Error('Le lanceur n’a pas utilisé son propre Node.js.');
  if (await ended(start()) !== 0) throw new Error('Un second lancement doit seulement ouvrir le navigateur.');
  if (windows) spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']); else process.kill(-server.pid, 'SIGTERM');
  await ended(server);
  console.log('Lanceur : premier lancement et second lancement réussis.');
})().catch(error => { console.error(error); process.exit(1); });
