'use strict';

// Plateau d'assemblage des salles, murs et dessin. Le serveur crée la carte avec ce code, le navigateur en tire l'aperçu.
// Une salle tient dans un module de 24 cases sur 24, avec une ouverture de deux cases au milieu de chaque côté.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map-art'), require('./room-furniture'), require('./room-list'), require('./own-rooms'), require('./dwellers'));
  else root.Rooms = factory(root.MapArt, root.RoomFurniture, root.RoomList, root.OwnRooms, root.Dwellers);
})(typeof self !== 'undefined' ? self : this, (Art, Furniture, List, Own, Dwellers) => {
  const { INK, LINE, range, box, outline, sheet } = Art, { fire } = Furniture, { ROOMS, CATEGORIES } = List;
  const { MODULE, GAP, gridOf } = Own, BOARD = 4;
  for (const [id, room] of Object.entries(ROOMS)) {
    const walls = new Set((room.cut || []).map(String));
    Object.assign(room, { id, puzzles: room.puzzles || [], start: Own.startOf(room.size), grid: gridOf(room.size, (x, y) => walls.has(`${x},${y}`), room.items) });
  }

  // --- Plateau ---------------------------------------------------------------------------------
  // { rooms: [{ id, x, y, turn }], gates: { 'h:x:y' | 'v:x:y': 'closed' | 'open' | 'door' | 'locked' }, own: { 'own:…': salle du MJ } }
  // Une salle garde le réglage de ses mécanismes dans `devices` : { 'valve:7:9': { who, door | to, text, lock, loot } }, d'après la case du meuble dans la salle.
  // Ses habitants sont dans `dwellers` : { creatures: [{ id, count }], ambush }.
  // `door` : une ouverture munie d'une porte, comme dans `gates` ; `to` : la trappe ou le portail d'arrivée, 'x:y/trapdoor:7:9'.
  // Une salle du MJ voyage avec le plateau : la modifier ou l'effacer ensuite ne change pas les lieux déjà créés.
  // `traps` : pièges cachés des passages, { 'h:x:y': { kind, at } } ; `at` : l'une des huit cases autour de la ligne.
  // `h:x:y` : la ligne au-dessus de la case (x, y) ; `v:x:y` : la ligne à sa gauche. Sans réglage : ouvert entre deux salles, fermé ailleurs.
  const GATES = ['closed', 'open', 'door', 'locked'];
  const SIDES = { N: ({ x, y }) => `h:${x}:${y}`, E: ({ x, y }) => `v:${x + 1}:${y}`, S: ({ x, y }) => `h:${x}:${y + 1}`, W: ({ x, y }) => `v:${x}:${y}` };
  const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const roomAt = (board, x, y) => board.rooms.find(room => room.x === x && room.y === y) || null;
  const beside = (board, room, side) => roomAt(board, room.x + STEP[side][0], room.y + STEP[side][1]);
  const gateOf = (board, room, side) => board.gates[SIDES[side](room)] || (beside(board, room, side) ? 'open' : 'closed');

  const isOwn = id => /^own:[\w-]{1,64}$/.test(id);
  /** Salle posée, dans sa forme de catalogue. `B01+chest+lever` : la salle B01 avec un coffre et un levier en plus. */
  const roomOf = (board, id) => (isOwn(id) ? board.own?.[id] && Own.compile(board.own[id]) : Object.hasOwn(ROOMS, id) ? ROOMS[id] : equipped(id)) || null;

  // --- Coffre et levier ajoutés à une salle du catalogue ---------------------------------------------
  const EXTRAS = ['chest', 'lever'], dressed = new Map(), corners = new WeakMap();
  const extrasOf = id => (isOwn(id) ? [] : id.split('+').slice(1));
  /** Identifiant de la même salle avec ces meubles-là en plus, et pas d'autres. */
  const equip = (id, extras) => [id.split('+')[0], ...EXTRAS.filter(kind => extras.includes(kind))].join('+');
  /** Une salle à énigme garde ses lignes et ses socles libres ; celles du MJ se changent dans l'éditeur. */
  const canEquip = id => !isOwn(id) && !Object.keys(puzzlesOf(ROOMS[id.split('+')[0]])).length;
  /** Où vont ces meubles : contre un mur, sans gêner un passage. Toujours au même endroit, l'un sans dépendre de l'autre. */
  function spotsOf(room) {
    if (corners.has(room)) return corners.get(room);
    const free = standing(room), grid = room.grid.map(row => [...row]), used = new Set(room.items.flatMap(item => item.pieces || []).flatMap(piece => Furniture.cellsOf(piece)).map(String));
    const lit = (x, y) => room.lights.some(([lx, ly]) => Math.hypot(lx - x - 0.5, ly - y - 0.5) < 1.1), walls = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => grid[y + dy]?.[x + dx] === '#').length;
    const able = range(MODULE * MODULE).map(n => [n % MODULE, Math.floor(n / MODULE)]).filter(([x, y]) => free[y][x] && !used.has(`${x},${y}`) && !lit(x, y)).sort(([ax, ay], [bx, by]) => Math.min(1, walls(bx, by)) - Math.min(1, walls(ax, ay)) || Math.hypot(bx - 11.5, by - 11.5) - Math.hypot(ax - 11.5, ay - 11.5) || ay - by || ax - bx);
    const spots = {};
    for (const kind of EXTRAS) {
      const other = spots.chest, spot = able.find(([x, y]) => {
        if (other && Math.hypot(x - other[0], y - other[1]) < 5) return false;
        grid[y][x] = 'L';
        const { cut, tight, lost } = Own.troubles({ grid, start: room.start });
        if (!cut.length && !tight.length && !lost.length) return true;
        grid[y][x] = '.';
        return false;
      });
      if (spot) spots[kind] = spot;
    }
    corners.set(room, spots);
    return spots;
  }
  function equipped(id) {
    if (dressed.has(id)) return dressed.get(id);
    const [base, ...extras] = id.split('+'), room = Object.hasOwn(ROOMS, base) && ROOMS[base];
    if (!room || !extras.length || equip(id, extras) !== id || !canEquip(id)) return null;
    const spots = spotsOf(room), items = [...room.items, ...extras.filter(kind => spots[kind]).map(kind => Furniture.put(kind, ...spots[kind]))], grid = room.grid.map(row => [...row]);
    for (const kind of extras) if (spots[kind]) { const [x, y] = spots[kind]; grid[y][x] = 'L'; }
    const made = { ...room, items, grid };
    dressed.set(id, made);
    return made;
  }

  // --- Mécanismes --------------------------------------------------------------------------------
  const WHO = ['ask', 'free', 'gm'], LOCKS = ['easy', 'simple', 'medium', 'hard', 'master'], MAX_TEXT = 2000;
  const found = new WeakMap();
  /** Meubles à actionner d'une salle : { 'valve:7:9': pièce }, dans l'ordre de lecture. */
  function devicesOf(room) {
    if (!found.has(room)) found.set(room, new Map(room.items.flatMap(item => item.pieces || []).filter(piece => Furniture.KINDS[piece.kind].device).sort((a, b) => a.y - b.y || a.x - b.x).map(piece => [`${piece.kind}:${piece.x}:${piece.y}`, piece])));
    return found.get(room);
  }
  const deviceOf = key => Furniture.KINDS[key.split(':')[0]].device;
  /** Où mènent les mécanismes : portes et arrivées du plateau. */
  const doorsOf = board => [...new Set(board.rooms.flatMap(room => Object.keys(SIDES).filter(side => ['door', 'locked'].includes(gateOf(board, room, side))).map(side => SIDES[side](room))))];
  const arrivalsOf = board => board.rooms.flatMap(room => [...devicesOf(roomOf(board, room.id)).keys()].filter(key => ['trapdoor', 'portal'].includes(deviceOf(key))).map(key => `${room.x}:${room.y}/${key}`));
  /** Réglages d'une salle posée, relus. Rend null s'ils sont illisibles ; ce qui vise une cible disparue est oublié. */
  function readDevices(board, room, input, doors, arrivals) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const known = devicesOf(roomOf(board, room.id)), kept = {};
    for (const [key, value] of Object.entries(input)) {
      if (!value || typeof value !== 'object') return null;
      const { who = 'ask', door, to, text = '', lock = '' } = value;
      if (!WHO.includes(who) || typeof text !== 'string' || text.length > MAX_TEXT || (lock !== '' && !LOCKS.includes(lock))) return null;
      if (!known.has(key)) continue;
      const kind = deviceOf(key), next = { ...(who !== 'ask' && { who }) };
      if (kind === 'lever' && doors.includes(door)) next.door = door;
      if (['trapdoor', 'portal'].includes(kind) && arrivals.includes(to) && to !== `${room.x}:${room.y}/${key}`) next.to = to;
      if (kind === 'chest') {
        let loot;
        try { loot = Dwellers.readLoot(value.loot); } catch { return null; }
        Object.assign(next, text.trim() && { text }, lock && { lock }, loot && { loot });
      }
      if (Object.keys(next).length) kept[key] = next;
    }
    return kept;
  }

  // --- Énigmes -----------------------------------------------------------------------------------
  // Réglage d'une salle posée dans `puzzles` : { slabs: { who, door, off } }. Une salle du catalogue dit quelles énigmes elle porte ; une salle dessinée, celles que ses meubles permettent.
  const solved = new WeakMap();
  /** Énigmes d'une salle : { slabs: [{ role, index, sign, piece }] }. Les poids prennent les premiers socles, les indices les suivants. */
  function puzzlesOf(room) {
    if (solved.has(room)) return solved.get(room);
    const all = room.items.flatMap(item => item.pieces || []).sort((a, b) => a.y - b.y || a.x - b.x), of = kind => all.filter(piece => piece.kind === kind);
    const parts = (kind, role) => of(kind).map((piece, index) => ({ role, index, piece })), found = {}, may = kind => !room.puzzles || room.puzzles.includes(kind);
    let plinths = of('plinth');
    if (may('scales') && of('scales').length && plinths.length > 2) {
      found.scales = [{ role: 'scales', index: 0, piece: of('scales')[0] }, ...plinths.slice(0, 6).map((piece, index, six) => ({ role: 'weight', index, sign: new Set(six.map(({ sign }) => sign ?? -1)).size === six.length ? piece.sign ?? index : index, piece }))];
      plinths = plinths.slice(6);
    }
    if (may('slabs') && new Set(of('slab').map(Furniture.signOf)).size > 3) found.slabs = parts('slab', 'slab').map(part => ({ ...part, sign: Furniture.signOf(part.piece) }));
    if (may('statues') && of('statue').length > 1) found.statues = parts('statue', 'statue');
    if (may('beam') && of('emitter').length && of('receiver').length && of('pivot').length) found.beam = [...parts('emitter', 'source').slice(0, 1), ...parts('receiver', 'crystal').slice(0, 1), ...parts('pivot', 'mirror')];
    const told = Object.keys(found).filter(kind => kind !== 'scales');
    if (told.length) plinths.forEach((piece, at) => { const list = found[told[at % told.length]]; list.push({ role: 'clue', index: list.filter(({ role }) => role === 'clue').length, piece }); });
    solved.set(room, found);
    return found;
  }
  function readPuzzles(board, room, input, doors) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const known = puzzlesOf(roomOf(board, room.id)), kept = {};
    for (const [kind, value] of Object.entries(input)) {
      if (!value || typeof value !== 'object' || !WHO.includes(value.who ?? 'ask')) return null;
      if (!Object.hasOwn(known, kind)) continue;
      const next = { ...(value.who && value.who !== 'ask' && { who: value.who }), ...(doors.includes(value.door) && { door: value.door }), ...(value.off === true && { off: true }) };
      if (Object.keys(next).length) kept[kind] = next;
    }
    return kept;
  }

  // --- Pièges cachés -----------------------------------------------------------------------------
  const TRAPS = ['pit', 'snare', 'poison_dart'];
  /** Passages du plan où un piège peut se cacher. */
  const passagesOf = board => [...new Set(board.rooms.flatMap(room => Object.keys(SIDES).filter(side => gateOf(board, room, side) !== 'closed').map(side => SIDES[side](room))))];
  function readTraps(board, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const passages = passagesOf(board), kept = {};
    for (const [key, trap] of Object.entries(input)) {
      if (!TRAPS.includes(trap?.kind) || !Number.isInteger(trap.at) || trap.at < 0 || trap.at > 7) return null;
      if (passages.includes(key)) kept[key] = { kind: trap.kind, at: trap.at };
    }
    return kept;
  }

  const isSpot = n => Number.isInteger(n) && n >= 0 && n < BOARD;
  /** Lecture stricte d'un plateau reçu ou enregistré. Rend null s'il est illisible. */
  function readBoard(input) {
    if (!Array.isArray(input?.rooms) || !input.rooms.length || input.rooms.length > BOARD * BOARD) return null;
    const rooms = [], own = {};
    for (const room of input.rooms) {
      if (!room || typeof room.id !== 'string') return null;
      if (isOwn(room.id)) {
        if (!input.own || !Object.hasOwn(input.own, room.id)) return null;
        try { own[room.id] ||= Own.readRoom(input.own[room.id]); } catch { return null; }
      } else if (!roomOf({}, room.id)) return null;
      if ( !isSpot(room.x) || !isSpot(room.y) || ![0, 1, 2, 3].includes(room.turn)) return null;
      if (rooms.some(other => other.x === room.x && other.y === room.y)) return null;
      rooms.push({ id: room.id, x: room.x, y: room.y, turn: room.turn });
    }
    const gates = {}, board = { rooms, gates, ...(Object.keys(own).length && { own }) };
    for (const room of rooms) for (const side of Object.keys(SIDES)) {
      const key = SIDES[side](room), gate = input.gates && Object.hasOwn(input.gates, key) ? input.gates[key] : undefined;
      if (gate === undefined) continue;
      if (!GATES.includes(gate)) return null;
      if (gate !== (beside(board, room, side) ? 'open' : 'closed')) gates[key] = gate;
    }
    const doors = doorsOf(board), arrivals = arrivalsOf(board);
    for (const [at, room] of rooms.entries()) {
      for (const [field, read] of [['devices', given => readDevices(board, room, given, doors, arrivals)], ['puzzles', given => readPuzzles(board, room, given, doors)], ['dwellers', given => { try { return Dwellers.readDwellers(given) || {}; } catch { return null; } }]]) {
        const given = input.rooms[at][field];
        if (given === undefined) continue;
        const kept = read(given);
        if (!kept) return null;
        if (Object.keys(kept).length) room[field] = kept;
      }
    }
    if (input.traps !== undefined) {
      const traps = readTraps(board, input.traps);
      if (!traps) return null;
      if (Object.keys(traps).length) board.traps = traps;
    }
    return board;
  }

  const turnCell = (x, y, turn) => { for (let n = 0; n < turn; n++) [x, y] = [MODULE - 1 - y, x]; return [x, y]; };
  const turnPoint = (x, y, turn) => { for (let n = 0; n < turn; n++) [x, y] = [MODULE - y, x]; return [x, y]; };

  /**
   * Carte complète d'un plateau, en cases : grille, murs [x1, y1, x2, y2, nature], lumières, salles et entrées (un point juste à l'intérieur).
   * Les côtés vides du plateau sont ôtés.
   */
  function build(board) {
    const left = Math.min(...board.rooms.map(room => room.x)), top = Math.min(...board.rooms.map(room => room.y));
    const columns = (Math.max(...board.rooms.map(room => room.x)) - left + 1) * MODULE, rows = (Math.max(...board.rooms.map(room => room.y)) - top + 1) * MODULE;
    const grid = range(rows).map(() => Array(columns).fill('#')), lights = [], rooms = [], entries = [], doors = [], devices = [], puzzles = [], open = new Set();
    for (const placed of board.rooms) {
      const room = roomOf(board, placed.id), ox = (placed.x - left) * MODULE, oy = (placed.y - top) * MODULE;
      for (const y of range(MODULE)) for (const x of range(MODULE)) { const [tx, ty] = turnCell(x, y, placed.turn); grid[oy + ty][ox + tx] = room.grid[y][x]; }
      for (const side of Object.keys(SIDES)) {
        const gate = gateOf(board, placed, side), flat = side === 'N' || side === 'S', far = side === 'S' || side === 'E';
        // Côté fermé : le couloir est rebouché jusqu'à la salle.
        if (gate === 'closed') { for (const n of range(room.start)) for (const g of GAP) { const d = far ? MODULE - 1 - n : n; grid[oy + (flat ? d : g)][ox + (flat ? g : d)] = '#'; } continue; }
        const edge = far ? MODULE : 0, line = flat ? [ox + GAP[0], oy + edge, ox + GAP[1] + 1, oy + edge] : [ox + edge, oy + GAP[0], ox + edge, oy + GAP[1] + 1];
        const outside = !beside(board, placed, side);
        if (outside) { const inside = far ? MODULE - room.start - 1 : room.start + 1; entries.push(flat ? { x: ox + 12, y: oy + inside } : { x: ox + inside, y: oy + 12 }); open.add(line.join()); }
        if (gate !== 'open' && (outside || side === 'N' || side === 'W')) doors.push({ line, locked: gate === 'locked', key: SIDES[side](placed) });
      }
      for (const [x, y, reach] of room.lights) { const [tx, ty] = turnPoint(x, y, placed.turn); lights.push({ x: ox + tx, y: oy + ty, reach }); }
      const put = piece => { const [w, h] = Furniture.spanOf(piece), [cx, cy] = turnPoint(piece.x + w / 2, piece.y + h / 2, placed.turn); return { kind: piece.kind, x: ox + cx, y: oy + cy, w: piece.w, h: piece.h, turn: (piece.turn + placed.turn) % 4 }; };
      for (const [key, piece] of devicesOf(room)) devices.push({ id: `${placed.x}:${placed.y}/${key}`, ...put(piece), ...placed.devices?.[key] });
      for (const [kind, parts] of Object.entries(puzzlesOf(room))) if (!placed.puzzles?.[kind]?.off) puzzles.push({ id: `${placed.x}:${placed.y}/${kind}`, kind, ...placed.puzzles?.[kind], parts: parts.map(({ piece, ...part }) => ({ ...part, look: put(piece) })) });
      rooms.push({ ...placed, ox, oy, name: room.name, room });
    }
    const traps = Object.entries(board.traps || {}).flatMap(([key, { kind, at }]) => {
      const [way, x, y] = key.split(':'), lane = GAP[at % 2], depth = Math.floor(at / 2) - 2, cell = step => (way === 'h' ? [(x - left) * MODULE + lane, (y - top) * MODULE + step] : [(x - left) * MODULE + step, (y - top) * MODULE + lane]);
      // Au bord du plan, l'autre côté de la ligne est dehors : le piège se pose du côté de la salle.
      const spot = [depth, -1 - depth].map(cell).find(([cx, cy]) => grid[cy]?.[cx] === '.');
      return spot ? [{ key, kind, x: spot[0] + 0.5, y: spot[1] + 0.5 }] : [];
    });
    const kindAt = ([x, y]) => grid[y]?.[x] || '#', inGate = new Set([...open].flatMap(key => { const [a, b, c, d] = key.split(',').map(Number); return a === c ? range(d - b).map(n => `v${a},${b + n}`) : range(c - a).map(n => `h${a + n},${b}`); }));
    const walls = outline(columns, rows, (a, b) => {
      const one = kindAt(a), two = kindAt(b);
      if (one === two || inGate.has(`${a[0] === b[0] ? 'h' : 'v'}${b[0]},${b[1]}`)) return null;
      const pair = one + two;
      if (pair.includes('#')) return pair.includes('H') ? null : 'wall';
      return pair.includes('H') ? 'wall' : 'low';
    });
    // Trait des murs : seulement entre le sol et la roche, meuble devant ou non.
    const edges = outline(columns, rows, (a, b) => (kindAt(a) === '#') !== (kindAt(b) === '#') && !inGate.has(`${a[0] === b[0] ? 'h' : 'v'}${b[0]},${b[1]}`) && 'wall');
    // Une salle du MJ peut avoir un mur ou un meuble juste derrière son entrée : on y arrive alors à l'endroit libre le plus proche.
    const spots = (entries.length ? entries : [{ x: rooms[0].ox + 12, y: rooms[0].oy + rooms[0].room.start + 1 }]).map(point => freeNear(grid, point));
    return { columns, rows, grid, walls, edges, doors, lights, devices, puzzles, traps, rooms, entries: entries.length ? spots : [], start: spots[0] };
  }

  /** Coin le plus proche dont les quatre cases sont libres, ou à défaut une case libre. */
  function freeNear(grid, point) {
    const free = (x, y) => grid[y]?.[x] === '.', far = spot => Math.hypot(spot.x - point.x, spot.y - point.y);
    if ([[-1, -1], [0, -1], [-1, 0], [0, 0]].every(([dx, dy]) => free(point.x + dx, point.y + dy))) return point;
    const spots = grid.flatMap((row, y) => row.flatMap((cell, x) => (cell === '.' ? [{ x: x + 0.5, y: y + 0.5 }] : [])));
    return spots.reduce((near, spot) => (far(spot) < far(near) ? spot : near), spots[0] || point);
  }

  // --- Places des habitants --------------------------------------------------------------------------
  const roomy = new WeakMap();
  /** Cases où un pion peut se tenir, dans le sens propre de la salle : reliées aux ouvertures, hors des passages et de tout ce qui s'actionne. */
  function standing(room) {
    if (roomy.has(room)) return roomy.get(room);
    const free = room.grid.map(row => [...row].map(cell => cell === '.')), walked = range(MODULE).map(() => Array(MODULE).fill(false)), queue = [], deep = room.start + 2;
    const gates = range(deep).flatMap(n => GAP.flatMap(g => [[g, n], [g, MODULE - 1 - n], [n, g], [MODULE - 1 - n, g]]));
    const visit = (x, y) => { if (free[y]?.[x] && !walked[y][x]) { walked[y][x] = true; queue.push([x, y]); } };
    for (const [x, y] of gates) visit(x, y);
    while (queue.length) { const [x, y] = queue.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
    for (const [x, y] of gates) walked[y][x] = false;
    for (const piece of [...devicesOf(room).values(), ...Object.values(puzzlesOf(room)).flat().map(part => part.piece)]) {
      const [w, h] = Furniture.spanOf(piece);
      for (const y of range(h)) for (const x of range(w)) if (walked[piece.y + y]) walked[piece.y + y][piece.x + x] = false;
    }
    roomy.set(room, walked);
    return walked;
  }
  /** Range des carrés de `spans` cases dans cet ordre de coins, ou null. Rend le centre de chacun. */
  function pack(free, spans, corners, wanted = () => true) {
    const taken = free.map(row => [...row]), places = [];
    for (const index of spans.map((_span, at) => at).sort((a, b) => spans[b] - spans[a])) {
      const span = spans[index], cells = ([x, y]) => range(span).flatMap(dy => range(span).map(dx => [x + dx, y + dy]));
      const corner = corners.find(at => cells(at).every(([x, y]) => taken[y]?.[x]) && wanted(at[0] + span / 2, at[1] + span / 2));
      if (!corner) return null;
      for (const [x, y] of cells(corner)) taken[y][x] = false;
      places[index] = { x: corner[0] + span / 2, y: corner[1] + span / 2 };
    }
    return places;
  }
  const CORNERS = range(MODULE).flatMap(y => range(MODULE).map(x => [x, y]));
  /** Ces pions tiennent-ils dans la salle ? */
  const fits = (room, spans) => Boolean(pack(standing(room), spans, CORNERS));
  /** Places au hasard pour des pions, en cases de la carte. Loin des entrées du lieu et hors de `taken` si possible ; null si la salle est trop petite. */
  function settle(map, { room, ox, oy, turn }, spans, { random = Math.random, taken = () => false } = {}) {
    const free = standing(room), onMap = (x, y) => { const [tx, ty] = turnPoint(x, y, turn); return { x: ox + tx, y: oy + ty }; };
    const clear = free.map((row, y) => row.map((cell, x) => { if (!cell) return false; const at = onMap(x + 0.5, y + 0.5); return !taken(at.x, at.y); }));
    const away = (x, y) => { const at = onMap(x, y); return map.entries.every(entry => Math.hypot(entry.x - at.x, entry.y - at.y) >= 5); };
    const shuffled = () => { const list = [...CORNERS]; for (let n = list.length - 1; n > 0; n--) { const other = Math.floor(random() * (n + 1)); [list[n], list[other]] = [list[other], list[n]]; } return list; };
    let places = null;
    for (let attempt = 0; attempt < 12 && !places; attempt++) places = pack(clear, spans, shuffled(), attempt < 8 ? away : undefined);
    places ||= pack(clear, spans, CORNERS) || pack(free, spans, CORNERS);
    return places && places.map(({ x, y }) => onMap(x, y));
  }

  /** Dessin de la carte. `cell` : pixels par case ; `doors` : avec les portes, que la carte dessine d'habitude elle-même. */
  function draw(map, { cell = 40, id = 'rooms-hatch', attributes = '', clear = false, doors = false } = {}) {
    const art = map.rooms.map(({ room, ox, oy, turn }) => `<g transform="translate(${ox} ${oy})${turn ? ` rotate(${turn * 90} 12 12)` : ''}">${room.items.map(entry => entry.art).join('')}${room.lights.map(([x, y, , from]) => (from === 'sky' ? '' : fire(x, y))).join('')}</g>`).join('');
    const leaves = doors ? map.doors.map(({ line: [x1, y1, x2, y2], locked }) => box(x1 - (x1 === x2 ? 0.45 : 0), y1 - (y1 === y2 ? 0.45 : 0), x2 - x1 || 0.9, y2 - y1 || 0.9, `fill="${locked ? INK : '#fff'}" stroke-width=".2"`)).join('') : '';
    return sheet({ columns: map.columns, rows: map.rows, cell, id, attributes, clear, lines: map.edges, art: art + leaves, isFloor: (x, y) => map.grid[y][x] !== '#' });
  }
  /** Aperçu d'une salle seule, ses quatre côtés ouverts. */
  const single = (id, turn = 0, gate = 'open', own) => ({ ...(own && { own: { [id]: own } }), rooms: [{ id, x: 0, y: 0, turn }], gates: Object.fromEntries(Object.values(SIDES).map(key => [key({ x: 0, y: 0 }), gate])) });

  // --- Contrôle ----------------------------------------------------------------------------------
  /** Un mur déjà là passe-t-il sur le sol des salles ? Longer un bord est permis : on s'y raccorde. `at` : coin de la carte assemblée ; `unit` : pixels par case. */
  function crossed(map, walls, at, unit) {
    const isFloor = (x, y) => (map.grid[Math.floor(y)]?.[Math.floor(x)] || '#') !== '#', edge = 0.02;
    return walls.some(wall => {
      const x1 = (wall.x1 - at.x) / unit, y1 = (wall.y1 - at.y) / unit, dx = (wall.x2 - wall.x1) / unit, dy = (wall.y2 - wall.y1) / unit, steps = Math.min(4000, Math.ceil(Math.hypot(dx, dy) * 4)) || 1;
      for (let n = 0; n <= steps; n++) {
        const x = x1 + (dx * n) / steps, y = y1 + (dy * n) / steps;
        if (isFloor(x - edge, y - edge) && isFloor(x + edge, y - edge) && isFloor(x - edge, y + edge) && isFloor(x + edge, y + edge)) return true;
      }
      return false;
    });
  }
  /** Salles atteintes depuis `from` par les passages que `through` accepte. */
  function reach(board, from, through) {
    const seen = new Set([from]), queue = [from];
    while (queue.length) { const room = queue.pop(); for (const side of Object.keys(SIDES)) { const next = beside(board, room, side); if (next && !seen.has(next) && through(gateOf(board, room, side))) { seen.add(next); queue.push(next); } } }
    return seen;
  }
  /** Salles que des héros atteignent depuis `from` : un levier ou une énigme d'une salle atteinte ouvre sa porte verrouillée. */
  function explore(board, from) {
    const seen = new Set(from), opened = new Set();
    for (let size = -1; size !== seen.size + opened.size;) {
      size = seen.size + opened.size;
      for (const room of seen) {
        for (const { door } of [...Object.values(room.devices || {}), ...Object.values(room.puzzles || {}).filter(({ off }) => !off)]) if (door) opened.add(door);
        for (const side of Object.keys(SIDES)) { const next = beside(board, room, side), gate = gateOf(board, room, side); if (next && (gate === 'open' || gate === 'door' || (gate === 'locked' && opened.has(SIDES[side](room))))) seen.add(next); }
      }
    }
    return seen;
  }
  /** Ouvertures de la salle, dans son propre sens, qui ne sont pas fermées. */
  const openSides = (board, room) => Own.SIDES.filter((_side, at) => gateOf(board, room, Own.SIDES[(at + room.turn) % 4]) !== 'closed');
  /** Ce qui mérite un avertissement : 'entry' (aucune entrée), 'split' (salles sans lien), 'locked' (salle derrière une porte verrouillée), 'blocked' (une salle du MJ coupe le passage). */
  function warnings(board) {
    if (!board.rooms.length) return [];
    const list = [], entry = (room, gates) => Object.keys(SIDES).some(side => !beside(board, room, side) && gates.includes(gateOf(board, room, side)));
    const starts = board.rooms.filter(room => entry(room, ['open', 'door', 'locked']));
    if (!starts.length) list.push('entry');
    if (reach(board, board.rooms[0], gate => gate !== 'closed').size < board.rooms.length) list.push('split');
    else {
      const easy = board.rooms.filter(room => entry(room, ['open', 'door']));
      if ((starts.length && !easy.length) || explore(board, easy.length ? easy : [board.rooms[0]]).size < board.rooms.length) list.push('locked');
    }
    if (board.rooms.some(room => isOwn(room.id) && Own.troubles(roomOf(board, room.id), openSides(board, room)).cut.length)) list.push('blocked');
    return list;
  }
  return { TRAPS, passagesOf, EXTRAS, extrasOf, equip, canEquip, explore, ROOMS, CATEGORIES, MODULE, BOARD, GATES, SIDES, STEP, LINE, roomAt, beside, gateOf, MAX_TEXT, devicesOf, deviceOf, puzzlesOf, doorsOf, arrivalsOf, isOwn, roomOf, readBoard, build, fits, settle, draw, single, crossed, warnings };
});
