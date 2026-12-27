'use strict';
// Journal partagé : des pages que chacun lit ou modifie selon ses droits.
// Une page sans droit pour un participant ne lui est jamais envoyée, pas même son titre.
const { randomUUID } = require('node:crypto');
const { memberIdOf, isMemberId } = require('../rules/members');
const { assetIds } = require('../services/imageUrls');

const MAX_PAGES = 500, MAX_OWN_PAGES = 40, MAX_BODY = 40000, MAX_LINKS = 40;
const LEVELS = ['none', 'read', 'write'];
const rank = level => Math.max(0, LEVELS.indexOf(level));

const pagesOf = room => room?.journal?.pages || [];
/** 'write', 'read' ou null. */
function accessOf(room, viewer, page) {
  if (viewer?.role === 'mj') return 'write';
  if (!viewer || !['player', 'observer'].includes(viewer.role)) return null;
  const own = page.rights?.members?.[memberIdOf(room.id, viewer.identityId)];
  const level = LEVELS[Math.max(rank(page.rights?.default), rank(own))];
  if (level === 'none') return null;
  return viewer.role === 'observer' ? 'read' : level;
}
function text(value, label, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(`${label} : texte de ${max} caractères maximum attendu.`);
  return value;
}
const line = (...args) => text(...args).trim().replace(/\s+/g, ' ');
function rightsOf(value, isMember = isMemberId) {
  if (!value || typeof value !== 'object' || !LEVELS.includes(value.default)) throw new Error('Droits invalides.');
  const members = {};
  for (const [id, level] of Object.entries(value.members || {})) {
    if (!isMemberId(id) || !LEVELS.includes(level)) throw new Error('Droits invalides.');
    if (level !== 'none' && isMember(id)) members[id] = level;
  }
  return { default: value.default, members };
}
const memberIds = room => new Set(Object.keys(room.access?.members || {}).map(id => memberIdOf(room.id, id)));
const tokenAt = (room, link) => room.scenes?.find(s => s.id === link.sceneId)?.tokens?.find(t => t.id === link.tokenId);

/** Pages d'une sauvegarde ou d'une archive, vérifiées. `room` : seuls ses participants gardent leurs droits. */
function normalizeJournal(input, room = null) {
  if (input === undefined || input === null) return undefined;
  const members = room && memberIds(room);
  if (!Array.isArray(input.pages) || input.pages.length > MAX_PAGES) throw new Error('Journal invalide.');
  const seen = new Set();
  return { pages: input.pages.map(page => {
    if (!page || typeof page.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(page.id) || seen.has(page.id)) throw new Error('Journal invalide.');
    seen.add(page.id);
    return {
      id: page.id, title: line(page.title, 'Titre', 120, true), folder: line(page.folder || '', 'Dossier', 60), body: text(page.body || '', 'Texte', MAX_BODY),
      image: typeof page.image === 'string' && assetIds(page.image).size ? page.image : null, gmNotes: text(page.gmNotes || '', 'Notes du MJ', MAX_BODY),
      rights: rightsOf(page.rights || { default: 'none' }, id => !members || members.has(id)),
      links: (Array.isArray(page.links) ? page.links : []).filter(l => typeof l?.sceneId === 'string' && typeof l?.tokenId === 'string').slice(0, MAX_LINKS).map(({ sceneId, tokenId }) => ({ sceneId, tokenId })),
      rev: Number.isSafeInteger(page.rev) && page.rev > 0 ? page.rev : 1, author: String(page.author || '').slice(0, 60),
      ...(isMemberId(page.authorId) && { authorId: page.authorId }), createdAt: String(page.createdAt || '').slice(0, 30), updatedAt: String(page.updatedAt || '').slice(0, 30)
    };
  }) };
}

/** Titres des pages accessibles, tenus à jour en direct. `seesToken` : ce participant voit-il ce pion de la scène ? */
function journalSummary(room, viewer, seesToken = () => false) {
  return pagesOf(room).map(page => ({ page, access: accessOf(room, viewer, page) })).filter(({ access }) => access).map(({ page, access }) => ({
    id: page.id, title: page.title, folder: page.folder, rev: page.rev, updatedAt: page.updatedAt, right: access,
    tokenIds: page.links.filter(link => link.sceneId === room.activeSceneId && tokenAt(room, link) && (viewer.role === 'mj' || seesToken(link.tokenId))).map(link => link.tokenId),
    ...(viewer.role === 'mj' && { shared: page.rights.default !== 'none' ? 'all' : Object.keys(page.rights.members).length })
  }));
}

