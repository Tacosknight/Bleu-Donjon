'use strict';

// Contenu 5E : créatures, sorts et objets du SRD 5.2.1, prêts à poser ou à donner.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run, viewCenter } = window.VttUI;
  const simple = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'').toLowerCase();
  const PAGE = 60;
  const SOURCE = 'https://www.dndbeyond.com/srd', LICENCE = 'https://creativecommons.org/licenses/by/4.0/legalcode';
  // Le texte d'attribution est celui que demande la licence, mot pour mot, dans chaque langue.
  const CREDIT = LANGUAGE === 'fr'
    ? ['Cette œuvre inclut du matériel issu du System Reference Document 5.2.1 (« SRD 5.2.1 ») de Wizards of the Coast LLC, disponible à l’adresse ', SOURCE, '. Le SRD 5.2.1 est régi par la Licence Creative Commons Attribution 4.0 International, disponible à l’adresse ', LICENCE, '.']
    : ['This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at ', SOURCE, '. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at ', LICENCE, '.'];

  const KINDS = { beast: tr('Bête'), monstrosity: tr('Monstruosité'), humanoid: tr('Humanoïde'), dragon: tr('Dragon'), elemental: tr('Élémentaire'), fiend: tr('Fiélon'), celestial: tr('Céleste'), giant: tr('Géant'), construct: tr('Artificiel'), aberration: tr('Aberration'), fey: tr('Fée'), swarm: tr('Nuée'), plant: tr('Plante'), ooze: tr('Vase'), undead: tr('Mort-vivant') };
  const CLASSES = { bard: tr('Barde'), cleric: tr('Clerc'), druid: tr('Druide'), sorcerer: tr('Ensorceleur'), wizard: tr('Magicien'), warlock: tr('Occultiste'), paladin: tr('Paladin'), ranger: tr('Rôdeur') };
  const CATEGORIES = { weapon: tr('Armes'), armor: tr('Armures'), gear: tr('Matériel'), tool: tr('Outils'), magic: tr('Objets magiques') };
  const RARITIES = { common: tr('Courant'), uncommon: tr('Peu courant'), rare: tr('Rare'), 'very-rare': tr('Très rare'), legendary: tr('Légendaire'), artifact: tr('Artefact'), varies: tr('Rareté variable') };
  const RATINGS = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, index) => String(index + 1))];
  const ABILITIES = [tr('For'), tr('Dex'), tr('Con'), tr('Int'), tr('Sag'), tr('Cha')];
  const signed = value => (value < 0 ? `−${-value}` : `+${value}`);
  const levelName = level => (level ? tr`Niveau ${level}` : tr('Sort mineur'));
  const byName = names => Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], LANGUAGE));

  // Chaque rayon : ses deux filtres, et ce que dit une ligne de la liste.
  const SHELVES = {
    creatures: {
      name: tr('Créatures'), total: number => tr.count(number, 'créature'), gm: true,
      filters: () => [
        [tr('Facteur de puissance'), RATINGS.map(rating => [rating, rating]), (entry, value) => entry.cr === value],
        [tr('Type'), byName(KINDS), (entry, value) => entry.kind === value]
      ],
      line: entry => tr`FP ${entry.cr}, ${entry.type}`
    },
    spells: {
      name: tr('Sorts'), total: number => tr.count(number, 'sort'),
      filters: () => [
        [tr('Niveau'), Array.from({ length: 10 }, (_, level) => [String(level), levelName(level)]), (entry, value) => entry.level === Number(value)],
        [tr('Classe'), byName(CLASSES), (entry, value) => entry.classes.includes(value)]
      ],
      line: entry => [entry.type, entry.concentration && tr('Concentration'), entry.ritual && tr('Rituel')].filter(Boolean).join(', ')
    },
    items: {
      name: tr('Équipement'), total: number => tr.count(number, 'objet'),
      filters: () => [
        [tr('Catégorie'), Object.entries(CATEGORIES), (entry, value) => entry.category === value],
        [tr('Rareté'), Object.entries(RARITIES), (entry, value) => entry.rarity === value]
      ],
      line: entry => [entry.type, entry.price].filter(Boolean).join(', ')
    }
  };

  // Un seul téléchargement par ouverture de page ; un échec se retente à l'ouverture suivante.
  let loading = null;
  const content = () => (loading ||= fetch(`/api/srd/${LANGUAGE}`).then(response => {
    if (!response.ok) throw new Error(tr('Le contenu 5E n’a pas pu être chargé.'));
    return response.json();
  }).then(data => {
    for (const shelf of Object.keys(SHELVES)) for (const entry of data[shelf]) entry.words = simple(`${entry.name} ${entry.also || ''}`);
    return data;
  }).catch(error => { loading = null; throw error; }));

  /** Texte du SRD : `**gras**`, `## titre`, `• puce`, `| cellule | cellule`. Rien n'est lu comme du HTML. */
  function prose(paragraphs) {
    const box = el('div', null, 'srd-text');
    const inline = (tag, text) => {
      const node = el(tag);
      node.append(...text.split('**').map((part, index) => (index % 2 ? el('b', part) : part)));
      return node;
    };
    let table = null, list = null;
    for (const text of paragraphs.flatMap(part => part.split('\n'))) {
      if (text.startsWith('|')) {
        const head = text.startsWith('|!'), row = el('tr');
        if (!table) { const frame = el('div', null, 'srd-table'); frame.tabIndex = 0; frame.setAttribute('role', 'region'); frame.setAttribute('aria-label', tr('Tableau')); table = el('table'); frame.append(table); box.append(frame); }
        row.append(...text.slice(head ? 2 : 1).split('|').map(cell => inline(head ? 'th' : 'td', cell.trim())));
        table.append(row);
        continue;
      }
      table = null;
      if (text.startsWith('•')) {
        if (!list) box.append(list = el('ul'));
        list.append(inline('li', text.slice(1).trim()));
        continue;
      }
      list = null;
      box.append(text.startsWith('## ') ? el('h4', text.slice(3)) : inline('p', text));
    }
    return box;
  }
  const facts = pairs => {
    const list = el('dl', null, 'srd-facts');
    for (const [name, value] of pairs) if (value) { const pair = el('div'); pair.append(el('dt', name), el('dd', String(value))); list.append(pair); }
    return list;
  };
  const BLOCKS = {
    creatures(entry) {
      const abilities = el('table', null, 'srd-abilities'), head = el('tr'), scores = el('tr'), saves = el('tr');
      head.append(el('td'), ...ABILITIES.map(name => el('th', name)));
      scores.append(el('th', tr('Valeur')), ...entry.abilities.map(([score, mod]) => el('td', `${score} (${signed(mod)})`)));
      saves.append(el('th', tr('Sauvegarde')), ...entry.abilities.map(([, , save]) => el('td', signed(save))));
      abilities.append(head, scores, saves);
      return [
        facts([[tr('Classe d’armure'), entry.ac], [tr('Points de vie'), `${entry.hp} (${entry.hd})`], [tr('Vitesse'), entry.speed], [tr('Initiative'), signed(entry.init)], [tr('FP'), entry.challenge]]),
        abilities,
        facts([[tr('Compétences'), entry.skills], [tr('Vulnérabilités'), entry.vuln], [tr('Résistances'), entry.res], [tr('Immunités'), entry.imm], [tr('Matériel'), entry.gear], [tr('Sens'), entry.senses], [tr('Langues'), entry.lang]]),
        ...entry.sections.flatMap(({ name, intro, list }) => [el('h3', name), prose([...(intro ? [intro] : []), ...list.map(item => `**${item.name}.** ${item.text}`)])])
      ];
    },
    spells: entry => [facts([[tr('Incantation'), entry.time], [tr('Portée'), entry.range], [tr('Composantes'), entry.components], [tr('Durée'), entry.duration]]), prose(entry.text)],
    items: entry => [facts([[tr('Prix'), entry.price], [tr('Poids'), entry.weight]]), prose(entry.text)]
  };

  let last = null; // rayon, recherche et filtres de la dernière ouverture
  window.srdUI = () => {
    const gm = CURRENT_ROLE === 'mj', d = dialog(tr('Contenu 5E'));
    d.box.classList.add('dialog-wide', 'srd');
    const shelves = Object.entries(SHELVES).filter(([, shelf]) => gm || !shelf.gm);
    const state = last && shelves.some(([key]) => key === last.shelf) ? last : { shelf: shelves[0][0], text: '', picks: ['', ''] };
    last = state;
    const panel = el('div', null, 'stack'), credit = el('p', null, 'srd-credit');
    credit.append(...CREDIT.map(part => { if (!part.startsWith('http')) return part; const link = el('a', part); Object.assign(link, { href: part, target: '_blank', rel: 'noopener' }); return link; }));
    panel.append(el('p', tr('Chargement…'), 'hint'));
    d.body.append(panel, credit);
    let data = null, shown = PAGE, at = 0;

    const tabs = el('div', null, 'segments'), search = field(tr('Rechercher'), 'search'), filters = el('div', null, 'cols'), count = el('p', null, 'hint'), rows = el('ul', null, 'dialog-list srd-list');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', tr('Contenu à afficher'));
    count.setAttribute('role', 'status');
    search.control.value = state.text;
    const next = button(tr('Afficher la suite'), () => { const from = shown; shown += PAGE; fill(); rows.children[from]?.querySelector('button').focus(); });
    search.control.addEventListener('input', () => { state.text = search.control.value; shown = PAGE; fill(); });

    let tests = [];
    function shelf() {
      const { filters: make } = SHELVES[state.shelf];
      for (const tab of tabs.children) { const on = tab.dataset.shelf === state.shelf; tab.classList.toggle('is-active', on); tab.setAttribute('aria-pressed', String(on)); }
      tests = make().map(([label, choices, test], index) => {
        const { wrapper, control } = selectField(label, [['', tr('Tous')], ...choices.filter(([value]) => data[state.shelf].some(entry => test(entry, value)))]);
        control.value = state.picks[index];
        control.addEventListener('change', () => { state.picks[index] = control.value; shown = PAGE; fill(); });
        return { wrapper, test };
      });
      filters.replaceChildren(...tests.map(({ wrapper }) => wrapper));
      fill();
    }
    tabs.append(...shelves.map(([key, { name }]) => { const tab = button(name, () => { Object.assign(state, { shelf: key, picks: ['', ''] }); shown = PAGE; shelf(); }); tab.dataset.shelf = key; return tab; }));

    function fill() {
      const words = simple(state.text).split(/\s+/).filter(Boolean);
      const found = data[state.shelf].filter(entry => words.every(word => entry.words.includes(word)) && tests.every(({ test }, index) => !state.picks[index] || test(entry, state.picks[index])));
      count.textContent = found.length ? SHELVES[state.shelf].total(found.length) : tr('Rien ne correspond à cette recherche.');
      rows.replaceChildren(...found.slice(0, shown).map(entry => {
        const item = el('li'), open = button('', () => { at = d.box.scrollTop; detail(entry); });
        open.className = 'srd-entry';
        open.dataset.id = entry.id;
        open.append(el('b', entry.name), el('small', SHELVES[state.shelf].line(entry)));
        item.append(open);
        return item;
      }));
      next.classList.toggle('hidden', found.length <= shown);
    }
    function list(back) {
      d.status.textContent = '';
      panel.replaceChildren(...(shelves.length > 1 ? [tabs] : []), search.wrapper, filters, count, rows, next);
      if (!back) return;
      d.box.scrollTop = at;
      rows.querySelector(`[data-id="${back.id}"]`)?.focus({ preventScroll: true });
    }

    /** Poser la créature, ou la garder dans les PNJ de la campagne. */
    function creatureActions(entry, actions) {
      const how = field(tr('Nombre'), 'number'), known = () => window.sheetState().npcs.find(npc => npc.templateId === SheetRules.CREATURE && npc.name === entry.name);
      Object.assign(how.control, { min: 1, max: 20, value: 1 });
      how.wrapper.classList.add('srd-count');
      const sheet = button(tr('Ouvrir la fiche'), () => { const npc = known(); if (npc) window.openSheet({ npcId: npc.id }); });
      const sync = () => { sheet.classList.toggle('hidden', !known()); keep.classList.toggle('hidden', Boolean(known())); };
      const send = async (event, extra) => emit(event, { id: entry.id, language: LANGUAGE, ...extra });
      const place = button(tr('Poser sur la carte'), run(d.status, async () => {
        place.disabled = true;
        try {
          const { tokens } = await send('srd:place', { ...viewCenter(), count: Number(how.control.value) });
          d.status.textContent = tr`${tokens.length > 1 ? tr`${tokens.length} pions posés` : tr('Pion posé')} au centre de la carte.`;
        } finally { place.disabled = false; }
      }));
      const keep = button(tr('Ajouter aux PNJ'), run(d.status, async () => { await send('srd:recruit'); d.status.textContent = tr`${entry.name} est dans les PNJ de la campagne.`; }));
      place.classList.add('btn-primary');
      actions.append(how.wrapper, place, keep, sheet);
      window.addEventListener('sheets', sync);
      d.box.addEventListener('close', () => window.removeEventListener('sheets', sync));
      sync();
    }
    /** Donner à un héros : le sien pour un joueur, n'importe lequel pour le MJ. */
    function giveActions(entry, actions) {
      const heroes = [...charactersCache.values()].filter(hero => hero && (gm || mySlots.includes(Number(hero.slot))));
      if (!heroes.length || !['mj', 'player'].includes(CURRENT_ROLE)) return;
      const who = selectField(tr('Héros'), heroes.map(hero => [String(hero.slot), hero.name]));
      if (heroes.some(hero => hero.slot === myAssignedSlot)) who.control.value = String(myAssignedSlot);
      const give = button(gm ? tr('Donner') : tr('Ajouter à mon héros'), run(d.status, async () => {
        give.disabled = true;
        try {
          const { hero, where } = await ask('srd:give', { slot: Number(who.control.value), kind: state.shelf, id: entry.id, language: LANGUAGE });
          d.status.textContent = where === 'sheet' ? tr`${entry.name} est sur la fiche de ${hero}.` : tr`${entry.name} est dans le sac de ${hero}.`;
        } finally { give.disabled = false; }
      }));
      give.classList.add('btn-primary');
      actions.append(...(heroes.length > 1 ? [who.wrapper] : []), give);
    }
    function detail(entry) {
      d.status.textContent = '';
      const back = button(tr('Retour à la liste'), () => list(entry)), title = el('h3', entry.name, 'srd-title'), actions = el('div', null, 'actions srd-actions');
      title.tabIndex = -1;
      back.classList.add('srd-back');
      if (state.shelf === 'creatures') creatureActions(entry, actions); else giveActions(entry, actions);
      const head = el('div');
      head.append(title, el('p', entry.type, 'srd-type'), ...(entry.also ? [el('p', tr`En anglais : ${entry.also}`, 'srd-type')] : []));
      panel.replaceChildren(back, head, ...(actions.children.length ? [actions] : []), ...BLOCKS[state.shelf](entry));
      d.box.scrollTop = 0;
      title.focus({ preventScroll: true });
    }
    run(d.status, async () => {
      try { data = await content(); } catch (error) { panel.replaceChildren(); throw error; }
      if (!d.box.open) return;
      shelf();
      list();
      // Au doigt, le clavier cacherait la liste.
      if (matchMedia('(pointer: fine)').matches) search.control.focus();
    })();
  };

  const library = [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Bibliothèque'));
  const entry = button(tr('Contenu 5E'), () => window.srdUI());
  entry.className = 'menu-item';
  library.after(entry);
  // Les joueurs consultent sorts et objets depuis l'onglet Équipe.
  const open = button(tr('Sorts et objets 5E'), () => window.srdUI());
  open.classList.add('team-npcs', 'player-only');
  document.getElementById('view-team').append(open);
})();
