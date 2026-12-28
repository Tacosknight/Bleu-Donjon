'use strict';
// Page allégée pour jouer par Internet : le relais gratuit n'accepte que 200 requêtes à la fois, et la page
// compte plus de 80 fichiers. Les scripts et les styles qui se suivent partent donc ensemble.
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const TAGS = { js: /^[ \t]*<script src="(\/js\/[^"]+\.js)"><\/script>\r?\n/, css: /^[ \t]*<link rel="stylesheet" href="(\/css\/[^"]+\.css)">\r?\n/ };
const TYPES = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
const STRICT = /^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use strict\2/;

async function groupPage(directory) {
  const files = new Map(), page = await fs.readFile(path.join(directory, 'index.html'), 'utf8');
  let html = '', group = null;
  const flush = () => {
    if (!group) return;
    const body = Buffer.from(group.parts.join(group.kind === 'js' ? '\n;\n' : '\n'));
    const url = `/groupe/${createHash('sha256').update(body).digest('hex').slice(0, 20)}.${group.kind}`;
    files.set(url, { type: TYPES[group.kind], body });
    html += group.kind === 'js' ? `  <script src="${url}"></script>\n` : `  <link rel="stylesheet" href="${url}">\n`;
    group = null;
  };
  for (const line of page.match(/[^\n]*\n|[^\n]+$/g)) {
    const kind = Object.keys(TAGS).find(name => TAGS[name].test(line));
    if (!kind) { flush(); html += line; continue; }
    const text = await fs.readFile(path.join(directory, TAGS[kind].exec(line)[1]), 'utf8');
    // « use strict » vaut pour tout un fichier : on ne mêle pas ceux qui l'ont et ceux qui ne l'ont pas.
    const key = kind + (kind === 'js' && STRICT.test(text));
    if (group?.key !== key) flush();
    group ||= { key, kind, parts: [] };
    group.parts.push(text);
  }
  flush();
  return { html, files };
}

/** `wanted(req)` : cette requête doit-elle recevoir la page allégée ? */
function serveGroups(directory, wanted) {
  let ready = null;
  const page = () => (ready ||= groupPage(directory).catch(error => { ready = null; throw error; }));
  return async (req, res, next) => {
    const isGroup = req.path.startsWith('/groupe/');
    if (!['GET', 'HEAD'].includes(req.method) || !(isGroup || (['/', '/index.html'].includes(req.path) && wanted(req)))) return next();
    const { html, files } = await page();
    if (!isGroup) return res.set('Cache-Control', 'no-cache').type('html').send(html);
    const file = files.get(req.path);
    if (!file) return res.status(404).end();
    res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': file.type }).send(file.body);
  };
}
module.exports = { groupPage, serveGroups };
