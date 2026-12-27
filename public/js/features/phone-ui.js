'use strict';

// Téléphone : une barre d'onglets en bas, et le panneau de table (héros, tour, dés, chat) en plein écran.
(() => {
  const { el } = window.VttUI;
  const phone = matchMedia('(max-width: 700px)');
  const toggle = document.getElementById('btn-toggle-dock');
  const tableTab = document.getElementById('nav-tab-table');
  const leadTab = document.getElementById('nav-tab-lead');
  const card = document.getElementById('my-hero');

  const isOpen = () => !document.body.classList.contains('dock-closed');
  const syncTabs = () => {
    const covers = phone.matches && isOpen();
    if (!covers || CURRENT_ROLE !== 'mj') document.body.classList.remove('is-leading');
    const leading = document.body.classList.contains('is-leading');
    for (const [tab, active] of [[tableTab, covers && !leading], [leadTab, covers && leading]]) {
      tab.classList.toggle('is-active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    document.body.classList.toggle('table-covers', covers);
    // Sous le panneau plein écran, rien ne doit recevoir le clavier
    document.querySelector('.stage').inert = covers && document.body.dataset.view !== 'create-char';
    if (isOpen() && !leading) { tableTab.classList.remove('has-news'); tableTab.setAttribute('aria-label', tr('Jeu')); }
  };
  const setOpen = (open, leading = false) => {
    document.body.classList.toggle('is-leading', leading);
    document.body.classList.toggle('dock-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    syncTabs();
    if (open) scrollChatToBottom();
  };
  /** Ouvre ou ferme le panneau de table ; sans effet sur un grand écran, où il ne gêne pas la vue. */
  window.showTable = open => { if (phone.matches) setOpen(open); };
  window.onViewChanged = syncTabs;

  toggle.addEventListener('click', () => setOpen(!isOpen()));
  tableTab.addEventListener('click', () => setOpen(true));
  leadTab.addEventListener('click', () => { setOpen(true, true); window.renderLead(); });
  window.addEventListener('campaign-options', () => { if (CURRENT_ROLE !== 'mj' && document.body.classList.contains('is-leading')) setOpen(false); });
  document.querySelectorAll('.nav-tab').forEach(tab => tab.addEventListener('click', () => window.showTable(false)));
  phone.addEventListener('change', () => setOpen(!phone.matches && window.innerWidth > 900));
  setOpen(window.innerWidth > 900);

  // Un message ou un jet arrivé pendant qu'on regarde autre chose
  const news = () => {
    if (!phone.matches || (isOpen() && !document.body.classList.contains('is-leading'))) return;
    tableTab.classList.add('has-news');
    tableTab.setAttribute('aria-label', tr('Jeu, du nouveau'));
  };
  socket.on('chat:broadcast', news);
  socket.on('dice:result', news);

  /** Mon héros en tête du panneau : sur un téléphone, la fiche complète est à un onglet de là. */
  window.renderMyHero = () => {
    const hero = CURRENT_ROLE === 'player' && getMyCharacter();
    card.classList.toggle('hidden', !hero?.created);
    if (!hero?.created) return card.replaceChildren();
    card.style.setProperty('--hero', hero.color || '#14242e');
    const name = el('strong', hero.name);
    const gauge = (label, value, max, cls) => {
      const row = el('div', null, 'my-vital'), bar = el('div', null, 'gauge'), fill = el('div', null, cls);
      fill.style.width = `${percentOf(value, max)}%`;
      bar.append(fill);
      row.append(el('span', label), bar, el('b', `${value} / ${max}`));
      return row;
    };
    const stats = el('p', window.heroStats(hero).map(({ label, value }) => `${label} ${value}`).join('  '), 'my-stats');
    const sheet = window.VttUI.button(tr('Ma fiche'), () => window.openSheet({ slot: hero.slot }));
    const spells = window.VttUI.button(tr('Sorts'), () => window.openSpells({ slot: hero.slot })), open = el('div', null, 'my-open');
    sheet.classList.add('btn-s');
    spells.classList.add('btn-s');
    open.append(sheet, spells);
    const token = getMyPlayerToken();
    const conditions = token ? getTokenConditions(token).map(condition => condition.name).join(', ') : '';
    const short = { [tr('Points de vie')]: tr('PV') };
    card.replaceChildren(name, open, stats, ...window.heroVitals(hero).map(({ type, label, value, max }) => gauge(short[label] || label, value, max, type === 'energy' ? 'is-energy' : undefined)));
    if (conditions) card.append(el('p', conditions, 'my-conditions'));
  };
})();
