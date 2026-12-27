'use strict';

// Crochetage. Le joueur oriente son crochet et force la serrure ; le serveur dit jusqu'où elle tourne.
// Cet appareil ne connaît jamais le bon angle.
(() => {
  const { el, button, selectField, dialog, ask, emit, run } = window.VttUI;
  const LEVELS = [['easy', tr('Très facile')], ['simple', tr('Facile')], ['medium', tr('Moyenne')], ['hard', tr('Difficile')], ['master', tr('Maître')]];
  const WAITS = { turn: tr('Vos trois crochets sont cassés. Réessayez à votre prochain tour.'), gm: tr('Vos trois crochets sont cassés. Demandez au MJ de vous en redonner.') };
  const buzz = pattern => { if (window.motionAllowed()) navigator.vibrate?.(pattern); };
  let game = null; // serrure en cours

  // --- Dessin --------------------------------------------------------------------------------
  const INK = '#14242e', PLATE = '#1f5f8b', PALE = '#dce9ef', PAPER = '#ffffff', BLOOD = '#b3261e';
  function paint(canvas, view) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const ctx = canvas.getContext('2d'), unit = Math.min(w / 340, h / 300);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = PLATE;
    ctx.fillRect(0, 0, w, h);
    // Papier millimétré du plan, puis la serrure vue de face.
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = w / 2 % 20; x < w; x += 20) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 10; y < h; y += 20) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    ctx.translate(w / 2, h * 0.6);
    ctx.scale(unit, unit);
    ctx.lineJoin = ctx.lineCap = 'round';
    const line = (color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
    // Écusson en forme de bouclier, avec ses clous.
    ctx.beginPath();
    ctx.moveTo(-92, -88); ctx.quadraticCurveTo(0, -112, 92, -88); ctx.lineTo(88, 32); ctx.quadraticCurveTo(70, 92, 0, 112); ctx.quadraticCurveTo(-70, 92, -88, 32); ctx.closePath();
    ctx.fillStyle = PALE; ctx.fill(); line(INK, 5);
    for (const [x, y] of [[-74, -72], [74, -72], [-66, 44], [66, 44]]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); line(INK, 3); }
    // Graduations : un repère pour revenir à un angle déjà essayé.
    ctx.beginPath();
    for (let a = -90; a <= 90; a += 15) { const r = a * Math.PI / 180, long = a % 45 ? 5 : 10; ctx.moveTo(Math.sin(r) * 68, -Math.cos(r) * 68); ctx.lineTo(Math.sin(r) * (68 + long), -Math.cos(r) * (68 + long)); }
    line(INK, 2);
    const shiver = view.shiver ? (Math.random() - 0.5) * view.shiver : 0;
    ctx.beginPath(); ctx.arc(0, 0, 58, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); line(INK, 5);
    // Barillet et clé de tension, qui tournent ensemble.
    ctx.save();
    ctx.rotate(view.turned * Math.PI / 2 + shiver * 0.02);
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, 7); ctx.fillStyle = PALE; ctx.fill(); line(INK, 3);
    ctx.beginPath();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44); ctx.lineTo(Math.cos(a) * 50, Math.sin(a) * 50); }
    line(INK, 3);
    ctx.beginPath(); ctx.arc(0, -7, 11, 0.6 * Math.PI, 2.4 * Math.PI); ctx.lineTo(9, 28); ctx.lineTo(-9, 28); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(0, 40); ctx.lineTo(74, 66); line(INK, 12); line(PAPER, 6);
    ctx.restore();
    // Crochet : il rougit en s'usant, et ploie sous l'effort.
    if (view.pick > 0) {
      ctx.save();
      ctx.globalAlpha = view.pick;
      ctx.translate(shiver * 0.7, (1 - view.pick) * -40);
      ctx.rotate(view.angle * Math.PI / 180);
      const bend = view.strained * 10;
      const wire = () => { ctx.beginPath(); ctx.moveTo(-5, 6); ctx.lineTo(0, 0); ctx.quadraticCurveTo(bend, -46, 0, -92); };
      wire(); line(INK, 9); wire(); line(view.wear > 0.66 ? '#ff8a7d' : PAPER, 4);
      ctx.beginPath(); ctx.roundRect(-9, -138, 18, 50, 5); ctx.fillStyle = view.wear > 0.33 ? BLOOD : INK; ctx.fill(); line(INK, 3);
      ctx.beginPath(); ctx.moveTo(-5, -124); ctx.lineTo(5, -124); ctx.moveTo(-5, -114); ctx.lineTo(5, -114); line(PAPER, 2);
      ctx.restore();
    }
    // Crochet cassé : les deux morceaux tombent.
    if (view.broken < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - view.broken;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(view.angle * Math.PI / 180);
        ctx.translate(side * view.broken * 46, -46 - side * 20 + view.broken * view.broken * 120);
        ctx.rotate(side * view.broken * 2);
        ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(side * 4, 20); line(INK, 9); line(PAPER, 4);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // --- Serrure à l'écran --------------------------------------------------------------------------
  /** Ouvre la serrure d'une porte ou d'un objet : { doorId } ou { propId }. */
  window.pickLock = async target => {
    if (game || CURRENT_ROLE !== 'player') return;
    let start;
    try { start = await ask('lock:begin', { target }); } catch (error) { return notify(error.message); }
    if (game) return;
    const d = dialog(start.name), canvas = el('canvas', null, 'lock-view'), state = game = { target, ...start, angle: 0, held: false, turning: null, turned: 0, brokenAt: 0, over: false };
    canvas.setAttribute('aria-hidden', 'true');
    const facts = el('p', null, 'lock-facts'), left = el('strong'), wearBox = el('div', null, 'gauge'), wearBar = el('div'), wearLabel = el('span', tr('Usure du crochet'));
    wearBox.setAttribute('role', 'progressbar');
    wearBox.setAttribute('aria-label', tr('Usure du crochet'));
    wearBox.setAttribute('aria-valuemin', 0);
    wearBox.setAttribute('aria-valuemax', 100);
    wearBox.append(wearBar);
    facts.append(el('span', tr`Difficulté : ${start.level}`), left);
    const orient = el('label', null, 'field'), slider = el('input'), hold = button(tr('Maintenir pour tourner'), () => {}), dice = button(tr('Lancer les dés à la place'), () => {}), again = button(tr('Réessayer'), () => {});
    Object.assign(slider, { type: 'range', min: -start.range, max: start.range, step: 0.5, value: 0 });
    orient.append(el('span', tr('Orientation du crochet'), 'label'), slider);
    hold.classList.add('btn-primary', 'lock-hold');
    again.classList.add('hidden');
    const wear = el('div', null, 'lock-wear'), actions = el('div', null, 'actions');
    wear.append(wearLabel, wearBox);
    actions.append(dice, again);
    const help = el('p', matchMedia('(pointer: coarse)').matches ? tr('Glissez le doigt sur la serrure pour orienter le crochet, puis maintenez le bouton. Plus elle tourne, plus l’angle est bon. Relâchez quand elle tremble.')
      : tr('Bougez la souris pour orienter le crochet, maintenez le clic pour tourner. Au clavier : flèches, puis Espace maintenu. Plus la serrure tourne, plus l’angle est bon. Relâchez quand elle tremble.'), 'hint');
    d.body.append(canvas, facts, wear, orient, hold, help, actions);
    const say = text => { d.status.textContent = text; };

    let loop = 0, before = 0, lastCreak = 0, wearShown = start.wear;
    /** Usure en ce instant : celle du serveur, plus ce que l'effort en cours ajoute. */
    const wearNow = now => { const { turning } = state; return !turning || turning.limit >= 1 ? state.wear : Math.min(1, state.wear + Math.max(0, now - turning.at - state.turnMs * turning.limit) / state.strain); };
    const strained = now => Boolean(state.turning && state.turning.limit < 1 && now - state.turning.at >= state.turnMs * state.turning.limit);
    function frame(now) {
      loop = 0;
      if (!d.box.isConnected) return;
      const seconds = Math.min(60, Math.max(0, now - before)) / 1000, { turning } = state, moving = window.motionAllowed();
      before = now;
      const goal = state.opened ? 1 : turning ? Math.min(turning.limit, Math.max(0, now - turning.at) / state.turnMs) : 0;
      // La serrure suit la main en tournant, et revient d'un coup de ressort.
      state.turned = goal >= state.turned || !moving ? goal : Math.max(goal, state.turned - seconds * 5);
      const effort = strained(now), used = wearNow(now);
      if (effort && now - lastCreak > 130) { lastCreak = now; window.soundLock('creak', used); buzz(Math.round(12 + used * 40)); }
      const since = (now - state.brokenAt) / 650;
      wearShown = used;
      wearBar.style.width = `${Math.round(used * 100)}%`;
      wearBox.setAttribute('aria-valuenow', Math.round(used * 100));
      paint(canvas, { angle: state.angle, turned: state.turned, wear: used, strained: effort ? 0.4 + used * 0.6 : 0, shiver: effort && moving ? 1.5 + used * 7 : 0,
        broken: state.brokenAt && moving ? Math.min(1, Math.max(0, since)) : 1, pick: state.over && !state.opened ? 0 : state.brokenAt && moving ? Math.min(1, Math.max(0, since - 0.6) * 2.5) : 1 });
      if (turning || state.turned !== goal || (state.brokenAt && since < 1.1)) wake();
    }
    const wake = () => { if (!loop) loop = requestAnimationFrame(frame); };
    const sync = () => {
      left.textContent = `${state.left} ${state.left > 1 ? tr('essais') : tr('essai')}`;
      const busy = state.over || state.rolling;
      slider.disabled = hold.disabled = dice.disabled = busy;
      again.classList.toggle('hidden', !state.over || Boolean(state.opened));
      hold.classList.toggle('is-held', state.held);
      wake();
    };
    const usable = () => !state.over && !state.rolling;
    let lastTick = 0;
    function orientTo(angle) {
      if (!usable() || state.held) return;
      const next = Math.round(Math.max(-state.range, Math.min(state.range, angle)) * 2) / 2;
      if (next === state.angle) return;
      state.angle = next;
      slider.value = next;
      slider.setAttribute('aria-valuetext', tr`${Math.abs(next)} degrés ${next < 0 ? tr('à gauche') : next > 0 ? tr('à droite') : ''}`);
      if (Math.abs(next - lastTick) >= 6) { lastTick = next; window.soundLock('tick'); }
      wake();
    }
    let press = 0;
    async function turn() {
      if (!usable() || state.held) return;
      state.held = true;
      const mine = ++press;
      sync();
      try {
        const { limit, wear: used } = await ask('lock:turn', { angle: state.angle });
        if (mine !== press || !state.held) return;
        Object.assign(state, { wear: used, turning: { at: performance.now(), limit } });
        window.soundLock('turn');
        // Dit à voix haute ce que l'œil lit sur la serrure.
        setTimeout(() => { if (mine === press && state.turning) say(limit >= 1 ? tr('La serrure tourne.') : limit <= 0 ? tr('La serrure ne bouge pas : l’angle est loin.') : limit < 0.4 ? tr('La serrure bouge un peu.') : limit < 0.8 ? tr('La serrure tourne à moitié : vous approchez.') : tr('La serrure tourne presque : tout près.')); }, state.turnMs * limit);
        wake();
      } catch (error) { if (mine === press) { state.held = false; say(error.message); sync(); } }
    }
    async function letGo() {
      if (!state.held) return;
      state.held = false;
      press++;
      state.wear = wearNow(performance.now());
      state.turning = null;
      sync();
      const mine = press;
      try { const result = await ask('lock:release'); if (mine === press && Number.isFinite(result.wear)) { state.wear = result.wear; wake(); } } catch { /* serrure déjà quittée */ }
    }
    // Bouton : doigt, souris, clavier, et un simple clic pour qui ne peut pas maintenir.
    let handled = 0;
    hold.addEventListener('pointerdown', event => { if (event.button) return; handled = event.timeStamp; hold.setPointerCapture(event.pointerId); turn(); });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(event, letGo);
    hold.addEventListener('contextmenu', event => event.preventDefault());
    hold.addEventListener('click', event => {
      if (event.detail || event.timeStamp - handled < 1000) return;
      turn();
      setTimeout(letGo, state.turnMs + 500);
    });
    const typed = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2 };
    hold.addEventListener('keydown', event => {
      if (event.code === 'Space' || event.key === 'Enter') { event.preventDefault(); handled = event.timeStamp; if (!event.repeat) turn(); }
      else if (typed[event.key]) { event.preventDefault(); orientTo(state.angle + typed[event.key] * (event.shiftKey ? 0.25 : 1)); }
    });
    hold.addEventListener('keyup', event => { if (event.code === 'Space' || event.key === 'Enter') { event.preventDefault(); handled = event.timeStamp; letGo(); } });
    slider.addEventListener('input', () => { if (state.held) { slider.value = state.angle; return; } orientTo(Number(slider.value)); });
    // Serrure : la souris oriente en la survolant, et tourne au clic ; le doigt oriente en glissant.
    const aimAt = event => { const box = canvas.getBoundingClientRect(), x = event.clientX - box.left - box.width / 2, y = box.top + box.height * 0.6 - event.clientY; if (Math.hypot(x, y) > 12) orientTo(Math.atan2(x, y) * 180 / Math.PI); };
    canvas.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) aimAt(event); });
    canvas.addEventListener('pointerdown', event => {
      if (event.button) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      aimAt(event);
      if (event.pointerType === 'mouse') turn();
    });
    for (const event of ['pointerup', 'pointercancel']) canvas.addEventListener(event, item => { if (item.pointerType === 'mouse') letGo(); });

    dice.addEventListener('click', async () => {
      if (!usable()) return;
      await letGo();
      state.rolling = true;
      sync();
      say('');
      try {
        const cast = await window.prepareThrow('1d20');
        if (!cast) return;
        const result = await ask('lock:roll', { cast });
        await new Promise(resolve => window.afterDice(resolve));
        const text = `${result.total} (${result.formula})`;
        if (result.opened) opened(tr`${text} : la serrure cède.`);
        else broken(result, tr`${text} : le crochet casse.`);
      } catch (error) { say(error.message); }
      finally { window.throwDone(); state.rolling = false; sync(); }
    });
    again.addEventListener('click', run(d.status, async () => {
      Object.assign(state, await ask('lock:begin', { target }), { over: false, turned: 0, brokenAt: 0 });
      say(tr('Vous avez de nouveaux crochets.'));
      sync();
      hold.focus();
    }));

    function stop() { state.held = false; press++; state.turning = null; }
    function opened(text = tr('La serrure cède.')) {
      stop();
      Object.assign(state, { opened: true, over: true });
      window.soundLock('open');
      buzz([30, 40, 60]);
      say(text);
      sync();
      setTimeout(() => {
        d.box.close();
        // Le contenu d'un coffre se montre aussitôt, si le MJ l'a voulu.
        const prop = target.propId && (tacticalMapState.props || []).find(item => item.id === target.propId);
        if (prop?.isDocRevealed && prop.revealedDoc) openPropDetailModal(prop);
      }, 1100);
    }
    function broken({ left: remaining, wait }, text = tr('Le crochet casse.')) {
      stop();
      Object.assign(state, { left: remaining, wear: 0, turned: 0, brokenAt: performance.now(), over: remaining <= 0 });
      window.soundLock('snap');
      buzz([70, 40, 140]);
      say(remaining ? tr`${text} Il vous en reste ${remaining}.` : `${text} ${WAITS[wait] || WAITS.gm}`);
      sync();
      if (!remaining) again.focus();
    }
    Object.assign(state, { onOpened: opened, onBroken: broken, onStopped({ error }) { stop(); say(error); sync(); } });
    d.box.addEventListener('close', () => { stop(); game = null; cancelAnimationFrame(loop); if (CURRENT_ROOM && socket.connected) socket.emit('lock:leave', {}); });
    new ResizeObserver(wake).observe(canvas);
    sync();
    hold.focus();
  };
  socket.on('lock:opened', () => game?.onOpened());
  socket.on('lock:broken', data => game?.onBroken(data));
  socket.on('lock:stopped', data => game?.onStopped(data));
  /** Pour les tests et le diagnostic. */
  window.lockStatus = () => game && { angle: game.angle, turned: game.turned, limit: game.turning?.limit ?? null, wear: game.wear, left: game.left, over: game.over };

  // --- Côté MJ -----------------------------------------------------------------------------------------
  const levelField = () => selectField(tr('Crochetage'), [['', tr('Impossible, il faut la clé')], ...LEVELS]);
  /** Essais en cours sur une serrure, et de quoi les rendre. */
  function triesOf(target, status) {
    const node = el('div', null, 'lock-tries'), text = el('p', null, 'hint'), give = button(tr('Redonner les essais'), run(status, async () => { await emit('lock:restore', { target }); await refresh(); status.textContent = tr('Trois essais redonnés.'); }));
    async function refresh() {
      const { heroes, locked } = await emit('lock:status', { target });
      const spent = heroes.filter(hero => hero.left < 3);
      node.classList.toggle('hidden', !locked);
      text.textContent = spent.length ? spent.map(hero => tr`${hero.name} : ${hero.left} ${hero.left > 1 ? tr('essais') : tr('essai')}`).join(', ') : tr('Personne n’a entamé ses trois essais.');
      give.disabled = !spent.length;
    }
    node.append(text, give);
    return { node, refresh };
  }
  /** Réglages d'une porte, au clic droit ou à l'appui long. */
  window.openDoorEditor = door => {
    const d = dialog(tr('Porte')), target = { doorId: door.id }, find = () => (tacticalMapState.walls || []).find(wall => wall.id === door.id);
    const state = el('p'), swing = button('', run(d.status, () => change('map:toggle_door', { doorId: door.id }))), lock = button('', run(d.status, () => change('lock:set', { target, locked: !find().isLocked })));
    const level = levelField(), tries = triesOf(target, d.status), actions = el('div', null, 'actions');
    level.control.value = door.lockLevel || '';
    level.control.addEventListener('change', run(d.status, () => change('lock:set', { target, level: level.control.value || null })));
    async function change(event, data) {
      await emit(event, data);
      // L'état de la table arrive juste après la réponse.
      await new Promise(resolve => setTimeout(resolve, 60));
      sync();
    }
    function sync() {
      const now = find();
      if (!now) return d.box.close();
      state.textContent = now.isOpen ? tr('Ouverte.') : now.isLocked ? tr('Fermée et verrouillée.') : tr('Fermée.');
      swing.textContent = now.isOpen ? tr('Fermer') : tr('Ouvrir');
      lock.textContent = now.isLocked ? tr('Déverrouiller') : tr('Verrouiller');
      level.control.value = now.lockLevel || '';
      tries.refresh().catch(error => { d.status.textContent = error.message; });
    }
    const remove = button(tr('Retirer la porte'), run(d.status, async () => { if (confirm(tr('Retirer cette porte ?'))) { await emit('map:remove_wall', { wallId: door.id }); d.box.close(); } }));
    remove.classList.add('btn-danger');
    actions.append(swing, lock);
    d.body.append(state, actions, level.wrapper, el('p', tr('Un joueur proche d’une porte verrouillée la crochète en cliquant dessus. Trois essais, puis il attend son tour suivant, ou que vous les lui redonniez.'), 'hint'), tries.node, remove);
    window.addEventListener('locks', sync);
    d.box.addEventListener('close', () => window.removeEventListener('locks', sync));
    sync();
  };

  // --- Objets ---------------------------------------------------------------------------------------------
  const detail = el('div', null, 'lock-detail hidden');
  document.getElementById('prop-detail-doc-box').before(detail);
  window.showPropLock = prop => {
    detail.replaceChildren();
    const gm = CURRENT_ROLE === 'mj', show = gm ? Boolean(prop.lock) : Boolean(prop.canPick);
    detail.classList.toggle('hidden', !show);
    if (!show) return;
    if (!gm) { detail.append(button(tr('Crocheter la serrure'), () => { document.getElementById('modal-prop-detail').classList.add('hidden'); window.pickLock({ propId: prop.id }); })); return; }
    const status = el('p', null, 'hint'), tries = triesOf({ propId: prop.id }, status);
    detail.append(el('p', tr`Serrure : ${LEVELS.find(([id]) => id === prop.lock.level)[1].toLowerCase()}, ${prop.lock.locked ? tr('verrouillée') : tr('ouverte')}.`), tries.node, status);
    tries.refresh().catch(error => { status.textContent = error.message; });
  };
  const level = document.getElementById('prop-edit-lock'), locked = document.getElementById('prop-edit-locked'), reveal = document.getElementById('prop-edit-lock-reveal'), extra = document.getElementById('prop-edit-lock-options');
  level.append(...[['', tr('Aucune')], ...LEVELS].map(([value, text]) => { const option = el('option', text); option.value = value; return option; }));
  const syncProp = () => extra.classList.toggle('hidden', !level.value);
  level.addEventListener('change', () => { if (level.value) locked.checked = true; syncProp(); });
  window.fillPropLock = prop => { level.value = prop?.lock?.level || ''; locked.checked = prop?.lock ? prop.lock.locked : true; reveal.checked = prop?.lock ? prop.lock.reveal : true; syncProp(); };
  window.readPropLock = () => (level.value ? { level: level.value, locked: locked.checked, reveal: reveal.checked } : null);
})();
