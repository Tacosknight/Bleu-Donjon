'use strict';

// Préparation de la carte par le MJ : grille, calage de l'image, vue de départ,
// import Universal VTT, réglage des lumières et annulation.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const { CELL } = Grid;
  const check = (text, checked) => {
    const label = el('label', null, 'check');
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.checked = checked;
    label.append(control, el('span', text));
    return { label, control };
  };
  const number = (label, value, min, max, step = 'any') => {
    const input = field(label, 'number');
    Object.assign(input.control, { min, max, step, value });
    return input;
  };
  const cols = (...inputs) => { const row = el('div', null, 'cols'); row.append(...inputs.map((i) => i.wrapper)); return row; };
  const numberOf = (input, label) => {
    const value = input.control.valueAsNumber;
    if (!input.control.checkValidity() || !Number.isFinite(value)) throw new Error(tr`${label} : valeur invalide.`);
    return value;
  };
  const round = (value, digits = 2) => Number(value.toFixed(digits));
  const modulo = (value, size) => ((value % size) + size) % size;
  const isGM = () => CURRENT_ROLE === 'mj' && Boolean(CURRENT_ROOM);

  // --- Calage : ce que le MJ lit sur l'image, et ce que le monde en retient ---
  /** Placement → pixels d'image par case, et position de la première ligne dans l'image. */
  const readFit = ({ x, y, scale }) => ({ size: CELL / scale, left: modulo(CELL - x, CELL) / scale, top: modulo(CELL - y, CELL) / scale });
  /** L'image est décalée vers la droite et le bas, jamais coupée. */
  const placementOf = ({ size, left, top }) => {
    const scale = CELL / size;
    const offset = (value) => { const shift = modulo(CELL - value * scale, CELL); return CELL - shift < 0.01 ? 0 : round(shift, 3); };
    return { x: offset(left), y: offset(top), scale };
  };

  const fit = { cases: 3, drawing: false, start: null, end: null, draft: null };
  const square = () => {
    const side = Math.max(Math.abs(fit.end.x - fit.start.x), Math.abs(fit.end.y - fit.start.y));
    return { side, x: fit.end.x < fit.start.x ? fit.start.x - side : fit.start.x, y: fit.end.y < fit.start.y ? fit.start.y - side : fit.start.y };
  };
  window.drawGridFit = (ctx) => {
    if (!fit.drawing) return;
    const { side, x, y } = square();
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= fit.cases; i++) {
      const at = side * i / fit.cases;
      ctx.moveTo(x + at, y); ctx.lineTo(x + at, y + side);
      ctx.moveTo(x, y + at); ctx.lineTo(x + side, y + at);
    }
    [[4, MAP_THEME.line], [2, MAP_THEME.danger]].forEach(([width, color]) => { ctx.lineWidth = width / mapCamera.zoom; ctx.strokeStyle = color; ctx.stroke(); });
    ctx.restore();
  };
  const press = (event) => {
    if (mapActiveTool !== 'grid-fit' || event.button !== 0 || event.altKey) return;
    fit.start = fit.end = screenToWorld(event.clientX, event.clientY);
    fit.drawing = true;
  };
  const move = (event) => {
    if (!fit.drawing) return;
    fit.end = screenToWorld(event.clientX, event.clientY);
    requestMapRender();
  };
  const release = () => {
    if (!fit.drawing) return;
    fit.drawing = false;
    if (mapActiveTool !== 'grid-fit') return;
    const { side, x, y } = square();
    const background = mapBackground();
    const size = side / fit.cases / background.scale;
    if (size < 5) { notify(tr('Carré trop petit. Recommencez sur des cases entières.')); requestMapRender(); return; }
    setMapTool('select');
    // La grille s'affiche : le MJ voit aussitôt si elle tombe juste.
    openSceneSetup({ ...fit.draft, show: true, fit: { size, left: modulo((x - background.x) / background.scale, size), top: modulo((y - background.y) / background.scale, size) } });
  };
  // Appelé par map-input.js, qui reconnaît les gestes de la souris et des doigts
  window.gridFitGesture = { press, move, release, cancel: () => { fit.drawing = false; } };
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mapActiveTool === 'grid-fit') { fit.drawing = false; setMapTool('select'); }
  });

  // --- Réglages de la scène -------------------------------------------------
  function openSceneSetup(draft = {}) {
    if (!isGM()) return;
    const { id: sceneId } = tacticalMapState;
    const values = { ...mapGrid(), showWalls: tacticalMapState.showWalls !== false, move: true, ...draft };
    const d = dialog(tr('Grille et départ'));
    const show = check(tr('Afficher la grille sur l’image'), values.show);
    const snap = check(tr('Aimanter pions et murs (Alt pendant le glissement pour s’en passer)'), values.snap);
    const walls = check(tr('Dessiner murs et fenêtres pour les joueurs'), values.showWalls);
    const unit = number(tr('Une case vaut'), values.unit, 0.01, 10000);
    const label = field(tr('Unité'));
    label.control.maxLength = 8;
    label.control.value = values.label;
    const measure = selectField(tr('Mesure des diagonales'), [['direct', tr('À vol d’oiseau')], ['cases', tr('Une diagonale = une case')], ['alternate', tr('Une case, puis deux, en alternance')]]);
    measure.control.value = values.measure;
    d.body.append(show.label, snap.label, walls.label, cols(unit, label), measure.wrapper);

    let size, left, top, move;
    const hasImage = Boolean(tacticalMapState.backgroundUrl);
    const shown = values.fit || readFit(mapBackground());
    const read = () => ({
      show: show.control.checked, snap: snap.control.checked, showWalls: walls.control.checked,
      unit: numberOf(unit, tr('Une case vaut')), label: label.control.value.trim(), measure: measure.control.value, move: move ? move.control.checked : true
    });
    if (hasImage) {
      const cases = number(tr('Cases à encadrer, en largeur'), fit.cases, 1, 20, 1);
      size = number(tr('Taille d’une case (pixels de l’image)'), round(shown.size), 2, 5000);
      left = number(tr('Première ligne verticale'), round(shown.left), 0, 5000);
      top = number(tr('Première ligne horizontale'), round(shown.top), 0, 5000);
      move = check(tr('Déplacer aussi murs, pions, lumières et brouillard avec l’image'), values.move);
      d.body.append(el('h3', tr('Caler la grille sur l’image')),
        el('p', tr('Encadrez quelques cases dessinées sur la carte : l’échelle en est déduite. Plus vous en encadrez, plus le calage est précis.'), 'hint'),
        cols(cases, { wrapper: button(tr('Encadrer sur la carte'), run(d.status, async () => {
          fit.cases = numberOf(cases, tr('Cases à encadrer'));
          fit.draft = read();
          d.box.close();
          setMapTool('grid-fit');
        })) }), size.wrapper, cols(left, top), move.label);
    }

    d.body.append(el('h3', tr('Vue de départ')));
    const startText = el('p', '', 'hint');
    const describe = () => { startText.textContent = tacticalMapState.start ? tr('La scène s’ouvre sur la vue enregistrée, et le groupe y arrive.') : tr('La scène s’ouvre sur la carte entière.'); };
    describe();
    const setStart = (start) => run(d.status, async () => {
      tacticalMapState.start = (await emit('scene:configure', { sceneId, start: start() })).start;
      describe();
    });
    const row = el('div', null, 'actions');
    row.append(button(tr('Utiliser la vue actuelle'), setStart(() => {
      const rect = mapCanvas.getBoundingClientRect();
      const center = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { x: Math.max(0, center.x), y: Math.max(0, center.y), zoom: mapCamera.zoom };
    })), button(tr('Carte entière'), setStart(() => null)));
    d.body.append(startText, row);

    const save = button(tr('Enregistrer'), run(d.status, async () => {
      const { showWalls, move: moveContent, ...grid } = read();
      const changes = { sceneId, grid, showWalls };
      const entered = hasImage && { size: numberOf(size, tr('Taille d’une case')), left: numberOf(left, tr('Première ligne verticale')), top: numberOf(top, tr('Première ligne horizontale')) };
      // Les champs sont arrondis : tant qu'ils n'ont pas été modifiés, la valeur exacte fait foi.
      const touched = entered && ['size', 'left', 'top'].some((key) => entered[key] !== round(shown[key]));
      if (entered && (values.fit || touched)) Object.assign(changes, { background: placementOf(touched ? entered : shown), moveContent });
      await emit('scene:configure', changes);
      d.box.close();
      if (changes.background) requestAnimationFrame(centerMapCamera);
    }));
    save.classList.add('btn-primary');
    d.body.append(save);
  }
  document.getElementById('btn-scene-setup').addEventListener('click', () => openSceneSetup());

  // --- Import Universal VTT -------------------------------------------------
  function openMapImport() {
    if (!isGM()) return;
    const d = dialog(tr('Importer une carte'));
    const file = field(tr('Fichier .dd2vtt, .uvtt ou .df2vtt'), 'file');
    file.control.accept = '.dd2vtt,.uvtt,.df2vtt';
    const name = field(tr('Nom de la scène'));
    name.control.maxLength = 80;
    const objects = check(tr('Reprendre les contours d’objets (colonnes, meubles)'), true);
    const night = check(tr('Scène de nuit : seules les lumières éclairent'), false);
    file.control.addEventListener('change', () => { if (!name.control.value && file.control.files[0]) name.control.value = file.control.files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80); });
    const submit = button(tr('Importer'), run(d.status, async () => {
      const chosen = file.control.files[0];
      if (!chosen) throw new Error(tr('Choisissez un fichier.'));
      submit.disabled = true;
      d.status.textContent = tr('Import en cours…');
      try {
        const body = new FormData();
        body.append('file', chosen);
        const query = new URLSearchParams({ roomId: CURRENT_ROOM, name: name.control.value, objects: objects.control.checked ? 1 : 0, night: night.control.checked ? 1 : 0 });
        const response = await fetch(`/api/scenes/import?${query}`, { method: 'POST', body });
        const result = await response.json().catch(() => ({}));
        if (!result.success) throw new Error(tr.server(result.error) || tr('Import impossible.'));
        const { counts, cells, warnings } = result;
        const count = tr.count;
        d.status.textContent = '';
        const open = button(tr('Ouvrir la scène'), run(d.status, async () => { await emit('scene:switch', { sceneId: result.sceneId }); d.box.close(); }));
        open.classList.add('btn-primary');
        d.body.replaceChildren(el('p', tr`« ${result.name} » est prête : ${cells.w} × ${cells.h} cases, ${count(counts.walls, 'mur')}, ${count(counts.doors, 'porte')}, ${count(counts.lights, 'lumière')}.`),
          ...warnings.map((text) => el('p', tr.server(text), 'hint')), open);
      } finally { submit.disabled = false; }
    }));
    submit.classList.add('btn-primary');
    d.body.append(el('p', tr('Format exporté par Dungeondraft, DungeonFog, Arkenforge et d’autres éditeurs. Une nouvelle scène est créée ; la scène en cours ne change pas.'), 'hint'),
      file.wrapper, name.wrapper, objects.label, night.label, submit);
  }
  document.getElementById('btn-import-map').addEventListener('click', openMapImport);

  // --- Lumières -------------------------------------------------------------
  window.openLightEditor = (light) => {
    if (!isGM()) return;
    const { unit, label } = mapGrid();
    const d = dialog(tr('Régler la lumière'));
    const radius = number(tr`Portée (${label || tr('unités')})`, round(light.radius / CELL * unit), round(unit / 2), round(100 * unit));
    const enabled = check(tr('Allumée'), light.enabled !== false);
    const row = el('div', null, 'actions');
    const save = button(tr('Enregistrer'), run(d.status, async () => {
      const pixels = Math.round(numberOf(radius, tr('Portée')) / unit * CELL);
      await emit('map:update_light', { lightId: light.id, fields: { radius: pixels, enabled: enabled.control.checked } });
      lastLightRadius = pixels;
      d.box.close();
    }));
    save.classList.add('btn-primary');
    row.append(save, button(tr('Retirer'), run(d.status, async () => { await emit('map:remove_light', { lightId: light.id }); d.box.close(); })));
    d.body.append(radius.wrapper, enabled.label, el('p', tr('Les prochaines lumières posées reprennent cette portée.'), 'hint'), row);
  };

  // --- Annulation -----------------------------------------------------------
  async function undo() {
    if (!isGM()) return;
    try {
      const { label, scene } = await emit('map:undo');
      notify(tr`Annulé : ${tr.server(label)}${scene ? tr` (scène « ${tr.given(scene)} »)` : ''}.`);
    } catch (error) { notify(error.message); }
  }
  document.getElementById('btn-undo').addEventListener('click', undo);
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z') return;
    if (!isGM() || !isTacticalMapActive() || isUserTyping() || isAnyModalOpen()) return;
    event.preventDefault();
    if (!event.repeat && !draggedToken) undo();
  });
})();
