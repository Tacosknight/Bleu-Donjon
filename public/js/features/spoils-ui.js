'use strict';

// Butin des vaincus : un monstre tombe, son butin est proposé au MJ. Il le laisse, le change ou le refuse ; les héros fouillent ensuite le pion.
(() => {
  const { el, button, selectField, dialog, emit, run } = window.VttUI;
  const { goods, listOf, nameOf, lootDraft, load } = window.dwellersUI;
  const REACH = 120;
  const tokenOf = id => (tacticalMapState.tokens || []).find(token => token.id === id) || null;
  const isDown = token => { const { hp, maxHp } = vitalsOf(token); return token.type !== 'player' && maxHp > 0 && hp <= 0; };
  const isFull = loot => Boolean(loot && (loot.coins || loot.items.length));
  const reachOf = token => REACH + Math.max(0, (token.size || 40) - 50) / 2;
  /** Ce que les héros peuvent prendre sur ce pion, ou null. Un joueur ne reçoit le butin que dans ce cas. */
  const lootOn = token => {
    const { spoils } = token || {}, loot = CURRENT_ROLE === 'mj' ? (spoils?.state === 'open' && isDown(token) ? spoils.loot : null) : spoils;
    return isFull(loot) ? loot : null;
  };
  const sayLoot = ({ coins, items }) => [...(coins ? [coins > 1 ? tr`${coins} pièces d’or` : tr('1 pièce d’or')] : []), ...items.map(item => (item.qty > 1 ? `${nameOf(item)} × ${item.qty}` : nameOf(item)))].join(', ');
  const answer = (tokenIds, state) => emit('spoils:set', { tokenIds, state, language: LANGUAGE });

  // --- Propositions au MJ ----------------------------------------------------------------------------
  const boards = [];
  const offers = () => (CURRENT_ROLE === 'mj' ? (tacticalMapState.tokens || []).filter(token => token.spoils?.state === 'offer' && isDown(token)) : []);
  function entry(token, status) {
    const node = el('li', null, 'request'), actions = el('div', null, 'actions');
    node.dataset.token = token.id;
    const act = (text, label, action, look) => { const made = button(text, action); made.classList.add('btn-s', ...(look ? [look] : [])); made.setAttribute('aria-label', label); return made; };
    actions.append(act(tr('Laisser'), tr`Laisser aux héros le butin de ${token.name}`, run(status, () => answer([token.id], 'open')), 'btn-gm'),
      act(tr('Changer'), tr`Changer le butin de ${token.name}`, () => openSpoils(token.id)),
      act(tr('Refuser'), tr`Refuser le butin de ${token.name}`, run(status, () => answer([token.id], 'none'))));
    node.append(el('strong', token.name), el('p', sayLoot(token.spoils.loot)), actions);
    return node;
  }
  function board() {
    const node = el('section', null, 'requests spoils hidden'), head = el('div', null, 'requests-head'), title = el('h3'), list = el('ul'), status = el('p', null, 'form-status');
    const all = button('', run(status, () => answer(offers().map(token => token.id), 'open')));
    all.classList.add('btn-s');
    node.setAttribute('aria-label', tr('Butin à valider'));
    status.setAttribute('role', 'status');
    head.append(title, all);
    node.append(head, list, status);
    let drawn = '';
    const sync = force => {
      const shown = offers(), signature = JSON.stringify(shown.map(({ id, name, spoils }) => [id, name, spoils]));
      if (signature === drawn && !force) return;
      drawn = signature;
      const focused = node.contains(document.activeElement);
      node.classList.toggle('hidden', !shown.length);
      title.textContent = tr`Butin à valider (${shown.length})`;
      all.textContent = tr`Tout laisser (${shown.length})`;
      all.classList.toggle('hidden', shown.length < 2);
      list.replaceChildren(...shown.map(token => entry(token, status)));
      // Le bouton pressé vient de disparaître : le clavier passe au butin suivant.
      if (focused) (list.querySelector('button') || mapCanvas).focus({ preventScroll: true });
    };
    boards.push(sync);
    return node;
  }
  document.getElementById('requests').after(board());
  document.querySelector('#gm-lead .requests').after(board());

  // --- Fouiller --------------------------------------------------------------------------------------
  /** Contenu d'un pion vaincu, avec un bouton par ligne. */
  const contents = (token, loot, status) => listOf({ loot, from: { tokenId: token.id }, title: tr('Butin'), empty: tr('Il ne reste rien à prendre.'), rest: hero => tr`Le sac de ${hero} est plein : le reste attend sur place.` }, status);
  let refresh = null;
  /** Garde une fenêtre à jour tant qu'elle est ouverte. `draw` rend faux quand elle n'a plus lieu d'être. */
  function follow(d, id, draw) {
    let shown = null;
    const sync = () => {
      const token = tokenOf(id), signature = JSON.stringify(token && [token.name, token.spoils, isDown(token)]);
      if (signature === shown) return;
      shown = signature;
      const focused = d.body.contains(document.activeElement);
      if (!token || draw(token) === false) return d.box.close();
      if (focused && !d.body.contains(document.activeElement)) (d.body.querySelector('button, input, select') || d.box.querySelector('button')).focus();
    };
    d.box.addEventListener('close', () => { if (refresh === sync) refresh = null; });
    refresh = sync;
    sync();
  }
  /** Clic d'un joueur sur un pion vaincu. Rend vrai s'il y a quelque chose à prendre. */
  window.searchBody = token => {
    if (CURRENT_ROLE !== 'player' || !lootOn(token)) return false;
    const mine = getMyPlayerTokens(), far = Math.min(...mine.map(hero => Math.hypot(hero.x - token.x, hero.y - token.y)));
    if (mine.length && far > reachOf(token)) {
      notify(tr`Trop loin de ${token.name} : ${formatDistance(far)}. Approchez-vous à moins de ${formatDistance(reachOf(token))}.`);
      return true;
    }
    const d = dialog(token.name);
    const place = el('div');
    d.body.prepend(place);
    let seen = true;
    follow(d, token.id, now => { const loot = lootOn(now) || (seen = !isDown(now) ? null : { coins: 0, items: [] }); if (!seen) return false; place.replaceChildren(contents(now, loot, d.status)); });
    return true;
  };
  window.canSearch = token => Boolean(lootOn(token));

  // --- Régler (MJ) -----------------------------------------------------------------------------------
  const DRAFTS = [['auto', tr('Un butin tiré au hasard, à valider')], ['ready', tr('Ce que je prépare ici')], ['none', tr('Rien')]];
  /** Debout : ce qu'il laissera. Vaincu : ce que les héros y trouvent. */
  function openSpoils(tokenId, { edit = false } = {}) {
    const first = tokenOf(tokenId);
    if (!first || CURRENT_ROLE !== 'mj') return;
    const d = dialog(tr`Butin : ${first.name}`), place = el('div', null, 'stack');
    d.body.prepend(place);
    const save = (state, loot, was) => run(d.status, async () => { await emit('spoils:set', { tokenIds: [tokenId], state, language: LANGUAGE, ...(loot && { loot: loot.now, was }) }); d.box.close(); });
    const wide = (text, action) => { const node = button(text, action); node.classList.add('btn-primary'); return node; };
    let drawn = false;
    follow(d, tokenId, token => {
      if (drawn && (edit || !isDown(token))) d.status.textContent = tr('Ce butin vient de changer : la liste est à jour.');
      drawn = true;
      const { state, loot = null } = token.spoils || {}, was = state === 'open' ? lootDraft(loot) : loot, draft = { now: structuredClone(was) };
      const editor = goods({ get: () => draft.now, set: next => { draft.now = next; }, status: d.status }), actions = el('div', null, 'actions');
      if (!isDown(token)) {
        const choice = selectField(tr('Quand il tombera'), DRAFTS);
        choice.control.value = state === 'none' || state === 'ready' ? state : 'auto';
        const sync = () => editor.node.classList.toggle('hidden', choice.control.value !== 'ready');
        choice.control.addEventListener('change', sync);
        sync();
        actions.append(wide(tr('Enregistrer'), () => (choice.control.value === 'ready' ? save('ready', draft, was) : save(choice.control.value))()));
        place.replaceChildren(choice.wrapper, el('p', tr('Le hasard suit sa nature : pièces et objets pour un être équipé, parfois quelques pièces pour un mort-vivant, rien pour une bête. Il lui faut une fiche 5E.'), 'hint'), editor.node, actions);
        return;
      }
      if (state === 'open' && !edit) {
        const change = button(tr('Changer la liste'), () => { d.box.close(); openSpoils(tokenId, { edit: true }); });
        actions.append(change, button(tr('Tout retirer'), save('none')));
        place.replaceChildren(contents(token, loot, d.status), actions);
        return;
      }
      actions.append(wide(tr('Laisser aux héros'), () => save('open', draft, was)()), ...(state === 'none' || !state ? [] : [button(tr('Ne rien laisser'), save('none'))]));
      place.replaceChildren(...(state === 'offer' ? [el('p', tr('Les joueurs n’en savent rien tant que vous ne l’avez pas laissé.'), 'hint')] : []), editor.node, actions);
    });
  }
  /** Bouton « Butin » d'un monstre, pour l'éditeur du pion et la fiche du téléphone. */
  window.spoilsButton = (token, before) => (token.type === 'player' || window.secretsAway() ? null : button(tr('Butin'), () => { before(); openSpoils(token.id); }));

  // --- Suivi -----------------------------------------------------------------------------------------
  let known = null, sceneId = null;
  window.spoilsWaiting = () => offers().length;
  window.followSpoils = () => {
    const waiting = offers(), open = (tacticalMapState.tokens || []).filter(lootOn), ids = new Set([...waiting, ...open].map(token => `${token.id}${token.spoils.state === 'offer'}`)), same = known && sceneId === tacticalMapState.id;
    const fresh = same ? [...waiting, ...open].filter(token => !known.has(`${token.id}${token.spoils.state === 'offer'}`)) : [];
    known = ids;
    sceneId = tacticalMapState.id;
    if (waiting.length) load().then(() => { for (const sync of boards) sync(true); }).catch(() => {});
    for (const sync of boards) sync();
    window.drawRequestPill();
    refresh?.();
    if (!fresh.length) return;
    if (CURRENT_ROLE === 'mj') {
      const [token] = fresh.filter(item => item.spoils.state === 'offer');
      if (!token) return;
      window.soundStrike('ask');
      if (document.body.classList.contains('dock-closed') || document.querySelector('dialog[open]')) notify(tr`Butin à valider : ${token.name}.`); else window.announce(tr`Butin à valider : ${token.name}.`);
    } else window.announce(tr`À fouiller : ${fresh.map(token => token.name).join(', ')}.`);
  };
})();
