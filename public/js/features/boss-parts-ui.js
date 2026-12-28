'use strict';

// Poteaux de Brise-Fer et têtes de l'Hydre : ce que voit la table, ce que choisit un joueur, ce que règle le MJ.
(() => {
  const { el, button, selectField, ask, run } = window.VttUI;
  const boss = () => (tacticalMapState.bosses || [])[0] || null, tokenOf = now => now && Bosses.tokenOf(tacticalMapState, now);
  const isLed = () => CURRENT_ROLE === 'mj' && Boolean(boss()?.cool);
  const heroes = () => (tacticalMapState.tokens || []).filter(token => token.type === 'player' && mySlots.includes(token.slot));
  const nameOf = id => tr.given(Bosses.HEADS[id]);
  const list = names => new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(names);
  const life = ({ hp, state, wait }) => (state === 'sealed' ? tr('neutralisée') : state === 'cut' ? (wait > 1 ? tr`coupée, repousse dans ${wait} tours` : tr('coupée, repousse au prochain tour')) : hp === undefined ? tr('vivante') : tr`${hp} / ${Bosses.HEAD_HP} PV`);
  const SHAKEN = tr('Déstabilisé : le prochain coup lui fait moitié plus de dégâts.');

  // --- Panneau du MJ -------------------------------------------------------------------------------
  window.bossPartBoxes = ({ act, send }) => {
    const now = boss(), boxes = [], make = (title, ...lines) => { const box = el('div', null, 'boss-pending boss-mark'); box.append(el('strong', title), ...lines); boxes.push(box); return box; };
    if (now.shaken) {
      const actions = el('div', null, 'actions');
      actions.append(button(tr('Enlever cet état'), act(() => send('boss:steady'))));
      make(tr('Déstabilisé'), el('p', tr('Le prochain coup lui fait moitié plus de dégâts. D’ici là, pas d’action légendaire.')), actions);
    }
    if (now.stop) make(tr('Fin de la charge'), el('p', tr('Déplacez son pion jusqu’au cercle pointillé. Aucun héros ne bouge.')));
    if (now.posts) make(tr('Poteaux'), el('p', now.posts.length ? tr`${now.posts.filter(({ used }) => !used).length} debout sur ${now.posts.length}.` : tr('Aucun poteau. Posez-en pour que sa charge puisse se retourner contre lui.')));
    if (now.heads) {
      const rows = el('ul', null, 'boss-heads');
      for (const head of now.heads) {
        const row = el('li');
        row.append(el('strong', nameOf(head.id)), el('span', life(head)));
        if (head.state === 'cut') { const seal = button(tr('Neutraliser'), act(() => send('boss:seal', { head: head.id }))); seal.setAttribute('aria-label', tr`Neutraliser ${nameOf(head.id)}`); row.append(seal); }
        rows.append(row);
      }
      make(tr('Têtes'), rows);
    }
    return boxes;
  };
  /** Menu « Partie visée » : le corps, puis les têtes vivantes. */
  function partField() {
    const view = selectField(tr('Partie visée'), []);
    let sign = '';
    view.sync = (heads, value) => {
      view.wrapper.classList.toggle('hidden', !heads);
      if (!heads) { sign = ''; return view.control.replaceChildren(); }
      const up = heads.filter(({ state }) => state === 'up'), now = JSON.stringify(up);
      if (sign !== now) { sign = now; view.control.replaceChildren(...[['', tr('Corps')], ...up.map(head => [head.id, head.hp === undefined ? nameOf(head.id) : `${nameOf(head.id)}, ${life(head)}`])].map(([id, text]) => { const option = el('option', text); option.value = id; return option; })); }
      view.control.value = up.some(({ id }) => id === value) ? value : '';
    };
    view.read = () => view.control.value || null;
    return view;
  }
  window.bossPartField = partField;
  window.headName = nameOf;

  // --- Carte du joueur : ce que vise son héros --------------------------------------------------------
  const card = el('div', null, 'boss-card hidden'), title = el('p'), parts = el('div', null, 'segments'), status = el('p', null, 'form-status'), actions = el('div', null, 'actions');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', tr('Têtes du boss'));
  parts.setAttribute('role', 'group');
  parts.setAttribute('aria-label', tr('Partie visée'));
  status.setAttribute('role', 'status');
  card.append(title, parts, status, actions);
  document.getElementById('map-canvas-container').append(card);
  const turnKey = () => { const turn = tacticalMapState.currentTurn; return turn ? `${turn.id ?? turn.slot}|${turn.round}` : ''; };
  const acting = () => heroes().find(hero => Bosses.isTurnOf(tacticalMapState, hero)) || null;
  let closed = '', opened = '', drawn = '', touched = null; // `touched` : tête que le MJ vient de toucher
  const close = () => { closed = turnKey(); opened = ''; touched = null; sync(); mapCanvas.focus({ preventScroll: true }); };
  const stumps = hero => (boss().heads || []).filter(head => head.state === 'cut' && !Bosses.noTouch(tacticalMapState, tokenOf(boss()), hero));
  function sync() {
    const now = boss(), token = tokenOf(now), free = now?.heads && token && !window.bossAim.active() && !window.spellAim.active() && mapActiveTool !== 'monster';
    const head = touched && now?.heads ? Bosses.headOf(now, touched) : null, hero = free && !isLed() ? acting() : null, led = Boolean(free && isLed() && head?.state === 'cut');
    const show = led || Boolean(hero && (closed !== turnKey() || opened === turnKey()));
    if (!led && isLed()) touched = null;
    card.classList.toggle('hidden', !show);
    const near = hero ? stumps(hero) : [], aimed = hero ? now.aims?.[hero.slot] || null : null, sign = show ? JSON.stringify([hero?.id, hero?.name, touched, now.heads, aimed, near.map(({ id }) => id)]) : '';
    if (sign === drawn) return;
    const focused = card.contains(document.activeElement) && (document.activeElement.dataset.part ?? 'x'), first = !drawn;
    drawn = sign;
    requestMapRender();
    if (!show) { if (focused !== false) mapCanvas.focus({ preventScroll: true }); return; }
    status.textContent = '';
    parts.classList.toggle('hidden', !hero);
    if (hero) {
      title.textContent = tr`Que vise ${hero.name} ? Choisissez avant de lancer vos dés.`;
      parts.replaceChildren(...[null, ...now.heads.filter(({ state }) => state === 'up').map(({ id }) => id)].map(id => {
        const pick = button(id ? nameOf(id) : tr('Corps'), run(status, () => aimAt(hero, id)));
        pick.dataset.part = id || '';
        pick.classList.toggle('is-active', aimed === id);
        pick.setAttribute('aria-pressed', String(aimed === id));
        const known = id && Bosses.headOf(now, id);
        if (known?.hp !== undefined && known) pick.setAttribute('aria-label', `${nameOf(id)}, ${life(known)}`);
        return pick;
      }));
    } else title.textContent = tr`${nameOf(head.id)} : ${life(head)}.`;
    actions.replaceChildren(...near.map(({ id }) => { const go = button(tr`Neutraliser le moignon : ${nameOf(id)}`, run(status, () => ask('boss:close', { slot: hero.slot, head: id }))); go.classList.add('btn-primary'); return go; }),
      ...(led ? [button(tr('Neutraliser'), run(status, async () => { await ask('boss:seal', { bossId: now.id, head: head.id }); touched = null; sync(); }))] : []), button(tr('Fermer'), close));
    if (focused !== false) (parts.querySelector(`[data-part="${focused}"]`) || card.querySelector('button')).focus();
    if (first) window.announce(title.textContent);
  }
  async function aimAt(hero, id) {
    await ask('boss:aim', { slot: hero.slot, head: id });
    window.announce(id ? tr`${hero.name} vise ${nameOf(id)}.` : tr`${hero.name} vise le corps.`);
  }
  /** Une tête touchée sur la carte. Un pion posé dessus passe avant elle. */
  window.openBossHead = (x, y) => {
    const now = boss(), token = tokenOf(now);
    if (!now?.heads || !token || isSpectator() || !isTokenVisibleToCurrentClient(token)) return false;
    const head = now.heads.find(({ id }) => { const at = Bosses.headAt(token, id); return Math.hypot(at.x - x, at.y - y) <= Math.max(HEAD, touchReach * 0.8); });
    if (!head || (tacticalMapState.tokens || []).some(other => other !== token && Math.hypot(other.x - x, other.y - y) <= other.size / 2)) return false;
    if (isLed()) {
      if (head.state === 'up') window.pickBossPart(head.id);
      else { touched = head.id; sync(); }
      return true;
    }
    const hero = acting();
    if (!hero) { notify(tr`${nameOf(head.id)} : ${life(head)}. Visez-la au tour de votre héros.`); return true; }
    opened = turnKey();
    if (head.state === 'up') aimAt(hero, now.aims?.[hero.slot] === head.id ? null : head.id).catch(error => notify(error.message));
    sync();
    return true;
  };
  window.followParts = sync;

  // --- En mots ---------------------------------------------------------------------------------------
  const headsText = heads => heads.map(head => `${nameOf(head.id)} : ${life(head)}`).join('. ');
  window.bossPartsLine = () => { const now = boss(); return [now?.shaken && SHAKEN, now?.heads && `${headsText(now.heads)}.`].filter(Boolean).join(' '); };
  window.bossPartsText = () => {
    const now = boss();
    return [...(now?.posts || []).map(({ cell: [column, row], used }) => ({ name: tr('Poteau'), text: `${tr`Colonne ${column + 1}, ligne ${row + 1}`}. ${used ? tr('Brisé.') : tr('Debout : il peut arrêter la charge.')}` })),
      ...(now?.heads ? [{ name: tr('Têtes'), text: `${headsText(now.heads)}.` }] : [])];
  };
  window.bossPartsNote = note => {
    if (note.type !== 'head') { if (note.post) window.announce(tr('La charge brise un poteau. Le boss est déstabilisé.')); return; }
    const name = nameOf(note.head), text = note.state === 'cut' ? tr`${name} : tête coupée.` : note.state === 'grown' ? tr`${name} a repoussé.` : note.name ? tr`${note.name} neutralise le moignon : ${name} ne repoussera plus.` : tr`${name} ne repoussera plus.`;
    window.announce(text);
    if (note.state !== 'cut') notify(text);
  };

  // --- Sur la carte ----------------------------------------------------------------------------------
  const HEAD = 17, INK = () => MAP_THEME.ink;
  /** Poteaux, sous les pions : debout, un fût cerclé ; brisé, une souche et ses éclats. */
  function drawPost(ctx, { cell, used }) {
    const { x, y } = Bosses.centerOf(cell);
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = INK();
    if (used) {
      ctx.lineWidth = 3;
      ctx.fillStyle = '#b99467';
      for (const [turn, far, size] of [[0.3, 13, 9], [2.2, 15, 7], [4.1, 13, 8]]) { ctx.save(); ctx.rotate(turn); ctx.translate(far, 0); ctx.beginPath(); ctx.moveTo(-size, -3); ctx.lineTo(size, -5); ctx.lineTo(size * 0.6, 4); ctx.lineTo(-size, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
      ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(7, 7); ctx.moveTo(7, -7); ctx.lineTo(-7, 7); ctx.stroke();
    } else {
      ctx.lineWidth = 3.5;
      ctx.fillStyle = '#8a5f38'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d9b27c'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); ctx.lineTo(Math.cos(a) * 23, Math.sin(a) * 23); ctx.stroke(); }
    }
    ctx.restore();
  }
  /** Place du pion au bout de sa charge : son contour en pointillés, et le mot. */
  window.drawChargeStop = (ctx, { x, y }, size) => {
    ctx.save();
    for (const [color, width] of [[INK(), 6], ['#ffffff', 2.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash([12, 9]); ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.font = '700 17px "Hanken Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = INK(); ctx.lineWidth = 6; ctx.strokeText(tr('Arrêt'), x, y); ctx.fillStyle = '#fff'; ctx.fillText(tr('Arrêt'), x, y);
    ctx.restore();
  };
  window.drawBossParts = ctx => {
    const now = boss(), token = tokenOf(now);
    for (const post of now?.posts || []) drawPost(ctx, post);
    if (now?.stop && token) window.drawChargeStop(ctx, now.stop, token.size);
  };
  /** Le dessin de chaque tête, à la taille 1 : une mâchoire, une poche, un crâne cornu. On les reconnaît sans la couleur. */
  const FACES = {
    fang(ctx) {
      ctx.fillStyle = '#3f7d6e'; ctx.beginPath(); ctx.arc(0, 0, HEAD, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-12, -4); for (let i = 0; i < 4; i++) { ctx.lineTo(-9 + i * 6, 4); ctx.lineTo(-6 + i * 6, -4); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 10); for (let i = 0; i < 3; i++) { ctx.lineTo(-6 + i * 6, 4); ctx.lineTo(-3 + i * 6, 10); } ctx.closePath(); ctx.fill(); ctx.stroke();
    },
    venom(ctx) {
      ctx.fillStyle = '#7fb83a'; ctx.beginPath(); ctx.arc(0, 0, HEAD, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e6f7bd'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(11, 3, 0, 10); ctx.quadraticCurveTo(-11, 3, 0, -11); ctx.fill(); ctx.stroke();
    },
    horn(ctx) {
      ctx.fillStyle = '#efe6d2'; ctx.lineWidth = 2.5;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(side * 8, -10); ctx.quadraticCurveTo(side * 22, -12, side * 20, -25); ctx.quadraticCurveTo(side * 11, -20, side * 2, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, HEAD - 1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK(); for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * 6, -2, 3.4, 0, Math.PI * 2); ctx.fill(); } ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, 9); ctx.lineTo(5, 9); ctx.stroke();
    }
  };
  /** Têtes autour du pion, au-dessus des autres. */
  window.drawBossHeads = ctx => {
    const now = boss(), token = tokenOf(now);
    if (!now?.heads || !token || !isTokenVisibleToCurrentClient(token)) return;
    const place = { ...token, ...(window.tokenPlace?.(token.id) || {}) }, ratio = Math.min(window.devicePixelRatio || 1, 2), { zoom } = mapCamera, mine = new Set(heroes().map(({ slot }) => now.aims?.[slot]).filter(Boolean)), aimed = new Set(Object.values(now.aims || {}));
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const { id, hp, state, wait } of now.heads) {
      const at = Bosses.headAt(place, id), turn = Math.atan2(at.y - place.y, at.x - place.x), neck = { x: at.x - Math.cos(turn) * 24, y: at.y - Math.sin(turn) * 24 };
      ctx.save();
      for (const [color, width] of [[INK(), 17], ['#2f5d57', 11]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(neck.x, neck.y); const end = state === 'up' ? 4 : 13; ctx.lineTo(at.x - Math.cos(turn) * end, at.y - Math.sin(turn) * end); ctx.stroke(); }
      ctx.translate(at.x, at.y);
      ctx.strokeStyle = INK();
      ctx.lineWidth = 3.5;
      if (state === 'up') {
        if (aimed.has(id)) for (const [color, width] of [[INK(), 8], [mine.has(id) || isLed() ? '#ffd166' : '#ffffff', 4]]) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash([9, 7]); ctx.beginPath(); ctx.arc(0, 0, HEAD + 8, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
        ctx.save(); FACES[id](ctx); ctx.restore();
        if (hp !== undefined && hp < Bosses.HEAD_HP) label(ctx, String(hp), 15, 15, '#b3282d');
      } else {
        ctx.fillStyle = state === 'cut' ? '#b3282d' : '#8d9aa3';
        ctx.beginPath(); ctx.ellipse(-Math.cos(turn) * 9, -Math.sin(turn) * 9, 7, 11, turn, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (state === 'cut') label(ctx, String(wait), 8, 8, INK());
        else for (const [color, width] of [[INK(), 7], ['#fff', 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(10, 10); ctx.moveTo(10, -4); ctx.lineTo(-4, 10); ctx.stroke(); }
      }
      ctx.restore();
    }
    ctx.restore();
  };
  function label(ctx, text, x, y, color) {
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 13px "Hanken Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 0.5);
  }
})();
