'use strict';

// Recueil de PNJ de la campagne : une fiche par PNJ, autant de pions que voulu.
(() => {
  const { el, button, field, selectField, dialog, emit, run, viewCenter } = window.VttUI;
  const simple = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const modelName = npc => SheetRules.templateFor(window.sheetState().templates, npc).name;

  window.npcsUI = () => {
    const gm = CURRENT_ROLE === 'mj', d = dialog(tr('PNJ'));
    d.box.classList.add('dialog-wide');
    const search = field(tr('Rechercher'), 'search'), list = el('ul', null, 'dialog-list'), adding = el('form', null, 'template-add');
    const name = field(tr('Nouveau PNJ')), model = selectField(tr('Modèle de fiche'), window.allTemplates().map(t => [t.id, t.name]));
    name.control.maxLength = 80;
    model.control.value = window.sheetState().npcs.at(-1)?.templateId || window.sheetState().offered.find(id => id !== SheetRules.CLASSIC) || SheetRules.GENERIC;
    const create = el('button', tr('Créer'), 'btn btn-primary');
    adding.append(name.wrapper, model.wrapper, create);
    adding.addEventListener('submit', event => {
      event.preventDefault();
      run(d.status, async () => {
        const { npc } = await emit('npc:save', { fields: { name: name.control.value }, templateId: model.control.value });
        name.control.value = '';
        window.openNewSheet({ npcId: npc.id });
      })();
    });
    const line = npc => {
      const item = el('li', null, 'library-entry'), picture = el(npc.portraitUrl ? 'img' : 'span', null, 'library-picture'), text = el('span'), actions = el('div', null, 'actions');
      if (npc.portraitUrl) Object.assign(picture, { src: npc.portraitUrl, alt: '', loading: 'lazy' });
      else picture.innerHTML = Icons.html(npc.icon || 'pawn');
      text.append(el('b', npc.name), el('small', [modelName(npc), npc.folder && tr`dans ${npc.folder}`, gm && npc.sheetShared && tr('fiche montrée')].filter(Boolean).join(', ')));
      const add = (label, action) => { const node = button(label, action); node.setAttribute('aria-label', tr`${label} : ${npc.name}`); actions.append(node); return node; };
      add(tr('Fiche'), () => window.openSheet({ npcId: npc.id }));
      if (gm) {
        const count = el('input', null, 'input npc-count');
        Object.assign(count, { type: 'number', min: 1, max: 20, value: 1 });
        count.setAttribute('aria-label', tr`Nombre de pions : ${npc.name}`);
        add(tr('Poser'), run(d.status, async () => {
          const { tokens } = await emit('npc:place', { npcId: npc.id, ...viewCenter(), count: Number(count.value) });
          d.status.textContent = tr`${tokens.length > 1 ? tr`${tokens.length} pions posés` : tr('Pion posé')} au centre de la carte.`;
        })).after(count);
        add(tr('Dupliquer'), run(d.status, () => emit('npc:duplicate', { npcId: npc.id })));
        add(tr('Ranger'), run(d.status, async () => { await emit('library:create', { type: 'npc', name: npc.name, folder: npc.folder, npcId: npc.id }); d.status.textContent = tr`« ${npc.name} » est dans votre bibliothèque, pour toutes vos campagnes.`; })).setAttribute('aria-label', tr`Ranger dans la bibliothèque : ${npc.name}`);
        add(tr('Supprimer'), run(d.status, async () => { if (confirm(tr`Supprimer ${npc.name} et sa fiche ? Les pions déjà posés restent.`)) await emit('npc:delete', { npcId: npc.id }); })).classList.add('btn-danger');
      }
      item.append(picture, text, actions);
      return item;
    };
    const draw = () => {
      const { npcs } = window.sheetState(), words = simple(search.control.value).split(/\s+/).filter(Boolean);
      const shown = npcs.filter(npc => words.every(word => simple([npc.name, npc.folder, modelName(npc)].join(' ')).includes(word)))
        .sort((a, b) => (a.folder || '').localeCompare(b.folder || '', LANGUAGE) || a.name.localeCompare(b.name, LANGUAGE));
      list.replaceChildren(...shown.map(line));
      if (!shown.length) list.append(el('li', npcs.length ? tr('Rien ne correspond à cette recherche.') : gm && window.secretsAway?.() ? tr('Les PNJ que vous ne montrez pas à la table sont sur votre téléphone.') : gm ? tr('Aucun PNJ pour l’instant. Créez le premier ci-dessus.') : tr('Le MJ ne montre aucun PNJ pour l’instant.'), 'hint'));
    };
    search.control.addEventListener('input', draw);
    window.addEventListener('sheets', draw);
    d.box.addEventListener('close', () => window.removeEventListener('sheets', draw));
    d.body.append(...(gm ? [adding] : []), search.wrapper, list);
    draw();
  };
  const library = [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Bibliothèque'));
  for (const [text, action] of [[tr('PNJ'), () => window.npcsUI()], [tr('Modèles de fiche'), () => window.templatesUI()]]) {
    const entry = button(text, action);
    entry.className = 'menu-item';
    library.before(entry);
  }
  // Les joueurs trouvent les PNJ montrés dans l'onglet Équipe.
  const met = button(tr('PNJ rencontrés'), () => window.npcsUI());
  met.classList.add('team-npcs', 'hidden');
  document.getElementById('view-team').append(met);
  window.addEventListener('sheets', () => met.classList.toggle('hidden', !window.sheetState().npcs.length));
})();
