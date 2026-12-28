'use strict';

// Sorts d'une fiche : on les compose, on vise, toute la table les voit. Un sort ne change jamais la partie.
(() => {
  const { el, button, field, selectField, dialog, ask, run } = window.VttUI;
  const FORM_ICONS = { circle: 'circle', projectile: 'dart', ray: 'beam', cone: 'cone', wall: 'wall', aura: 'sphere', self: 'person', teleport: 'portal' };
  const actorOf = target => (target.npcId ? window.sheetState().npcs.find(npc => npc.id === target.npcId) : charactersCache.get(Number(target.slot))) || null;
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
  const scene = window.SpellFx.stage(canvas, () => mapCamera, { over: caption });
  const drawn = window.onMapDrawn;
  window.onMapDrawn = () => { drawn(); scene.redraw(); };
  window.spellStatus = () => scene.status();
  let place = null;
  /** Changer de scène ou de campagne efface les sorts en cours. */
  window.followSpells = () => {
    const now = `${CURRENT_ROOM}|${tacticalMapState.activeSceneId}`;
    if (place !== null && place !== now) { scene.clear(); if (aim) setMapTool('select'); }
    place = now;
    if (aim && (!spellOf(aim.target, aim.spell.id) || !casterOf(aim))) { setMapTool('select'); notify(tr('Le lancer est annulé : le sort ou le pion n’est plus là.')); }
    requestAim();
  };
  socket.on('spell:cast', cast => {
    if (!CURRENT_ROOM) return;
    scene.cast(cast);
    if (cast.sound) window.playSound(cast.sound);
    else window.soundSpell(cast);
    const caster = (tacticalMapState.tokens || []).find(token => token.id === cast.tokenId);
    window.announce(caster ? tr`${caster.name} lance ${cast.name || tr('un sort')} : ${SpellParts.describe(cast)}.` : tr`Un sort apparaît : ${SpellParts.describe(cast)}.`);
  });

  // --- Viser ----------------------------------------------------------------------------------------
  let aim = null; // { target, spell, tokenId, to, dragging }
  const spellOf = (target, id) => actorOf(target)?.spells?.find(spell => spell.id === id);
  const tokensOf = target => (tacticalMapState.tokens || []).filter(token => (target.npcId ? token.npcId === target.npcId : token.type === 'player' && token.slot === Number(target.slot)));
  const casterOf = ({ target, tokenId }) => { const tokens = tokensOf(target); return tokens.find(token => token.id === tokenId) || tokens[0]; };
  const bar = el('div', null, 'spell-bar hidden'), title = el('p'), aimed = selectField(tr('Viser'), []), caster = selectField(tr('Lancé par'), []);
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', tr('Viser'));
  const go = button(tr('Lancer'), () => send()), stop = button(tr('Annuler'), () => setMapTool('select'));
  go.classList.add('btn-primary');
  bar.append(title, caster.wrapper, aimed.wrapper, go, stop);
  document.getElementById('map-canvas-container').append(bar);
  const requestAim = () => { if (aim) { syncBar(); requestMapRender(); } };
  const targets = () => (tacticalMapState.tokens || []).filter(isTokenVisibleToCurrentClient);
  function syncBar() {
    const tokens = tokensOf(aim.target), from = casterOf(aim);
    title.textContent = `${aim.spell.name}. ${matchMedia('(pointer: coarse)').matches ? tr('Touchez la cible ou glissez le doigt.') : tr('Cliquez sur la cible, ou flèches puis Entrée.')}`;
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
  aimed.control.addEventListener('change', () => { const token = targets().find(item => item.id === aimed.control.value); if (token) { aim.to = { x: token.x, y: token.y }; keepInView(aim.to); } requestAim(); });
  caster.control.addEventListener('change', () => { aim.tokenId = caster.control.value; requestAim(); });

  function setAim(x, y) {
    const { w, h } = getMapWorldDimensions(), from = casterOf(aim);
    // Près d'un pion, la visée se pose sur lui.
    const near = targets().filter(token => token.id !== from?.id && Math.hypot(token.x - x, token.y - y) < Math.max(token.size / 2, 26)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    aim.to = near ? { x: near.x, y: near.y } : { x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)) };
    requestAim();
  }
  /** Pose `target` en position de viser ce sort ; sans cible à choisir, il part aussitôt. */
  window.castSpell = (target, spell) => {
    const tokens = tokensOf(target), chosen = tokens.find(token => token.id === chosenTokenId) || tokens[0];
    if (!chosen) return notify(tr`${actorOf(target)?.name || tr('Ce personnage')} n’a pas de pion sur cette scène.`);
    if (!campaignSettings.spells && CURRENT_ROLE !== 'mj') return notify(tr('Le MJ a coupé les effets de sorts.'));
    document.querySelectorAll('dialog[open]').forEach(box => box.close());
    switchView('map');
    window.showTable(false);
    if (!SpellParts.needsAim(spell.form)) { aim = { target, spell, tokenId: chosen.id, to: chosen }; keepInView(chosen); send(); return; }
    setMapTool('select');
    aim = { target, spell, tokenId: chosen.id, to: null };
    const { w } = getMapWorldDimensions(), step = Math.max(3, Math.ceil(spell.size / 2) + 1) * Grid.CELL;
    setAim(chosen.x + (chosen.x + step < w ? step : -step), chosen.y);
    setMapTool('spell');
    keepInView(aim.to);
    bar.classList.remove('hidden');
    mapCanvas.focus({ preventScroll: true });
    window.announce(tr`${spell.name} : choisissez la cible.`);
  };
  async function send() {
    const { target, spell, tokenId, to } = aim;
    aim.sending = true;
    try { await ask('spell:cast', { target, spellId: spell.id, tokenId, to: to && { x: to.x, y: to.y } }); if (mapActiveTool === 'spell') setMapTool('select'); else aim = null; }
    catch (error) { notify(error.message); if (mapActiveTool === 'spell' && aim) aim.sending = false; else aim = null; }
  }
  /** Gestes sur la carte, appelés par map-input.js. */
  window.spellAim = {
    active: () => mapActiveTool === 'spell' && Boolean(aim),
    /** À la souris, un clic lance. Au doigt, il ne fait que viser : le bouton « Lancer » confirme. */
    press(x, y, touch) { if (aim.sending) return; setAim(x, y); if (touch) aim.dragging = true; else send(); },
    move(x, y) { if (!aim.sending && (!touchReach || aim.dragging)) setAim(x, y); },
    release() { if (aim) aim.dragging = false; },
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
    else if (event.key === 'Enter' && !event.repeat && [document.body, mapCanvas].includes(document.activeElement)) { event.preventDefault(); event.stopImmediatePropagation(); if (!aim.sending) send(); }
  }, true);

  /** Aperçu de ce que le sort couvrira. */
  window.drawSpellAim = ctx => {
    if (!window.spellAim.active()) return;
    const from = casterOf(aim), { to, spell } = aim;
    if (!from) return;
    const { zoom } = mapCamera, ratio = ratioOf(), [main, core] = SpellParts.colorsOf(spell), reach = spell.size * Grid.CELL / 2, angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    const shape = new Path2D();
    if (spell.form === 'cone') { shape.moveTo(from.x, from.y); shape.arc(from.x, from.y, reach * 2, angle - 0.47, angle + 0.47); shape.closePath(); }
    else if (spell.form === 'wall') { const dx = -Math.sin(angle), dy = Math.cos(angle), ax = Math.cos(angle) * 12, ay = Math.sin(angle) * 12; shape.moveTo(to.x - dx * reach - ax, to.y - dy * reach - ay); shape.lineTo(to.x + dx * reach - ax, to.y + dy * reach - ay); shape.lineTo(to.x + dx * reach + ax, to.y + dy * reach + ay); shape.lineTo(to.x - dx * reach + ax, to.y - dy * reach + ay); shape.closePath(); }
    else shape.arc(to.x, to.y, spell.form === 'circle' || spell.form === 'teleport' ? reach : Math.max(35, reach), 0, Math.PI * 2);
    ctx.fillStyle = `${main}55`;
    ctx.fill(shape);
    const lines = [shape];
    if (spell.form !== 'cone') { const path = new Path2D(); path.moveTo(from.x, from.y); path.lineTo(to.x, to.y); lines.push(path); }
    const cross = new Path2D();
    for (const [x, y] of [[1, 0], [0, 1]]) { cross.moveTo(to.x - x * 14 / zoom, to.y - y * 14 / zoom); cross.lineTo(to.x + x * 14 / zoom, to.y + y * 14 / zoom); }
    lines.push(cross);
    for (const [color, width] of [[MAP_THEME.ink, 5], [core, 2]]) { ctx.strokeStyle = color; ctx.lineWidth = width / zoom; lines.forEach(line => ctx.stroke(line)); }
    ctx.restore();
  };

  // --- Composer ---------------------------------------------------------------------------------------
  let groups = 0;
  /** Choix exclusif, à la souris, au doigt et aux flèches. */
  function picks(legend, choices, value, draw, change) {
    const box = el('fieldset', null, 'spell-picks'), name = `spell-${++groups}`, row = el('div');
    box.append(el('legend', legend, 'label'), row);
    for (const [key, text] of choices) {
      const label = el('label'), input = el('input');
      Object.assign(input, { type: 'radio', name, value: key, checked: key === value });
      input.addEventListener('change', () => change(key));
      const mark = draw?.(key);
      label.append(input, ...(mark ? [mark] : []), el('span', text));
      row.append(label);
    }
    return box;
  }
  const range = (label, [min, max], value, unit, change) => {
    const view = field(label, 'range'), shown = el('span', unit(value));
    Object.assign(view.control, { min, max, step: 1, value, className: '' });
    view.control.setAttribute('aria-valuetext', unit(value));
    view.wrapper.firstChild.append(shown);
    shown.setAttribute('aria-hidden', 'true');
    view.control.addEventListener('input', () => { const next = Number(view.control.value); shown.textContent = unit(next); view.control.setAttribute('aria-valuetext', unit(next)); change(next); });
    return view.wrapper;
  };
  /** Scène d'essai : où placer le lanceur et la cible pour que tout se voie. */
  function sample(spell) {
    const radius = spell.size * Grid.CELL / 2, seed = 7, base = { ...spell, name: null, seed };
    const span = { projectile: 340, ray: 340, circle: radius + 90, wall: 190, teleport: radius * 2 + 80, cone: radius * 2 }[spell.form] || 0;
    const reach = ['projectile', 'ray'].includes(spell.form) ? Math.max(35, radius) : spell.form === 'cone' ? 0 : radius;
    const spread = reach * (spell.ending === 'none' ? 1.1 : 1.6) + 20, tall = Math.max(spell.form === 'cone' ? radius * 1.2 : 0, spread, 70);
    return { cast: { ...base, from: { x: 0, y: 0 }, to: { x: span, y: 0 } }, left: -Math.max(70, span ? 0 : spread, spell.form === 'teleport' ? spread : 0), right: span + (spell.form === 'cone' ? 40 : spread), tall };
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
    const set = (key, value) => { draft[key] = sent[key] = value; clearTimeout(waiting); waiting = setTimeout(replay, 120); syncColor(); };

    const name = field(tr('Nom du sort'));
    Object.assign(name.control, { maxLength: SpellParts.MAX_NAME, value: draft.name, placeholder: tr('Sort sans nom') });
    name.control.addEventListener('input', () => { sent.name = name.control.value; });
    const forms = picks(tr('Forme'), Object.entries(SpellParts.FORMS), draft.form, key => { const mark = el('span', null, 'spell-icon'); mark.innerHTML = Icons.html(FORM_ICONS[key]); return mark; }, value => set('form', value));
    const matters = picks(tr('Matière'), Object.entries(SpellParts.MATTERS).map(([key, matter]) => [key, key === 'none' ? tr('Aucune') : matter.name]), draft.matter, key => swatch({ matter: key, color: null }), value => set('matter', value));
    const endings = picks(tr('Effet final'), Object.entries(SpellParts.ENDINGS), draft.ending, null, value => set('ending', value));
    const color = field(tr('Couleur'), 'color'), natural = button(tr('Celle de la matière'), () => set('color', null));
    color.control.addEventListener('input', () => set('color', color.control.value));
    const colors = el('div', null, 'spell-color');
    colors.append(color.wrapper, natural);
    const syncColor = () => { color.control.value = SpellParts.colorsOf(draft)[0]; natural.disabled = !draft.color; };
    syncColor();
    const size = range(tr('Taille'), SpellParts.SIZE, draft.size, n => `${n} ${n > 1 ? tr('cases') : tr('case')}`, value => set('size', value));
    const duration = range(tr('Durée'), SpellParts.DURATION, draft.duration, n => `${n} s`, value => set('duration', value));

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
    const extras = [image.wrapper, remove];
    if (gm) {
      const sound = selectField(tr('Son'), [['', tr('Son de la matière')], ...window.campaignEffects().map(item => [item.id, item.name])]);
      sound.control.value = draft.soundId || '';
      sound.control.addEventListener('change', () => { draft.soundId = sent.soundId = sound.control.value || null; });
      extras.push(sound.wrapper);
    } else if (draft.hasSound) extras.push(el('p', tr('Le MJ a choisi un son pour ce sort.'), 'hint'));
    const save = button(spell ? tr('Enregistrer') : tr('Ajouter à la fiche'), run(d.status, async () => {
      await ask('spell:save', { target, spell: { ...(spell ? { id: spell.id } : draft), ...sent } });
      d.box.close();
    }));
    save.classList.add('btn-primary');
    const settings = el('div', null, 'cols');
    settings.append(size, duration);
    d.body.append(preview, name.wrapper, forms, matters, endings, colors, settings, ...extras, el('p', tr('Un sort est une image : il ne change ni les points de vie, ni les états, ni les jets.'), 'hint'), save);
    d.box.addEventListener('close', () => { clearTimeout(again); clearTimeout(waiting); stage.clear(); });
    replay();
  };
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
      const imageUrl = image && await window.uploadImage(window.textToImage(image), { maxSide: 512 });
      await ask('spell:save', { target, spell: { ...spell, imageUrl } });
      status.textContent = tr`Ajout : ${spell.name || tr('Sort sans nom')}.`;
    });
    const foot = el('div', null, 'actions');
    foot.append(add, receive.node);
    node.append(el('h3', tr('Sorts')), empty, list, foot);
    let drawn = null;
    const row = spell => {
      const item = el('li'), text = el('div'), actions = el('div', null, 'actions');
      text.append(el('strong', spell.name), el('small', `${SpellParts.describe(spell)}, ${spell.size} ${spell.size > 1 ? tr('cases') : tr('case')}, ${spell.duration} s`));
      const cast = button(tr('Lancer'), () => window.castSpell(target, spell));
      cast.setAttribute('aria-label', tr`Lancer ${spell.name}`);
      const link = (label, act) => { const control = el('button', label, 'link'); control.type = 'button'; control.setAttribute('aria-label', `${label} ${spell.name}`); control.addEventListener('click', act); return control; };
      actions.append(cast, link(tr('Modifier'), () => window.composeSpell(target, spellOf(target, spell.id) || spell)), link(tr('Exporter'), run(status, async () => {
        window.saveFile('sort', spell.name, ShareFiles.packSpell(spell, spell.imageUrl && await window.imageToText(spell.imageUrl)));
        status.textContent = spell.soundId || spell.hasSound ? tr('Fichier enregistré, sans le bruitage : il reste dans la campagne.') : tr('Fichier enregistré.');
      })), link(tr('Supprimer'), run(status, async () => {
        if (confirm(tr`Supprimer le sort « ${spell.name} » ?`)) await ask('spell:delete', { target, spellId: spell.id });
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
    window.addEventListener('spells', view.sync);
    d.box.addEventListener('close', () => window.removeEventListener('spells', view.sync));
  };
})();
