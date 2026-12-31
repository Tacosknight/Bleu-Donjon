'use strict';

// Demandes au MJ : ce qu'un joueur veut gagner, ou faire en plus, attend un accord. Le MJ répond ici ; le joueur suit les siennes.
// Compteur du tour : action, action bonus et réaction.
(() => {
  const { el, button, ask, emit } = window.VttUI;
  let requests = [];
  const known = new Set();
  const heroNamed = slot => charactersCache.get(Number(slot))?.name || '';
  const enabled = () => campaignSettings.approvals;

  // --- Dire une demande ----------------------------------------------------------------------
  const TITLES = {
    values: () => tr('Changer la fiche'), item: title => tr`Objet : ${title}`, qty: title => tr`Quantité : ${title}`, 'srd-item': title => tr`Objet 5E : ${title}`, 'srd-spell': title => tr`Sort 5E : ${title}`,
    spell: title => tr`Nouveau pouvoir : ${title}`, 'spell-edit': title => tr`Pouvoir modifié : ${title}`, sheet: () => tr('Fiche terminée, à verrouiller'), sale: title => tr`Vendre : ${title}`,
    attack: title => tr`Attaque : ${title}`, cast: title => tr`Sort : ${title}`, form: title => tr`Métamorphose : ${title}`, door: () => tr('Ouvrir ou fermer une porte'), torch: () => tr('Allumer ou éteindre sa torche'), device: title => tr`Actionner : ${tr.given(title)}`, puzzle: title => tr`Énigme : ${tr.given(title)}`, loot: title => tr`Prendre dans : ${tr.given(title)}`
  };
  const titleOf = ({ what, title = '', count }) => `${(TITLES[what] || TITLES.values)(title)}${count > 1 ? ` × ${count}` : ''}`;
  const REASONS = { reaction: () => tr('Réaction, hors de son tour'), over: () => tr('En plus de son action et de son action bonus') };
  const short = text => (String(text).length > 160 ? `${String(text).slice(0, 160)}…` : String(text)) || tr('rien');
  const rowText = row => [row.name || tr('sans nom'), row.roll, row.ac !== undefined ? String(row.ac) : '', row.note && short(row.note)].filter(Boolean).join(', ');
  /** Une valeur, avant et après, en toutes lettres. */
  function lineText({ label, type, before, after }) {
    const name = tr.given(label);
    if (type === 'list') {
      const bare = ({ worn, ...row }) => JSON.stringify(row), old = new Set(before.map(bare)), now = new Set(after.map(bare)), names = new Set(before.map(row => row.name));
      const added = after.filter(row => !old.has(bare(row))), gone = before.filter(row => !now.has(bare(row)) && !after.some(item => item.name === row.name));
      return [...added.map(row => (names.has(row.name) ? tr`${name}, modifié : ${rowText(row)}` : tr`${name}, ajouté : ${rowText(row)}`)), ...gone.map(row => tr`${name}, retiré : ${row.name || tr('sans nom')}`)];
    }
    const say = value => (type === 'counter' ? `${value.value} / ${value.max}` : type === 'check' ? (value ? tr('oui') : tr('non')) : short(value));
    return [tr`${name} : de ${say(before)} à ${say(after)}`];
  }
  const detailsOf = ({ lines = [], look, spell = look, reason, what }) => [
    ...(REASONS[reason] ? [REASONS[reason]()] : []), ...lines.flatMap(lineText).slice(0, 10),
    ...(what.startsWith('spell') && spell ? [[tr.given(SpellParts.FORMS[spell.form]), tr.given(SpellParts.MATTERS[spell.matter]?.name || ''), tr`taille ${spell.size}`, spell.rounds > 0 ? tr`${spell.rounds} manches` : ''].filter(Boolean).join(', '), ...(spell.acts ? [tr`Effet sur la zone : ${window.spellActs(spell.acts)}`] : [])] : [])
  ];

  // --- Panneaux --------------------------------------------------------------------------------
  const boards = [];
  const answer = (ids, accept, status, price) => window.VttUI.run(status, () => emit('request:answer', { ids, accept, ...(price && { price: price() }) }))();
  function entry(item, gm, status) {
    const node = el('li', null, 'request'), actions = el('div', null, 'actions');
    node.dataset.id = item.id;
    node.append(el('strong', titleOf(item)), ...detailsOf(item).map(text => el('p', text)));
    const sale = item.what === 'sale', price = sale && gm ? window.shopMoney.priceField(tr('Prix payé au héros, en po'), item.price) : null;
    if (sale) node.append(el('p', tr`Au marchand : ${item.shop}.`), price ? price.wrapper : el('p', item.price === null ? tr('Prix au choix du MJ') : tr`Prix proposé : ${window.shopMoney.money(item.price)}.`));
    if (gm) {
      const yes = button(tr('Accepter'), () => answer([item.id], true, status, price?.read)), no = button(tr('Refuser'), () => answer([item.id], false, status));
      yes.classList.add('btn-gm', 'btn-s');
      no.classList.add('btn-s');
      yes.setAttribute('aria-label', tr`Accepter : ${item.hero}, ${titleOf(item)}`);
      no.setAttribute('aria-label', tr`Refuser : ${item.hero}, ${titleOf(item)}`);
      actions.append(yes, no);
      if (item.what === 'sheet') { const see = button(tr('Voir la fiche'), () => window.openSheet({ slot: item.slot })); see.classList.add('btn-s'); actions.append(see); }
    } else {
      const drop = button(tr('Annuler'), window.VttUI.run(status, () => ask('request:cancel', { id: item.id })));
      drop.classList.add('btn-s');
      drop.setAttribute('aria-label', tr`Annuler la demande : ${titleOf(item)}`);
      actions.append(drop);
    }
    node.append(actions);
    return node;
  }
  /** Une liste des demandes, tenue à jour. `keep` : celles à montrer, par exemple pour une seule fiche. */
  window.requestBoard = (keep = () => true) => {
    const node = el('section', null, 'requests hidden'), head = el('div', null, 'requests-head'), title = el('h3'), list = el('ul'), status = el('p', null, 'form-status');
    node.setAttribute('aria-label', tr('Demandes au MJ'));
    status.setAttribute('role', 'status');
    head.append(title);
    node.append(head, list, status);
    let drawn = '';
    const sync = () => {
      const gm = CURRENT_ROLE === 'mj', shown = requests.filter(keep), signature = JSON.stringify([gm, shown]);
      if (signature === drawn) return;
      drawn = signature;
      node.classList.toggle('hidden', !shown.length);
      const focused = node.contains(document.activeElement);
      title.textContent = gm ? tr`Demandes des joueurs (${shown.length})` : tr`En attente du MJ (${shown.length})`;
      const heroes = [...new Set(shown.map(item => item.slot))];
      list.replaceChildren(...heroes.flatMap(slot => {
        const mine = shown.filter(item => item.slot === slot), top = el('li', null, 'requests-hero');
        if (!gm && mySlots.length < 2) return mine.map(item => entry(item, gm, status));
        top.append(el('b', mine[0].hero), ...(gm && mine[0].name && mine[0].name !== mine[0].hero ? [el('small', mine[0].name)] : []));
        if (gm && mine.length > 1) { const all = button(tr`Tout accepter (${mine.length})`, () => answer(mine.map(item => item.id), true, status)); all.classList.add('btn-s'); all.setAttribute('aria-label', tr`Tout accepter pour ${mine[0].hero}`); top.append(all); }
        return [top, ...mine.map(item => entry(item, gm, status))];
      }));
      // Le bouton pressé vient de disparaître : le clavier passe à la demande suivante.
      if (focused) (list.querySelector('.request button') || document.getElementById('map-canvas') || document.body).focus?.({ preventScroll: true });
    };
    const board = { node, sync };
    boards.push(board);
    board.drop = () => boards.splice(boards.indexOf(board), 1);
    sync();
    return board;
  };
  const dock = window.requestBoard(), lead = window.requestBoard();
  dock.node.id = 'requests';
  document.getElementById('map-turn-banner').after(dock.node);
  document.getElementById('gm-lead').prepend(lead.node);
  // Panneau de table fermé : le nombre de demandes reste à l'écran.
  const pill = button('', () => { if (matchMedia('(max-width: 700px)').matches) window.showTable(true); else document.getElementById('btn-toggle-dock').click(); });
  pill.id = 'requests-pill';
  pill.classList.add('btn-gm', 'hidden');
  document.body.append(pill);

  /** Demandes et butins qui attendent le MJ. */
  window.drawRequestPill = () => {
    const loot = window.spoilsWaiting(), count = requests.length + loot + (window.progressWaiting?.() || 0);
    pill.textContent = loot && loot === count ? tr`Butin à valider (${count})` : loot || requests.length ? tr`Demandes (${count})` : tr`Expérience à valider (${count})`;
    pill.classList.toggle('hidden', CURRENT_ROLE !== 'mj' || !count);
  };
  window.onRequests = next => {
    const fresh = next.filter(({ id }) => !known.has(id)), first = !known.size && !requests.length && window.onRequests.quiet !== CURRENT_ROOM;
    window.onRequests.quiet = CURRENT_ROOM;
    for (const { id } of fresh) known.add(id);
    requests = next;
    for (const board of [...boards]) board.sync();
    window.drawRequestPill();
    window.refreshSheets?.();
    if (CURRENT_ROLE !== 'mj' || !fresh.length || first) return;
    const text = tr`${fresh[0].hero} demande : ${titleOf(fresh[0])}`;
    window.soundStrike('ask');
    accent(dock.node, 'notice');
    if (document.body.classList.contains('dock-closed') || document.querySelector('dialog[open]')) notify(text); else window.announce(text);
  };
  socket.on('request:answered', ({ accepted, what, title, labels, why, price }) => {
    const text = what === 'values' && labels ? labels.map(label => tr.given(label)).join(', ') : titleOf({ what, title });
    notify(accepted && what === 'sale' ? tr`Vendu : ${title}, pour ${window.shopMoney.money(price)}.` : accepted ? tr`Le MJ accepte : ${text}.` : why ? tr`Demande annulée : ${text}. ${tr.server(why)}` : tr`Le MJ refuse : ${text}.`);
    window.soundStrike(accepted ? 'yes' : 'no');
  });

  // --- Fiche ouverte ou verrouillée ------------------------------------------------------------
  /** En tête d'une fiche de héros : ce que le joueur peut faire, et l'envoi d'une fiche neuve. */
  window.sheetLock = (slot, status) => {
    const node = el('div', null, 'sheet-notice hidden'), text = el('p'), actions = el('div', null, 'actions'), gm = CURRENT_ROLE === 'mj';
    const board = window.requestBoard(item => item.slot === slot && (gm || item.what !== 'sheet'));
    const send = button(tr('Envoyer au MJ'), window.VttUI.run(status, () => ask('sheet:submit', { slot })));
    send.classList.add('btn-primary');
    const back = button(tr('Annuler l’envoi'), window.VttUI.run(status, () => ask('request:cancel', { id: requests.find(item => item.slot === slot && item.what === 'sheet')?.id })));
    const lock = button('', window.VttUI.run(status, () => emit('sheet:lock', { slot, locked: Boolean(charactersCache.get(slot)?.sheetOpen) })));
    const attacks = window.VttUI.selectField(tr('Attaques par action'), [1, 2, 3, 4].map(count => [String(count), String(count)]));
    attacks.control.addEventListener('change', window.VttUI.run(status, () => emit('turn:attacks', { slot, count: Number(attacks.control.value) })));
    actions.append(...(gm ? [lock, attacks.wrapper] : [send, back]));
    node.append(text, actions);
    const wrap = el('div', null, 'stack');
    wrap.append(node, board.node);
    return { node: wrap, drop: board.drop, sync() {
      const hero = charactersCache.get(slot), open = Boolean(hero?.sheetOpen), sent = requests.some(item => item.slot === slot && item.what === 'sheet');
      node.classList.toggle('hidden', !enabled() && !(gm && campaignSettings.turnActions));
      attacks.wrapper.classList.toggle('hidden', !campaignSettings.turnActions);
      lock.classList.toggle('hidden', !enabled());
      text.classList.toggle('hidden', !enabled());
      if (document.activeElement !== attacks.control) attacks.control.value = String(hero?.attacks || 1);
      send.classList.toggle('hidden', !open || sent);
      back.classList.toggle('hidden', !sent);
      lock.textContent = open ? tr('Verrouiller la fiche') : tr('Rouvrir la fiche');
      text.textContent = gm ? (open ? tr('Fiche ouverte : le joueur la remplit librement.') : tr('Fiche verrouillée : le joueur dépense librement et vous demande le reste.'))
        : sent ? tr('Fiche envoyée. Elle attend la réponse du MJ.') : open ? tr('Fiche ouverte : remplissez-la, puis envoyez-la au MJ.') : tr('Vous dépensez librement. Pour gagner ou changer le reste, le MJ doit accepter.');
      board.sync();
    } };
  };

  // --- Compteur du tour --------------------------------------------------------------------------
  const budget = el('div', null, 'turn-budget hidden');
  budget.setAttribute('role', 'group');
  budget.setAttribute('aria-label', tr('Actions du tour'));
  document.querySelector('#map-turn-banner .turn-head').after(budget);
  let shown = '';
  const spent = slot => { const { reactions, round } = tacticalMapState.turnSystem || {}; return reactions?.[slot]?.round === round; };
  /** Une case : pleine tant qu'il reste quelque chose, barrée ensuite. Le MJ la touche pour rendre. */
  function chip(text, used, give) {
    const node = give ? button(text, () => emit('turn:give', give).catch(error => notify(error.message))) : el('span', text);
    node.className = `turn-chip${used ? ' is-used' : ''}`;
    if (give) { node.title = used ? tr('Rendre') : tr('Marquer comme utilisée'); node.setAttribute('aria-pressed', String(used)); }
    node.append(el('span', used ? tr(', utilisée') : tr(', disponible'), 'sr-only'));
    return node;
  }
  window.renderBudget = () => {
    const turn = tacticalMapState.currentTurn, gm = CURRENT_ROLE === 'mj', active = Boolean(campaignSettings.turnActions && turn), hero = active && turn.type !== 'monster' && Number.isInteger(turn.slot) ? charactersCache.get(turn.slot) : null;
    const watched = !active ? [] : gm ? [...charactersCache.values()].filter(item => spent(item.slot)).map(item => item.slot) : CURRENT_ROLE === 'player' ? mySlots.filter(slot => slot !== turn.slot) : [];
    const { used = {} } = turn || {}, signature = JSON.stringify([gm, hero?.slot, hero?.attacks, used, watched.map(slot => [slot, spent(slot), heroNamed(slot)])]);
    if (signature === shown) return;
    shown = signature;
    const chips = [], many = hero?.attacks > 1 && used.attacks > 0;
    if (hero) chips.push(chip(many ? tr`Action : attaque ${used.attacks} sur ${hero.attacks}` : tr('Action'), Boolean(used.action) && !(many && used.attacks < hero.attacks), gm && { slot: hero.slot, what: 'action' }), chip(tr('Action bonus'), Boolean(used.bonus), gm && { slot: hero.slot, what: 'bonus' }));
    for (const slot of watched) chips.push(chip(gm || mySlots.length > 1 ? tr`Réaction de ${heroNamed(slot)}` : tr('Réaction'), spent(slot), gm && { slot, what: 'reaction' }));
    const at = [...budget.children].indexOf(document.activeElement);
    budget.replaceChildren(...chips);
    budget.classList.toggle('hidden', !chips.length);
    if (at >= 0) (budget.children[at] || budget.lastElementChild)?.focus();
  };
  window.addEventListener('campaign-options', () => { window.renderBudget(); for (const board of [...boards]) board.sync(); });
})();
