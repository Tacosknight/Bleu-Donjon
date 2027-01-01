'use strict';

// Assembler un lieu : le plateau, le catalogue des salles, la création de la scène et l'ajout à la carte ouverte.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run } = window.VttUI;
  const { ROOMS, CATEGORIES, BOARD, MODULE, SIDES } = Rooms;
  const empty = () => ({ rooms: [], gates: {} });
  /** Une salle du MJ garde ses mots ; celles du catalogue se traduisent. */
  const wordsOf = (room, key) => (room.own ? room[key] : tr.given(room[key]));
  const known = id => Rooms.roomOf(draft?.board || {}, id) || Rooms.roomOf({ own: mine }, id);
  const nameOf = room => wordsOf(known(room.id), 'name'), copy = value => JSON.parse(JSON.stringify(value));
  const sideNames = { N: tr('Nord'), E: tr('Est'), S: tr('Sud'), W: tr('Ouest') };
  const gateNames = [['closed', tr('Fermé')], ['open', tr('Passage libre')], ['door', tr('Porte')], ['locked', tr('Porte verrouillée')]];
  const troubles = {
    entry: tr('Aucune entrée : ouvrez un côté qui donne dehors.'),
    split: tr('Des salles ne communiquent pas entre elles.'),
    locked: tr('Une salle n’est accessible que par une porte verrouillée.'),
    blocked: tr('Une de vos salles coupe le passage entre ses ouvertures.')
  };
  const picture = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
  const thumbs = new Map();
  const thumb = id => { if (!thumbs.has(id)) thumbs.set(id, picture(Rooms.draw(Rooms.build(Rooms.single(id)), { cell: 6 }))); return thumbs.get(id); };
  // Salles dessinées par le MJ, d'après sa bibliothèque : { 'own:…': salle }.
  let mine = {};
  // Le plan en cours survit à la fermeture de la fenêtre, tant que la page reste ouverte.
  let draft = null;
  const fresh = () => ({ campaign: CURRENT_ROOM, board: empty(), name: '', night: false, notes: true });

  // --- Changer le plateau : chaque fonction rend un nouveau plateau -------------------------------
  /** Efface les réglages devenus inutiles. */
  const tidy = board => (board.rooms.length ? Rooms.readBoard(board) : empty());
  const without = (board, room) => tidy({ ...board, rooms: board.rooms.filter(item => item !== room) });
  const place = (board, id, at) => tidy({ ...board, ...(mine[id] && { own: { ...board.own, [id]: mine[id] } }), rooms: [...board.rooms, { id, ...at, turn: 0 }] });
  /** Déplace une salle, ou l'échange avec celle qui occupe la case. Ses entrées la suivent. */
  function move(board, room, at) {
    const other = Rooms.roomAt(board, at.x, at.y), outside = item => Object.keys(SIDES).filter(side => !Rooms.beside(board, item, side)).map(side => [side, Rooms.gateOf(board, item, side)]);
    const carried = [[room, at], ...(other ? [[other, { x: room.x, y: room.y }]] : [])].map(([item, spot]) => ({ next: { ...item, ...spot }, gates: outside(item), item }));
    const moved = carried.map(({ item }) => item), next = { ...board, rooms: board.rooms.filter(item => !moved.includes(item)).concat(carried.map(({ next: item }) => item)), gates: { ...board.gates } };
    for (const { item } of carried) for (const [side] of outside(item)) delete next.gates[SIDES[side](item)];
    for (const { next: item, gates } of carried) for (const [side, gate] of gates) if (!Rooms.beside(next, item, side)) next.gates[SIDES[side](item)] = gate;
    // Les mécanismes reliés à une salle ou à une porte qui bouge la suivent.
    const spots = new Map(carried.map(({ item, next: to }) => [`${item.x}:${item.y}`, `${to.x}:${to.y}`]));
    const lines = new Map(carried.flatMap(({ item, next: to, gates }) => gates.map(([side]) => [SIDES[side](item), SIDES[side](to)])));
    if (board.traps) next.traps = Object.fromEntries(Object.entries(board.traps).map(([key, trap]) => [lines.get(key) || key, trap]));
    const follow = ({ door, to, ...rest }) => { const [spot, key] = to?.split('/') || []; return { ...rest, ...(door && { door: lines.get(door) || door }), ...(to && { to: `${spots.get(spot) || spot}/${key}` }) }; };
    const relink = links => Object.fromEntries(Object.entries(links).map(([key, value]) => [key, follow(value)]));
    next.rooms = next.rooms.map(item => ({ ...item, ...(item.devices && { devices: relink(item.devices) }), ...(item.puzzles && { puzzles: relink(item.puzzles) }) }));
    return tidy(next);
  }

  /** Liens de ces salles vers une porte ou une arrivée. */
  const trapNames = { pit: tr('Fosse dissimulée'), snare: tr('Piège à mâchoires'), poison_dart: tr('Fléchettes empoisonnées') };
  const linksOf = rooms => rooms.flatMap(room => [...Object.values(room.devices || {}), ...Object.values(room.puzzles || {})]).filter(({ door, to }) => door || to).length;
  const deviceNames = room => {
    const seen = {}, keys = [...Rooms.devicesOf(known(room.id)).keys()], kindOf = key => key.split(':')[0], many = kind => keys.filter(key => kindOf(key) === kind).length > 1;
    return new Map(keys.map(key => { const kind = kindOf(key), name = tr.given(RoomFurniture.KINDS[kind].name); seen[kind] = (seen[kind] || 0) + 1; return [key, many(kind) ? `${name} ${seen[kind]}` : name]; }));
  };

  // --- Fenêtre -------------------------------------------------------------------------------------
  window.roomsUI = plan => {
    if (CURRENT_ROLE !== 'mj') return;
    if (draft?.campaign !== CURRENT_ROOM) draft = fresh();
    if (plan) {
      if (draft.board.rooms.length && !confirm(tr('Remplacer le plan en cours ?'))) return;
      draft = { ...fresh(), board: copy(plan.board), name: plan.name.slice(0, 80), night: plan.night };
    }
    const d = dialog(tr('Assembler un lieu')), box = el('div', null, 'rooms');
    d.box.classList.add('dialog-wide', 'rooms-dialog');
    let spot = draft.board.rooms[0] ? { x: draft.board.rooms[0].x, y: draft.board.rooms[0].y } : { x: 1, y: 1 };
    let hand = null; // { id } venu du catalogue, ou { room } déjà posée que l'on déplace

    const board = el('div', null, 'rooms-board'), plate = el('img'), cells = [];
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', tr('Plateau de quatre cases sur quatre'));
    plate.alt = '';
    board.append(plate);
    const told = el('p', null, 'rooms-told'), alerts = el('ul', null, 'rooms-alerts'), settings = el('section', null, 'rooms-settings');
    told.setAttribute('role', 'status');
    settings.setAttribute('aria-label', tr('Salle choisie'));
    for (let y = 0; y < BOARD; y++) for (let x = 0; x < BOARD; x++) {
      const cell = el('button', null, 'rooms-cell');
      cell.type = 'button';
      cell.addEventListener('click', () => touch({ x, y }));
      cell.addEventListener('focus', () => { for (const other of cells) other.tabIndex = other === cell ? 0 : -1; });
      cells.push(cell);
      board.append(cell);
    }
    const cellAt = ({ x, y }) => cells[y * BOARD + x], chosen = () => Rooms.roomAt(draft.board, spot.x, spot.y);
    const where = ({ x, y }) => tr`Colonne ${x + 1}, ligne ${y + 1}`;
    let lost = false;
    /** Remplace le plan. `gone` : la salle retirée, dont les propres liens ne manquent à personne. */
    const change = (next, gone = null) => { lost = linksOf(next.rooms) < linksOf(draft.board.rooms.filter(room => room !== gone)); draft.board = next; };
    const turned = room => (room.turn ? tr`tournée de ${room.turn * 90} degrés` : '');

    function touch(at) {
      lost = false;
      const there = Rooms.roomAt(draft.board, at.x, at.y);
      spot = at;
      if (hand?.room) {
        const moving = Rooms.roomAt(draft.board, hand.room.x, hand.room.y);
        hand = null;
        if (moving && moving !== there) { change(move(draft.board, moving, at)); say(there ? tr`${nameOf(moving)} et ${nameOf(there)} échangées.` : tr`${nameOf(moving)} déplacée.`); }
        else say('');
      } else if (hand && !there) {
        draft.board = place(draft.board, hand.id, at);
        say(tr`${nameOf(chosen())} posée. Réglez ses côtés, ou choisissez une autre salle.`);
        hand = null;
      } else { if (hand) say(''); hand = null; }
      show();
    }
    let word = '';
    const say = text => { word = text; };
    const remove = () => { const room = chosen(); if (!room) return; change(without(draft.board, room), room); say(tr`${nameOf(room)} retirée.`); show(); cellAt(spot).focus(); };
    const turn = () => { const room = chosen(); if (!room) return; change(tidy({ ...draft.board, rooms: draft.board.rooms.map(item => (item === room ? { ...item, turn: (item.turn + 1) % 4 } : item)) })); say(`${nameOf(room)} ${turned(chosen()) || tr('remise droite')}.`); show(); };
    const lift = () => { const room = chosen(); if (!room) return; hand = { room }; say(''); show(); cellAt(spot).focus(); };
    board.addEventListener('keydown', event => {
      const at = cells.indexOf(document.activeElement), step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (at < 0 || event.ctrlKey || event.altKey || event.metaKey) return;
      if (step) {
        const x = at % BOARD + step[0], y = Math.floor(at / BOARD) + step[1];
        event.preventDefault();
        if (x >= 0 && y >= 0 && x < BOARD && y < BOARD) cellAt({ x, y }).focus();
      } else if (['Delete', 'Backspace'].includes(event.key) || event.key.toLowerCase() === 'r') {
        event.preventDefault();
        spot = { x: at % BOARD, y: Math.floor(at / BOARD) };
        if (event.key.toLowerCase() === 'r') turn(); else remove();
      }
    });
    // Échap repose d'abord la salle tenue ; la fenêtre ne se ferme qu'ensuite.
    d.box.addEventListener('cancel', event => { if (hand) { event.preventDefault(); hand = null; say(''); show(); } });

    // --- Salle choisie
    const title = el('h3'), about = el('p', null, 'hint'), gates = el('div', null, 'rooms-gates'), tools = el('div', null, 'actions'), idea = el('p');
    const sides = Object.fromEntries(Object.keys(SIDES).map(side => {
      const view = selectField(sideNames[side], gateNames);
      view.control.addEventListener('change', () => { const room = chosen(); change(tidy({ ...draft.board, gates: { ...draft.board.gates, [SIDES[side](room)]: view.control.value } })); say(''); show(); });
      gates.append(view.wrapper);
      return [side, view];
    }));
    tools.append(button(tr('Tourner'), turn), button(tr('Déplacer'), lift), button(tr('Retirer'), remove));
    settings.append(title, about, gates, tools, idea);
    const alter = (key, value) => { const { [key]: _old, ...rest } = chosen(); draft.board = { ...draft.board, rooms: draft.board.rooms.map(other => (other === chosen() ? { ...rest, ...(value && { [key]: value }) } : other)) }; };
    const homes = window.dwellersUI.housing({ get: chosen, set: dwellers => { alter('dwellers', dwellers); show(); }, shape: () => known(chosen().id), status: d.status });
    settings.append(homes.node);

    // --- Mécanismes de la salle choisie
    const machines = el('section', null, 'rooms-machines'), marks = el('div', null, 'rooms-marks');
    machines.setAttribute('aria-label', tr('Mécanismes de la salle'));
    marks.setAttribute('aria-hidden', 'true');
    board.append(marks);
    const traps = el('details', null, 'rooms-machine');
    settings.append(machines, traps);
    const labelled = room => (draft.board.rooms.filter(item => nameOf(item) === nameOf(room)).length > 1 ? `${nameOf(room)} (${room.x + 1}, ${room.y + 1})` : nameOf(room));
    /** Portes et arrivées du plan, en toutes lettres. */
    const doorChoices = () => Rooms.doorsOf(draft.board).map(key => {
      const [room, side] = draft.board.rooms.flatMap(item => Object.keys(SIDES).filter(name => SIDES[name](item) === key).map(name => [item, name]))[0], next = Rooms.beside(draft.board, room, side);
      return [key, next ? tr`Entre ${labelled(room)} et ${labelled(next)}` : `${labelled(room)}, ${sideNames[side].toLowerCase()}`];
    });
    const arrivalChoices = () => Rooms.arrivalsOf(draft.board).map(id => { const [spot, key] = id.split('/'), room = draft.board.rooms.find(item => `${item.x}:${item.y}` === spot); return [id, `${deviceNames(room).get(key)}, ${labelled(room)}`]; });
    /** Coffre et levier en plus : la même salle, avec ou sans eux. */
    const extras = el('div', null, 'actions');
    machines.after(extras);
    const fit = kind => {
      const room = chosen(), has = Rooms.extrasOf(room.id), id = Rooms.equip(room.id, has.includes(kind) ? has.filter(item => item !== kind) : [...has, kind]);
      change(tidy({ ...draft.board, rooms: draft.board.rooms.map(other => (other === room ? { ...other, id } : other)) }));
      say('');
      show();
      extras.querySelector(`[data-kind="${kind}"]`).focus();
    };
    function drawExtras(room) {
      const able = room && Rooms.canEquip(room.id), has = able ? Rooms.extrasOf(room.id) : [];
      extras.hidden = !able;
      if (!able) return;
      extras.replaceChildren(...Rooms.EXTRAS.map(kind => {
        const tool = button(kind === 'chest' ? (has.includes(kind) ? tr('Retirer le coffre ajouté') : tr('Ajouter un coffre')) : has.includes(kind) ? tr('Retirer le levier ajouté') : tr('Ajouter un levier'), () => fit(kind));
        tool.classList.add('btn-s');
        tool.dataset.kind = kind;
        return tool;
      }));
    }
    /** Pièges cachés des passages de la salle. */
    const trapPicks = Object.fromEntries(Object.keys(SIDES).map(side => {
      const view = selectField(sideNames[side], [['', tr('Aucun')], ...Object.entries(trapNames)]);
      view.control.addEventListener('change', () => {
        const key = SIDES[side](chosen()), { [key]: old, ...rest } = draft.board.traps || {};
        draft.board = tidy({ ...draft.board, traps: { ...rest, ...(view.control.value && { [key]: { kind: view.control.value, at: old?.at ?? Math.floor(Math.random() * 8) } }) } });
        show();
      });
      return [side, view];
    }));
    const trapTitle = el('summary'), trapSides = el('div', null, 'rooms-gates');
    trapSides.append(...Object.values(trapPicks).map(({ wrapper }) => wrapper));
    traps.append(trapTitle, el('p', tr('Un piège se cache dans le passage, à une case tirée au hasard. Vous seul le voyez, jusqu’à ce qu’un héros le repère ou marche dessus.'), 'hint'), trapSides);
    function drawTraps(room) {
      if (!room) return;
      let count = 0;
      for (const [side, view] of Object.entries(trapPicks)) {
        const key = SIDES[side](room), next = Rooms.beside(draft.board, room, side), kind = draft.board.traps?.[key]?.kind || '';
        view.wrapper.hidden = Rooms.gateOf(draft.board, room, side) === 'closed';
        view.wrapper.querySelector('.label').textContent = next ? tr`${sideNames[side]}, vers ${nameOf(next)}` : tr`${sideNames[side]}, dehors`;
        view.control.value = kind;
        if (kind) count++;
      }
      trapTitle.replaceChildren(el('b', tr('Pièges cachés')), ' ', el('small', count ? String(count) : tr('aucun')));
    }
    let drawn = '';
    function drawMachines(room) {
      const names = room ? deviceNames(room) : new Map(), kinds = room ? Object.keys(Rooms.puzzlesOf(known(room.id))) : [], doors = doorChoices(), arrivals = arrivalChoices(), signature = JSON.stringify([room && [room.x, room.y, room.id], [...names], kinds, doors, arrivals]);
      machines.hidden = !names.size && !kinds.length;
      if (signature === drawn) return;
      drawn = signature;
      machines.replaceChildren(...(names.size ? [el('h4', tr('Mécanismes'))] : []), ...[...names].map(([key, name], at) => {
        const kind = Rooms.deviceOf(key), item = el('details', null, 'rooms-machine'), summary = el('summary'), state = el('small'), id = `${room.x}:${room.y}/${key}`;
        const now = () => chosen()?.devices?.[key] || {};
        const set = (field, value) => {
          const { [field]: _old, ...rest } = now(), next = { ...rest, ...(value && { [field]: value }) };
          draft.board = { ...draft.board, rooms: draft.board.rooms.map(other => (other === chosen() ? { ...other, devices: { ...other.devices, [key]: next } } : other)) };
          tell();
        };
        const tell = () => { const { door, to, text, lock, loot } = now(); state.textContent = kind === 'chest' ? (text?.trim() || loot ? tr('rempli') : lock ? tr('vide, à crocheter') : tr('à remplir')) : door || to ? tr('relié') : tr('à relier'); };
        const pick = (label, field, options, none) => {
          const view = selectField(label, [['', none], ...options]);
          view.control.value = now()[field] || '';
          view.control.addEventListener('change', () => set(field, view.control.value));
          item.append(view.wrapper);
        };
        summary.append(el('b', `${at + 1}. ${name}`), ' ', state);
        item.append(summary);
        if (kind === 'chest') {
          const label = el('label', null, 'field'), text = el('textarea', null, 'input');
          Object.assign(text, { rows: 3, maxLength: Rooms.MAX_TEXT, value: now().text || '' });
          text.addEventListener('input', () => set('text', text.value));
          label.append(el('span', tr('Texte montré à l’ouverture'), 'label'), text);
          item.append(window.dwellersUI.goods({ get: () => now().loot, set: loot => set('loot', loot), status: d.status }).node, label);
          pick(tr('Serrure à crocheter'), 'lock', window.MECHANISM_LOCKS.slice(1), tr('Aucune'));
        } else if (kind === 'lever') {
          if (doors.length) pick(tr('Porte actionnée'), 'door', doors, tr('Aucune'));
          else item.append(el('p', tr('Réglez d’abord un côté sur « Porte ».'), 'hint'));
        } else {
          const others = arrivals.filter(([other]) => other !== id);
          if (others.length) pick(tr('Arrivée'), 'to', others, tr('Aucune'));
          else item.append(el('p', tr('Posez une autre salle avec une trappe ou un portail, ou choisissez l’arrivée plus tard sur la carte.'), 'hint'));
        }
        pick(tr('Qui l’actionne'), 'who', window.MECHANISM_WHO.slice(1), window.MECHANISM_WHO[0][1]);
        tell();
        return item;
      }), ...(kinds.length ? [el('h4', tr('Énigme'))] : []), ...kinds.map(key => {
        const item = el('details', null, 'rooms-machine'), summary = el('summary'), state = el('small'), now = () => chosen()?.puzzles?.[key] || {};
        const tell = () => { state.textContent = now().off ? tr('décor') : now().door ? tr('ouvre une porte') : tr('à relier'); };
        const set = (field, value) => {
          const { [field]: _old, ...rest } = now(), next = { ...rest, ...(value && { [field]: value }) };
          draft.board = { ...draft.board, rooms: draft.board.rooms.map(other => (other === chosen() ? { ...other, puzzles: { ...other.puzzles, [key]: next } } : other)) };
          tell();
        };
        const pick = (label, field, options, none) => {
          const view = selectField(label, [['', none], ...options]);
          view.control.value = String(now()[field] || '');
          view.control.addEventListener('change', () => set(field, field === 'off' ? view.control.value === 'true' : view.control.value));
          item.append(view.wrapper);
        };
        item.open = true;
        summary.append(el('b', tr.given(Puzzles.KINDS[key].name)), ' ', state);
        item.append(summary);
        if (doors.length) pick(tr('Porte ouverte une fois résolue'), 'door', doors, tr('Aucune'));
        else item.append(el('p', tr('Réglez d’abord un côté sur « Porte ».'), 'hint'));
        pick(tr('Qui touche aux pièces'), 'who', window.MECHANISM_WHO.slice(1), window.MECHANISM_WHO[0][1]);
        pick(tr('Dans cette salle'), 'off', [['true', tr('Simple décor')]], tr('Énigme à jouer'));
        item.append(el('p', tr('La solution est tirée au hasard. Vous la voyez et la changez sur la carte, par un clic droit sur une pièce.'), 'hint'));
        tell();
        return item;
      }));
    }

    // --- Catalogue
    const search = field(tr('Chercher une salle'), 'search'), kind = selectField(tr('Catégorie'), [['', tr('Toutes')], ['own', tr('Mes salles')], ...Object.entries(CATEGORIES).filter(([key]) => Object.values(ROOMS).some(room => room.category === key)).map(([key, name]) => [key, tr.given(name)])]);
    const shelf = el('div', null, 'rooms-shelf'), none = el('p', tr('Aucune salle ne correspond.'), 'hint');
    const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const cardOf = (id, room) => {
      const card = el('button', null, 'rooms-card'), image = el('img');
      card.type = 'button';
      Object.assign(image, { alt: '', src: room.own ? picture(Rooms.draw(Rooms.build(Rooms.single(id, 0, 'open', mine[id])), { cell: 6 })) : thumb(id), width: 96, height: 96 });
      card.append(image, el('strong', wordsOf(room, 'name')), el('small', room.own ? tr('Votre salle') : tr.given(CATEGORIES[room.category])));
      card.addEventListener('click', () => {
        hand = hand?.id === id ? null : { id };
        say('');
        show();
        if (hand) board.scrollIntoView({ block: 'nearest' });
      });
      return { id, card, own: Boolean(room.own), category: room.category, text: plain([room.own ? '' : id, ...['name', 'about', 'play'].map(key => wordsOf(room, key))].join(' ')) };
    };
    const given = Object.entries(ROOMS).map(([id, room]) => cardOf(id, room));
    let cards = given;
    const filter = () => {
      const words = plain(search.control.value).split(/\s+/).filter(Boolean);
      const kept = cards.filter(({ own, category, text }) => (!kind.control.value || (kind.control.value === 'own' ? own : category === kind.control.value)) && words.every(item => text.includes(item)));
      shelf.replaceChildren(...kept.map(({ card }) => card));
      none.textContent = kind.control.value === 'own' && !Object.keys(mine).length ? tr('Vous n’avez pas encore dessiné de salle.') : tr('Aucune salle ne correspond.');
      none.hidden = kept.length > 0;
    };
    /** Relit les salles du MJ. `take` : celle à prendre en main. */
    const refresh = async (take = null) => {
      const { result } = await emit('library:list');
      mine = Object.fromEntries(result.entries.filter(entry => entry.type === 'room').sort((a, b) => a.name.localeCompare(b.name, LANGUAGE)).map(entry => [`own:${entry.id}`, entry.room]));
      cards = [...Object.keys(mine).map(id => cardOf(id, Rooms.roomOf({ own: mine }, id))), ...given];
      if (hand?.id && !known(hand.id)) hand = null;
      if (take && mine[take]) hand = { id: take };
      filter();
      show();
    };
    /** Une salle modifiée change aussi dans le plan en cours ; les scènes déjà créées gardent la leur. */
    const drawnRoom = async entry => {
      const id = `own:${entry.id}`;
      if (draft.board.own?.[id]) change(tidy({ ...draft.board, own: { ...draft.board.own, [id]: entry.room } }));
      await refresh(id);
      d.status.textContent = tr`« ${entry.name} » est dans vos salles.`;
    };
    const made = entry => run(d.status, () => drawnRoom(entry))();
    const own = el('div', null, 'rooms-own'), making = el('div', null, 'rooms-own');
    const receive = window.importButton(tr('Importer une salle'), d.status, async text => { const room = ShareFiles.readRoom(text); await drawnRoom((await emit('library:create', { type: 'room', name: room.name, data: room })).result); });
    making.append(button(tr('Dessiner une salle'), () => window.editRoom({ done: made })), receive.node);
    const ownTool = (text, action) => button(text, run(d.status, async () => { const id = hand?.id; if (mine[id]) await action(id.slice(4), mine[id], id); }));
    own.setAttribute('role', 'group');
    own.append(
      ownTool(tr('Modifier'), (id, room) => window.editRoom({ id, room, done: made })),
      ownTool(tr('Copier'), (_id, room) => window.editRoom({ room: { ...room, name: tr`${room.name} (copie)`.slice(0, OwnRooms.MAX.name) }, done: made })),
      ownTool(tr('Enregistrer dans un fichier'), (_id, room) => window.saveFile('salle', room.name, ShareFiles.packRoom(room))),
      ownTool(tr('Supprimer'), async (id, room) => {
        if (!confirm(tr`Supprimer « ${room.name} » de la bibliothèque ? Les lieux déjà créés la gardent.`)) return;
        await emit('library:delete', { id });
        await refresh();
      }));
    search.control.addEventListener('input', filter);
    kind.control.addEventListener('change', filter);

    // --- Création
    const name = field(tr('Nom')), light = selectField(tr('Lumière'), [['day', tr('Jour')], ['night', tr('Nuit : les feux dessinés éclairent')]]);
    const notes = el('label', null, 'check'), wanted = el('input');
    Object.assign(name.control, { maxLength: 80, placeholder: tr('Lieu assemblé'), value: draft.name });
    light.control.value = draft.night ? 'night' : 'day';
    Object.assign(wanted, { type: 'checkbox', checked: draft.notes });
    notes.append(wanted, el('span', tr('Ajouter une note du MJ par salle, avec une idée de jeu')));
    name.control.addEventListener('input', () => { draft.name = name.control.value; });
    light.control.addEventListener('change', () => { draft.night = light.control.value === 'night'; });
    wanted.addEventListener('change', () => { draft.notes = wanted.checked; });
    const create = button(tr('Créer la scène'), run(d.status, async () => {
      create.disabled = add.disabled = true;
      d.status.textContent = tr('Dessin de la carte…');
      try {
        const people = draft.board.rooms.reduce((sum, item) => sum + (window.dwellersUI.sum(item)?.count || 0), 0);
        const { sceneId, name: made } = await send({ ...request(), night: draft.night });
        const open = button(tr('Ouvrir la scène'), run(d.status, async () => { await ask('scene:switch', { sceneId }); d.box.close(); toMap(); }));
        open.classList.add('btn-primary');
        d.status.textContent = '';
        draft = null;
        d.body.replaceChildren(el('p', tr`« ${made} » est prête, avec ses murs, ses portes et ses lumières.`), ...(people ? [el('p', tr`${tr.count(people, 'monstre')} y attendent. Un clic droit sur l’un d’eux révèle sa salle ou lance le combat.`)] : []), el('p', tr('L’ouvrir y emmène toute la table, à l’entrée. Vous pouvez aussi l’ouvrir plus tard, depuis « Scènes ».'), 'hint'), open);
        open.focus();
      } finally { create.disabled = add.disabled = false; }
    }));
    const add = button(tr('Ajouter à la scène ouverte'), run(d.status, async () => { begin(); d.box.close(); }));
    create.classList.add('btn-primary');
    const last = el('section', null, 'rooms-last'), lines = el('div', null, 'cols'), go = el('div', null, 'actions'), picks = el('div', null, 'cols');
    lines.append(name.wrapper, light.wrapper);
    go.append(create, add);
    last.append(lines, notes, go);
    picks.append(search.wrapper, kind.wrapper);
    const left = el('div', null, 'rooms-left'), right = el('section', null, 'rooms-right'), side = el('div', null, 'rooms-side');
    right.setAttribute('aria-label', tr('Catalogue des salles'));
    // Le groupe donne la difficulté de toutes les salles.
    const party = el('details', null, 'rooms-machine rooms-party'), partyTitle = el('summary'), fillAll = button(tr('Peupler tout le lieu'), run(d.status, async () => {
      d.status.textContent = '';
      const { board: next, rooms: housed, chests } = await window.dwellersUI.populate(draft.board);
      draft.board = next;
      drawn = '';
      say(housed || chests ? [housed && tr`Salles peuplées : ${housed}.`, chests && tr`Coffres remplis : ${chests}.`, tr('Choisissez une salle pour la retoucher.')].filter(Boolean).join(' ') : tr('Rien à ajouter : tout est déjà réglé, ou aucune créature ne convient.'));
      show();
    }));
    party.append(partyTitle, window.partyEditor(() => show()).node);
    const crowd = el('div', null, 'stack');
    crowd.append(party, fillAll);

    // --- Donjon au hasard
    const chance = el('details', null, 'rooms-machine rooms-chance'), theme = selectField(tr('Thème'), [['', tr('Au hasard')], ...Object.entries(Dungeon.THEMES).map(([key, item]) => [key, tr.given(item.name)])]);
    const size = selectField(tr('Taille'), [['small', tr`Petit : ${Dungeon.SIZES.small.rooms} salles`], ['medium', tr`Moyen : ${Dungeon.SIZES.medium.rooms} salles`], ['large', tr`Grand : ${Dungeon.SIZES.large.rooms} salles`]]), mood = selectField(tr('Difficulté'), [['calm', tr('Calme')], ['normal', tr('Normale')], ['harsh', tr('Rude')]]);
    const tick = text => { const label = el('label', null, 'check'), input = el('input'); Object.assign(input, { type: 'checkbox', checked: true }); label.append(input, el('span', text)); return { label, input }; };
    const shut = tick(tr('Portes fermées, à ouvrir par un levier')), sly = tick(tr('Pièges cachés dans les passages'));
    size.control.value = 'medium';
    mood.control.value = 'normal';
    const roll = button(tr('Tirer un donjon'), run(d.status, async () => {
      d.status.textContent = '';
      if (draft.board.rooms.length && JSON.stringify(draft.board) !== draft.rolled && !confirm(tr('Remplacer le plan en cours ?'))) return;
      const { creatures, items } = await window.dwellersUI.load(), levels = window.partyLevels();
      const made = Dungeon.draw({ theme: theme.control.value, size: size.control.value, mood: mood.control.value, levers: shut.input.checked, traps: sly.input.checked, creatures, items, levels });
      // Le nom proposé suit le thème, tant que le MJ n'a pas écrit le sien.
      const title = tr.given(Dungeon.THEMES[made.theme].name);
      if (!draft.name || draft.name === draft.named) draft.name = draft.named = name.control.value = title;
      Object.assign(draft, { board: made.board, rolled: JSON.stringify(made.board) });
      hand = null;
      lost = false;
      drawn = '';
      spot = made.start;
      const people = made.board.rooms.reduce((sum, room) => sum + (window.dwellersUI.sum(room)?.count || 0), 0), end = made.board.rooms.find(room => room.x === made.end.x && room.y === made.end.y);
      say([tr`${title} : ${made.board.rooms.length} salles, ${tr.count(people, 'monstre')}.`, tr`Entrée par ${nameOf(chosen())}, fin dans ${nameOf(end)}.`, !levels.length && tr('Ajoutez des personnages dans « Le groupe » pour avoir des monstres.')].filter(Boolean).join(' '));
      show();
      board.scrollIntoView({ block: 'nearest' });
    }));
    roll.classList.add('btn-primary');
    const choices = el('div', null, 'cols');
    choices.append(theme.wrapper, size.wrapper, mood.wrapper);
    chance.append(el('summary', tr('Donjon au hasard')), choices, shut.label, sly.label, roll);
    chance.open = !draft.board.rooms.length;
    left.append(chance, told, board, alerts, crowd);
    right.append(making, picks, own, shelf, none);
    side.append(settings, last);
    box.append(left, right, side);
    d.body.append(box);

    function show() {
      const { rooms } = draft.board, room = chosen(), held = hand && (hand.room || { id: hand.id });
      plate.hidden = !rooms.length;
      if (rooms.length) {
        const map = Rooms.build(draft.board), x = Math.min(...rooms.map(item => item.x)), y = Math.min(...rooms.map(item => item.y));
        plate.src = picture(Rooms.draw(map, { cell: 8, doors: true }));
        Object.assign(plate.style, { left: `${x * 100 / BOARD}%`, top: `${y * 100 / BOARD}%`, width: `${map.columns / MODULE * 100 / BOARD}%`, height: `${map.rows / MODULE * 100 / BOARD}%` });
      }
      cells.forEach((cell, at) => {
        const here = { x: at % BOARD, y: Math.floor(at / BOARD) }, there = Rooms.roomAt(draft.board, here.x, here.y), current = here.x === spot.x && here.y === spot.y;
        const people = window.dwellersUI.sum(there), level = people?.rate && window.dwellersUI.SHORT[people.rate].toLocaleLowerCase(LANGUAGE);
        cell.replaceChildren(...(people ? [el('span', [people.count, level].filter(Boolean).join(' · '), `rooms-people is-${people.rate || 'none'}`)] : []));
        cell.className = `rooms-cell${there ? ' is-full' : ''}${hand && (!there || hand.room) ? ' is-open' : ''}`;
        cell.setAttribute('aria-pressed', String(current));
        cell.setAttribute('aria-label', [where(here), there ? nameOf(there) : tr('vide'), there && turned(there), people && [tr.count(people.count, 'monstre'), level].filter(Boolean).join(' ')].filter(Boolean).join(', '));
        cell.tabIndex = current ? 0 : -1;
      });
      for (const { id, card } of cards) card.setAttribute('aria-pressed', String(hand?.id === id));
      own.hidden = !mine[hand?.id];
      if (!own.hidden) own.setAttribute('aria-label', tr`Votre salle : ${mine[hand.id].name}`);
      const heldAbout = held && wordsOf(known(held.id), 'about');
      told.textContent = held ? (hand.room ? tr`${nameOf(held)} : choisissez sa nouvelle case.` : tr`${nameOf(held)} : ${heldAbout ? `${heldAbout} ` : ''}${tr('Choisissez une case vide du plateau.')}`)
        : word || (rooms.length ? tr('Choisissez une salle du catalogue, ou une salle posée pour la régler.') : tr('Choisissez une salle du catalogue, puis une case du plateau.'));
      settings.hidden = !room;
      const levels = window.partyLevels(), low = Math.min(...levels), high = Math.max(...levels);
      partyTitle.replaceChildren(el('b', tr('Le groupe')), ' ', el('small', levels.length ? `${tr.count(levels.length, 'personnage')}, ${low === high ? tr`niveau ${low}` : tr`niveaux ${low} à ${high}`}` : tr('aucun personnage')));
      fillAll.disabled = !rooms.length;
      if (room) homes.draw();
      if (room) {
        title.textContent = nameOf(room);
        about.textContent = wordsOf(known(room.id), 'about');
        idea.textContent = wordsOf(known(room.id), 'play');
        for (const [side, view] of Object.entries(sides)) {
          const next = Rooms.beside(draft.board, room, side);
          view.wrapper.querySelector('.label').textContent = next ? tr`${sideNames[side]}, vers ${nameOf(next)}` : tr`${sideNames[side]}, dehors`;
          view.control.value = Rooms.gateOf(draft.board, room, side);
        }
      }
      drawMachines(room);
      drawExtras(room);
      drawTraps(room);
      marks.replaceChildren();
      if (room && !machines.hidden) {
        const left = Math.min(...rooms.map(item => item.x)) * MODULE, top = Math.min(...rooms.map(item => item.y)) * MODULE, spot = `${room.x}:${room.y}/`;
        const mine = new Map(Rooms.build(draft.board).devices.filter(({ id }) => id.startsWith(spot)).map(device => [device.id, device]));
        [...Rooms.devicesOf(known(room.id)).keys()].forEach((key, at) => { const device = mine.get(spot + key), mark = el('span', String(at + 1)); Object.assign(mark.style, { left: `${(left + device.x) * 100 / (BOARD * MODULE)}%`, top: `${(top + device.y) * 100 / (BOARD * MODULE)}%` }); marks.append(mark); });
      }
      // Une croix par piège caché, pour tout le plan.
      if (draft.board.traps) {
        const left = Math.min(...rooms.map(item => item.x)) * MODULE, top = Math.min(...rooms.map(item => item.y)) * MODULE;
        for (const { x, y } of Rooms.build(draft.board).traps) { const mark = el('span', null, 'is-trap'); mark.innerHTML = Icons.html('trap'); Object.assign(mark.style, { left: `${(left + x) * 100 / (BOARD * MODULE)}%`, top: `${(top + y) * 100 / (BOARD * MODULE)}%` }); marks.append(mark); }
      }
      alerts.replaceChildren(...(lost ? [el('li', tr('Un mécanisme a perdu sa cible : reliez-le de nouveau.'))] : []), ...Rooms.warnings(draft.board).map(key => el('li', troubles[key])));
      create.disabled = add.disabled = !rooms.length;
    }
    filter();
    show();
    cellAt(spot).focus();
    run(d.status, () => refresh())();
    window.dwellersUI.load().then(show).catch(error => { d.status.textContent = error.message; });
  };
  /** Plan, nom et notes à envoyer. */
  function request() {
    const { board } = draft, map = Rooms.build(board);
    const text = ({ id }) => { const room = known(id); return [wordsOf(room, 'name'), wordsOf(room, 'play'), room.variant && tr`Variante : ${tr.given(room.variant)}`].filter(Boolean).join('\n'); };
    return { language: LANGUAGE, board: copy(board), name: draft.name.trim() || tr('Lieu assemblé'), notes: draft.notes ? Object.fromEntries(map.rooms.map(room => [`${room.x}:${room.y}`, text(room)])) : {} };
  }
  async function send(body) {
    const response = await fetch(`/api/scenes/rooms?roomId=${encodeURIComponent(CURRENT_ROOM)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!result.success) throw new Error(tr.server(result.error) || tr('Création impossible.'));
    return result;
  }
  function toMap() {
    document.getElementById('modal-scene-manager').classList.add('hidden');
    switchView('map');
    window.showTable(false);
  }

  // --- Ajouter à la scène ouverte ------------------------------------------------------------------
  const bar = el('div', null, 'rooms-aim hidden'), hint = el('p'), trouble = el('p', null, 'hint'), here = button(tr('Ajouter ici'), () => confirmAt()), stop = button(tr('Annuler'), () => setMapTool('select'));
  here.classList.add('btn-primary');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', tr('Placer les salles'));
  bar.append(hint, trouble, here, stop);
  document.getElementById('map-canvas-container').append(bar);
  let aim = null;
  const snap = (value, size, world) => Math.max(0, Math.min(Math.floor((world - size) / Grid.CELL), Math.round((value - size / 2) / Grid.CELL))) * Grid.CELL;
  function begin() {
    const body = request(), map = Rooms.build(body.board), w = map.columns * Grid.CELL, h = map.rows * Grid.CELL, world = getMapWorldDimensions();
    if (w > world.w || h > world.h) throw new Error(tr`Ce lieu est plus grand que la carte ouverte (${Math.floor(world.w / Grid.CELL)} × ${Math.floor(world.h / Grid.CELL)} cases). Créez plutôt une scène.`);
    const image = new Image();
    image.addEventListener('load', requestMapRender);
    image.src = picture(Rooms.draw(map, { cell: 20, clear: true, doors: true }));
    toMap();
    const rect = mapCanvas.getBoundingClientRect();
    setZoom(Math.min(mapCamera.zoom, rect.width / (w * 1.15), rect.height / (h * 1.3)));
    const middle = { x: (rect.width / 2 - mapCamera.x) / mapCamera.zoom, y: (rect.height / 2 - mapCamera.y) / mapCamera.zoom };
    setMapTool('select');
    aim = { body, map, image, w, h, sceneId: tacticalMapState.activeSceneId, at: null, dragging: false, sending: false };
    setMapTool('rooms');
    bar.classList.remove('hidden');
    hint.textContent = matchMedia('(pointer: coarse)').matches ? tr('Glissez le cadre à sa place, puis validez.') : tr('Cliquez pour ajouter les salles, ou placez le cadre avec les flèches puis Entrée.');
    setAt(middle.x, middle.y);
    centerCameraOnToken({ x: aim.at.x + w / 2, y: aim.at.y + h / 2 });
    mapCanvas.focus({ preventScroll: true });
    window.announce(hint.textContent);
  }
  function setAt(x, y) {
    const world = getMapWorldDimensions(), at = { x: snap(x, aim.w, world.w), y: snap(y, aim.h, world.h) };
    if (aim.at?.x === at.x && aim.at.y === at.y) return;
    aim.at = at;
    aim.crossed = Rooms.crossed(aim.map, tacticalMapState.walls || [], at, Grid.CELL);
    trouble.textContent = aim.crossed ? tr('Un mur de la carte passe à cet endroit.') : '';
    here.disabled = aim.crossed;
    requestMapRender();
  }
  async function confirmAt() {
    const now = aim;
    if (!now || now.sending) return;
    if (now.crossed) return window.announce(trouble.textContent);
    now.sending = here.disabled = true;
    trouble.textContent = tr('Dessin des salles…');
    try {
      await send({ ...now.body, add: now.at, sceneId: now.sceneId });
      draft = null;
      if (aim === now) setMapTool('select');
      const done = tr('Salles ajoutées. Ctrl + Z les retire.');
      notify(done);
      window.announce(done);
    } catch (error) { now.sending = false; here.disabled = now.crossed; trouble.textContent = error.message; window.announce(error.message); }
  }
  /** Gestes sur la carte, appelés par map-input.js. À la souris, un clic confirme ; au doigt, c'est le bouton. */
  window.roomsAim = {
    active: () => mapActiveTool === 'rooms' && Boolean(aim),
    press(x, y, touch) { if (aim.sending) return; setAt(x, y); if (touch) aim.dragging = true; else confirmAt(); },
    move(x, y) { if (!aim.sending && (!touchReach || aim.dragging)) setAt(x, y); },
    release() { if (aim) aim.dragging = false; },
    step([dx, dy]) {
      if (aim.sending) return;
      setAt(aim.at.x + aim.w / 2 + dx * Grid.CELL, aim.at.y + aim.h / 2 + dy * Grid.CELL);
      keepInView({ x: aim.at.x + aim.w / 2, y: aim.at.y + aim.h / 2 });
      window.announce(`${tr`Colonne ${aim.at.x / Grid.CELL + 1}, ligne ${aim.at.y / Grid.CELL + 1}`}. ${trouble.textContent}`);
    },
    toolChanged(tool) { if (tool !== 'rooms' && aim) { aim = null; bar.classList.add('hidden'); } },
    draw(ctx) {
      if (!window.roomsAim.active()) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2), { zoom } = mapCamera, { at, w, h, image } = aim;
      ctx.save();
      ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
      ctx.globalAlpha = 0.85;
      if (image.complete && image.naturalWidth) ctx.drawImage(image, at.x, at.y, w, h);
      ctx.globalAlpha = 1;
      for (const [color, width] of [[MAP_THEME.line, 7], [aim.crossed ? MAP_THEME.danger : MAP_THEME.ink, 3.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width / zoom; ctx.setLineDash(aim.crossed ? [16 / zoom, 10 / zoom] : []); ctx.strokeRect(at.x, at.y, w, h); }
      ctx.restore();
    }
  };
  /** Suivi à chaque nouvel état : la scène a pu changer, ou un mur apparaître. */
  window.followRooms = () => {
    if (!aim || aim.sending) return;
    if (tacticalMapState.activeSceneId !== aim.sceneId || CURRENT_ROLE !== 'mj') { setMapTool('select'); return notify(tr('La scène a changé : votre plan est gardé dans « Assembler un lieu ».')); }
    const { x, y } = aim.at;
    aim.at = null;
    setAt(x + aim.w / 2, y + aim.h / 2);
  };
  window.addEventListener('keydown', event => {
    if (!window.roomsAim.active() || isAnyModalOpen() || event.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setMapTool('select'); mapCanvas.focus({ preventScroll: true }); }
    else if ([document.body, mapCanvas].includes(document.activeElement) && [' ', 'Enter'].includes(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); if (!event.repeat) confirmAt(); }
  }, true);
  for (const id of ['btn-rooms', 'btn-rooms-scene']) document.getElementById(id).addEventListener('click', () => window.roomsUI());
})();
