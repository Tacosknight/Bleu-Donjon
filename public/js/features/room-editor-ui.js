'use strict';

// Dessiner une salle : murs et sol case par case, meubles prêts, feux. Elle se range dans la bibliothèque et se raccorde à toutes les autres.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const { KINDS, GROUPS, INK, spanOf, cellsOf, artOf } = RoomFurniture, { MODULE, SIZES, MAX, startOf } = OwnRooms;
  const TOOLS = [['wall', tr('Mur')], ['floor', tr('Sol')], ['piece', tr('Meuble')], ['light', tr('Feu')], ['pick', tr('Choisir')]];
  const sideNames = { N: tr('nord'), E: tr('est'), S: tr('sud'), W: tr('ouest') }, UNDO = 100;
  const stopWords = { H: tr('Arrête les pions et la vue.'), L: tr('Arrête les pions, pas la vue.'), '.': tr('Rend l’eau franchissable.'), '': tr('N’arrête rien.') };
  const nameOf = kind => tr.given(KINDS[kind].name), join = list => new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(list);
  const uri = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
  /** Un meuble seul, pour la liste. */
  const icon = piece => { const [w, h] = spanOf(piece), side = Math.max(w, h) + 0.5; return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(w - side) / 2} ${(h - side) / 2} ${side} ${side}"><g fill="none" stroke="${INK}" stroke-width="${0.05 + side * 0.008}" stroke-linecap="round" stroke-linejoin="round">${artOf({ ...piece, x: 0, y: 0 })}</g></svg>`); };
  const start = kind => ({ kind, w: KINDS[kind].w, h: KINDS[kind].square ? KINDS[kind].w : KINDS[kind].h, turn: 0 });

  /** `id` : salle de la bibliothèque à modifier ; `room` : point de départ ; `done(entry)` : appelé une fois rangée. */
  window.editRoom = ({ id = null, room = null, done = () => {} } = {}) => {
    if (CURRENT_ROLE !== 'mj') return;
    let draft = structuredClone(room || OwnRooms.blank(16)), saved = JSON.stringify(draft);
    const past = [], future = [];
    let tool = 'wall', kind = 'table', piece = start(kind), reach = 7, cursor = { x: 11, y: 11 }, shown = false, fresh = false; // `fresh` : meuble tout juste posé sous le curseur
    let chosen = null; // meuble ou feu choisi : { piece } ou { light }, par son objet dans `draft`
    let drag = null; // geste en cours : trait, rectangle ou déplacement

    const d = dialog(id ? tr`Modifier ${draft.name}` : tr('Dessiner une salle')), form = el('div', null, 'room-editor');
    d.box.classList.add('dialog-wide', 'rooms-dialog');
    const board = el('div', null, 'room-sheet'), picture = el('img'), over = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), told = el('p', null, 'rooms-told'), alerts = el('ul', null, 'rooms-alerts');
    picture.alt = '';
    board.tabIndex = 0;
    board.setAttribute('role', 'application');
    board.setAttribute('aria-label', tr('Dessin de la salle. Flèches pour se déplacer, Entrée pour agir.'));
    over.setAttribute('aria-hidden', 'true');
    board.append(picture, over);
    told.setAttribute('role', 'status');
    alerts.setAttribute('aria-label', tr('Passages gênés'));

    // --- Lecture du dessin
    const origin = () => startOf(draft.size), inCore = (x, y) => x >= origin() && y >= origin() && x < MODULE - origin() && y < MODULE - origin();
    const isFloor = (x, y) => draft.floor[y - origin()]?.[x - origin()] === '.';
    const solid = item => ['H', 'L'].includes(KINDS[item.kind].stops);
    const bounds = item => { const [w, h] = spanOf(item); return RoomFurniture.rect(item.x, item.y, w, h); };
    /** Pourquoi ce meuble ne tient pas là, ou rien. L'eau passe sous tout le reste. */
    function blocked(item, except) {
      if (!bounds(item).every(([x, y]) => isFloor(x, y))) return tr('Il faut du sol sous tout le meuble.');
      const cells = new Set(cellsOf(item).map(String));
      if (solid(item) && draft.pieces.some(other => other !== except && solid(other) && (other.kind === 'river') === (item.kind === 'river') && cellsOf(other).some(cell => cells.has(String(cell))))) return tr('Un autre meuble occupe cette place.');
      return '';
    }
    const lightAt = (x, y) => draft.lights.find(([lx, ly]) => Math.floor(lx) === x && Math.floor(ly) === y);
    /** Ce que l'on voit au-dessus, à cette case. */
    const pieceAt = (x, y) => { const here = draft.pieces.filter(item => bounds(item).some(([px, py]) => px === x && py === y)); return here.findLast(item => solid(item) && item.kind !== 'river') || here.findLast(solid) || here.at(-1); };
    const foundAt = ({ x, y }) => { const light = lightAt(x, y), item = pieceAt(x, y); return light ? { light } : item ? { piece: item } : null; };
    const placeName = ({ x, y }) => tr`Colonne ${x - origin() + 1}, ligne ${y - origin() + 1}`;
    const contentName = ({ x, y }) => [isFloor(x, y) ? tr('sol') : tr('mur'), lightAt(x, y) && tr('feu'), pieceAt(x, y) && nameOf(pieceAt(x, y).kind)].filter(Boolean).join(', ');

    // --- Changer le dessin, avec retour en arrière
    let word = '';
    const say = text => { word = text; };
    const keep = () => JSON.stringify(draft);
    function record(before) {
      if (before === keep()) return;
      past.push(before);
      if (past.length > UNDO) past.shift();
      future.length = 0;
    }
    const change = action => { const before = keep(); action(); record(before); show(); };
    function travel(from, to, message) {
      if (!from.length || drag) return;
      const { name, category, play } = draft;
      to.push(keep());
      draft = { ...JSON.parse(from.pop()), name, category, play };
      chosen = null;
      size.control.value = draft.size;
      cursor = inside(cursor);
      say(message);
      show();
    }
    const undo = () => travel(past, future, tr('Annulé.')), redo = () => travel(future, past, tr('Rétabli.'));
    const inside = ({ x, y }) => { const low = origin(), high = MODULE - low - 1; return { x: Math.max(low, Math.min(high, x)), y: Math.max(low, Math.min(high, y)) }; };
    /** Peint des cases. Un mur retire ce qu'il recouvre. */
    function paint(cells, wall) {
      const rows = draft.floor.map(row => [...row]), hit = new Set();
      for (const [x, y] of cells) if (inCore(x, y)) { rows[y - origin()][x - origin()] = wall ? '#' : '.'; hit.add(`${x},${y}`); }
      draft.floor = rows.map(row => row.join(''));
      if (!wall) return;
      draft.pieces = draft.pieces.filter(item => !bounds(item).some(cell => hit.has(String(cell))));
      draft.lights = draft.lights.filter(([x, y]) => !hit.has(`${Math.floor(x)},${Math.floor(y)}`));
    }
    function resize(next) {
      change(() => {
        const count = draft.pieces.length + draft.lights.length, by = (next - draft.size) / 2, old = draft.floor, last = draft.size;
        draft.floor = Array.from({ length: next }, (_, y) => Array.from({ length: next }, (_cell, x) => (old[y - by]?.[x - by] ?? (x >= by && y >= by && x < last + by && y < last + by ? '#' : '.'))).join(''));
        draft.size = next;
        draft.pieces = draft.pieces.filter(item => bounds(item).every(([x, y]) => isFloor(x, y)));
        draft.lights = draft.lights.filter(([x, y]) => isFloor(Math.floor(x), Math.floor(y)));
        chosen = null;
        cursor = inside(cursor);
        const lost = count - draft.pieces.length - draft.lights.length;
        say(lost ? tr`${lost} meuble${lost > 1 ? 's' : ''} ou feu${lost > 1 ? 'x' : ''} hors de la salle : retiré${lost > 1 ? 's' : ''}.` : '');
      });
    }

    // --- Agir sur une case
    /** Coin haut gauche du meuble tenu, centré sur le curseur et gardé dans la salle. */
    function under(item, { x, y }, grip) {
      const [w, h] = spanOf(item), low = origin(), high = MODULE - low, hold = grip || { x: Math.floor((w - 1) / 2), y: Math.floor((h - 1) / 2) };
      return { ...item, x: Math.max(low, Math.min(high - w, x - hold.x)), y: Math.max(low, Math.min(high - h, y - hold.y)) };
    }
    function putPiece(at) {
      const next = under(piece, at), why = blocked(next);
      if (why) {
        const there = pieceAt(at.x, at.y);
        if (there) { select({ piece: there }); return; }
        say(why); return show();
      }
      if (draft.pieces.length >= MAX.pieces) { say(tr`${MAX.pieces} meubles au maximum.`); return show(); }
      change(() => { draft.pieces.push(next); fresh = true; say(tr`${nameOf(next.kind)} en place.`); });
    }
    function putLight({ x, y }) {
      const there = lightAt(x, y);
      if (there) return select({ light: there });
      if (!isFloor(x, y)) { say(tr('Un feu se pose sur le sol.')); return show(); }
      if (draft.lights.length >= MAX.lights) { say(tr`${MAX.lights} feux au maximum.`); return show(); }
      change(() => { draft.lights.push([x + 0.5, y + 0.5, reach]); say(tr('Feu posé.')); });
    }
    function select(found) {
      tool = 'pick';
      chosen = found;
      say(found ? tr`Sélection : ${found.light ? tr('Feu') : nameOf(found.piece.kind)}. Glissez pour déplacer, ou réglez à côté.` : '');
      show();
    }
    /** Change le meuble ou le feu choisi, si sa nouvelle place le permet. */
    function adjust(next, message = '') {
      if (chosen.light) {
        if (!isFloor(Math.floor(next[0]), Math.floor(next[1])) || (lightAt(Math.floor(next[0]), Math.floor(next[1])) || chosen.light) !== chosen.light) { say(tr('Un feu se pose sur une case de sol libre.')); return show(); }
        return change(() => { draft.lights[draft.lights.indexOf(chosen.light)] = next; chosen = { light: next }; say(message); });
      }
      const why = blocked(next, chosen.piece);
      if (why) { say(why); return show(); }
      change(() => { draft.pieces[draft.pieces.indexOf(chosen.piece)] = next; chosen = { piece: next }; say(message); });
    }
    const drop = () => {
      if (!chosen) return;
      change(() => { say(tr`Retrait : ${chosen.light ? tr('Feu') : nameOf(chosen.piece.kind)}.`); if (chosen.light) draft.lights.splice(draft.lights.indexOf(chosen.light), 1); else draft.pieces.splice(draft.pieces.indexOf(chosen.piece), 1); chosen = null; });
      board.focus();
    };
    const turn = () => {
      if (tool === 'piece') { piece = { ...piece, turn: (piece.turn + 1) % 4 }; say(tr`${nameOf(kind)} : orientation de ${piece.turn * 90} degrés.`); return show(); }
      if (chosen?.piece) { const next = { ...chosen.piece, turn: (chosen.piece.turn + 1) % 4 }; adjust(under(next, next, { x: 0, y: 0 }), tr`${nameOf(next.kind)} : orientation de ${next.turn * 90} degrés.`); }
    };

    // --- Gestes : `begin`, `move`, `end`, à la souris, au doigt et au clavier
    const line = (a, b) => { const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) || 1; return Array.from({ length: steps + 1 }, (_, n) => [Math.round(a.x + ((b.x - a.x) * n) / steps), Math.round(a.y + ((b.y - a.y) * n) / steps)]); };
    const between = (a, b) => RoomFurniture.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x) + 1, Math.abs(a.y - b.y) + 1);
    const painting = () => tool === 'wall' || tool === 'floor';
    function begin(at) {
      cursor = at;
      say('');
      if (painting() && stroke.control.value === 'free') { drag = { type: 'line', before: keep(), from: at }; paint([[at.x, at.y]], tool === 'wall'); }
      else if (painting()) drag = { type: 'box', from: at };
      else if (tool === 'pick') {
        const found = foundAt(at);
        select(found);
        if (found) { const [x, y] = found.light ? [at.x, at.y] : [found.piece.x, found.piece.y]; drag = { type: 'move', from: at, grip: { x: at.x - x, y: at.y - y } }; }
      } else drag = { type: 'put' };
      show();
    }
    function move(at) {
      if (at.x === cursor.x && at.y === cursor.y) return;
      if (drag?.type === 'line') { paint(line(cursor, at), tool === 'wall'); cursor = at; return show(); }
      cursor = at;
      fresh = false;
      over.innerHTML = marks();
    }
    /** Place du meuble ou du feu tenu, sous le curseur. */
    const held = () => (chosen.light ? [cursor.x + 0.5, cursor.y + 0.5, chosen.light[2]] : under(chosen.piece, cursor, drag.grip));
    function end() {
      const now = drag;
      if (!now) return;
      if (now.type === 'move' && now.from.x === cursor.x && now.from.y === cursor.y) { drag = null; return show(); }
      const next = now.type === 'move' && held();
      drag = null;
      if (now.type === 'line') { record(now.before); show(); }
      else if (now.type === 'box') change(() => paint(between(now.from, cursor), tool === 'wall'));
      else if (now.type === 'move') adjust(next, tr`${chosen.light ? tr('Feu') : nameOf(chosen.piece.kind)} en place.`);
      else if (tool === 'light') putLight(cursor);
      else putPiece(cursor);
    }
    function cancel() {
      const now = drag;
      if (!now && !chosen) return false;
      drag = null;
      if (now?.type === 'line') draft = { ...draft, ...(({ floor, pieces, lights }) => ({ floor, pieces, lights }))(JSON.parse(now.before)) };
      if (!now) chosen = null;
      say(now ? tr('Geste annulé.') : '');
      show();
      return true;
    }
    const view = () => { const from = Math.max(0, origin() - 2); return { from, span: MODULE - 2 * from }; };
    const cellOf = event => { const box = board.getBoundingClientRect(), { from, span } = view(); return inside({ x: Math.floor(from + ((event.clientX - box.left - board.clientLeft) / board.clientWidth) * span), y: Math.floor(from + ((event.clientY - box.top - board.clientTop) / board.clientHeight) * span) }); };
    board.addEventListener('pointerdown', event => {
      if (event.button || !event.isPrimary) return;
      event.preventDefault();
      board.focus({ preventScroll: true });
      board.setPointerCapture(event.pointerId);
      drag = null;
      shown = true;
      begin(cellOf(event));
    });
    board.addEventListener('pointermove', event => { if (!event.isPrimary || drag?.keys) return; shown = true; move(cellOf(event)); });
    board.addEventListener('pointerup', event => { if (event.isPrimary && !drag?.keys) end(); });
    board.addEventListener('pointercancel', () => { if (drag) cancel(); });
    board.addEventListener('pointerleave', () => { if (!drag && document.activeElement !== board) { shown = false; over.innerHTML = marks(); } });
    for (const type of ['focus', 'blur']) board.addEventListener(type, () => { if (type === 'focus') shown = true; else if (drag?.keys) cancel(); over.innerHTML = marks(); });
    board.addEventListener('keydown', event => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (step) {
        event.preventDefault();
        const at = inside({ x: cursor.x + step[0], y: cursor.y + step[1] });
        // Maj et une flèche : le trait continue.
        if (event.shiftKey && painting() && stroke.control.value === 'free' && !drag) { const before = keep(); paint(line(cursor, at), tool === 'wall'); cursor = at; record(before); } else move(at);
        say(`${placeName(cursor)}${tr(' : ')}${contentName(cursor)}`);
        show();
      } else if (['Enter', ' '].includes(event.key)) {
        event.preventDefault();
        if (event.repeat) return;
        if (drag) return end();
        begin(cursor);
        // Un rectangle ou un déplacement attend une seconde pression.
        if (drag && ['box', 'move'].includes(drag.type)) { drag.keys = true; say(drag.type === 'box' ? tr('Premier coin posé : allez au coin opposé, puis Entrée.') : tr('Meuble tenu : déplacez-le, puis Entrée.')); show(); } else end();
      } else if (['Delete', 'Backspace'].includes(event.key)) {
        event.preventDefault();
        chosen ||= foundAt(cursor);
        drop();
      } else if (event.key.toLowerCase() === 'r') { event.preventDefault(); turn(); }
    });
    d.box.addEventListener('keydown', event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.matches('input, textarea') || !['z', 'y'].includes(event.key.toLowerCase())) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key.toLowerCase() === 'y' || event.shiftKey) redo(); else undo();
    });

    // --- Réglages
    const tools = el('div', null, 'segments'), stroke = selectField(tr('Tracé'), [['free', tr('Case par case')], ['box', tr('Rectangle')]]), panel = el('section', null, 'stack'), size = selectField(tr('Taille'), SIZES.map(value => [value, tr`${value} cases de côté`]));
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', tr('Outil'));
    panel.setAttribute('aria-label', tr('Réglages de l’outil'));
    for (const [key, text] of TOOLS) { const node = button(text, () => { drag = chosen = null; tool = key; say(''); show(); }); node.dataset.key = key; tools.append(node); }
    size.control.value = draft.size;
    size.control.addEventListener('change', () => resize(Number(size.control.value)));
    const back = button(tr('Annuler le geste'), undo), forth = button(tr('Rétablir'), redo), clear = button(tr('Tout effacer'), () => change(() => { Object.assign(draft, OwnRooms.blank(draft.size), { name: draft.name, category: draft.category, play: draft.play }); chosen = null; say(tr('Salle vide.')); }));

    const group = selectField(tr('Famille'), Object.entries(GROUPS).map(([key, text]) => [key, tr.given(text)])), palette = el('div', null, 'room-kinds'), about = el('p', null, 'hint');
    const cards = Object.entries(KINDS).map(([key, value]) => {
      const card = el('button', null, 'rooms-card'), image = el('img');
      card.type = 'button';
      Object.assign(image, { alt: '', src: icon(start(key)), width: 48, height: 48 });
      card.append(image, el('strong', nameOf(key)));
      card.addEventListener('click', () => { kind = key; piece = start(key); say(''); show(); });
      return { key, card, group: value.group };
    });
    group.control.addEventListener('change', () => { cards.find(card => card.group === group.control.value).card.click(); });
    const number = (label, action) => { const input = selectField(label, []); input.control.addEventListener('change', () => action(Number(input.control.value))); return input; };
    const offer = (input, [low, high], value) => { input.control.replaceChildren(...Array.from({ length: high - low + 1 }, (_, n) => el('option', String(low + n)))); input.control.value = value; };
    const resized = side => value => {
      const item = tool === 'piece' ? piece : chosen.piece, next = KINDS[item.kind].square ? { ...item, w: value, h: value } : { ...item, [side]: value };
      if (tool === 'piece') { piece = next; show(); } else adjust(under(next, next, { x: 0, y: 0 }));
    };
    const wide = number(tr('Largeur'), resized('w')), tall = number(tr('Longueur'), resized('h')), glow = number(tr('Portée, en cases'), value => { if (tool === 'light') { reach = value; show(); } else adjust([chosen.light[0], chosen.light[1], value]); });
    offer(glow, MAX.reach, reach);
    const which = el('h3'), spin = button(tr('Tourner'), turn), remove = button(tr('Retirer'), drop), measures = el('div', null, 'cols'), handles = el('div', null, 'actions'), idle = el('p', tr('Touchez un meuble ou un feu pour le déplacer, le tourner ou le retirer.'), 'hint');
    measures.append(wide.wrapper, tall.wrapper);
    handles.append(spin, remove);
    panel.append(stroke.wrapper, group.wrapper, palette, which, about, measures, glow.wrapper, handles, idle);

    const source = selectField(tr('Partir d’une salle du catalogue'), Object.entries(Rooms.ROOMS).map(([key, value]) => [key, tr.given(value.name)]).sort((a, b) => a[1].localeCompare(b[1], LANGUAGE)));
    const take = button(tr('Reprendre cette salle'), () => change(() => {
      const copy = OwnRooms.fromList(source.control.value);
      Object.assign(draft, { size: copy.size, floor: copy.floor, pieces: copy.pieces, lights: copy.lights });
      if (!category.control.value) category.control.value = copy.category;
      size.control.value = draft.size;
      chosen = null;
      cursor = inside(cursor);
      say(tr('Murs, meubles et feux repris. « Annuler le geste » rend votre dessin.'));
    }));

    const name = field(tr('Nom')), category = selectField(tr('Catégorie'), [['', tr('Sans catégorie')], ...Object.entries(Rooms.CATEGORIES).map(([key, text]) => [key, tr.given(text)])]), note = el('label', null, 'field'), play = el('textarea', null, 'input');
    Object.assign(name.control, { maxLength: MAX.name, value: draft.name });
    Object.assign(play, { maxLength: MAX.play, rows: 3, value: draft.play });
    category.control.value = draft.category;
    note.append(el('span', tr('Note du MJ (facultative)'), 'label'), play);
    const current = () => ({ ...draft, name: name.control.value, category: category.control.value, play: play.value });
    const save = button(tr('Enregistrer cette salle'), run(d.status, async () => {
      if (!name.control.value.trim()) { name.control.focus(); throw new Error(tr('Donnez un nom à cette salle.')); }
      const ready = OwnRooms.readRoom(current());
      save.disabled = true;
      try {
        const { result } = id ? await emit('library:update', { id, fields: { room: ready } }) : await emit('library:create', { type: 'room', name: ready.name, data: ready });
        d.box.close();
        done(result);
      } finally { save.disabled = false; }
    }));
    save.classList.add('btn-primary');
    // Fermer avec un dessin non rangé demande confirmation ; Échap annule d'abord le geste en cours.
    const leave = () => { if (JSON.stringify(current()) === saved || confirm(tr('Fermer sans enregistrer cette salle ?'))) d.box.close(); };
    d.box.lastElementChild.replaceWith(button(tr('Fermer'), leave));
    d.box.addEventListener('cancel', event => { event.preventDefault(); if (!cancel()) leave(); });

    // --- Affichage
    const cellMark = (x, y, more) => `<rect x="${x}" y="${y}" width="1" height="1" ${more}/>`;
    /** Par-dessus le dessin : zone à dessiner, passages gênés, case et geste en cours. */
    function marks() {
      const low = origin(), side = draft.size, out = [`<rect class="sheet-core" x="${low - 0.2}" y="${low - 0.2}" width="${side + 0.4}" height="${side + 0.4}"/>`];
      const { cut, tight, lost } = problems;
      for (const [x, y] of lost) out.push(cellMark(x, y, 'class="sheet-lost"') + `<path class="sheet-cross" d="M${x + 0.25} ${y + 0.25}l.5.5M${x + 0.75} ${y + 0.25}l-.5.5"/>`);
      const mouth = { N: [12, low - 0.9], S: [12, MODULE - low + 0.9], W: [low - 0.9, 12], E: [MODULE - low + 0.9, 12] };
      for (const item of cut) { const [x, y] = mouth[item]; out.push(`<circle class="sheet-sign" cx="${x}" cy="${y}" r=".8"/><path class="sheet-cross" d="M${x - 0.35} ${y - 0.35}l.7.7M${x + 0.35} ${y - 0.35}l-.7.7"/>`); }
      for (const item of tight) { const [x, y] = mouth[item]; out.push(`<circle class="sheet-sign" cx="${x}" cy="${y}" r=".8"/><path class="sheet-cross" d="M${x - 0.18} ${y - 0.4}v.8M${x + 0.18} ${y - 0.4}v.8"/>`); }
      const ghost = (item, why) => { const [w, h] = spanOf(item); return `<g class="sheet-ghost">${artOf(item)}</g><rect class="${why ? 'sheet-no' : 'sheet-yes'}" x="${item.x}" y="${item.y}" width="${w}" height="${h}"/>`; };
      if (chosen) { const [x, y, w, h] = chosen.light ? [Math.floor(chosen.light[0]), Math.floor(chosen.light[1]), 1, 1] : [chosen.piece.x, chosen.piece.y, ...spanOf(chosen.piece)]; out.push(`<rect class="sheet-chosen" x="${x}" y="${y}" width="${w}" height="${h}"/>`); }
      if (chosen?.light) out.push(`<circle class="sheet-glow" cx="${chosen.light[0]}" cy="${chosen.light[1]}" r="${chosen.light[2]}"/>`);
      if (shown) {
        const { x, y } = cursor;
        if (tool === 'piece' && !fresh) { const item = under(piece, cursor); out.push(ghost(item, blocked(item))); }
        else if (drag?.type === 'move' && chosen.piece) { const item = held(); out.push(ghost(item, blocked(item, chosen.piece))); }
        else if (drag?.type === 'box') { const { from } = drag; out.push(`<rect class="sheet-yes" x="${Math.min(x, from.x)}" y="${Math.min(y, from.y)}" width="${Math.abs(x - from.x) + 1}" height="${Math.abs(y - from.y) + 1}"/>`); }
        else { out.push(cellMark(x, y, `class="${tool === 'light' && !isFloor(x, y) ? 'sheet-no' : 'sheet-yes'}"`)); if (tool === 'light') out.push(`<circle class="sheet-glow" cx="${x + 0.5}" cy="${y + 0.5}" r="${reach}"/>`); }
      }
      return out.join('');
    }
    let problems = { cut: [], tight: [], lost: [] }, asked = 0;
    function show() {
      const { from, span } = view(), picked = tool === 'piece' ? piece : chosen?.piece;
      // Un trait rapide change le dessin plusieurs fois par image : un seul rendu suffit.
      cancelAnimationFrame(asked);
      asked = requestAnimationFrame(() => {
        const sheet = { ...draft };
        picture.src = uri(Rooms.draw(Rooms.build(Rooms.single('own:draft', 0, 'open', sheet)), { cell: 30, id: 'room-hatch' }));
        problems = OwnRooms.troubles(OwnRooms.compile(sheet));
        const { cut, tight, lost } = problems, sides = list => join(list.map(side => sideNames[side]));
        const words = [cut.length && tr`Passage coupé : ${sides(cut)}.`, tight.length && tr`Trop étroit pour un grand pion : ${sides(tight)}.`, lost.length && tr`${lost.length} case${lost.length > 1 ? 's' : ''} sans accès.`].filter(Boolean);
        alerts.replaceChildren(...words.map(text => el('li', text)));
        over.innerHTML = marks();
      });
      Object.assign(picture.style, { width: `${(MODULE * 100) / span}%`, left: `${(-from * 100) / span}%`, top: `${(-from * 100) / span}%` });
      over.setAttribute('viewBox', `${from} ${from} ${span} ${span}`);
      over.innerHTML = marks();
      for (const node of tools.children) { const active = node.dataset.key === tool; node.classList.toggle('is-active', active); node.setAttribute('aria-pressed', String(active)); }
      for (const { key, card, group: family } of cards) { card.hidden = family !== KINDS[kind].group; card.setAttribute('aria-pressed', String(key === kind)); }
      group.control.value = KINDS[kind].group;
      stroke.wrapper.hidden = !painting();
      group.wrapper.hidden = palette.hidden = tool !== 'piece';
      which.hidden = tool !== 'pick' || !chosen;
      which.textContent = chosen ? (chosen.light ? tr('Feu') : nameOf(chosen.piece.kind)) : '';
      about.hidden = !picked;
      if (picked) {
        const { wide: w, tall: h, square, stops } = KINDS[picked.kind];
        about.textContent = stopWords[stops];
        offer(wide, w, picked.w);
        offer(tall, h, picked.h);
        wide.wrapper.hidden = w[0] === w[1];
        tall.wrapper.hidden = square || h[0] === h[1];
        wide.wrapper.querySelector('.label').textContent = square ? tr('Taille, en cases') : tr('Largeur');
      }
      measures.hidden = !picked || (wide.wrapper.hidden && tall.wrapper.hidden);
      glow.wrapper.hidden = tool !== 'light' && !chosen?.light;
      glow.control.value = chosen?.light ? chosen.light[2] : reach;
      handles.hidden = !picked && !chosen;
      spin.hidden = !picked;
      remove.hidden = !chosen;
      idle.hidden = tool !== 'pick' || Boolean(chosen);
      back.disabled = !past.length;
      forth.disabled = !future.length;
      told.textContent = word || { wall: tr('Tracez les murs. Les passages du milieu restent ouverts.'), floor: tr('Rendez du sol là où il y a un mur.'), piece: tr`${nameOf(kind)} : choisissez sa place.`, light: tr('Choisissez la case du feu.'), pick: tr('Choisissez un meuble ou un feu.') }[tool];
    }
    palette.append(...cards.map(({ card }) => card));
    const left = el('div', null, 'rooms-left'), middle = el('div', null, 'rooms-right'), right = el('div', null, 'rooms-side'), steps = el('div', null, 'actions'), first = el('section', null, 'stack'), last = el('section', null, 'stack'), go = el('div', null, 'actions');
    steps.append(back, forth, clear);
    left.append(told, board, alerts, steps);
    middle.append(tools, panel);
    first.append(size.wrapper, source.wrapper, take);
    go.append(save);
    last.append(name.wrapper, category.wrapper, note, go);
    right.append(first, last);
    form.append(left, middle, right);
    form.classList.add('rooms');
    d.body.append(form);
    saved = JSON.stringify(current());
    show();
    board.focus();
  };
})();