const journalMethods = {
  _page(room, viewer, pageId) {
    const page = pagesOf(room).find(p => p.id === pageId), access = page && accessOf(room, viewer, page);
    // Même réponse, que la page existe ou non.
    if (!access) throw new Error('Page introuvable.');
    return { page, access };
  },
  /** Page telle que ce participant peut la lire. */
  readPage(roomId, viewer, pageId) {
    const room = this.getRoom(roomId), { page, access } = this._page(room, viewer, pageId);
    const { gmNotes, rights, links, authorId, ...shared } = structuredClone(page);
    if (viewer.role !== 'mj') return { ...shared, right: access };
    return { ...shared, right: access, gmNotes, rights, links: links.map(link => ({ ...link, name: tokenAt(room, link)?.name, scene: room.scenes.find(s => s.id === link.sceneId)?.name })).filter(link => link.name) };
  },
  /** `canUse(url)` : ce participant a-t-il le droit de placer cette image ? */
  savePage(roomId, viewer, { pageId, rev, fields = {} }, { author = '', canUse = () => true } = {}) {
    const room = this.getRoom(roomId), gm = viewer.role === 'mj', me = memberIdOf(room.id, viewer.identityId);
    let page = null;
    if (pageId) {
      const found = this._page(room, viewer, pageId);
      if (found.access !== 'write') throw new Error('Cette page est en lecture seule.');
      ({ page } = found);
      if (rev !== page.rev) throw Object.assign(new Error('Cette page a changé pendant que vous écriviez. Copiez votre texte, puis rouvrez-la.'), { stale: true });
    } else {
      if (pagesOf(room).length >= MAX_PAGES) throw new Error(`${MAX_PAGES} pages maximum par campagne.`);
      if (!gm && pagesOf(room).filter(p => p.authorId === me).length >= MAX_OWN_PAGES) throw new Error(`${MAX_OWN_PAGES} pages maximum par joueur.`);
    }
    // Tout est vérifié avant la première modification.
    const next = {}, has = key => fields[key] !== undefined;
    if (has('title') || !page) next.title = line(fields.title, 'Titre', 120, true);
    if (has('folder')) next.folder = line(fields.folder, 'Dossier', 60);
    if (has('body')) next.body = text(fields.body, 'Texte', MAX_BODY);
    if (has('image') && fields.image !== (page?.image ?? null)) {
      if (fields.image !== null) {
        const id = typeof fields.image === 'string' && [...assetIds(fields.image)][0];
        if (!id || !Object.hasOwn(room.assets || {}, id) || !canUse(fields.image)) throw new Error('Image introuvable.');
      }
      next.image = fields.image;
    }
    if (gm) {
      if (has('gmNotes')) next.gmNotes = text(fields.gmNotes, 'Notes du MJ', MAX_BODY);
      if (has('rights')) { const members = memberIds(room); next.rights = rightsOf(fields.rights, id => members.has(id)); }
      if (has('links')) {
        if (!Array.isArray(fields.links) || fields.links.length > MAX_LINKS) throw new Error(`${MAX_LINKS} pions liés maximum.`);
        next.links = fields.links.map(({ sceneId, tokenId } = {}) => ({ sceneId, tokenId }));
        if (next.links.some(link => !tokenAt(room, link))) throw new Error('Pion introuvable.');
      }
    }
    const now = new Date().toISOString();
    if (page) Object.assign(page, next, { rev: page.rev + 1, updatedAt: now });
    else {
      page = { id: `page_${randomUUID()}`, title: '', folder: '', body: '', image: null, gmNotes: '', links: [], rights: { default: 'none', members: gm ? {} : { [me]: 'write' } },
        ...next, rev: 1, author, authorId: me, createdAt: now, updatedAt: now };
      (room.journal ||= { pages: [] }).pages.push(page);
    }
    this._touch(room);
    return this.readPage(roomId, viewer, page.id);
  },
  removePage(roomId, pageId) {
    const room = this.getRoom(roomId);
    if (!pagesOf(room).some(p => p.id === pageId)) throw new Error('Page introuvable.');
    room.journal.pages = pagesOf(room).filter(p => p.id !== pageId);
    this._touch(room);
  }
};
/** Un participant retiré perd ses droits : ils ne l'attendent pas s'il revient. */
function forgetMember(room, identityId) {
  const id = memberIdOf(room.id, identityId);
  for (const page of pagesOf(room)) delete page.rights.members[id];
  for (const scene of room.scenes || []) for (const token of scene.tokens || []) if (token.visibleTo) token.visibleTo = token.visibleTo.filter(member => member !== id);
}
module.exports = { journalMethods, normalizeJournal, journalSummary, accessOf, pagesOf, forgetMember };
