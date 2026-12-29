'use strict';

// Bibliothèque du MJ : la même dans toutes ses campagnes. Dossiers, étiquettes, recherche.
(() => {
  const { el, button, field, selectField, dialog, emit, run, imageField, viewCenter, megabytes } = window.VttUI;
  const KIND = { map: tr('Carte'), token: tr('Pion'), encounter: tr('Rencontre'), image: tr('Image'), npc: tr('PNJ'), table: tr('Table aléatoire'), plan: tr('Rencontre préparée'), attack: tr('Attaque de monstre'), boss: tr('Boss'), room: tr('Salle dessinée') };
  const simple = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tagList = value => value.split(',').map(tag => tag.trim()).filter(Boolean);
  let folderIds = 0;

  /** Nom, dossier (avec ceux qui existent déjà) et étiquettes. */
  function details(entry, folders) {
    const name = field(tr('Nom')), folder = field(tr('Dossier')), tags = field(tr('Étiquettes, séparées par des virgules'));
    const known = el('datalist');
    known.id = `library-folders-${++folderIds}`;
    known.append(...folders.map(value => { const option = el('option'); option.value = value; return option; }));
    name.control.maxLength = 200;
    folder.control.maxLength = 60;
    folder.control.setAttribute('list', known.id);
    name.control.value = entry?.name || '';
    folder.control.value = entry?.folder || '';
    tags.control.value = entry?.tags.join(', ') || '';
    const box = el('div', null, 'stack');
    box.append(name.wrapper, folder.wrapper, tags.wrapper, known);
    return { box, name, values: () => ({ name: name.control.value.trim(), folder: folder.control.value.trim(), tags: tagList(tags.control.value) }) };
  }

  function models(panel, status) {
    const search = field(tr('Rechercher'), 'search'), folder = selectField(tr('Dossier'), []), type = selectField(tr('Type'), [['', tr('Tous')], ...Object.entries(KIND)]);
    const filters = el('div', null, 'cols'), list = el('ul', null, 'dialog-list'), foot = el('div', null, 'stack'), adding = el('details', null, 'library-add');
    filters.append(folder.wrapper, type.wrapper);
    let entries = [], editing = null;
    const folders = () => [...new Set(entries.map(entry => entry.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, LANGUAGE));

    const place = entry => run(status, async () => {
      if (entry.type === 'table') return window.tablesUI();
      if (entry.type === 'plan') return window.encounterUI(entry);
      if (entry.type === 'boss') return window.bossUI(entry.id);
      if (entry.type === 'room') return window.editRoom({ id: entry.id, room: entry.room, done: () => run(status, refresh)() });
      const { result } = await emit('library:instantiate', { id: entry.id, center: viewCenter() });
      if (entry.type === 'image') return window.tokenMakerUI({ url: result.result.url, name: entry.name });
      status.textContent = entry.type === 'npc' ? tr`« ${entry.name} » est dans les PNJ de cette campagne.` : entry.type === 'map' ? tr`Scène « ${entry.name} » créée. Ouvrez-la depuis le menu des scènes.` : tr`« ${entry.name} » est au centre de la carte.`;
    });
    const row = entry => {
      const item = el('li', null, 'library-entry');
      const picture = el(entry.image ? 'img' : 'span', null, 'library-picture');
      if (entry.image) Object.assign(picture, { src: entry.image, alt: '', loading: 'lazy' });
      else picture.innerHTML = Icons.html(entry.icon || { map: 'map', encounter: 'swords', table: 'dice', plan: 'swords', attack: 'swords', room: 'map' }[entry.type] || 'pawn');
      const text = el('span');
      const count = entry.tokens ? tr`, ${entry.tokens.length} pion${entry.tokens.length > 1 ? 's' : ''}` : '';
      text.append(el('b', entry.name), el('small', `${KIND[entry.type]}${count}${entry.type === 'table' ? tr`, ${entry.rows} résultat${entry.rows > 1 ? 's' : ''}` : ''}${entry.folder ? tr`, dans ${entry.folder}` : ''}`));
      if (entry.tags.length) text.append(el('small', tr`Étiquettes : ${entry.tags.join(', ')}`));
      const actions = el('div', null, 'actions');
      const put = button({ map: tr('Créer la scène'), image: tr('Créer un jeton'), npc: tr('Ajouter aux PNJ'), table: tr('Ouvrir'), plan: tr('Ouvrir'), boss: tr('Ouvrir'), room: tr('Dessiner') }[entry.type] || tr('Poser ici'), place(entry));
      const edit = button(tr('Modifier'), () => { editing = editing === entry.id ? null : entry.id; draw(); });
      const remove = button(tr('Supprimer'), run(status, async () => {
        if (!confirm(tr`Supprimer « ${entry.name} » de la bibliothèque, pour toutes vos campagnes ? Ce qui est déjà posé reste.`)) return;
        await emit('library:delete', { id: entry.id });
        await refresh();
      }));
      remove.classList.add('btn-danger');
      for (const node of [put, edit, remove]) node.setAttribute('aria-label', tr`${node.textContent} : ${entry.name}`);
      // Une attaque se reprend depuis la fiche d'attaque d'un monstre.
      if (entry.type === 'attack') text.append(el('small', tr('À reprendre dans la fiche d’attaque d’un monstre.')));
      else actions.append(put);
      if (entry.type === 'image') {
        const show = button(tr('Montrer'), run(status, async () => {
          const { result } = await emit('library:instantiate', { id: entry.id });
          if (await window.showImageToAll({ url: result.result.url, title: entry.name })) status.textContent = tr('Image montrée.');
        }));
        show.setAttribute('aria-label', tr`Montrer : ${entry.name}`);
        actions.append(show);
      }
      actions.append(edit, remove);
      item.append(picture, text, actions);
      if (editing === entry.id) {
        const form = details(entry, folders());
        const save = button(tr('Enregistrer'), run(status, async () => { await emit('library:update', { id: entry.id, fields: form.values() }); editing = null; await refresh(); }));
        save.classList.add('btn-primary');
        form.box.append(save);
        item.append(form.box);
      }
      return item;
    };
    const draw = () => {
      const words = simple(search.control.value).split(/\s+/).filter(Boolean);
      const shown = entries.filter(entry => (!type.control.value || entry.type === type.control.value) &&
        (folder.control.value === '' || entry.folder === folder.control.value.slice(1)) &&
        words.every(word => simple([entry.name, entry.folder, KIND[entry.type], ...entry.tags, ...entry.tokens || []].join(' ')).includes(word)));
      list.replaceChildren(...shown.map(row));
      if (!shown.length) list.append(el('li', entries.length ? tr('Rien ne correspond à cette recherche.') : tr('Votre bibliothèque est vide. Ajoutez une rencontre ou une carte : elle vous suivra dans toutes vos campagnes.'), 'hint'));
    };
    const refresh = async () => {
      const { result } = await emit('library:list');
      entries = result.entries.sort((a, b) => a.name.localeCompare(b.name, LANGUAGE));
      const chosen = folder.control.value;
      folder.control.replaceChildren(...[['', tr('Tous')], ...folders().map(name => [`/${name}`, name]), ['/', tr('Sans dossier')]].map(([value, text]) => { const option = el('option', text); option.value = value; return option; }));
      folder.control.value = [...folder.control.options].some(option => option.value === chosen) ? chosen : '';
      used.textContent = tr`Images : ${megabytes(result.used)} sur ${megabytes(result.quota)}.`;
      draw();
    };
    search.control.addEventListener('input', draw);
    for (const control of [folder.control, type.control]) control.addEventListener('change', draw);

    // Ajouter ce qui est sur la scène, ou une image
    function addForm() {
      const kind = selectField(tr('Quoi'), [['encounter', tr('Des pions de cette scène')], ['map', tr('La scène entière, sans les héros')], ['image', tr('Une image de mon ordinateur')]]);
      const tokens = (tacticalMapState.tokens || []).filter(token => token.type !== 'player');
      const picks = el('fieldset', null, 'dialog-set'), picture = imageField(tr('Image')), form = details(null, folders());
      picks.append(el('legend', tr('Pions')), ...tokens.map(token => {
        const label = el('label', null, 'check'), pick = el('input');
        pick.type = 'checkbox';
        pick.value = token.id;
        label.append(pick, el('span', token.name || tr('Pion')));
        return label;
      }));
      if (!tokens.length) picks.append(el('p', tr('Aucun pion hors héros sur cette scène.'), 'hint'));
      const sync = () => {
        picks.classList.toggle('hidden', kind.control.value !== 'encounter');
        picture.wrapper.classList.toggle('hidden', kind.control.value !== 'image');
        if (kind.control.value === 'map' && !form.name.control.value) form.name.control.value = tacticalMapState.sceneName || '';
      };
      kind.control.addEventListener('change', sync);
      picture.control.addEventListener('change', () => { if (!form.name.control.value) form.name.control.value = picture.control.files[0]?.name.replace(/\.[^.]+$/, '') || ''; });
      const save = button(tr('Ajouter'), run(status, async () => {
        const values = form.values();
        if (!values.name) throw new Error(tr('Indiquez un nom.'));
        const data = { ...values, type: kind.control.value };
        if (data.type === 'encounter') {
          data.tokenIds = [...picks.querySelectorAll('input:checked')].map(input => input.value);
          if (!data.tokenIds.length) throw new Error(tr('Cochez au moins un pion.'));
          if (data.tokenIds.length === 1) data.type = 'token';
        }
        if (data.type === 'image') data.url = await uploadImage(picture.control.files[0], { maxSide: 2048 });
        await emit('library:create', data);
        adding.open = false;
        await refresh();
        status.textContent = tr`« ${values.name} » est dans la bibliothèque.`;
      }));
      save.classList.add('btn-primary');
      const box = el('div', null, 'stack');
      box.append(kind.wrapper, picks, picture.wrapper, form.box, save);
      sync();
      return box;
    }
    const addTitle = el('summary', tr('Ajouter à la bibliothèque'));
    adding.addEventListener('toggle', () => adding.replaceChildren(addTitle, ...(adding.open ? [addForm()] : [])));
    adding.append(addTitle);

    const used = el('p', null, 'hint'), transfer = el('div', null, 'actions'), out = el('a', tr('Exporter la bibliothèque'), 'btn'), back = el('input', null, 'hidden');
    out.href = '/api/library/archive';
    out.download = '';
    back.type = 'file';
    back.accept = '.zip,application/zip';
    back.setAttribute('aria-label', tr('Archive de bibliothèque ou de campagne'));
    back.addEventListener('change', run(status, async () => {
      if (!back.files[0]) return;
      status.textContent = tr('Envoi de l’archive');
      const body = new FormData();
      body.append('file', back.files[0]);
      back.value = '';
      const result = await fetch('/api/library/import', { method: 'POST', body }).then(response => response.json()).catch(() => null);
      if (!result?.success) throw new Error(tr.server(result?.error) || tr('Import impossible.'));
      await refresh();
      status.textContent = tr`${result.added} modèle${result.added > 1 ? 's' : ''} ajouté${result.added > 1 ? 's' : ''}.${result.missing ? tr` ${result.missing} image(s) manquaient dans l’archive.` : ''}`;
    }));
    transfer.append(out, button(tr('Importer'), () => back.click()), back);
    foot.append(used, transfer);
    panel.replaceChildren(adding, search.wrapper, filters, list, foot);
    return refresh();
  }

  window.libraryUI = (tab = 'models') => {
    const d = dialog(tr('Bibliothèque'));
    d.box.classList.add('dialog-wide');
    const tabs = el('div', null, 'segments'), panel = el('div', null, 'stack');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', tr('Contenu'));
    const open = (key, fill) => run(d.status, async () => {
      for (const node of tabs.children) { const active = node.dataset.key === key; node.classList.toggle('is-active', active); node.setAttribute('aria-pressed', String(active)); }
      await fill(panel, d.status);
    });
    const views = { models: [tr('Mes modèles'), models], images: [tr('Images de la campagne'), window.campaignImages] };
    for (const [key, [text, fill]] of Object.entries(views)) { const node = button(text, open(key, fill)); node.dataset.key = key; tabs.append(node); }
    d.body.append(tabs, panel);
    open(tab, views[tab][1])();
  };
})();
