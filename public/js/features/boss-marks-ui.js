'use strict';

// Bourgeons et échos d'un boss : ce que laissent ses attaques au sol, et comment on s'en débarrasse.
// Le MJ déclenche, diffère ou enlève. Un joueur détruit l'objet voisin de son héros, à son tour. Le serveur décide.
(() => {
  const { el, button, ask, run } = window.VttUI;
  const boss = () => (tacticalMapState.bosses || [])[0] || null;
  const marks = () => boss()?.marks || [];
  const isLed = () => CURRENT_ROLE === 'mj' && Boolean(boss()?.cool);
  const heroes = () => (tacticalMapState.tokens || []).filter(token => token.type === 'player' && mySlots.includes(token.slot));
  const list = names => new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(names);
  const THING = { seed: tr('Bourgeon'), echo: tr('Sablier') }, CUT = { seed: tr('Couper le bourgeon'), echo: tr('Briser le sablier') };
  const whereIs = ([column, row]) => tr`colonne ${column + 1}, ligne ${row + 1}`;
  const when = ({ kind, ready }) => (kind === 'seed' ? (ready ? tr('Il peut éclater à ce tour du boss.') : tr('Il éclatera au prochain tour du boss.')) : ready ? tr('Son écho peut frapper à ce tour du boss.') : tr('Son écho frappera au prochain tour du boss.'));

  // --- Panneau du MJ -------------------------------------------------------------------------------
  /** Une boîte par sorte d'objet : ce qui attend, qui n'a pas joué, et les trois commandes. */
  window.bossMarkBoxes = ({ act, send, move }) => ['seed', 'echo'].flatMap(kind => {
    const now = boss(), all = marks().filter(mark => mark.kind === kind), due = Bosses.dueMarks(now, kind), mine = tacticalMapState.currentTurn?.tokenId === now.tokenId;
    if (!all.length) return [];
    const box = el('div', null, 'boss-pending boss-mark'), actions = el('div', null, 'actions'), oldest = due[0] || all[0], order = tacticalMapState.turnSystem?.turnOrder || [];
    const later = Bosses.laterOf(Bosses.attackOf(now, oldest.attack)), name = /^own/.test(later.id) ? later.name : tr.given(later.name);
    const waiting = order.filter(entry => entry.type === 'player' && !oldest.played.includes(entry.slot)).map(entry => entry.name);
    const count = kind === 'seed' ? (all.length > 1 ? tr`${all.length} bourgeons au sol` : tr('1 bourgeon au sol')) : all.length > 1 ? tr`${all.length} échos au sol` : tr('1 écho au sol');
    const state = !due.length ? (kind === 'echo' && now.echoed && all.some(({ ready }) => ready) ? tr('Le suivant attend le prochain tour du boss.') : tr('Au prochain tour du boss.'))
      : !mine ? tr('Prêt, au tour du boss.') : kind === 'seed' && due.length < all.length ? tr`${due.length} mûrs maintenant.` : tr('Maintenant.');
    box.append(el('strong', name), el('p', `${count}. ${state}`));
    if (due.length && mine) {
      if (waiting.length) box.append(el('p', tr`N’ont pas joué depuis : ${list(waiting)}.`, 'boss-warning'));
      const go = button(kind === 'seed' ? tr('Faire éclore') : tr('Déclencher l’écho'), act(() => send('boss:burst', { kind })));
      go.classList.add('btn-primary');
      actions.append(go, button(tr('Différer d’un tour'), act(() => send('boss:defer', { kind }))), button(tr('Enlever'), act(() => send('boss:cut', { kind }))));
    }
    if (kind === 'echo') actions.append(button(tr('Déplacer le sablier'), () => move(oldest)));
    if (actions.children.length) box.append(actions);
    return [box];
  });

  // --- Carte de l'objet, au bas du plateau -----------------------------------------------------------
  const card = el('div', null, 'boss-card hidden'), title = el('p'), hint = el('p', null, 'hint'), status = el('p', null, 'form-status'), actions = el('div', null, 'actions');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', tr('Objet du boss'));
  status.setAttribute('role', 'status');
  card.append(title, hint, status, actions);
  document.getElementById('map-canvas-container').append(card);
  let touched = null, shown = null, closed = '', drawn = '', told = new Set();
  const turnKey = () => { const turn = tacticalMapState.currentTurn; return turn ? `${turn.id ?? turn.slot}|${turn.round}` : ''; };
  /** Mon héros qui peut détruire cet objet maintenant, ou null. */
  const cutter = mark => (mark.cell && heroes().find(hero => !Bosses.noCut(tacticalMapState, mark, hero))) || null;
  const close = () => { closed = turnKey(); touched = null; sync(); mapCanvas.focus({ preventScroll: true }); };
  function sync() {
    const free = !window.bossAim.active() && !window.spellAim.active() && mapActiveTool !== 'monster', near = marks().filter(cutter);
    const mark = free ? marks().find(({ id }) => id === touched) || (closed === turnKey() ? null : near[0]) || null : null;
    if (!mark) touched = null;
    if (!turnKey()) closed = '';
    shown = mark?.id || null;
    card.classList.toggle('hidden', !mark);
    const hero = mark && cutter(mark), sign = mark ? JSON.stringify([mark.id, mark.ready, mark.cell, hero?.id, hero?.name, near.map(({ id }) => id)]) : '';
    if (sign === drawn) return;
    const focused = card.contains(document.activeElement);
    drawn = sign;
    requestMapRender();
    if (!mark) { if (focused) mapCanvas.focus({ preventScroll: true }); return; }
    title.textContent = hero ? tr`${THING[mark.kind]} à côté de ${hero.name}. ${when(mark)}` : `${THING[mark.kind]}. ${when(mark)}`;
    hint.textContent = hero ? tr('Le détruire prend son action, sans jet.') : tr('Un héros à côté peut le détruire à son tour, avec son action.');
    status.textContent = '';
    actions.replaceChildren();
    if (hero) {
      const go = button(CUT[mark.kind], run(status, async () => { await ask('boss:destroy', { markId: mark.id, slot: hero.slot }); closed = turnKey(); touched = null; sync(); }));
      go.classList.add('btn-primary');
      actions.append(go);
      if (near.length > 1) actions.append(button(tr('Voir le suivant'), () => { touched = near[(near.findIndex(({ id }) => id === mark.id) + 1) % near.length].id; sync(); }));
    }
    if (isLed()) {
      actions.append(button(tr('Enlever'), run(status, async () => { await ask('boss:cut', { bossId: boss().id, markId: mark.id }); touched = null; sync(); })));
      if (mark.kind === 'echo') actions.append(button(tr('Déplacer le sablier'), () => window.moveAnchor(mark)));
    }
    actions.append(button(tr('Fermer'), close));
    if (focused) actions.querySelector('button').focus();
    if (hero) window.announce(`${title.textContent} ${CUT[mark.kind]}.`);
  }
  /** Un objet touché sur la carte : sa carte s'ouvre. `only` : seulement en plein sur sa case, et sans pion dessus. */
  window.openBossMark = (x, y, only = false) => {
    if (window.openBossHead(x, y)) return true;
    const reach = only ? Grid.CELL / 2 : Math.max(Grid.CELL / 2, touchReach), found = marks().find(({ cell }) => cell && Math.max(Math.abs(Bosses.centerOf(cell).x - x), Math.abs(Bosses.centerOf(cell).y - y)) <= reach);
    if (!found || (only && (tacticalMapState.tokens || []).some(token => Bosses.keyOf(Bosses.cellAt(token)) === Bosses.keyOf(found.cell)))) return false;
    touched = found.id;
    sync();
    return true;
  };
  window.followMarks = () => {
    sync();
    const now = marks(), fresh = now.filter(({ id }) => !told.has(id));
    for (const { kind, cell } of fresh) if (cell) window.announce(`${kind === 'seed' ? tr('Un bourgeon pousse') : tr('Un écho reste au sol, avec son sablier')}, ${whereIs(cell)}.`);
    told = new Set(now.map(({ id }) => id));
  };
  /** Les mêmes, en mots, pour la liste des pions. */
  window.bossMarksText = () => marks().filter(({ cells }) => cells.length).map(mark => {
    const inside = Bosses.caught(mark.cells, (tacticalMapState.tokens || []).filter(token => token.type === 'player' && isTokenVisibleToCurrentClient(token))).map(({ name }) => name);
    return { name: THING[mark.kind], text: [mark.cell && `${whereIs(mark.cell).replace(/^./, letter => letter.toUpperCase())}.`, when(mark), inside.length ? tr`Dans la zone : ${inside.join(', ')}.` : tr('Aucun héros dans la zone pour l’instant.')].filter(Boolean).join(' ') };
  });
  /** Une ligne pour la barre du boss. `mine` : mes héros dans ces cases. */
  window.bossMarksLine = mine => {
    const now = marks().filter(({ cells }) => cells.length);
    if (!now.length) return '';
    const seeds = now.filter(({ kind }) => kind === 'seed').length, echoes = now.length - seeds, caught = Bosses.caught(Bosses.union(now), mine).map(({ name }) => name);
    const what = list([...(seeds ? [seeds > 1 ? tr`${seeds} bourgeons` : tr('1 bourgeon')] : []), ...(echoes ? [echoes > 1 ? tr`${echoes} échos` : tr('1 écho')] : [])]);
    return `${what} : ${now.some(({ ready }) => ready) ? tr('à ce tour du boss.') : tr('au prochain tour du boss.')}${caught.length ? ` ${caught.length > 1 ? tr`${list(caught)} sont dans la zone.` : tr`${caught[0]} est dans la zone.`}` : ''}`;
  };

  // --- Au sol --------------------------------------------------------------------------------------
  const LOOK = { seed: { fill: '118, 78, 132', line: '#e3c4ee', dash: [5, 9] }, echo: { fill: '120, 140, 190', line: '#dfe6ff', dash: [2, 8] } };
  /** Contour en points, et un semis de petits signes : jamais la couleur seule, et rien des hachures d'une attaque annoncée. */
  function drawGround(ctx, { kind, cells, ready }) {
    if (!cells.length) return;
    const { fill, edge } = window.cellPaths(cells), { fill: tint, line, dash } = LOOK[kind], signs = new Path2D();
    for (const cell of cells) {
      const { x, y } = Bosses.centerOf(cell);
      if (kind === 'seed') { signs.moveTo(x, y + 6); signs.quadraticCurveTo(x - 7, y, x, y - 7); signs.quadraticCurveTo(x + 7, y, x, y + 6); }
      else { signs.moveTo(x - 5, y - 7); signs.lineTo(x + 5, y - 7); signs.lineTo(x - 5, y + 7); signs.lineTo(x + 5, y + 7); signs.closePath(); }
    }
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.fillStyle = `rgba(${tint}, ${ready ? 0.36 : 0.2})`;
    ctx.fill(fill);
    for (const [color, width] of [[MAP_THEME.ink, 3.5], [line, 1.6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = 0.8; ctx.stroke(signs); }
    ctx.globalAlpha = 1;
    for (const [color, width] of [[MAP_THEME.ink, 7], [line, ready ? 4 : 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(ready ? [] : dash); ctx.stroke(edge); }
    ctx.restore();
  }
  /** Le bourgeon, ou le petit sablier, et dessous son compte : 1 tour, ou « ! ». */
  function drawThing(ctx, { kind, cell, ready }, chosen) {
    const { x, y } = Bosses.centerOf(cell);
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 2.5;
    if (chosen) { ctx.save(); ctx.lineWidth = 4; ctx.strokeStyle = MAP_THEME.gm; ctx.strokeRect(-24, -24, 48, 48); ctx.restore(); }
    if (kind === 'seed') {
      ctx.fillStyle = '#4c7a3a';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 17); ctx.quadraticCurveTo(side * 20, 14, side * 18, 1); ctx.quadraticCurveTo(side * 6, 4, 0, 17); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = ready ? '#d9508f' : '#9a4fa0';
      const open = ready ? 1.25 : 0.9;
      for (const turn of [-0.62, 0.62, 0]) { ctx.save(); ctx.translate(0, 9); ctx.rotate(turn * open); ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(-11, -12, 0, -27); ctx.quadraticCurveTo(11, -12, 0, 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
    } else {
      ctx.fillStyle = '#f4e9c8';
      ctx.beginPath(); ctx.moveTo(-11, -16); ctx.lineTo(11, -16); ctx.lineTo(2, 0); ctx.lineTo(11, 16); ctx.lineTo(-11, 16); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c08a2b';
      ctx.beginPath(); if (ready) { ctx.moveTo(-9, 15); ctx.lineTo(9, 15); ctx.lineTo(3, 5); ctx.lineTo(-3, 5); } else { ctx.moveTo(-6, -8); ctx.lineTo(6, -8); ctx.lineTo(0, 0); } ctx.closePath(); ctx.fill();
      ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(14, -18); ctx.moveTo(-14, 18); ctx.lineTo(14, 18); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(17, -17, 9, 0, Math.PI * 2); ctx.fillStyle = ready ? '#b3282d' : MAP_THEME.ink; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 13px "Hanken Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ready ? '!' : '1', 17, -16.5);
    ctx.restore();
  }
  window.drawBossMarks = ctx => {
    for (const mark of marks()) drawGround(ctx, mark);
    for (const mark of marks()) if (mark.cell) drawThing(ctx, mark, mark.id === shown);
  };
  /** Aperçu d'un lancer de bourgeons, avant de l'envoyer. */
  window.drawSeedPreview = (ctx, cells, cell) => { drawGround(ctx, { kind: 'seed', cells, ready: false }); drawThing(ctx, { kind: 'seed', cell, ready: false }, true); };
})();
