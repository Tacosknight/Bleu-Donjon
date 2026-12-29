'use strict';

// Sorts d'une fiche : on les compose, on vise, toute la table les voit. Posé sur la carte, un sort peut agir : le serveur s'en charge.
(() => {
  const { el, button, field, selectField, dialog, ask, run } = window.VttUI;
  const FORM_ICONS = { circle: 'circle', projectile: 'dart', ray: 'beam', cone: 'cone', wall: 'wall', aura: 'sphere', self: 'person', teleport: 'portal', volley: 'volley', dome: 'shield', sky: 'sun', weapon: 'swords', square: 'rect', guardians: 'ghost', chain: 'chain', rain: 'rain', vortex: 'vortex', crescent: 'crescent', tether: 'tether', cloud: 'cloud' };
  // `target.local` : sorts gardés par cette page (bac à sable), sans table ni serveur : { spells(), save(sort), remove(id), cast(sort) }.
  const keepSpell = (target, spell) => (target.local ? target.local.save(spell) : ask('spell:save', { target, spell }));
  const actorOf = target => (target.local ? { spells: target.local.spells() } : target.npcId ? window.sheetState().npcs.find(npc => npc.id === target.npcId) : charactersCache.get(Number(target.slot))) || null;
  const ratioOf = () => Math.min(window.devicePixelRatio || 1, 2);

  // --- Sorts lancés, au-dessus de la carte -------------------------------------------------------
  const canvas = el('canvas', null, 'spells');
  canvas.setAttribute('aria-hidden', 'true');
  document.querySelector('.weather').after(canvas);
  /** Nom du sort sous le lanceur, le temps de le lire. */
  function caption(ctx, effect, seconds) {
    if (!effect.name || !effect.from || seconds > 2.4) return;
    const scale = 1 / mapCamera.zoom;
    ctx.save();
    ctx.globalAlpha = window.motionAllowed() ? Math.min(1, seconds * 6, (2.4 - seconds) * 3) : 1;
    ctx.translate(effect.from.x, effect.from.y - 36);
    ctx.scale(scale, scale);
    ctx.font = MAP_THEME.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(effect.name).width + 20;
    ctx.fillStyle = MAP_THEME.ink;
    ctx.fillRect(-width / 2, -26, width, 26);
    ctx.fillStyle = MAP_THEME.line;
    ctx.fillText(effect.name, 0, -12);
    ctx.restore();
  }
  const scene = window.SpellFx.stage(canvas, () => { const { x, y } = GameFeel.shakeOffset(performance.now()); return { x: mapCamera.x + x, y: mapCamera.y + y, zoom: mapCamera.zoom }; }, {
    over: caption,
    follow: ({ tokenId }) => { const token = (tacticalMapState.tokens || []).find(item => item.id === tokenId && isTokenVisibleToCurrentClient(item)); return token && (window.tokenPlace(tokenId) || token); },
    alert: (...all) => window.monsterFx?.alert(...all),
    // Explosion ou rupture en vue : la carte tremble, si cet appareil l'a demandé.
    onStrong: ({ at }) => { const px = at.x * mapCamera.zoom + mapCamera.x, py = at.y * mapCamera.zoom + mapCamera.y; if (px > 0 && py > 0 && px < canvas.clientWidth && py < canvas.clientHeight) { GameFeel.shake(performance.now()); requestMapRender(); } }
  });
  window.showBlow = blow => scene.strike(blow);
  window.showAct = act => scene.act(act);
  window.markCharges = ids => scene.mark(ids);
  window.spellReached = (x, y) => scene.reached(x, y);
  const drawn = window.onMapDrawn;
  window.onMapDrawn = () => { drawn(); scene.redraw(); };
  window.spellStatus = () => ({ ...scene.status(), aim: aim && { ...aim.to } });
  let place = null;
  /** Changer de scène ou de campagne efface les sorts en cours. */
  window.followSpells = () => {
    const now = `${CURRENT_ROOM}|${tacticalMapState.activeSceneId}`;
    if (place !== null && place !== now) { scene.clear(); if (aim) { if (aim.move) notify(tr('Déplacement annulé : la scène a changé.')); setMapTool('select'); } }
    place = now;
    syncPlaced();
    if (aim?.move) {
      const spell = placedSpells().find(item => item.id === aim.spell.id);
      if (spell && CURRENT_ROLE === 'mj') aim.spell = spell;
      else if (!aim.sending) { setMapTool('select'); notify(tr('Déplacement annulé : le sort n’est plus sur la carte.')); }
    } else if (aim && (!spellOf(aim.target, aim.spell.id) || !casterOf(aim))) { setMapTool('select'); notify(tr('Le lancer est annulé : le sort ou le pion n’est plus là.')); }
    requestAim();
  };
  const range = (label, [min, max], value, unit, change) => {
    const view = field(label, 'range'), shown = el('span', unit(value));
    Object.assign(view.control, { min, max, step: 1, value, className: '' });
    view.control.setAttribute('aria-valuetext', unit(value));
    view.wrapper.firstChild.append(shown);
    shown.setAttribute('aria-hidden', 'true');
    const show = next => { shown.textContent = unit(next); view.control.setAttribute('aria-valuetext', unit(next)); };
    view.control.addEventListener('input', () => { const next = Number(view.control.value); show(next); change(next); });
    return { wrapper: view.wrapper, set(next) { view.control.value = next; show(next); } };
  };

  // --- Sorts posés pour plusieurs manches ----------------------------------------------------------
  const placeOf = spell => (SpellParts.needsAim(spell.form) ? spell : (tacticalMapState.tokens || []).find(token => token.id === spell.tokenId && isTokenVisibleToCurrentClient(token)));
  const placedSpells = () => tacticalMapState.spells || [];
  const nameOf = spell => spell.name || SpellParts.describe(spell);
  const roundsText = n => tr`${n} manche${n > 1 ? 's' : ''}`;
  /** Ceux que l'on peut retirer : tous pour le MJ, les siens pour un joueur. */
  const mastered = () => placedSpells().filter(spell => CURRENT_ROLE === 'mj' || spell.mine);
  const placedButton = document.getElementById('btn-placed-spells');
  placedButton.addEventListener('click', () => window.openPlacedSpells());
  function syncPlaced() {
    scene.keep(placedSpells().filter(spell => !spell.unseen));
    const count = mastered().length;
    placedButton.classList.toggle('hidden', !count);
    placedButton.textContent = tr`Sorts : ${count}`;
    syncChecks();
    window.dispatchEvent(new Event('placed-spells'));
  }
  // Un lanceur concentré a été blessé : la table lance le dé, puis le MJ ou le lanceur répond ici.
  const checks = el('div', null, 'concentration-bar hidden'), asked = el('p'), more = el('small');
  checks.setAttribute('role', 'group');
  checks.setAttribute('aria-label', tr('Concentration'));
  let check = null, told = ''; // { spell, left } : le jet affiché
  const answer = event => async () => {
    const { spell, left } = check;
    try { await ask(event, { spellId: spell.id, left }); }
    catch (error) { notify(error.message); }
  };
  const keep = button(tr('Maintenir'), answer('spell:hold')), lose = button(tr('Rompre'), answer('spell:end'));
  keep.classList.add('btn-primary');
  checks.append(asked, more, keep, lose);
  document.getElementById('map-canvas-container').append(checks);
  function syncChecks() {
    const waiting = mastered().filter(spell => spell.checks?.length), [spell] = waiting, focused = checks.contains(document.activeElement);
    check = spell ? { spell, left: spell.checks.length } : null;
    checks.classList.toggle('hidden', !spell);
    if (!spell) { told = ''; if (focused) mapCanvas.focus({ preventScroll: true }); return; }
    const tokens = tacticalMapState.tokens || [], caster = tokens.find(token => (spell.by?.slot !== undefined ? token.type === 'player' && token.slot === spell.by.slot : token.id === spell.tokenId)) || charactersCache.get(Number(spell.by?.slot));
    const others = waiting.reduce((sum, { checks: list }) => sum + list.length, 0) - 1, next = `${spell.id} ${check.left}`;
    asked.textContent = tr`${caster?.name || tr('Lanceur')}, ${nameOf(spell)} : jet de concentration, DD ${spell.checks[0]}`;
    more.textContent = others ? tr`Encore ${others} jet${others > 1 ? 's' : ''} ensuite.` : '';
    more.classList.toggle('hidden', !others);
    if (told !== next) { told = next; window.announce(asked.textContent); }
  }
  socket.on('spell:ended', ({ id }) => {
    const spell = placedSpells().find(item => item.id === id);
    scene.finish(id);
    if (!spell) return;
    window.soundSpellEnd(spell);
    window.announce(tr`Le sort se termine : ${nameOf(spell)}.`);
  });
  /** Sort posé sous ce point, que l'on peut retirer. Le plus récent d'abord. */
  window.placedSpellAt = (x, y) => mastered().findLast(spell => {
    const place = placeOf(spell), half = spell.size * Grid.CELL / 2;
    if (!place) return false;
    const dx = x - place.x, dy = y - place.y, along = Math.abs(dx * Math.cos(spell.angle) + dy * Math.sin(spell.angle)), across = Math.abs(dy * Math.cos(spell.angle) - dx * Math.sin(spell.angle));
    if (spell.form === 'wall') return along <= Math.max(18, touchReach) && across <= half;
    return spell.form === 'square' ? along <= half && across <= half : Math.hypot(dx, dy) <= Math.max(half, 35);
  });
  const placedActions = (spell, status, done = () => {}) => {
    const actions = el('div', null, 'actions'), end = button(tr('Retirer'), run(status, async () => { await ask('spell:end', { spellId: spell.id }); done(); }));
    end.setAttribute('aria-label', tr`Retirer ${nameOf(spell)}`);
    if (CURRENT_ROLE === 'mj' && SpellParts.needsAim(spell.form)) {
      const move = button(tr('Déplacer'), () => moveSpell(spell.id));
      move.setAttribute('aria-label', tr`Déplacer ${nameOf(spell)}`);
      actions.append(move);
    }
    actions.append(end);
    if (CURRENT_ROLE === 'mj' && (spell.rounds > 1 || spell.size > 1)) {
      const less = button(tr('Diminuer'), () => window.reduceSpell(spell.id));
      less.setAttribute('aria-label', tr`Diminuer ${nameOf(spell)}`);
      actions.append(less);
    }
    return actions;
  };
  /** Sorts en place que l'on peut retirer. `only` : celui que l'on a touché sur la carte. */
  const SAVE_NAMES = { DEX: tr('Dextérité'), STR: tr('Force'), CON: tr('Constitution'), WIS: tr('Sagesse'), INT: tr('Intelligence'), CHA: tr('Charisme') };
  /** Ce que fait un sort posé, en une ligne. */
  window.spellActs = acts => [
    acts.damage && tr`${acts.damage} de dégâts`, acts.effect && window.StrikeWords.stateName(acts.effect), acts.slow && tr('terrain difficile'),
    acts.save && (acts.dc ? tr`jet de ${SAVE_NAMES[acts.save]}, DD ${acts.dc}` : tr`jet de ${SAVE_NAMES[acts.save]}`), acts.half && tr('moitié si réussi'), acts.foes && tr('adversaires seulement')
  ].filter(Boolean).join(', ');
  window.openPlacedSpells = only => {
    const d = dialog(tr('Sorts sur la carte')), list = el('ul', null, 'spell-list'), hint = el('p', tr('Une manche en moins à chaque fin de manche. La fin du combat les efface tous.'), 'hint');
    d.body.append(list, hint);
    let drawn = null;
    const sync = () => {
      const spells = mastered().filter(spell => !only || spell.id === only), sign = JSON.stringify(spells.map(({ id, rounds, size }) => [id, rounds, size]));
      if (!spells.length) return d.box.close();
      if (sign === drawn) return;
      const focused = list.contains(document.activeElement);
      drawn = sign;
      list.replaceChildren(...spells.map(spell => {
        const item = el('li'), text = el('div');
        text.append(el('strong', nameOf(spell)), el('small', `${SpellParts.describe(spell)}, ${spell.size} ${spell.size > 1 ? tr('cases') : tr('case')}, ${tr`encore ${roundsText(spell.rounds)}`}${spell.concentration ? `, ${tr('concentration')}` : ''}`), ...(spell.acts ? [el('small', window.spellActs(spell.acts))] : []));
        item.append(swatch(spell), text, placedActions(spell, d.status));
        return item;
      }));
      if (focused) list.querySelector('button').focus();
    };
    window.addEventListener('placed-spells', sync);
    d.box.addEventListener('close', () => window.removeEventListener('placed-spells', sync));
    sync();
  };
  /** Le MJ réduit un sort posé. Il ne peut que baisser. */
  window.reduceSpell = id => {
    const spell = placedSpells().find(item => item.id === id);
    if (!spell) return;
    const d = dialog(tr`Diminuer : ${nameOf(spell)}`), next = {}, fields = el('div', null, 'cols spell-reduce');
    if (spell.rounds > 1) fields.append(range(tr('Manches restantes'), [1, spell.rounds], spell.rounds, roundsText, value => { next.rounds = value; }).wrapper);
    if (spell.size > 1) fields.append(range(tr('Taille'), [1, spell.size], spell.size, n => `${n} ${n > 1 ? tr('cases') : tr('case')}`, value => { next.size = value; }).wrapper);
    const save = button(tr('Enregistrer'), run(d.status, async () => { if (Object.keys(next).length) await ask('spell:reduce', { spellId: id, ...next }); d.box.close(); }));
    save.classList.add('btn-primary');
    d.body.append(fields, save);
  };

  socket.on('spell:cast', cast => {
    if (!CURRENT_ROOM) return;
    scene.cast(cast);
    if (cast.sound) window.playSound(cast.sound);
    else window.soundSpell(cast);
    const caster = (tacticalMapState.tokens || []).find(token => token.id === cast.tokenId);
    if (caster) window.nameAttack({ tokenId: caster.id, name: cast.name, by: caster.name, tint: SpellParts.colorsOf(cast)[0], once: true });
    window.announce(caster ? tr`${caster.name} lance ${cast.name || tr('un sort')} : ${SpellParts.describe(cast)}.` : tr`Un sort apparaît : ${SpellParts.describe(cast)}.`);
  });

  // --- Viser ----------------------------------------------------------------------------------------
  // Déplacer un sort posé, c'est le viser de nouveau : { move: true, spell, from (sa place), to, angle, turned }.
  let aim = null; // { target, spell, tokenId, to, dragging, picked } ; `picked` : cibles déjà choisies d'une chaîne
  const spellOf = (target, id) => actorOf(target)?.spells?.find(spell => spell.id === id);
  const tokensOf = target => (tacticalMapState.tokens || []).filter(token => (target.npcId ? token.npcId === target.npcId : token.type === 'player' && token.slot === Number(target.slot)));
  const casterOf = ({ move, target, tokenId }) => { if (move) return null; const tokens = tokensOf(target); return tokens.find(token => token.id === tokenId) || tokens[0]; };
  const bar = el('div', null, 'spell-bar hidden'), title = el('p'), aimed = selectField(tr('Viser'), []), caster = selectField(tr('Lancé par'), []);
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', tr('Viser'));
  const go = button(tr.given('Lancer'), () => send()), stop = button(tr('Annuler'), () => setMapTool('select')), back = button(tr('Retirer la dernière'), () => unpick());
  go.classList.add('btn-primary');
  const degrees = angle => (Math.round(angle * 12 / Math.PI) * 15 + 360) % 360;
  const orient = range(tr('Orientation'), [0, 345], 0, n => `${n}°`, value => { aim.angle = value * Math.PI / 180; aim.turned = true; requestAim(); });
  const slider = orient.wrapper.querySelector('input');
  slider.step = 15;
  bar.append(title, caster.wrapper, aimed.wrapper, orient.wrapper, back, go, stop);
  document.getElementById('map-canvas-container').append(bar);
  const requestAim = () => { if (aim) { syncBar(); requestMapRender(); } };
  const targets = () => (tacticalMapState.tokens || []).filter(isTokenVisibleToCurrentClient);
  const turns = spell => spell.form === 'wall' || spell.form === 'square';
  function syncBar() {
    const { move } = aim, touch = matchMedia('(pointer: coarse)').matches;
    bar.setAttribute('aria-label', move ? tr`Déplacer ${nameOf(aim.spell)}` : tr('Viser'));
    go.textContent = move ? tr('Poser ici') : tr.given('Lancer');
    orient.wrapper.classList.toggle('hidden', !move || !turns(aim.spell));
    const tokens = move ? [] : tokensOf(aim.target), from = casterOf(aim);
    const several = !move && aim.spell.form === 'chain', count = aim.picked.length;
    back.classList.toggle('hidden', !several || !count);
    if (move) {
      const far = Math.hypot(aim.to.x - aim.from.x, aim.to.y - aim.from.y), cells = Math.round(far / Grid.CELL * 10) / 10;
      const help = touch ? tr('Touchez sa nouvelle place, puis validez.') : turns(aim.spell) ? tr('Cliquez sur sa nouvelle place, ou flèches puis Entrée. Q et E le font pivoter.') : tr('Cliquez sur sa nouvelle place, ou flèches puis Entrée.');
      title.textContent = `${formatDistance(far)}, ${cells} ${cells >= 2 ? tr('cases') : tr('case')}. ${help}`;
    } else if (several) title.textContent = `${aim.spell.name}. ${count ? tr`${count} cible${count > 1 ? 's' : ''} sur ${SpellParts.MAX_TARGETS}.` : matchMedia('(pointer: coarse)').matches ? tr('Touchez jusqu’à 4 cibles, puis « Lancer ».') : tr('Cliquez jusqu’à 4 cibles, puis « Lancer ». Au clavier : Espace, puis Entrée.')}`;
    else title.textContent = `${aim.spell.name}. ${matchMedia('(pointer: coarse)').matches ? tr('Touchez la cible ou glissez le doigt.') : tr('Cliquez sur la cible, ou flèches puis Entrée.')}`;
    // Un lanceur ne tient qu'un sort à concentration à la fois.
    const held = !move && aim.spell.concentration && aim.spell.rounds > 0 && from && mastered().find(({ concentration, by, tokenId }) => concentration && (by?.slot !== undefined ? from.type === 'player' && by.slot === from.slot : tokenId === from.id));
    if (held) title.textContent += ` ${tr`Remplace : ${nameOf(held)}.`}`;
    const fill = (control, items, value) => {
      const signature = JSON.stringify(items);
      if (control.dataset.items !== signature) { control.dataset.items = signature; control.replaceChildren(...items.map(([id, text]) => { const option = el('option', text); option.value = id; return option; })); }
      control.value = value;
    };
    fill(caster.control, tokens.map((token, i) => [token.id, tokens.length > 1 ? `${token.name} ${i + 1}` : token.name]), from?.id);
    caster.wrapper.classList.toggle('hidden', tokens.length < 2);
    const at = targets().find(token => token.x === aim.to.x && token.y === aim.to.y);
    fill(aimed.control, [['', tr('Un point de la carte')], ...targets().map(token => [token.id, token.name || tr('Pion')])], at?.id || '');
  }
  aimed.control.addEventListener('change', () => { const token = targets().find(item => item.id === aimed.control.value); if (token) { aim.to = { x: token.x, y: token.y }; keepInView(aim.to); if (aim.spell.form === 'chain') pick(); } requestAim(); });
  caster.control.addEventListener('change', () => { aim.tokenId = caster.control.value; requestAim(); });

  function setAim(x, y) {
    const { w, h } = getMapWorldDimensions(), from = casterOf(aim);
    // Près d'un pion, la visée se pose sur lui.
    const near = targets().filter(token => token.id !== from?.id && Math.hypot(token.x - x, token.y - y) < Math.max(token.size / 2, 26)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    aim.to = near ? { x: near.x, y: near.y } : { x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)) };
    requestAim();
  }
  /** Chaîne : ajoute la visée aux cibles. */
  function pick() {
    const last = aim.picked.at(-1);
    if (last?.x === aim.to.x && last?.y === aim.to.y) return;
    if (aim.picked.length >= SpellParts.MAX_TARGETS) return notify(tr('Une chaîne touche quatre cibles au plus.'));
    aim.picked.push(aim.to);
    window.announce(tr`Cible ${aim.picked.length} choisie.`);
    requestAim();
  }
  function unpick() { aim.picked.pop(); aim.to = aim.picked.at(-1) || aim.to; window.announce(tr('Dernière cible retirée.')); requestAim(); mapCanvas.focus({ preventScroll: true }); }
  /** Déplacer un sort posé : même geste que pour le viser. */
  function moveSpell(id) {
    const spell = placedSpells().find(item => item.id === id);
    if (!spell) return;
    document.querySelectorAll('dialog[open]').forEach(box => box.close());
    switchView('map');
    window.showTable(false);
    setMapTool('select');
    const from = { x: spell.x, y: spell.y };
    aim = { move: true, spell, from, to: from, angle: spell.angle, turned: false, picked: [] };
    orient.set(degrees(spell.angle));
    setMapTool('spell');
    requestAim();
    keepInView(from);
    bar.classList.remove('hidden');
    mapCanvas.focus({ preventScroll: true });
    window.announce(tr`${nameOf(spell)} : choisissez sa nouvelle place.`);
  }
  function turn(steps) {
    const next = (degrees(aim.angle) + steps * 15 + 360) % 360;
    Object.assign(aim, { angle: next * Math.PI / 180, turned: true });
    orient.set(next);
    window.announce(tr`Orientation : ${next}°.`);
    requestAim();
  }
  async function drop() {
    const { spell, from, to, angle, turned } = aim, here = aim;
    here.sending = true;
    try {
      if (turned || to.x !== from.x || to.y !== from.y) await ask('spell:move', { spellId: spell.id, x: to.x, y: to.y, ...(turned && { angle }) });
      window.announce(`${nameOf(spell)}, ${cellOf(to)}.`);
      if (aim === here) setMapTool('select');
    } catch (error) { notify(error.message); here.sending = false; }
  }
  /** Pose `target` en position de viser ce sort ; sans cible à choisir, il part aussitôt. */
  window.castSpell = (target, spell) => {
    if (target.local) return target.local.cast(spell);
    const tokens = tokensOf(target), chosen = tokens.find(token => token.id === chosenTokenId) || tokens[0];
    if (!chosen) return notify(tr`${actorOf(target)?.name || tr('Ce personnage')} n’a pas de pion sur cette scène.`);
    if (!campaignSettings.spells && CURRENT_ROLE !== 'mj') return notify(tr('Le MJ a coupé les effets de sorts.'));
    document.querySelectorAll('dialog[open]').forEach(box => box.close());
    switchView('map');
    window.showTable(false);
    if (!SpellParts.needsAim(spell.form)) { aim = { target, spell, tokenId: chosen.id, to: chosen, picked: [] }; keepInView(chosen); send(); return; }
    setMapTool('select');
    aim = { target, spell, tokenId: chosen.id, to: null, picked: [] };
    const { w } = getMapWorldDimensions(), step = Math.max(3, Math.ceil(spell.size / 2) + 1) * Grid.CELL;
    setAim(chosen.x + (chosen.x + step < w ? step : -step), chosen.y);
    setMapTool('spell');
    keepInView(aim.to);
    bar.classList.remove('hidden');
    mapCanvas.focus({ preventScroll: true });
    window.announce(tr`${spell.name} : choisissez la cible.`);
  };
  async function send() {
    if (aim.move) return drop();
    const { target, spell, tokenId, picked } = aim, [to, ...more] = picked.length ? picked : [aim.to];
    aim.sending = true;
    try { await ask('spell:cast', { target, spellId: spell.id, tokenId, to: to && { x: to.x, y: to.y }, ...(spell.form === 'chain' && { more: more.map(({ x, y }) => ({ x, y })) }) }); if (mapActiveTool === 'spell') setMapTool('select'); else aim = null; }
    catch (error) { notify(error.message); if (error.response?.pending && mapActiveTool === 'spell') setMapTool('select'); else if (mapActiveTool === 'spell' && aim) aim.sending = false; else aim = null; }
  }
  /** Gestes sur la carte, appelés par map-input.js. */
  window.spellAim = {
    active: () => mapActiveTool === 'spell' && Boolean(aim),
    /** À la souris, un clic lance. Au doigt, il ne fait que viser : le bouton « Lancer » confirme. */
    press(x, y, touch) { if (aim.sending) return; setAim(x, y); if (touch) aim.dragging = true; else if (aim.spell.form === 'chain') pick(); else send(); },
    move(x, y) { if (!aim.sending && (!touchReach || aim.dragging)) setAim(x, y); },
    /** `cancel` : le geste est repris par la carte ou le système, il ne choisit rien. */
    release(cancel) { if (!aim?.dragging) return; aim.dragging = false; if (!cancel && aim.spell.form === 'chain') pick(); },
    step([dx, dy]) {
      const at = Grid.snapToken(aim.to, Grid.CELL);
      setAim(at.x + dx * Grid.CELL, at.y + dy * Grid.CELL);
      keepInView(aim.to);
      const token = targets().find(item => item.x === aim.to.x && item.y === aim.to.y);
      window.announce(token ? tr`Vise ${token.name}.` : tr`Vise ${cellOf(aim.to)}.`);
    },
    toolChanged(tool) { if (tool !== 'spell' && aim) { aim = null; bar.classList.add('hidden'); } }
  };
  window.addEventListener('keydown', event => {
    if (!window.spellAim.active() || isAnyModalOpen() || event.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setMapTool('select'); mapCanvas.focus({ preventScroll: true }); }
    else if (aim.move && turns(aim.spell) && !aim.sending && !event.ctrlKey && !event.metaKey && !event.altKey && ['q', 'e'].includes(event.key.toLowerCase())) { event.preventDefault(); event.stopImmediatePropagation(); turn(event.key.toLowerCase() === 'q' ? -1 : 1); }
    else if (event.key === ' ' && aim.spell.form === 'chain' && document.activeElement === mapCanvas) { event.preventDefault(); event.stopImmediatePropagation(); if (!event.repeat && !aim.sending) pick(); }
    else if (event.key === 'Enter' && !event.repeat && [document.body, mapCanvas].includes(document.activeElement)) { event.preventDefault(); event.stopImmediatePropagation(); if (!aim.sending) send(); }
  }, true);

  /** Aperçu de ce que le sort couvrira. */
  window.drawSpellAim = ctx => {
    if (!window.spellAim.active()) return;
    const from = aim.from || casterOf(aim), { to, spell } = aim;
    if (!from) return;
    const { zoom } = mapCamera, ratio = ratioOf(), [main, core] = SpellParts.colorsOf(spell), reach = spell.size * Grid.CELL / 2, angle = aim.move ? aim.angle : Math.atan2(to.y - from.y, to.x - from.x);
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    const shape = new Path2D();
    if (spell.form === 'cone') { shape.moveTo(from.x, from.y); shape.arc(from.x, from.y, reach * 2, angle - 0.47, angle + 0.47); shape.closePath(); }
    else if (spell.form === 'crescent') { shape.arc(from.x, from.y, reach * 2, angle - 1.3, angle + 1.3); shape.arc(from.x, from.y, reach * 1.45, angle + 1.3, angle - 1.3, true); shape.closePath(); }
    else if (spell.form === 'wall') { const dx = -Math.sin(angle), dy = Math.cos(angle), ax = Math.cos(angle) * 12, ay = Math.sin(angle) * 12; shape.moveTo(to.x - dx * reach - ax, to.y - dy * reach - ay); shape.lineTo(to.x + dx * reach - ax, to.y + dy * reach - ay); shape.lineTo(to.x + dx * reach + ax, to.y + dy * reach + ay); shape.lineTo(to.x - dx * reach + ax, to.y - dy * reach + ay); shape.closePath(); }
    else if (spell.form === 'square') {
      const cos = Math.cos(angle) * reach, sin = Math.sin(angle) * reach;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) shape.lineTo(to.x + a * cos - b * sin, to.y + a * sin + b * cos);
      shape.closePath();
    } else for (const point of [...aim.picked, to]) { shape.moveTo(point.x + Math.max(35, reach), point.y); shape.arc(point.x, point.y, ['circle', 'teleport', 'dome', 'sky', 'rain', 'vortex', 'cloud'].includes(spell.form) ? reach : Math.max(35, reach), 0, Math.PI * 2); }
    ctx.fillStyle = `${main}55`;
    ctx.fill(shape);
    const lines = [shape];
    if (!['cone', 'crescent'].includes(spell.form)) { const path = new Path2D(); path.moveTo(from.x, from.y); for (const point of [...aim.picked, to]) path.lineTo(point.x, point.y); lines.push(path); }
    const cross = new Path2D();
    for (const [x, y] of [[1, 0], [0, 1]]) { cross.moveTo(to.x - x * 14 / zoom, to.y - y * 14 / zoom); cross.lineTo(to.x + x * 14 / zoom, to.y + y * 14 / zoom); }
    lines.push(cross);
    for (const [color, width] of [[MAP_THEME.ink, 5], [core, 2]]) { ctx.strokeStyle = color; ctx.lineWidth = width / zoom; lines.forEach(line => ctx.stroke(line)); }
    ctx.restore();
  };

  // --- Composer ---------------------------------------------------------------------------------------
  let groups = 0;
  /** Choix exclusif, à la souris, au doigt et aux flèches. */
  function picks(legend, choices, families, value, draw, change) {
    const box = el('fieldset', null, 'spell-picks'), name = `spell-${++groups}`, fold = el('details'), title = el('summary'), now = el('span'), names = new Map(choices), inputs = new Map();
    // Sur téléphone, chaque liste se replie : son titre dit le choix en cours.
    fold.open = !matchMedia('(max-width: 700px)').matches;
    title.append(el('span', legend, 'label'), now);
    const select = key => { inputs.get(key).checked = true; now.textContent = names.get(key); };
    const listed = new Set(families.flatMap(([, keys]) => keys)), rows = [[null, [...names.keys()].filter(key => !listed.has(key))], ...families];
    box.append(el('legend', legend, 'sr-only'), fold);
    fold.append(title);
    for (const [family, keys] of rows) {
      const row = el('div', null, 'spell-row');
      if (family) fold.append(el('p', tr.given(family)));
      if (keys.length) fold.append(row);
      for (const key of keys) row.append(option(key));
    }
    select(value);
    function option(key) {
      const text = names.get(key);
      const label = el('label'), input = el('input');
      Object.assign(input, { type: 'radio', name, value: key, checked: key === value });
      input.addEventListener('change', () => { now.textContent = text; change(key); });
      inputs.set(key, input);
      const mark = draw?.(key);
      label.append(input, ...(mark ? [mark] : []), el('span', text));
      return label;
    }
    return { box, select };
  }
  /** « Partir d'un sort connu » : remplit les réglages, que l'on peut ensuite changer. */
  function presetField(choose) {
    const view = selectField(tr('Partir d’un sort connu'), [['', tr('Aucun, je compose')]]);
    for (const [family, spells] of SpellParts.PRESETS) {
      const group = el('optgroup');
      group.label = tr.given(family);
      group.append(...spells.map(preset => { const option = el('option', preset.name); option.value = preset.name; return option; }));
      view.control.append(group);
    }
    view.control.addEventListener('change', () => { const preset = SpellParts.PRESETS.flatMap(([, spells]) => spells).find(item => item.name === view.control.value); if (preset) choose(preset); });
    return view.wrapper;
  }
  /** Scène d'essai : où placer le lanceur et la cible pour que tout se voie. */
  function sample(spell) {
    const radius = spell.size * Grid.CELL / 2, seed = 7, base = { ...spell, name: null, seed };
    const span = { projectile: 340, ray: 340, circle: radius + 90, wall: 190, teleport: radius * 2 + 80, cone: radius * 2, volley: 340, dome: radius + 90, sky: radius + 90, square: radius + 90, weapon: Math.max(170, radius * 1.6), chain: 400, rain: radius + 90, vortex: radius + 90, cloud: radius + 90, crescent: radius * 2, tether: 320 }[spell.form] || 0;
    const reach = ['projectile', 'ray', 'volley', 'weapon', 'chain', 'tether'].includes(spell.form) ? Math.max(35, radius) : spell.form === 'cone' ? 0 : radius;
    const spread = reach * (spell.ending === 'none' ? 1.1 : 1.6) + 20, tall = Math.max({ cone: radius * 1.2, volley: 130, sky: radius + 110, weapon: Math.max(95, radius * 1.75), chain: spread + 45, rain: radius + 90, crescent: radius * 2, tether: 90 }[spell.form] || 0, spread, 70);
    return { cast: { ...base, from: { x: 0, y: 0 }, to: { x: spell.form === 'chain' ? 130 : span, y: spell.form === 'chain' ? -40 : 0 }, ...(spell.form === 'chain' && { more: [{ x: 260, y: 40 }, { x: 400, y: -30 }] }) }, left: -Math.max(70, span ? 0 : spread, spell.form === 'teleport' ? spread : 0), right: span + (spell.form === 'cone' ? 40 : spread), tall };
  }
  window.composeSpell = (target, spell = null) => {
    const d = dialog(spell ? tr('Modifier le sort') : tr('Nouveau sort')), gm = CURRENT_ROLE === 'mj';
    d.box.classList.add('dialog-wide');
    const draft = { ...SpellParts.NEUTRAL, soundId: null, ...spell }, sent = {};
    const preview = el('canvas', null, 'spell-preview');
    preview.setAttribute('role', 'img');
    let shown = sample(draft), again = null;
    const stage = window.SpellFx.stage(preview, () => {
      const zoom = Math.min(preview.clientWidth / (shown.right - shown.left), preview.clientHeight / (2 * shown.tall), 1.6);
      return { zoom, x: preview.clientWidth / 2 - (shown.left + shown.right) / 2 * zoom, y: preview.clientHeight / 2 };
    }, { over(ctx, { from }, seconds) { if (seconds > 0.45) return; ctx.fillStyle = MAP_THEME.line; ctx.beginPath(); ctx.arc(from.x, from.y, 7, 0, 7); ctx.fill(); } });
    const replay = () => {
      clearTimeout(again);
      if (!d.box.isConnected) return;
      shown = sample(draft);
      preview.setAttribute('aria-label', tr`Aperçu : ${SpellParts.describe(draft)}`);
      stage.clear();
      stage.cast(shown.cast);
      again = setTimeout(replay, window.SpellFx.lasts(shown.cast) * 1000 + 500);
    };
    let waiting = null;
    const set = (key, value) => { draft[key] = sent[key] = value; clearTimeout(waiting); waiting = setTimeout(replay, 120); syncColor(); syncForm(); };
    /** Un projectile ou une chaîne ne font que passer : rien à laisser sur la carte. */
    function syncForm() {
      const lasting = SpellParts.LASTING.includes(draft.form);
      rounds.wrapper.classList.toggle('hidden', !lasting);
      focus.wrapper.classList.toggle('hidden', !lasting || !draft.rounds);
      zone.node.classList.toggle('hidden', Boolean(target.local) || !lasting || !draft.rounds);
    }
    const known = spell ? null : presetField(preset => {
      const { name: called, en, concentration = false, acts = null, ...parts } = preset;
      for (const [key, value] of Object.entries(parts)) set(key, value);
      name.control.value = sent.name = called;
      forms.select(draft.form); matters.select(draft.matter); endings.select(draft.ending);
      size.set(draft.size); duration.set(draft.duration); rounds.set(draft.rounds);
      set('concentration', focus.control.checked = concentration);
      if (!target.local) zone.fill(sent.acts = draft.acts = acts);
      d.status.textContent = tr`${called} : tout reste modifiable.`;
    });

    const name = field(tr('Nom du sort'));
    Object.assign(name.control, { maxLength: SpellParts.MAX_NAME, value: draft.name, placeholder: tr('Sort sans nom') });
    name.control.addEventListener('input', () => { sent.name = name.control.value; });
    const forms = picks(tr('Forme'), Object.entries(SpellParts.FORMS), SpellParts.FAMILIES.form, draft.form, key => { const mark = el('span', null, 'spell-icon'); mark.innerHTML = Icons.html(FORM_ICONS[key]); return mark; }, value => set('form', value));
    const matters = picks(tr('Matière'), Object.entries(SpellParts.MATTERS).map(([key, matter]) => [key, key === 'none' ? tr('Aucune') : matter.name]), SpellParts.FAMILIES.matter, draft.matter, key => swatch({ matter: key, color: null }), value => set('matter', value));
    const endings = picks(tr('Effet final'), Object.entries(SpellParts.ENDINGS), SpellParts.FAMILIES.ending, draft.ending, null, value => set('ending', value));
    const color = field(tr('Couleur'), 'color'), natural = button(tr('Celle de la matière'), () => set('color', null));
    color.control.addEventListener('input', () => set('color', color.control.value));
    const colors = el('div', null, 'spell-color');
    colors.append(color.wrapper, natural);
    const syncColor = () => { color.control.value = SpellParts.colorsOf(draft)[0]; natural.disabled = !draft.color; };
    syncColor();
    const size = range(tr('Taille'), SpellParts.SIZE, draft.size, n => `${n} ${n > 1 ? tr('cases') : tr('case')}`, value => set('size', value));
    const duration = range(tr('Durée'), SpellParts.DURATION, draft.duration, n => `${n} s`, value => set('duration', value));
    const rounds = range(tr('Reste sur la carte'), SpellParts.ROUNDS, draft.rounds, n => (n ? roundsText(n) : tr('Non')), value => set('rounds', value));
    const focus = { wrapper: el('label', null, 'check'), control: el('input') };
    Object.assign(focus.control, { type: 'checkbox', checked: draft.concentration === true });
    focus.wrapper.append(focus.control, el('span', tr('Demande de la concentration')));
    focus.control.addEventListener('change', () => set('concentration', focus.control.checked));

    const zone = zoneField(draft.acts, acts => { sent.acts = draft.acts = acts; });
    const image = window.VttUI.imageField(tr('Image au centre du sort (facultatif)')), remove = button(tr('Retirer l’image'), () => { set('imageUrl', null); syncImage(); });
    const syncImage = () => remove.classList.toggle('hidden', !draft.imageUrl);
    syncImage();
    image.control.addEventListener('change', run(d.status, async () => {
      if (!image.control.files[0]) return;
      d.status.textContent = tr('Envoi de l’image');
      set('imageUrl', await window.uploadImage(image.control.files[0], { maxSide: 512 }));
      image.control.value = '';
      d.status.textContent = '';
      syncImage();
    }));
    // Sans table, aucune image ni aucun son à envoyer.
    const extras = target.local ? [] : [image.wrapper, remove];
    if (gm) {
      const sound = selectField(tr('Son'), [['', tr('Son de la matière')], ...window.campaignEffects().map(item => [item.id, item.name])]);
      sound.control.value = draft.soundId || '';
      sound.control.addEventListener('change', () => { draft.soundId = sent.soundId = sound.control.value || null; });
      extras.push(sound.wrapper);
    } else if (draft.hasSound) extras.push(el('p', tr('Le MJ a choisi un son pour ce sort.'), 'hint'));
    const save = button(spell ? tr('Enregistrer') : target.local ? tr('Ajouter à mes sorts') : tr('Ajouter à la fiche'), run(d.status, async () => {
      const wrong = !zone.node.classList.contains('hidden') && zone.check();
      if (wrong) { d.status.textContent = wrong; return; }
      await keepSpell(target, { ...(spell ? { id: spell.id } : draft), ...sent });
      d.box.close();
    }));
    save.classList.add('btn-primary');
    const settings = el('div', null, 'cols');
    settings.append(size.wrapper, duration.wrapper, rounds.wrapper, focus.wrapper);
    syncForm();
    d.body.append(preview, ...(known ? [known] : []), name.wrapper, forms.box, matters.box, endings.box, colors, settings, zone.node, ...extras, el('p', target.local ? tr('Un sort est une image : il ne change ni les points de vie, ni les états, ni les jets.') : tr('Sans effet sur la zone, un sort est une image : il ne change ni les points de vie, ni les états, ni les jets.'), 'hint'), save);
    d.box.addEventListener('close', () => { clearTimeout(again); clearTimeout(waiting); stage.clear(); });
    replay();
  };
  /** « Effet sur la zone » d'un sort qui reste : { node, fill, check }. Replié tant qu'il est vide. */
  function zoneField(acts, change) {
    const { checkbox } = window.VttUI, { stateName } = window.StrikeWords, node = el('details', null, 'spell-zone'), title = el('summary'), body = el('div', null, 'stack');
    const damage = field(tr('Dégâts')), save = selectField(tr('Jet pour s’en sortir'), [['', tr('Aucun : touché à coup sûr')], ...SpellParts.SAVES.map(key => [key, SAVE_NAMES[key]])]), dc = field(tr('Difficulté'), 'number');
    const effect = selectField(tr('État donné'), [['', tr('Aucun')], ...SpellParts.EFFECTS.map(id => [id, stateName(id)])]), who = selectField(tr('Qui est touché'), [['', tr('Tout le monde')], ['foes', tr('Seulement les adversaires')]]);
    const half = checkbox(tr('Jet réussi : moitié des dégâts')), slow = checkbox(tr('Terrain difficile : les héros vont deux fois moins vite'));
    damage.control.placeholder = '5d8';
    damage.control.maxLength = 40;
    Object.assign(dc.control, { min: 1, max: 40, inputMode: 'numeric', placeholder: tr('Celle de la fiche') });
    const pair = (...views) => { const row = el('div', null, 'cols'); row.append(...views.map(({ wrapper }) => wrapper)); return row; }, first = pair(damage, effect), second = pair(save, dc);
    body.append(first, second, half.wrapper, slow.wrapper, who.wrapper, el('p', tr('Il agit quand il apparaît, quand on y entre et quand on y finit son tour, une fois par tour. Le MJ valide les PV.'), 'hint'));
    node.append(title, body);
    const label = () => { const now = SpellParts.readActs(read()); title.textContent = now ? tr`Effet sur la zone : ${window.spellActs(now)}` : tr('Effet sur la zone : aucun'); };
    const read = () => ({
      damage: damage.control.value.trim().toLowerCase().replace(/\s/g, '').replace(/−/g, '-').replace(/^d(?=\d)/, '1d'), save: save.control.value || null, ...(dc.control.value.trim() !== '' && { dc: Number(dc.control.value) }),
      half: half.control.checked, effect: effect.control.value || null, slow: slow.control.checked, foes: who.control.value === 'foes'
    });
    function sync() {
      const hurts = Boolean(damage.control.value.trim());
      second.classList.toggle('hidden', !hurts && !effect.control.value);
      dc.wrapper.classList.toggle('hidden', !save.control.value);
      half.wrapper.classList.toggle('hidden', !hurts || !save.control.value);
      label();
    }
    function fill(next) {
      damage.control.value = next?.damage || '';
      save.control.value = next?.save || '';
      dc.control.value = next?.dc ?? '';
      half.control.checked = next ? Boolean(next.half) : true;
      effect.control.value = next?.effect || '';
      slow.control.checked = Boolean(next?.slow);
      who.control.value = next?.foes ? 'foes' : '';
      node.open = Boolean(next);
      sync();
    }
    body.addEventListener('input', () => { sync(); change(SpellParts.readActs(read())); });
    fill(acts);
    /** Pourquoi ces réglages ne peuvent pas être gardés, ou rien. */
    const check = () => {
      const now = read(), stop = (control, why) => { node.open = true; control.focus(); return why; };
      if (now.damage) { try { OwnAttacks.readDamage(now.damage); } catch (error) { return stop(damage.control, tr.given(error.message)); } }
      if (now.save && 'dc' in now && !(Number.isInteger(now.dc) && now.dc >= 1 && now.dc <= 40)) return stop(dc.control, tr('Difficulté : entre 1 et 40, ou rien pour celle de la fiche.'));
      return '';
    };
    return { node, fill, check };
  }
  function swatch(look) {
    const mark = el('span', null, 'spell-swatch'), [main, core] = SpellParts.colorsOf(look);
    mark.style.background = `radial-gradient(circle, ${core} 25%, ${main} 60%)`;
    return mark;
  }

  // --- Sur la fiche ---------------------------------------------------------------------------------------
  /** Liste des sorts d'une fiche : { node, sync }. */
  window.spellList = (target, status) => {
    const node = el('section', null, 'sheet-section'), list = el('ul', null, 'spell-list'), empty = el('p', tr('Aucun sort. Composez-en un : forme, matière et effet final.'), 'hint');
    const add = button(tr('Nouveau sort'), () => window.composeSpell(target));
    const receive = window.importButton(tr('Importer un sort'), status, async text => {
      const { spell, image } = ShareFiles.readSpell(text);
      const imageUrl = image && !target.local ? await window.uploadImage(window.textToImage(image), { maxSide: 512 }) : null;
      await keepSpell(target, { ...spell, imageUrl });
      status.textContent = tr`Ajout : ${spell.name || tr('Sort sans nom')}.`;
    });
    const foot = el('div', null, 'actions');
    foot.append(add, receive.node);
    node.append(el('h3', tr('Sorts')), empty, list, foot);
    let drawn = null;
    const row = spell => {
      const item = el('li'), text = el('div'), actions = el('div', null, 'actions');
      text.append(el('strong', spell.name), el('small', `${SpellParts.describe(spell)}, ${spell.size} ${spell.size > 1 ? tr('cases') : tr('case')}, ${spell.duration} s${spell.rounds ? `, ${roundsText(spell.rounds)}` : ''}`), ...(spell.acts && !target.local ? [el('small', window.spellActs(spell.acts))] : []));
      const cast = button(tr.given('Lancer'), () => window.castSpell(target, spell));
      cast.setAttribute('aria-label', `${tr.given('Lancer')} ${spell.name}`);
      const link = (label, act) => { const control = el('button', label, 'link'); control.type = 'button'; control.setAttribute('aria-label', `${label} ${spell.name}`); control.addEventListener('click', act); return control; };
      actions.append(cast, link(tr('Modifier'), () => window.composeSpell(target, spellOf(target, spell.id) || spell)), link(tr('Exporter'), run(status, async () => {
        window.saveFile('sort', spell.name, ShareFiles.packSpell(spell, spell.imageUrl && await window.imageToText(spell.imageUrl)));
        status.textContent = spell.soundId || spell.hasSound ? tr('Fichier enregistré, sans le bruitage : il reste dans la campagne.') : tr('Fichier enregistré.');
      })), link(tr('Supprimer'), run(status, async () => {
        if (confirm(tr`Supprimer le sort « ${spell.name} » ?`)) await (target.local ? target.local.remove(spell.id) : ask('spell:delete', { target, spellId: spell.id }));
      })));
      item.append(swatch(spell), text, actions);
      return item;
    };
    const sync = () => {
      const spells = actorOf(target)?.spells || [], signature = JSON.stringify(spells);
      if (signature === drawn) return;
      drawn = signature;
      list.replaceChildren(...spells.map(row));
      empty.classList.toggle('hidden', spells.length > 0);
      add.disabled = receive.control.disabled = spells.length >= SpellParts.MAX_SPELLS;
    };
    sync();
    return { node, sync };
  };
  document.getElementById('btn-my-spells').addEventListener('click', () => {
    const hero = getMyCharacter();
    if (hero?.created) window.openSpells({ slot: hero.slot });
    else notify(tr('Créez d’abord votre héros.'));
  });
  /** Accès direct aux sorts, sans ouvrir la fiche entière. */
  window.openSpells = target => {
    const actor = actorOf(target);
    if (!actor) return;
    const d = dialog(tr`Sorts de ${actor.name}`), view = window.spellList(target, d.status);
    view.node.querySelector('h3').remove();
    d.body.append(view.node);
    if (mastered().length) d.body.append(button(tr('Sorts sur la carte'), () => { d.box.close(); window.openPlacedSpells(); }));
    window.addEventListener('spells', view.sync);
    d.box.addEventListener('close', () => window.removeEventListener('spells', view.sync));
  };
})();
