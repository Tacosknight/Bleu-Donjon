'use strict';

// Journal partagé : liste des pages, lecture, écriture, droits par participant, liens vers d'autres pages et des pions.
(() => {
  const { el, button, field, selectField, ask, emit, run, imageField } = window.VttUI;
  const view = document.getElementById('view-journal');
  const tab = document.getElementById('nav-tab-journal');
  const RIGHTS = [['none', tr('Personne')], ['read', tr('Toute la table peut lire')], ['write', tr('Toute la table peut écrire')]];
  const simple = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let pages = [], known = null; // known : id → rev déjà vues, pour signaler les nouveautés
  let open = null; // { page, editing, stale }

  const list = el('div', null, 'journal-list'), sheet = el('article', null, 'journal-page');
  const status = el('p', '', 'dialog-status');
  status.setAttribute('role', 'status');
  const search = field(tr('Rechercher une page'), 'search'), entries = el('div', null, 'journal-entries');
  const create = button(tr('Nouvelle page'), () => edit({ title: '', folder: '', body: '', image: null, gmNotes: '', rights: { default: 'none', members: {} }, links: [] }));
  create.classList.add('btn-primary');
  list.append(create, search.wrapper, entries);
  view.append(list, sheet);
  search.control.addEventListener('input', () => drawList());

  /** Participants à cocher ou à régler, avec leur identifiant public. */
  window.VttUI.participants = async roles => (await emit('room:members:list')).members.filter(member => roles.includes(member.role));

  // --- Liste -------------------------------------------------------------------------
  function drawList() {
    create.classList.toggle('hidden', CURRENT_ROLE === 'observer');
    const words = simple(search.control.value).split(/\s+/).filter(Boolean);
    const shown = pages.filter(page => words.every(word => simple(`${page.title} ${page.folder}`).includes(word)));
    const folders = Map.groupBy ? Map.groupBy(shown, page => page.folder) : shown.reduce((map, page) => map.set(page.folder, [...map.get(page.folder) || [], page]), new Map());
    entries.replaceChildren(...[...folders].sort(([a], [b]) => a.localeCompare(b, LANGUAGE)).flatMap(([folder, items]) => {
      const group = el('ul');
      group.append(...items.sort((a, b) => a.title.localeCompare(b.title, LANGUAGE)).map(page => {
        const item = el('li'), node = el('button', null, 'journal-entry');
        node.type = 'button';
        node.append(el('b', page.title));
        const notes = [];
        if (known && known.get(page.id) !== page.rev) notes.push(tr('Nouveau'));
        if (CURRENT_ROLE === 'mj') notes.push(page.shared === 'all' ? tr('Toute la table') : page.shared ? tr`${page.shared} participant${page.shared > 1 ? 's' : ''}` : tr('Vous seul'));
        else if (page.right === 'write') notes.push(tr('Modifiable'));
        if (notes.length) node.append(el('small', notes.join(', ')));
        if (open?.page.id === page.id) node.setAttribute('aria-current', 'true');
        node.addEventListener('click', () => window.openPage(page.id));
        item.append(node);
        return item;
      }));
      return folder ? [el('h3', folder), group] : [group];
    }));
    if (!shown.length) entries.append(el('p', pages.length ? tr('Aucune page ne correspond.') : CURRENT_ROLE === 'mj' ? tr('Aucune page. Écrivez une lettre, un résumé ou une description, puis choisissez qui la lit.') : tr('Aucune page pour vous pour l’instant.'), 'hint'));
  }

  // --- Lecture ----------------------------------------------------------------------------
  /** Texte simple : titres (# ), listes (- ), **gras**, et [[Titre]] vers une autre page. Rien n'est interprété comme du HTML. */
  function render(text) {
    const box = el('div', null, 'journal-text');
    const inline = (parent, line) => {
      for (const part of line.split(/(\[\[[^\]\n]{1,120}\]\]|\*\*[^*\n]+\*\*)/)) {
        if (part.startsWith('[[') && part.endsWith(']]')) {
          const title = part.slice(2, -2), target = pages.find(page => simple(page.title) === simple(title));
          if (target) { const link = el('button', title, 'link'); link.type = 'button'; link.addEventListener('click', () => window.openPage(target.id)); parent.append(link); }
          else parent.append(CURRENT_ROLE === 'mj' ? tr`${title} (page absente)` : title);
        } else if (part.startsWith('**') && part.length > 4) parent.append(el('b', part.slice(2, -2)));
        else if (part) parent.append(part);
      }
      return parent;
    };
    for (const block of text.replace(/\r/g, '').split(/\n{2,}/)) {
      let items = null, paragraph = null;
      for (const line of block.split('\n')) {
        const title = line.match(/^#{1,3}\s+(.+)/), item = line.match(/^[-*]\s+(.+)/);
        if (title) { box.append(inline(el('h3'), title[1])); items = paragraph = null; }
        else if (item) { if (!items) box.append(items = el('ul')); items.append(inline(el('li'), item[1])); paragraph = null; }
        else if (line.trim()) { if (paragraph) paragraph.append(el('br')); else box.append(paragraph = el('p')); inline(paragraph, line); items = null; }
      }
    }
    return box;
  }
  const tokensOf = page => (pages.find(p => p.id === page.id)?.tokenIds || []).map(id => (tacticalMapState.tokens || []).find(t => t.id === id)).filter(Boolean);
  const back = () => { const node = button(tr('Toutes les pages'), close); node.classList.add('journal-back'); return node; };

  function draw() {
    view.classList.toggle('has-page', Boolean(open));
    drawList();
    if (!open) { sheet.replaceChildren(el('p', tr('Choisissez une page.'), 'empty')); return; }
    if (open.editing) return;
    const { page } = open, gm = CURRENT_ROLE === 'mj';
    const actions = el('div', null, 'actions');
    if (page.right === 'write') actions.append(button(tr('Modifier'), () => edit(page)));
    if (gm && page.image) actions.append(button(tr('Montrer l’image'), () => window.showImageToAll({ url: page.image, title: page.title })));
    if (gm) {
      const remove = button(tr('Supprimer'), run(status, async () => {
        if (!confirm(tr`Supprimer « ${page.title} » pour tout le monde ?`)) return;
        await emit('journal:delete', { pageId: page.id });
        close();
      }));
      remove.classList.add('btn-danger');
      actions.append(remove);
    }
    const parts = [back(), el('h2', page.title), status];
    if (page.image) { const image = el('img', null, 'journal-image'); Object.assign(image, { src: page.image, alt: tr`Illustration de ${page.title}` }); parts.push(image); }
    parts.push(page.body.trim() ? render(page.body) : el('p', tr('Page vide.'), 'hint'));
    const tokens = tokensOf(page);
    if (tokens.length) {
      const links = el('p', tr('Sur la carte : '), 'journal-links');
      for (const token of tokens) { const link = el('button', token.name, 'link'); link.type = 'button'; link.addEventListener('click', () => { switchView('map'); centerCameraOnToken(token); }); links.append(link, ' '); }
      parts.push(links);
    }
    if (gm && page.gmNotes) { const notes = el('section', null, 'gm-notes'); notes.append(el('h3', tr('Pour vous seul')), render(page.gmNotes)); parts.push(notes); }
    parts.push(el('p', tr`Page de ${page.author || tr('la table')}, modifiée le ${new Date(page.updatedAt).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })}.`, 'hint'), actions);
    sheet.replaceChildren(...parts);
  }
  const close = () => { open = null; status.textContent = ''; draw(); };
  window.closeJournalPage = close;
  const leaving = () => !open?.editing || !open.dirty || confirm(tr('Abandonner vos modifications sur cette page ?'));
  const load = async id => {
    const { page } = await ask('journal:read', { pageId: id });
    status.textContent = '';
    open = { page };
    known?.set(page.id, page.rev);
    draw();
  };
  window.openPage = async id => {
    if (!leaving()) return;
    switchView('journal');
    try { await load(id); sheet.scrollTop = 0; } catch (error) { notify(error.message); }
  };

  // --- Écriture -----------------------------------------------------------------------------
  function edit(page) {
    if (!leaving()) return;
    const gm = CURRENT_ROLE === 'mj';
    open = { page, editing: true, dirty: false };
    status.textContent = '';
    const title = field(tr('Titre')), folder = field(tr('Dossier (facultatif)')), body = el('label', null, 'field'), text = el('textarea', null, 'input');
    title.control.maxLength = 120;
    title.control.value = page.title;
    folder.control.maxLength = 60;
    folder.control.value = page.folder;
    text.rows = 14;
    text.maxLength = 40000;
    text.value = page.body;
    body.append(el('span', tr('Texte'), 'label'), text);
    const insert = selectField(tr('Insérer un lien vers'), [['', tr('Choisir une page')], ...pages.filter(p => p.id !== page.id).map(p => [p.title, p.title])]);
    insert.control.addEventListener('change', () => {
      if (insert.control.value) text.setRangeText(`[[${insert.control.value}]]`, text.selectionStart, text.selectionEnd, 'end');
      insert.control.value = '';
      open.dirty = true;
      text.focus();
    });
    const picture = imageField(page.image ? tr('Remplacer l’image') : tr('Image (facultative)'));
    const removeImage = el('label', null, `check${page.image ? '' : ' hidden'}`), noImage = el('input');
    noImage.type = 'checkbox';
    removeImage.append(noImage, el('span', tr('Retirer l’image actuelle')));
    const form = el('form', null, 'stack');
    const parts = [title.wrapper, folder.wrapper, body, el('p', tr('« # » en début de ligne pour un titre, « - » pour une liste, **gras**.'), 'hint'), insert.wrapper, picture.wrapper, removeImage];
    let collect = () => ({});
    if (gm) {
      const common = selectField(tr('Qui a accès, en plus de vous'), RIGHTS), people = el('fieldset', null, 'dialog-set'), members = { ...page.rights.members };
      common.control.value = page.rights.default;
      people.append(el('legend', tr('Droits par participant')));
      window.VttUI.participants(['player', 'observer']).then(all => {
        for (const member of all) {
          const pick = selectField(member.name, [['none', tr('Comme le reste de la table')], ['read', tr('Peut lire')], ...(member.role === 'player' ? [['write', tr('Peut écrire')]] : [])]);
          pick.control.value = members[member.memberId] || 'none';
          pick.control.addEventListener('change', () => { members[member.memberId] = pick.control.value; });
          people.append(pick.wrapper);
        }
        if (!all.length) people.append(el('p', tr('Aucun joueur n’a encore rejoint la table.'), 'hint'));
      }).catch(error => people.append(el('p', error.message, 'hint')));
      const notes = el('label', null, 'field'), secret = el('textarea', null, 'input');
      secret.rows = 4;
      secret.maxLength = 40000;
      secret.value = page.gmNotes || '';
      notes.append(el('span', tr('Notes pour vous seul'), 'label'), secret);
      notes.classList.toggle('hidden', window.secretsAway()); // sur le téléphone seulement
      const tokens = el('fieldset', null, 'dialog-set'), sceneId = tacticalMapState.activeSceneId || tacticalMapState.id;
      tokens.append(el('legend', tr('Pions liés, sur la scène ouverte')));
      for (const token of tacticalMapState.tokens || []) {
        const label = el('label', null, 'check'), box = el('input');
        box.type = 'checkbox';
        box.value = token.id;
        box.checked = page.links.some(link => link.tokenId === token.id);
        label.append(box, el('span', token.name || tr('Pion')));
        tokens.append(label);
      }
      if (!tacticalMapState.tokens?.length) tokens.append(el('p', tr('Aucun pion sur cette scène.'), 'hint'));
      parts.push(common.wrapper, people, tokens, notes);
      collect = () => ({
        gmNotes: secret.value, rights: { default: common.control.value, members },
        links: [...page.links.filter(link => link.sceneId !== sceneId).map(({ sceneId: scene, tokenId }) => ({ sceneId: scene, tokenId })), ...[...tokens.querySelectorAll('input:checked')].map(input => ({ sceneId, tokenId: input.value }))]
      });
    } else if (!page.id) parts.push(el('p', tr('Vous et le MJ pourrez la lire. Le MJ peut ensuite la partager.'), 'hint'));
    const actions = el('div', null, 'actions'), save = el('button', tr('Enregistrer'), 'btn btn-primary');
    save.type = 'submit';
    actions.append(save, button(tr('Annuler'), () => { if (!leaving()) return; if (page.id) load(page.id).then(() => { sheet.scrollTop = 0; }, error => { notify(error.message); close(); }); else close(); }));
    form.append(...parts, actions);
    form.addEventListener('input', () => { if (open) open.dirty = true; });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      run(status, async () => {
        const fields = { title: title.control.value, folder: folder.control.value, body: text.value, ...collect() };
        if (picture.control.files[0]) fields.image = await uploadImage(picture.control.files[0], { maxSide: 2048 });
        else if (noImage.checked) fields.image = null;
        const { page: saved } = await ask('journal:save', { ...(page.id && { pageId: page.id, rev: page.rev }), fields });
        open = { page: saved };
        known?.set(saved.id, saved.rev);
        draw();
      })().finally(() => { save.disabled = false; if (open?.editing && status.textContent) status.scrollIntoView({ block: 'center' }); });
    });
    sheet.replaceChildren(el('h2', page.id ? tr`Modifier ${page.title}` : tr('Nouvelle page')), status, form);
    draw();
    sheet.scrollTop = 0;
    title.control.focus();
  }

  // --- Pions liés -----------------------------------------------------------------------------
  const pagesOfToken = tokenId => pages.filter(page => page.tokenIds.includes(tokenId));
  window.journalPages = () => pages;
  window.hasPages = tokenId => pages.some(page => page.tokenIds.includes(tokenId));
  /** Ouvre la page d'un pion, ou laisse choisir s'il en a plusieurs. Rend false s'il n'en a pas. */
  window.openTokenPages = tokenId => {
    const linked = pagesOfToken(tokenId);
    if (linked.length === 1) window.openPage(linked[0].id);
    else if (linked.length) {
      const d = window.VttUI.dialog(tr('Pages liées à ce pion'));
      d.body.append(...linked.map(page => button(page.title, () => { d.box.close(); window.openPage(page.id); })));
    }
    return linked.length > 0;
  };

  // --- Suivi en direct ----------------------------------------------------------------------------
  window.onJournal = next => {
    const first = !known;
    pages = next;
    if (first) known = new Map(pages.map(page => [page.id, page.rev]));
    for (const id of known.keys()) if (!pages.some(page => page.id === id)) known.delete(id);
    const fresh = pages.some(page => known.get(page.id) !== page.rev && open?.page.id !== page.id);
    tab.classList.toggle('has-news', fresh);
    if (fresh) tab.setAttribute('aria-label', tr('Journal, du nouveau'));
    else tab.removeAttribute('aria-label');
    const current = open?.page.id && pages.find(page => page.id === open.page.id);
    if (open?.page.id && !current) { close(); notify(tr('Cette page n’est plus disponible.')); }
    else if (current && !open.editing && current.rev !== open.page.rev) load(current.id).catch(close);
    else if (open?.editing) drawList();
    else draw();
    requestMapRender();
  };
  /** Autre campagne : rien de la précédente ne reste affiché. */
  window.resetJournal = () => { known = null; open = null; pages = []; tab.classList.remove('has-news'); draw(); };
  draw();
})();
