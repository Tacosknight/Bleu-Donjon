'use strict';

// Images posées sur la scène : déposées par le MJ, puis déplacées, redimensionnées et pivotées sur la carte.
(() => {
  const { el, button, emit } = window.VttUI;
  const frame = document.getElementById('map-canvas-container');
  const GRIP = 7, REACH = 12, STEM = 34; // pixels d'écran
  const loaded = new Map(); // adresse → image
  let chosen = null; // identifiant de l'image sélectionnée
  let draft = null; // position provisoire, tant que le serveur n'a pas confirmé
  let gesture = null;

  const isMaster = () => CURRENT_ROLE === 'mj';
  const images = () => tacticalMapState.images || [];
  const placed = item => draft?.id === item.id ? { ...item, ...draft } : item;
  const selected = () => { const item = isMaster() && images().find(image => image.id === chosen); return item ? placed(item) : null; };
  function pictureOf(url) {
    if (!loaded.has(url)) {
      const picture = new Image();
      picture.onload = requestMapRender;
      // Le droit de la lire peut arriver juste après : nouvel essai au prochain affichage de la carte.
      picture.onerror = () => setTimeout(() => loaded.delete(url), 2000);
      picture.src = url;
      loaded.set(url, picture);
      if (loaded.size > 80) loaded.delete(loaded.keys().next().value);
    }
    return loaded.get(url);
  }

  // --- Géométrie ---------------------------------------------------------------------
  const turned = (item, u, v) => { const a = item.rotation * Math.PI / 180; return { x: item.x + u * Math.cos(a) - v * Math.sin(a), y: item.y + u * Math.sin(a) + v * Math.cos(a) }; };
  const local = (item, x, y) => { const a = -item.rotation * Math.PI / 180, dx = x - item.x, dy = y - item.y; return { u: dx * Math.cos(a) - dy * Math.sin(a), v: dx * Math.sin(a) + dy * Math.cos(a) }; };
  const inside = (item, x, y) => { const { u, v } = local(item, x, y); return Math.abs(u) <= item.w / 2 && Math.abs(v) <= item.h / 2; };
  const grips = item => ({
    ...Object.fromEntries([['nw', -1, -1], ['ne', 1, -1], ['se', 1, 1], ['sw', -1, 1]].map(([key, i, j]) => [key, turned(item, i * item.w / 2, j * item.h / 2)])),
    turn: turned(item, 0, -item.h / 2 - STEM / mapCamera.zoom)
  });
  function handleAt(x, y) {
    const item = selected();
    if (!item) return null;
    // Sur une petite image, les poignées laissent le milieu libre pour la déplacer.
    const wide = Math.max(REACH / mapCamera.zoom, touchReach), reach = inside(item, x, y) ? Math.min(wide, Math.min(item.w, item.h) / 4) : wide;
    const [best] = Object.entries(grips(item)).map(([key, at]) => [key, Math.hypot(at.x - x, at.y - y)]).sort((a, b) => a[1] - b[1]);
    return best[1] <= reach ? best[0] : null;
  }
  const at = (x, y) => [...images()].reverse().map(placed).find(item => inside(item, x, y)) || null;

  // --- Dessin --------------------------------------------------------------------------
  function draw(ctx, worldW, worldH) {
    if (!images().length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, worldW, worldH);
    ctx.clip();
    for (const raw of images()) {
      const item = placed(raw), picture = pictureOf(item.imageUrl);
      if (!picture.complete || !picture.naturalWidth) continue;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rotation * Math.PI / 180);
      if (item.hidden) ctx.globalAlpha = 0.45; // seul le MJ la reçoit
      ctx.drawImage(picture, -item.w / 2, -item.h / 2, item.w, item.h);
      ctx.restore();
    }
    ctx.restore();
  }
  /** Cadre et poignées, au-dessus de toute la carte. */
  function drawFrame(ctx) {
    const item = selected();
    if (!item) return;
    const { zoom } = mapCamera, points = grips(item), ratio = Math.min(window.devicePixelRatio || 1, 2);
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    ctx.beginPath();
    for (const key of ['nw', 'ne', 'se', 'sw']) ctx.lineTo(points[key].x, points[key].y);
    ctx.closePath();
    const top = turned(item, 0, -item.h / 2);
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(points.turn.x, points.turn.y);
    for (const [color, width] of [['#14242e', 5], ['#e5b32a', 2.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width / zoom; ctx.setLineDash(item.hidden ? [10 / zoom, 6 / zoom] : []); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const [key, point] of Object.entries(points)) {
      ctx.beginPath();
      if (key === 'turn') ctx.arc(point.x, point.y, (GRIP + 2) / zoom, 0, Math.PI * 2);
      else ctx.rect(point.x - GRIP / zoom, point.y - GRIP / zoom, 2 * GRIP / zoom, 2 * GRIP / zoom);
      ctx.fillStyle = '#e5b32a';
      ctx.fill();
      ctx.strokeStyle = '#14242e';
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Barre de l'image sélectionnée : les mêmes actions, sans glisser -----------------------
  const bar = el('div', null, 'image-bar hidden');
  bar.setAttribute('role', 'toolbar');
  const icon = (name, label, action) => { const b = button('', action); b.className = 'btn-icon'; b.innerHTML = Icons.html(name); b.setAttribute('aria-label', label); b.title = label; return b; };
  const hide = button('', () => { const item = selected(); if (item) change(item, { hidden: !item.hidden }); });
  const remove = button(tr('Supprimer'), () => { const item = selected(); if (item) erase(item); });
  const resize = factor => () => { const item = selected(); if (item) change(item, sized(item, item.w * factor)); };
  bar.append(icon('minus', tr('Réduire l’image'), resize(1 / 1.15)), icon('plus', tr('Agrandir l’image'), resize(1.15)),
    button(tr('Pivoter'), () => { const item = selected(); if (item) change(item, { rotation: (item.rotation + 15) % 360 }); }), hide, remove, icon('close', tr('Terminer'), () => select(null)));
  frame.append(bar);
  function refresh() {
    const item = selected();
    if (chosen && !item) chosen = null;
    bar.classList.toggle('hidden', !item);
    if (!item) return;
    bar.setAttribute('aria-label', tr`Image ${item.name}`);
    hide.textContent = item.hidden ? tr('Montrer aux joueurs') : tr('Cacher aux joueurs');
  }
  function select(id) {
    if (chosen === id) return;
    chosen = id;
    refresh();
    requestMapRender();
  }

  // --- Modifications ---------------------------------------------------------------------------
  /** Largeur demandée, dans les limites et sans déformer. */
  function sized(item, w) {
    const ratio = item.h / item.w, low = Math.max(20, 20 / ratio), high = Math.min(8000, 8000 / ratio);
    const width = Math.max(low, Math.min(high, w));
    return { w: width, h: width * ratio };
  }
  async function change(item, fields) {
    const mine = draft = { ...draft, id: item.id, ...fields };
    requestMapRender();
    const values = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, typeof value === 'number' ? Math.round(value) : value]));
    if (values.rotation !== undefined) values.rotation = (values.rotation % 360 + 360) % 360;
    try {
      await emit('image:update', { imageId: item.id, fields: values });
      const known = images().find(image => image.id === item.id);
      if (known) Object.assign(known, values);
    } catch (error) { notify(error.message); }
    if (draft === mine) draft = null;
    refresh();
    requestMapRender();
  }
  async function erase(item) {
    try {
      await emit('image:remove', { imageId: item.id });
      select(null);
      notify(tr('Image supprimée. « Annuler ma dernière action » la rétablit.'));
    } catch (error) { notify(error.message); }
  }
  /** Envoie une image et la pose là, à une taille raisonnable pour la vue du MJ. */
  async function place(file, { x, y }) {
    const url = await window.uploadImage(file, { maxSide: 2000 });
    const picture = pictureOf(url);
    await picture.decode().catch(() => {});
    const width = picture.naturalWidth || 200, height = picture.naturalHeight || 200;
    const view = mapCanvas.getBoundingClientRect();
    const room = view.width ? Math.min(view.width, view.height) / mapCamera.zoom / 2 : 500; // au plus la moitié de la vue
    // Vue de loin, une petite image resterait introuvable : elle occupe au moins un cinquième de la vue.
    const scale = Math.min(room / Math.max(width, height), Math.max(1, room * 0.4 / Math.max(width, height)));
    const { imageId } = await emit('image:add', { image: { imageUrl: url, name: file.name.replace(/\.[^.]+$/, ''), x: Math.round(x), y: Math.round(y), w: Math.max(10, Math.round(width * scale)), h: Math.max(10, Math.round(height * scale)) } });
    for (let i = 0; i < 40 && !images().some(image => image.id === imageId); i++) await new Promise(resolve => setTimeout(resolve, 25));
    setMapTool('select');
    select(imageId);
  }
  async function placeAll(files, point) {
    const pictures = [...files].filter(file => file.type.startsWith('image/'));
    if (!pictures.length) return notify(tr('Déposez un fichier image : PNG, JPEG ou WebP.'));
    const sceneId = tacticalMapState.id;
    for (const [index, file] of pictures.entries()) {
      if (tacticalMapState.id !== sceneId) return notify(tr('La scène a changé : les images restantes n’ont pas été posées.'));
      try { await place(file, { x: point.x + index * 40, y: point.y + index * 40 }); } catch (error) { notify(tr`${file.name} : ${error.message}`); }
    }
  }

  // Bouton « Ajouter une image » : au milieu de la vue.
  const picker = el('input', null, 'hidden');
  Object.assign(picker, { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true, id: 'map-image-input' });
  picker.setAttribute('aria-label', tr('Image à poser sur la carte'));
  document.body.append(picker);
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    picker.value = '';
    if (!files.length || !isMaster()) return;
    switchView('map');
    window.showTable(false); // téléphone : la carte, pour la voir arriver
    await new Promise(resolve => requestAnimationFrame(resolve));
    placeAll(files, window.VttUI.viewCenter());
  });
  const choose = () => { if (isMaster()) picker.click(); };
  document.getElementById('btn-add-map-image').addEventListener('click', choose);

  // Glisser-déposer depuis l'ordinateur.
  const carriesFile = event => isMaster() && [...(event.dataTransfer?.types || [])].includes('Files');
  frame.addEventListener('dragover', event => {
    if (!carriesFile(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    frame.classList.add('is-dropping');
  });
  frame.addEventListener('dragleave', event => { if (!frame.contains(event.relatedTarget)) frame.classList.remove('is-dropping'); });
  frame.addEventListener('drop', event => {
    frame.classList.remove('is-dropping');
    if (!carriesFile(event)) return;
    event.preventDefault();
    placeAll(event.dataTransfer.files, screenToWorld(event.clientX, event.clientY));
  });

  // --- Gestes ----------------------------------------------------------------------------------------
  function pressHandle(x, y) {
    const handle = handleAt(x, y);
    if (handle) gesture = { kind: handle === 'turn' ? 'turn' : 'size', from: { x, y }, start: selected(), moved: true };
    return Boolean(handle);
  }
  function press(x, y) {
    if (!isMaster()) return;
    const current = selected(), item = current && inside(current, x, y) ? current : at(x, y);
    select(item?.id || null);
    if (item) gesture = { kind: 'move', from: { x, y }, start: item, moved: false };
  }
  function move(x, y) {
    if (!gesture) return false;
    const { kind, from, start } = gesture;
    if (!gesture.moved && Math.hypot(x - from.x, y - from.y) * mapCamera.zoom < 4) return true;
    gesture.moved = true;
    if (kind === 'move') draft = { id: start.id, x: start.x + x - from.x, y: start.y + y - from.y };
    else if (kind === 'turn') {
      const angle = Math.atan2(y - start.y, x - start.x) * 180 / Math.PI + 90, near = Math.round(angle / 45) * 45;
      draft = { id: start.id, rotation: ((Math.abs(angle - near) < 4 ? near : angle) + 360) % 360 }; // retient les angles droits
    } else draft = { id: start.id, ...sized(start, start.w * Math.hypot(x - start.x, y - start.y) / Math.max(1, Math.hypot(start.w, start.h) / 2)) };
    requestMapRender();
    return true;
  }
  function release() {
    const done = gesture;
    gesture = null;
    if (!done?.moved || !draft) return;
    const { id, ...fields } = draft;
    change({ id }, fields);
  }
  function cancel() { if (!gesture) return; gesture = null; draft = null; requestMapRender(); }

  window.addEventListener('keydown', event => {
    const item = selected();
    if (!item || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !isTacticalMapActive() || isAnyModalOpen()) return;
    if (document.activeElement !== document.body && document.activeElement !== mapCanvas) return;
    const step = STEP_KEYS[event.code];
    if (event.key === 'Escape') select(null);
    else if (event.key === 'Delete') erase(item);
    else if (step) change(item, { x: item.x + step[0] * (event.shiftKey ? 5 : Grid.CELL), y: item.y + step[1] * (event.shiftKey ? 5 : Grid.CELL) });
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.mapImages = { draw, drawFrame, refresh, choose, handleAt, pressHandle, press, move, release, cancel, busy: () => Boolean(gesture), selectedAt: (x, y) => { const item = selected(); return Boolean(item && inside(item, x, y)); }, selected };
})();
