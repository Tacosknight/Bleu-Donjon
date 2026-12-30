'use strict';

// Mécanismes de la carte : coffre, levier, trappe, portail. Le joueur les actionne ou le demande ; le MJ les relie.
(() => {
  const { el, button, selectField, dialog, ask, emit, run } = window.VttUI;
  const CELL = Grid.CELL, LEVELS = [['', tr('Aucune')], ['easy', tr('Très facile')], ['simple', tr('Facile')], ['medium', tr('Moyenne')], ['hard', tr('Difficile')], ['master', tr('Maître')]];
  const WHO = [['ask', tr('Un joueur, avec votre accord')], ['free', tr('Un joueur, librement')], ['gm', tr('Vous seul')]];
  const USE = { chest: tr('Ouvrir le coffre'), lever: tr('Actionner'), trapdoor: tr('Descendre par la trappe'), portal: tr('Franchir le portail') };
  const STATES = { chest: [tr('fermé'), tr('ouvert')], lever: [tr('au repos'), tr('actionné')], trapdoor: [tr('fermée'), tr('ouverte')], portal: [tr('éteint'), tr('éveillé')] };
  const MAIN = { lever: 'door', trapdoor: 'teleport', portal: 'teleport' };
  Object.assign(window, { MECHANISM_WHO: WHO, MECHANISM_LOCKS: LEVELS });

  const gm = () => CURRENT_ROLE === 'mj';
  const inScene = { door: action => (tacticalMapState.walls || []).some(wall => wall.id === action.doorId && wall.wallType === 'door') };
  /** Côté MJ : ce mécanisme fait-il quelque chose ? Le serveur en décide de la même façon. */
  const isLinked = ({ device, revealedDoc, lock, loot }) => (device.kind === 'chest' && Boolean(revealedDoc || lock || loot?.coins || loot?.items.length)) || Boolean(device.scene) || device.actions.some(action => (inScene[action.type] || (() => true))(action));
  const labelOf = prop => (prop.device.kind === 'chest' ? tr('à remplir') : tr('à relier'));
  /** État en quelques mots, écrit par le MJ ou tiré du mécanisme. */
  window.mechanismState = prop => {
    const written = tr.given(prop.stateLabel || '');
    if (prop.piece) return [written, window.puzzles.state(prop)].filter(Boolean).join(', ');
    if (!prop.device) return written;
    if (gm() && !isLinked(prop)) return labelOf(prop);
    const locked = gm() ? prop.lock?.locked : prop.canPick;
    return [prop.device.kind === 'chest' && written ? '' : written, locked ? tr('verrouillé') : STATES[prop.device.kind][Number(prop.device.on)]].filter(Boolean).join(', ');
  };
  window.reachOfProp = prop => (prop.interactionRadius || 120) + (prop.look ? Math.max(0, Math.max(prop.look.w, prop.look.h) - 1) * CELL / 2 : 0);
  /** Mécanisme ou pièce d'énigme dont le dessin couvre ce point. */
  window.mechanismAt = (x, y) => (tacticalMapState.props || []).findLast(prop => {
    const [w, h] = prop.piece ? window.puzzles.zone(prop) : [(prop.size || 44) / 2 + 3, (prop.size || 44) / 2 + 3];
    return (prop.device || prop.piece) && Math.abs(x - prop.x) <= w && Math.abs(y - prop.y) <= h;
  }) || null;

  // --- Dessin ------------------------------------------------------------------------------------
  const pictures = new Map();
  function picture({ kind, w, h, turn }) {
    const key = [kind, w, h, turn].join(), odd = turn % 2;
    if (!pictures.has(key)) {
      const [across, down] = odd ? [h, w] : [w, h], image = new Image();
      image.addEventListener('load', requestMapRender);
      image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${across} ${down}" width="${across * 100}" height="${down * 100}"><g fill="none" stroke="${RoomFurniture.INK}" stroke-width=".07" stroke-linecap="round" stroke-linejoin="round">${RoomFurniture.artOf({ kind, x: 0, y: 0, w, h, turn }, undefined, RoomFurniture.KINDS[kind].on ? 'on' : 'art')}</g></svg>`)}`;
      pictures.set(key, image);
    }
    return pictures.get(key);
  }
  window.furniturePicture = picture;
  /** Meuble actionné, par-dessus son dessin au repos, et quatre coins autour de ce qui répond. */
  window.drawMechanism = (ctx, prop, active) => {
    const { look, device, x, y } = prop, [w, h] = RoomFurniture.spanOf(look).map(n => n * CELL);
    if (prop.piece) return window.puzzles.draw(ctx, prop, active);
    if (!device) return;
    if (device.on) { const image = picture(look); if (image.complete && image.naturalWidth) ctx.drawImage(image, x - w / 2, y - h / 2, w, h); }
    const linked = gm() ? isLinked(prop) : device.can || prop.canPick;
    if (linked || gm()) window.drawCorners(ctx, { x, y, w, h, linked, active });
  };
  window.drawCorners = (ctx, { x, y, w, h, linked, active }) => {
    const a = w / 2 + 2, b = h / 2 + 2, arm = Math.min(12, w / 4);
    ctx.setLineDash(linked ? [] : [3, 4]);
    for (const [color, width] of [[MAP_THEME.line, active ? 7 : 5], [MAP_THEME.ink, active ? 4 : 2.2]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + sx * (a - arm), y + sy * b); ctx.lineTo(x + sx * a, y + sy * b); ctx.lineTo(x + sx * a, y + sy * (b - arm)); }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };

  // --- Actionner ------------------------------------------------------------------------------------
  const detail = el('div', null, 'lock-detail hidden');
  document.getElementById('prop-detail-doc-box').before(detail);
  const waiting = new Set(); // coffres que ce joueur a demandé d'ouvrir
  const closeDetail = () => document.getElementById('btn-close-modal-prop-detail').click();
  window.showMechanism = prop => {
    detail.replaceChildren();
    document.querySelector('#prop-detail-doc-box h3').textContent = prop.device?.kind === 'chest' ? tr('Contenu') : tr('Document');
    const { device } = prop, usable = device && (gm() ? isLinked(prop) || device.on : device.can);
    const filled = device?.kind === 'chest' && device.on && prop.loot;
    detail.classList.toggle('hidden', !device || (!usable && !filled && !gm()));
    if (detail.classList.contains('hidden')) return;
    const status = el('p', null, 'form-status');
    status.setAttribute('role', 'status');
    if (filled) detail.append(window.dwellersUI.openedChest(prop, status));
    if (usable) {
      const close = gm() && device.kind === 'chest' && device.on;
      const use = button(close ? tr('Refermer le coffre') : USE[device.kind], run(status, async () => {
        const token = gm() && moverFor(prop);
        try {
          await ask('prop:use', { propId: prop.id, ...(token && { tokenId: token }) });
          if (device.kind !== 'chest') closeDetail();
        } catch (error) {
          if (!error.response?.pending) throw error;
          if (device.kind === 'chest') waiting.add(prop.id);
          closeDetail();
          notify(tr.server(error.message));
        }
      }));
      if (!close) use.classList.add('btn-primary');
      detail.append(use);
      if (device.ask) detail.append(el('p', tr('Le MJ doit accepter.'), 'hint'));
    } else if (gm()) detail.append(el('p', device.kind === 'chest' ? tr('Ce coffre est vide : écrivez son contenu pour que les joueurs puissent l’ouvrir.') : tr('Ce mécanisme n’est relié à rien : pour les joueurs, c’est un décor.')));
    if (gm()) detail.append(button(tr('Régler le mécanisme'), () => { closeDetail(); window.openMechanism(prop); }));
    detail.append(status);
  };
  /** Sans héros à portée, le MJ emmène le pion qu'il a choisi. Sinon le serveur prend le héros le plus proche. */
  const moverFor = prop => {
    const near = (tacticalMapState.tokens || []).some(token => token.type === 'player' && Math.hypot(token.x - prop.x, token.y - prop.y) <= window.reachOfProp(prop));
    return !near && (tacticalMapState.tokens || []).some(token => token.id === chosenTokenId) ? chosenTokenId : null;
  };

  let places = new Map(), sceneId = null;
  /** Suivi à chaque nouvel état : fiche ouverte tenue à jour, et vue qui suit un héros emmené au loin. */
  window.followMechanisms = () => {
    const props = tacticalMapState.props || [], same = sceneId === tacticalMapState.id;
    if (selectedPropForDetail) {
      const now = props.find(prop => prop.id === selectedPropForDetail.id);
      if (!now) closeDetail();
      else if (JSON.stringify(now) !== JSON.stringify(selectedPropForDetail) || window.puzzles.changed(now)) {
        const input = document.getElementById('prop-action-input'), text = input.value, focused = detail.contains(document.activeElement), back = window.puzzles.focus();
        openPropDetailModal(now);
        input.value = text;
        if (back) back();
        else if (focused) (detail.querySelector('button') || document.getElementById('btn-close-modal-prop-detail')).focus();
      }
    }
    for (const id of waiting) {
      const prop = props.find(item => item.id === id);
      if (prop?.device?.on) { waiting.delete(id); if (!isAnyModalOpen()) openPropDetailModal(prop); }
    }
    const mine = CURRENT_ROLE === 'player' ? getMyPlayerTokens() : [], next = new Map(mine.map(token => [token.id, { x: token.x, y: token.y }]));
    const gone = same && mine.find(token => { const before = places.get(token.id); return before && Math.hypot(before.x - token.x, before.y - token.y) > 300; });
    if (gone) {
      const px = gone.x * mapCamera.zoom + mapCamera.x, py = gone.y * mapCamera.zoom + mapCamera.y;
      if (px < 60 || py < 60 || px > mapCanvas.clientWidth - 60 || py > mapCanvas.clientHeight - 60) centerCameraOnToken(gone);
    }
    places = next;
    sceneId = tacticalMapState.id;
  };
  socket.on('request:answered', ({ what, accepted }) => { if (what === 'device' && !accepted) waiting.clear(); });

  // --- Réglages du MJ -------------------------------------------------------------------------------
  const KINDS = [['', tr('Aucun : simple objet')], ['chest', tr('Coffre : montre son contenu')], ['lever', tr('Levier : ouvre ou ferme une porte')], ['trapdoor', tr('Trappe : emmène le héros')], ['portal', tr('Portail : emmène le héros, ou toute la table')]];
  /** `kept` : réglages en cours, quand la fenêtre revient d'un choix sur la carte. */
  window.openMechanism = (prop, kept = null) => {
    if (!gm()) return;
    if (prop.piece) { window.puzzles.edit(prop); return; }
    const { device } = prop;
    const draft = kept || { kind: device?.kind || '', who: device?.who || 'ask', on: Boolean(device?.on), scene: device?.scene || '', main: null, actions: [], text: prop.revealedDoc || '', loot: window.dwellersUI.lootDraft(prop.loot), lock: prop.lock?.level || '' };
    if (!kept) for (const action of structuredClone(device?.actions || [])) { if (!draft.main && action.type === MAIN[device.kind]) draft.main = action; else draft.actions.push(action); }
    const d = dialog(tr`Mécanisme : ${tr.given(prop.name)}`), kind = selectField(tr('Nature'), KINDS), rest = el('div', null, 'stack');
    const leave = async choose => { d.box.close(); await choose(); const now = (tacticalMapState.props || []).find(item => item.id === prop.id); if (now) window.openMechanism(now, draft); };
    kind.control.value = draft.kind;
    kind.control.addEventListener('change', () => { draft.kind = kind.control.value; if (draft.main && draft.main.type !== MAIN[draft.kind]) draft.main = null; draw(); });
    const pick = (text, message, apply) => {
      const line = el('div', null, 'actions'), choose = button(tr('Choisir sur la carte'), () => leave(async () => { const point = await window.pickOnMap(message); if (point) apply(point); }));
      line.append(el('span', text), choose);
      if (draft.main) line.append(button(tr('Délier'), () => { draft.main = null; draw(); }));
      return line;
    };
    const choice = (label, options, key, changed = () => {}) => {
      const view = selectField(label, options);
      view.control.value = draft[key];
      view.control.addEventListener('change', () => { draft[key] = view.control.value; changed(); });
      return view.wrapper;
    };
    let scenes = [];
    function draw() {
      rest.replaceChildren();
      if (!draft.kind) return;
      rest.append(choice(tr('Qui l’actionne'), WHO, 'who'));
      if (draft.kind === 'chest') {
        const label = el('label', null, 'field'), text = el('textarea', null, 'input');
        Object.assign(text, { rows: 4, maxLength: 2000, value: draft.text });
        text.addEventListener('input', () => { draft.text = text.value; });
        label.append(el('span', tr('Texte montré à l’ouverture'), 'label'), text);
        rest.append(window.dwellersUI.goods({ get: () => draft.loot, set: loot => { draft.loot = loot; }, status: d.status }).node, label, choice(tr('Serrure à crocheter'), LEVELS, 'lock'));
      } else if (draft.kind === 'lever') {
        rest.append(pick(draft.main && inScene.door(draft.main) ? tr('Porte choisie.') : tr('Aucune porte choisie.'), tr('Cliquez la porte.'), point => {
          const [door] = (tacticalMapState.walls || []).filter(wall => wall.wallType === 'door').map(wall => ({ wall, far: distToSegment(point.x, point.y, wall.x1, wall.y1, wall.x2, wall.y2) })).sort((a, b) => a.far - b.far);
          if (door?.far <= 60) draft.main = { type: 'door', doorId: door.wall.id, state: draft.main?.state || 'toggle' };
          else notify(tr('Aucune porte à cet endroit.'));
        }));
      } else {
        if (draft.kind === 'portal') rest.append(choice(tr('Où il mène'), [['', tr('Ailleurs sur cette carte')], ...scenes.map(scene => [scene.id, tr`Scène « ${scene.name} », avec toute la table`])], 'scene', draw));
        if (draft.kind === 'trapdoor' || !draft.scene) rest.append(pick(draft.main ? tr('Arrivée choisie.') : tr('Aucune arrivée choisie.'), tr('Cliquez l’arrivée du héros.'), point => {
          const goal = window.mechanismAt(point.x, point.y) || point;
          draft.main = { type: 'teleport', x: Math.max(0, Math.round(goal.x)), y: Math.max(0, Math.round(goal.y)) };
        }));
      }
      const more = el('details'), extra = window.actionList(draft, leave, { types: ['message', 'reveal', 'door'], max: 4 });
      more.open = draft.actions.length > 0;
      more.append(el('summary', tr('Et aussi : message, élément révélé, autre porte')), extra.list, extra.add);
      const state = el('label', null, 'check'), box = el('input');
      Object.assign(box, { type: 'checkbox', checked: draft.on });
      box.addEventListener('change', () => { draft.on = box.checked; });
      state.append(box, el('span', tr('Déjà actionné ou ouvert')));
      rest.append(more, state);
    }
    const save = button(tr('Enregistrer'), run(d.status, async () => {
      const chest = draft.kind === 'chest', travels = draft.kind === 'portal' && draft.scene;
      const next = draft.kind ? { kind: draft.kind, who: draft.who, on: draft.on, actions: [...(draft.main && !travels ? [draft.main] : []), ...draft.actions], ...(travels && { scene: draft.scene }) } : null;
      const lock = draft.lock ? { level: draft.lock, locked: prop.lock?.level === draft.lock ? prop.lock.locked : true, reveal: prop.lock?.reveal ?? true } : null;
      const opened = chest && draft.on !== Boolean(device?.on);
      await emit('prop:update', { propId: prop.id, updates: { device: next, ...(chest && { revealedDoc: draft.text.trim(), lock }), ...(chest && (opened || !device) && { isDocRevealed: draft.on, stateLabel: draft.on ? 'Ouvert' : 'Fermé' }) } });
      if (chest && JSON.stringify(draft.loot) !== JSON.stringify(window.dwellersUI.lootDraft(prop.loot))) await emit('prop:loot', { propId: prop.id, loot: draft.loot, language: LANGUAGE });
      d.box.close();
    }));
    save.classList.add('btn-primary');
    const foot = el('div', null, 'actions');
    foot.append(save, button(tr('Nom, image et notes'), () => { d.box.close(); openPropEditModal(prop); }));
    d.body.append(kind.wrapper, rest, foot);
    draw();
    emit('scene:list').then(list => {
      scenes = (list.scenes || []).filter(scene => scene.id !== tacticalMapState.activeSceneId);
      if (draft.kind === 'portal') draw();
    }).catch(error => { d.status.textContent = error.message; });
  };
})();
