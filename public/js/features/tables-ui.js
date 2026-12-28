'use strict';

// Tables aléatoires du MJ : écrire, tirer en secret, puis montrer le résultat à toute la table.
(() => {
  const { el, button, field, dialog, emit, run } = window.VttUI;
  const simple = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const count = tr.count;
  const outline = ({ first, last, rows }) => tr`${count(rows, 'résultat')}, tirage de ${first} à ${last}`;
  const EXAMPLES = [
    [tr('Rencontre en forêt'), tr('1-6 : Rien, le vent dans les branches.\n7-10 : Traces fraîches, 1d4 loups passés dans l’heure.\n11-13 : Un marchand égaré. Il paie son escorte : [Butin de poche]\n14-16 : 1d6 gobelins en embuscade.\n17-18 : Un pont effondré, une heure de détour.\n19 : Un ours et son petit.\n20 : Une clairière où aucun oiseau ne chante.')],
    [tr('Butin de poche'), tr('1-3 : 2d6 pièces de cuivre\n4-5 : 1d6 pièces d’argent et un dé pipé\n6 : Une clé gravée d’un numéro')],
    [tr('Rumeurs de taverne'), tr('Le puits du village donne de l’eau tiède depuis trois jours.\nLe bailli cherche des bras, sans dire pourquoi.\nQuelqu’un achète les vieilles cartes, au prix fort.\nOn a revu de la lumière dans la tour en ruine.\nLe moulin tourne la nuit, sans vent.\nUn cheval sellé est revenu seul du nord.')]
  ];

  window.tablesUI = () => {
    if (CURRENT_ROLE !== 'mj') return;
    const d = dialog(tr('Tables aléatoires')), panel = el('div', null, 'stack');
    d.box.classList.add('dialog-wide');
    d.body.append(panel);
    let tables = [], draws = [];

    /** Dernier tirage : le lire, le montrer, ou recommencer. */
    function result(draw) {
      const card = el('section', null, 'table-draw'), text = el('div'), actions = el('div', null, 'actions');
      card.setAttribute('aria-label', tr('Dernier tirage'));
      text.append(el('small', draw.name), el('p', draw.away ? tr('Tirage fait. Lisez-le sur votre téléphone : cet écran est peut-être vu par d’autres.') : draw.text));
      card.append(el('strong', draw.away ? '?' : draw.number), text, actions);
      const again = button(tr('Tirer à nouveau'), roll(draw.tableId));
      if (!tables.some(table => table.id === draw.tableId)) again.disabled = true;
      if (draw.shown) actions.append(el('span', tr('Montré à la table'), 'table-shown'), again);
      else {
        const secret = el('label', null, 'check'), box = el('input');
        box.type = 'checkbox';
        secret.append(box, el('span', tr('Cacher le nom de la table')));
        const show = button(tr('Montrer à la table'), run(d.status, async () => {
          show.disabled = true;
          try { const { draw: shown } = await emit('table:show', { id: draw.id, hideName: box.checked }); keep(shown); list(); } finally { show.disabled = false; }
        }));
        show.classList.add('btn-primary');
        actions.append(show, again, secret);
      }
      return card;
    }
    const keep = draw => { draws = [draw, ...draws.filter(item => item.id !== draw.id)]; };
    const roll = id => run(d.status, async () => {
      const { draw } = await emit('table:roll', { id });
      window.guideDone('table');
      keep(draw);
      list();
      panel.querySelector('.table-draw .btn-primary')?.focus();
      d.box.scrollTop = 0;
      if (!draw.away) window.announce(tr`${draw.name}, ${draw.number} : ${draw.text}`);
    });

    const search = field(tr('Rechercher'), 'search'), rows = el('ul', null, 'dialog-list');
    const row = table => {
      const item = el('li', null, 'library-entry table-entry'), name = el('span'), actions = el('div', null, 'actions');
      name.append(el('b', table.name), el('small', `${outline(table)}${table.folder ? tr`, dans ${table.folder}` : ''}`));
      const draw = button(tr('Tirer'), roll(table.id)), change = button(tr('Modifier'), run(d.status, () => edit(table.id)));
      const share = button(tr('Exporter'), run(d.status, async () => {
        const known = new Map(tables.map(item => [RandomTables.key(item.name), item.id]));
        known.set(RandomTables.key(table.name), table.id);
        const found = await ShareFiles.withCited(table.name, async name => { const id = known.get(RandomTables.key(name)); return id ? (await emit('library:table', { id })).result : null; });
        window.saveFile('table', table.name, ShareFiles.packTables(found));
        d.status.textContent = found.length > 1 ? tr`Fichier enregistré, avec les tables citées : ${found.slice(1).map(item => item.name).join(', ')}.` : tr('Fichier enregistré.');
      }));
      for (const node of [draw, change, share]) node.setAttribute('aria-label', tr`${node.textContent} : ${table.name}`);
      actions.append(draw, change, share);
      item.append(name, actions);
      return item;
    };
    function fill() {
      const words = simple(search.control.value).split(/\s+/).filter(Boolean);
      const shown = tables.filter(table => words.every(word => simple(`${table.name} ${table.folder || ''}`).includes(word)));
      rows.replaceChildren(...shown.map(row));
      if (tables.length && !shown.length) rows.append(el('li', tr('Aucune table ne correspond.'), 'hint'));
    }
    search.control.addEventListener('input', fill);
    /** Ajoute les tables d'un fichier, toutes ou aucune. */
    const receive = window.importButton(tr('Importer une table'), d.status, async text => {
      const received = ShareFiles.readTables(text), names = new Set(received.map(table => RandomTables.key(table.name))), mine = [];
      for (const { id, name } of (await emit('table:list')).tables) mine.push(names.has(RandomTables.key(name)) ? (await emit('library:table', { id })).result : { name, source: '' });
      const ready = ShareFiles.merge(received, mine), fresh = ready.filter(table => !table.same), made = [];
      try {
        for (const { name, source } of fresh) made.push((await emit('library:create', { type: 'table', name, data: { source } })).result.id);
      } catch (error) {
        for (const id of made) await emit('library:delete', { id }).catch(() => {});
        throw error;
      }
      await refresh();
      d.status.textContent = fresh.length ? tr`Ajout : ${fresh.map(table => table.name).join(', ')}.` : tr`« ${ready[0].name} » est déjà dans vos tables.`;
    });

    function list() {
      const parts = [];
      if (draws.length) parts.push(result(draws[0]));
      if (!tables.length) {
        const add = button(tr('Ajouter trois exemples'), run(d.status, async () => {
          for (const [name, source] of EXAMPLES) await emit('library:create', { type: 'table', name, data: { source } });
          await refresh();
        }));
        parts.push(el('p', tr('Une table, c’est une liste de résultats et un tirage au sort : rencontres, butin, rumeurs, météo. Vous seul voyez le tirage, puis vous choisissez de le montrer.'), 'hint'), add);
      }
      const create = button(tr('Nouvelle table'), run(d.status, () => edit()));
      if (!tables.length) create.classList.add('btn-primary');
      if (tables.length > 6) parts.push(search.wrapper);
      const foot = el('div', null, 'actions');
      foot.append(create, receive.node);
      parts.push(rows, foot);
      if (draws.length > 1) {
        const past = el('details'), lines = el('ul', null, 'dialog-list');
        for (const draw of draws.slice(1)) {
          const item = el('li', null, 'dialog-row'), text = el('span', draw.away ? tr('Résultat sur votre téléphone') : tr`${draw.number} : ${draw.text}`);
          text.append(el('small', `${draw.name}${draw.shown ? tr(', montré à la table') : ''}`));
          const back = button(tr('Reprendre'), () => { keep(draw); list(); d.box.scrollTop = 0; });
          back.setAttribute('aria-label', tr`Reprendre : ${draw.name}`);
          item.append(text, back);
          lines.append(item);
        }
        past.append(el('summary', tr('Tirages précédents')), lines);
        parts.push(past);
      }
      fill();
      panel.replaceChildren(...parts);
    }

    /** Écriture d'une table, avec contrôle à chaque frappe. */
    async function edit(id) {
      const table = id && (await emit('library:table', { id })).result;
      const name = field(tr('Nom')), wrapper = el('label', null, 'field'), source = el('textarea', null, 'input'), check = el('p', null, 'table-check'), actions = el('div', null, 'actions');
      name.control.maxLength = 200;
      name.control.value = table?.name || '';
      Object.assign(source, { rows: 12, maxLength: RandomTables.MAX_SOURCE, value: table?.source || '', spellcheck: true, placeholder: tr('1-3 : Rien\n4-5 : 1d6 gobelins\n6 : Un ogre et son trésor, [Butin]') });
      wrapper.append(el('span', tr('Résultats, un par ligne'), 'label'), source);
      check.setAttribute('role', 'status');
      const known = new Set(tables.map(item => RandomTables.key(item.name)));
      const review = () => {
        check.classList.remove('is-wrong');
        if (!source.value.trim()) { check.textContent = ''; return; }
        try {
          const parsed = RandomTables.parse(source.value), missing = RandomTables.references(parsed).filter(ref => !known.has(RandomTables.key(ref)) && RandomTables.key(ref) !== RandomTables.key(name.control.value));
          check.textContent = `${outline({ ...RandomTables.span(parsed), rows: parsed.length })}.${missing.length ? tr` Tables citées qui n’existent pas encore : ${missing.slice(0, 5).join(', ')}.` : ''}`;
        } catch (error) { check.textContent = tr.server(error.message); check.classList.add('is-wrong'); }
      };
      source.addEventListener('input', review);
      name.control.addEventListener('input', review);
      const save = button(tr('Enregistrer'), run(d.status, async () => {
        const title = name.control.value.trim();
        if (!title) { name.control.focus(); throw new Error(tr('Donnez un nom à la table.')); }
        RandomTables.parse(source.value);
        await (table ? emit('library:update', { id, fields: { name: title, source: source.value } }) : emit('library:create', { type: 'table', name: title, data: { source: source.value } }));
        await refresh();
      }));
      save.classList.add('btn-primary');
      actions.append(save, button(tr('Annuler'), () => { d.status.textContent = ''; list(); }));
      if (table) {
        const remove = button(tr('Supprimer'), run(d.status, async () => { if (confirm(tr`Supprimer « ${table.name} », pour toutes vos campagnes ?`)) { await emit('library:delete', { id }); await refresh(); } }));
        remove.classList.add('btn-danger');
        actions.append(remove);
      }
      const help = el('details'), tips = el('ul', null, 'table-help');
      for (const tip of [tr('Sans nombre, chaque ligne a la même chance.'), tr('Avec des nombres, « 1-3 : » sort trois fois plus souvent que « 4 : ».'), tr('« 2d6 pièces d’or » lance les dés au tirage.'), tr('« [Butin] » tire aussi dans votre table Butin.'), tr('Une liste copiée d’un tableur ou d’un PDF se colle telle quelle.')]) tips.append(el('li', tip));
      help.append(el('summary', tr('Comment écrire une table')), tips);
      help.open = !table;
      panel.replaceChildren(name.wrapper, wrapper, check, help, actions);
      review();
      name.control.focus();
    }
    async function refresh() {
      ({ tables, draws } = await emit('table:list'));
      tables.sort((a, b) => a.name.localeCompare(b.name, LANGUAGE));
      list();
    }
    run(d.status, refresh)();
  };

  const entry = button(tr('Tables aléatoires'), () => window.tablesUI());
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Bibliothèque')).after(entry);
})();
