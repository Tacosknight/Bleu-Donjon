'use strict';

// Téléphone : une barre d'onglets en bas, et le panneau de table (héros, tour, dés, chat) en plein écran.
(() => {
  const { el } = window.VttUI;
  const phone = matchMedia('(max-width: 700px)');
  const toggle = document.getElementById('btn-toggle-dock');
  const tableTab = document.getElementById('nav-tab-table');
  const card = document.getElementById('my-hero');

  const isOpen = () => !document.body.classList.contains('dock-closed');
  const syncTabs = () => {
    const covers = phone.matches && isOpen();
    tableTab.classList.toggle('is-active', covers);
    if (covers) tableTab.setAttribute('aria-current', 'page');
    else tableTab.removeAttribute('aria-current');
    document.body.classList.toggle('table-covers', covers);
    // Sous le panneau plein écran, rien ne doit recevoir le clavier
    document.querySelector('.stage').inert = covers && document.body.dataset.view !== 'create-char';
    if (isOpen()) { tableTab.classList.remove('has-news'); tableTab.setAttribute('aria-label', 'Jeu'); }
  };
  const setOpen = open => {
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
  document.querySelectorAll('.nav-tab').forEach(tab => tab.addEventListener('click', () => window.showTable(false)));
  phone.addEventListener('change', () => setOpen(!phone.matches && window.innerWidth > 900));
  setOpen(window.innerWidth > 900);

  // Un message ou un jet arrivé pendant qu'on regarde autre chose
  const news = () => {
    if (!phone.matches || isOpen()) return;
    tableTab.classList.add('has-news');
    tableTab.setAttribute('aria-label', 'Jeu, du nouveau');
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
    const stats = el('p', [['For', 'force'], ['Dex', 'dexterite'], ['Int', 'intelligence'], ['Cha', 'charisme']]
      .map(([label, key]) => `${label} ${hero.attributes?.[key] ?? 8}`).join('  '), 'my-stats');
    const token = getMyPlayerToken();
    const conditions = token ? getTokenConditions(token).map(condition => condition.name).join(', ') : '';
    card.replaceChildren(name, stats, gauge('PV', hero.hp, hero.maxHp), gauge('Énergie', hero.energy, hero.maxEnergy, 'is-energy'));
    if (conditions) card.append(el('p', conditions, 'my-conditions'));
  };
})();
