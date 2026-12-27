'use strict';

// Plusieurs pions à la fois (MJ) : les entourer ou les toucher, puis les déplacer, blesser, cacher, copier.
(() => {
  const { el, button, field, selectField, dialog, emit, run, viewCenter } = window.VttUI;
  const chosen = new Set();
  let gesture = null;  // { kind: 'frame' | 'move', from, to, moved }
  let shift = null;    // décalage montré pendant et juste après un déplacement
  let refused = null;  // déplacement arrêté par un mur, à refaire au travers si le MJ insiste
  let copies = 0, tapped = null, table = '', pending = 0, last = Promise.resolve();

  const isMaster = () => CURRENT_ROLE === 'mj' && Boolean(CURRENT_ROOM);
  const tokens = () => (tacticalMapState.tokens || []).filter(token => chosen.has(token.id));
  const ids = () => tokens().map(token => token.id);
  const those = wanted => (tacticalMapState.tokens || []).filter(token => wanted.includes(token.id));
  const plural = tr.count;

  // --- Barre d'actions -----------------------------------------------------------------------
  const bar = el('div', null, 'group-bar hidden'), size = el('strong');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', tr('Pions choisis'));
  size.setAttribute('role', 'status');
  /** Une action à la fois, dans l'ordre demandé, sur les pions choisis au moment de l'appui : rien n'est perdu quand le réseau est lent. */
  const act = action => () => {
    const chosenNow = ids();
    pending++;
    last = last.then(() => action(chosenNow)).catch(error => notify(error.message)).finally(() => { pending--; });
    return last;
  };
  const list = button(tr('Liste'), openList), care = button(tr('PV et états'), openCare), hide = button('', act(async tokenIds => {
    const hidden = those(tokenIds).some(token => !token.visibleTo || token.visibleTo.length);
    await emit('group:hide', { tokenIds, hidden });
    notify(hidden ? tr('Les joueurs ne voient plus ces pions.') : tr('Tous les joueurs peuvent voir ces pions.'));
  }));
  const copy = button(tr('Copier'), act(copyThem)), paste = button(tr('Coller'), act(pasteThem)), remove = button(tr('Supprimer'), act(removeThem));
  const cross = button(tr('Traverser les murs'), act(moving => shiftBy(moving, refused, true)));
  const close = button('', () => { clear(); if (mapActiveTool === 'group') setMapTool('select'); });
  close.className = 'btn-icon';
  close.innerHTML = Icons.html('close');
  close.setAttribute('aria-label', tr('Ne plus choisir de pions'));
  cross.classList.add('btn-primary');
  bar.append(size, cross, list, care, hide, copy, paste, remove, close);
  document.getElementById('map-canvas-container').append(bar);

  function sync() {
    const now = `${CURRENT_ROOM}|${tacticalMapState.id}`;
    if (now !== table) { table = now; chosen.clear(); gesture = shift = refused = null; }
    const all = tokens(), on = isMaster() && (all.length > 0 || mapActiveTool === 'group');
    bar.classList.toggle('hidden', !on);
    if (!on) return;
    const text = all.length ? plural(all.length, 'pion') : matchMedia('(pointer: coarse)').matches ? tr('Touchez les pions à choisir') : tr('Entourez des pions, ou cliquez dessus');
    if (size.textContent !== text) size.textContent = text;
    for (const node of [care, hide, copy, remove]) node.classList.toggle('hidden', !all.length);
    list.classList.toggle('hidden', mapActiveTool !== 'group');
    paste.classList.toggle('hidden', !copies);
    cross.classList.toggle('hidden', !refused || !all.length);
    hide.textContent = all.some(token => !token.visibleTo || token.visibleTo.length) ? tr('Cacher') : tr('Montrer');
  }
  const redraw = () => { sync(); requestMapRender(); };
  function clear() { if (!chosen.size && !refused) return; chosen.clear(); refused = null; redraw(); }
  function toggle(token) { refused = null; chosen.has(token.id) ? chosen.delete(token.id) : chosen.add(token.id); redraw(); }

  // --- Actions ---------------------------------------------------------------------------------
  async function shiftBy(moving, by, ignoreWalls = false) {
    if (!by || !moving.length) return;
    shift = by;
    refused = null;
    redraw();
    try {
      const { locked } = await emit('group:move', { tokenIds: moving, dx: by.x, dy: by.y, ignoreWalls });
      if (locked) notify(tr`${plural(locked, 'pion')} verrouillé${locked > 1 ? 's' : ''} : resté${locked > 1 ? 's' : ''} en place.`);
      const step = snapped(by); // en attendant l'état complet
      for (const token of those(moving)) if (!token.locked) Object.assign(token, landed(token, step));
    } catch (error) { if (/mur|wall/.test(error.message) && !ignoreWalls) refused = by; throw error; } finally { shift = null; redraw(); }
  }
  const snapped = by => mapGrid().snap ? { x: Math.round(by.x / Grid.CELL) * Grid.CELL, y: Math.round(by.y / Grid.CELL) * Grid.CELL } : { x: Math.round(by.x), y: Math.round(by.y) };
  const landed = (token, by) => { const to = { x: token.x + by.x, y: token.y + by.y }; return mapGrid().snap ? Grid.snapToken(to, token.size) : to; };
  async function copyThem(tokenIds) {
    const heroes = those(tokenIds).filter(token => token.type === 'player').length;
    ({ count: copies } = await emit('group:copy', { tokenIds }));
    notify(tr`${plural(copies, 'pion')} copié${copies > 1 ? 's' : ''}${heroes ? tr(', sans les héros') : ''}. Collez-les ici ou dans une autre scène.`);
    sync();
  }
  async function pasteThem() {
    const { tokenIds } = await emit('group:paste', { center: viewCenter() });
    chosen.clear();
    for (const id of tokenIds) chosen.add(id);
    window.announce(tr`${plural(tokenIds.length, 'pion')} collé${tokenIds.length > 1 ? 's' : ''}.`);
    redraw();
  }
  async function removeThem(tokenIds) {
    if (!those(tokenIds).length) return; // deux appuis de suite
    const heroes = those(tokenIds).filter(token => token.type === 'player');
    if (heroes.length && !confirm(tr`Retirer aussi ${heroes.map(token => token.name).join(', ')} de la carte ? Les fiches restent.`)) return;
    const { count } = await emit('group:remove', { tokenIds });
    for (const id of tokenIds) chosen.delete(id);
    notify(tr`${plural(count, 'pion')} retiré${count > 1 ? 's' : ''}. « Annuler ma dernière action » les rétablit.`);
    redraw();
  }

  /** PV et états, appliqués à tous les pions choisis. */
  function openCare() {
    const targets = ids(), d = dialog(plural(targets.length, 'pion')), amount = field(tr('PV'), 'number'), row = el('div', null, 'sheet-amount');
    Object.assign(amount.control, { min: 1, max: 9999, inputMode: 'numeric' });
    const names = tokens().map(token => token.name);
    const apply = (sign, word) => run(d.status, async () => {
      const value = Math.floor(Number(amount.control.value));
      if (!(value > 0)) { amount.control.focus(); throw new Error(tr('Indiquez un nombre de PV.')); }
      const { count } = await emit('group:adjust_hp', { tokenIds: targets, change: sign * value });
      d.status.textContent = tr`${value} PV ${word} : ${plural(count, 'pion')}.`;
    });
    row.append(amount.wrapper, button(tr('Dégâts'), apply(-1, tr('perdus'))), button(tr('Soins'), apply(1, tr('rendus'))));
    const state = selectField(tr('État'), [...RPG_CONDITIONS_CATALOGUE, ...customConditions].map(c => [c.id, c.name])), lasts = field(tr('Durée en tours'), 'number'), marks = el('div', null, 'actions');
    Object.assign(lasts.control, { min: 1, max: 99, value: 3 });
    const mark = (event, word) => run(d.status, async () => {
      const { count } = await emit(event, { tokenIds: targets, conditionId: state.control.value, ...(event === 'group:set_condition' && { duration: Math.max(1, Math.floor(Number(lasts.control.value)) || 1) }) });
      d.status.textContent = tr`${state.control.selectedOptions[0].textContent} ${word} : ${plural(count, 'pion')}.`;
    });
    marks.append(button(tr('Ajouter l’état'), mark('group:set_condition', tr('ajouté'))), button(tr('Retirer l’état'), mark('group:remove_condition', tr('retiré'))));
    const cols = el('div', null, 'cols');
    cols.append(state.wrapper, lasts.wrapper);
    d.body.append(el('p', `${names.slice(0, 6).join(', ')}${names.length > 6 ? tr` et ${names.length - 6} de plus` : ''}.`, 'hint'), row, cols, marks);
    amount.control.focus();
  }
  /** Choisir sans viser : au clavier, au lecteur d'écran, ou quand les pions se chevauchent. */
  function openList() {
    const d = dialog(tr('Choisir des pions')), items = tacticalMapState.tokens || [], set = el('fieldset', null, 'dialog-set'), all = el('div', null, 'actions');
    set.append(el('legend', tr('Pions de la scène')));
    const boxes = items.map(token => {
      const label = el('label', null, 'check'), box = el('input');
      Object.assign(box, { type: 'checkbox', checked: chosen.has(token.id), value: token.id });
      box.addEventListener('change', () => { box.checked ? chosen.add(token.id) : chosen.delete(token.id); redraw(); });
      label.append(box, el('span', token.name || tr('Pion')));
      set.append(label);
      return [box, token];
    });
    const only = test => () => { for (const [box, token] of boxes) { box.checked = test(token); box.checked ? chosen.add(token.id) : chosen.delete(token.id); } redraw(); };
    all.append(button(tr('Toutes les créatures'), only(token => token.type !== 'player')), button(tr('Tous les pions'), only(() => true)), button(tr('Aucun'), only(() => false)));
    d.body.append(...items.length ? [all, set] : [el('p', tr('Aucun pion sur cette scène.'), 'hint')]);
  }

  // --- Gestes, appelés par map-input.js ----------------------------------------------------------
  /** Renvoie true si l'appui concerne le groupe. */
  function press(x, y, { shiftKey = false } = {}) {
    if (!isMaster()) return false;
    hideMapTooltip();
    const inTool = mapActiveTool === 'group', token = tokenAt(x, y);
    tapped = null;
    if (!inTool && mapActiveTool !== 'select') return false;
    if (token && chosen.has(token.id) && (inTool || chosen.size > 1 || shiftKey)) {
      gesture = { kind: 'move', from: { x, y }, to: { x, y }, moved: false };
      tapped = inTool || shiftKey ? token : null;
      return true;
    }
    if (token && inTool) { toggle(token); gesture = { kind: 'move', from: { x, y }, to: { x, y }, moved: false }; return true; }
    if (token) {
      // Maj puis glisser fait toujours traverser les murs : le choix se décide au relâcher.
      if (shiftKey) tapped = token; else clear();
      return false;
    }
    if (inTool || shiftKey) { gesture = { kind: 'frame', from: { x, y }, to: { x, y }, moved: false, adds: shiftKey || touchReach > 0 }; return true; }
    clear();
    return false;
  }
  function move(x, y) {
    if (!gesture) return false;
    if (!gesture.moved && Math.hypot(x - gesture.from.x, y - gesture.from.y) * mapCamera.zoom < 5) return true;
    gesture.moved = true;
    gesture.to = { x, y };
    if (gesture.kind === 'move') shift = snapped({ x: x - gesture.from.x, y: y - gesture.from.y });
    requestMapRender();
    return true;
  }
  /** `still` : le pion pris avec Maj n'a pas bougé, c'était un choix. Renvoie true si l'appui est consommé. */
  function release(still, throughWalls) {
    const done = gesture, token = tapped;
    gesture = tapped = null;
    if (!done) { if (!token || !still) return false; toggle(token); return true; }
    if (done.kind === 'move') {
      const by = shift;
      shift = null;
      if (!done.moved) { if (token) toggle(token); }
      else if (by && (by.x || by.y)) act(moving => shiftBy(moving, by, throughWalls))();
    } else if (!done.moved) { if (!done.adds) clear(); }
    else {
      const [left, right] = [done.from.x, done.to.x].sort((a, b) => a - b), [top, bottom] = [done.from.y, done.to.y].sort((a, b) => a - b);
      if (!done.adds) chosen.clear();
      for (const item of tacticalMapState.tokens || []) if (item.x >= left && item.x <= right && item.y >= top && item.y <= bottom) chosen.add(item.id);
      refused = null;
    }
    redraw();
    return true;
  }
  function cancel() { if (!gesture && !tapped) return; gesture = tapped = shift = null; requestMapRender(); }
  /** Flèches : le groupe avance d'une case. */
  function step([dx, dy]) {
    if (!isMaster() || !chosen.size || !tokens().length) return false;
    if (pending) return true; // touche maintenue : pas de pas en réserve
    act(async moving => { await shiftBy(moving, { x: dx * Grid.CELL, y: dy * Grid.CELL }); window.announce(tr`${plural(tokens().length, 'pion')}, avancé${tokens().length > 1 ? 's' : ''} d’une case.`); })();
    return true;
  }

  window.addEventListener('keydown', event => {
    if (!isMaster() || event.defaultPrevented || event.altKey || !isTacticalMapActive() || isAnyModalOpen()) return;
    if (document.activeElement !== document.body && document.activeElement !== mapCanvas) return;
    const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey, any = tokens().length > 0;
    if (command && key === 'c' && any && !String(getSelection())) act(copyThem)();
    else if (command && key === 'v' && copies) act(pasteThem)();
    else if (command) return;
    else if (key === 'delete' && any) act(removeThem)();
    else if (key === 'escape' && (any || mapActiveTool === 'group')) { clear(); if (mapActiveTool === 'group') setMapTool('select'); }
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  // --- Dessin --------------------------------------------------------------------------------------
  /** Le pion là où le geste en cours le mènerait. */
  const placed = token => shift && chosen.has(token.id) && !token.locked ? { ...token, x: token.x + shift.x, y: token.y + shift.y } : token;
  function draw(ctx) {
    if (!isMaster()) return;
    const { zoom } = mapCamera, twice = path => { for (const [color, width] of [[MAP_THEME.ink, 6], [MAP_THEME.line, 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width / Math.max(0.6, zoom); path(); ctx.stroke(); } };
    ctx.save();
    for (const raw of tokens()) { const token = placed(raw); twice(() => { ctx.beginPath(); ctx.arc(token.x, token.y, (token.size || 40) / 2 + 9, 0, Math.PI * 2); }); }
    if (gesture?.kind === 'frame' && gesture.moved) {
      const { from, to } = gesture;
      ctx.fillStyle = 'rgb(220 233 239 / 0.22)';
      ctx.fillRect(from.x, from.y, to.x - from.x, to.y - from.y);
      ctx.setLineDash([12 / zoom, 7 / zoom]);
      twice(() => { ctx.beginPath(); ctx.rect(from.x, from.y, to.x - from.x, to.y - from.y); });
    }
    ctx.restore();
  }

  window.addEventListener('campaign-options', sync);
  window.groupUI = { press, move, release, cancel, step, placed, draw, sync, busy: () => Boolean(gesture), ids, clear };
})();
