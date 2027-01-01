'use strict';

// Donjon au hasard : un plan pour « Assembler un lieu », avec son trajet, ses détours, ses habitants, ses coffres, ses leviers et ses pièges.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rooms'), require('./dwellers'));
  else root.Dungeon = factory(root.Rooms, root.Dwellers);
})(typeof self !== 'undefined' ? self : this, (Rooms, Dwellers) => {
  const words = text => text.split(' ');
  // `rooms` : salles du trajet et des détours ; `ways` : salles de passage et d'entrée ; `ends` : salles finales.
  const WAYS = words('A01 A02 A03 A04 A05 A06');
  const THEMES = {
    crypt: { name: 'Crypte', rooms: words('D01 D02 D03 D04 D05 D06 E01 E02 J05'), ways: WAYS, ends: words('D03 D04 D06 E02') },
    fort: { name: 'Forteresse', rooms: words('B01 B02 B03 B04 B05 B06 J01 J02 H03 K06'), ways: WAYS, ends: words('B05 B06 J02') },
    cave: { name: 'Grotte', rooms: words('F01 F02 F03 F04 F05 F06 H02 H05 D05 C04 J06'), ways: words('A06 A04'), ends: words('F01 F02 F05 F06') },
    temple: { name: 'Temple', rooms: words('E01 E02 E03 E04 E05 D01 D03 D04 J05 H03'), ways: WAYS, ends: words('E01 E02 E04 D04') },
    prison: { name: 'Prison', rooms: words('J01 J02 J04 J05 B01 B03 B06 H06 C06'), ways: WAYS, ends: words('J02 J05 B06') },
    palace: { name: 'Palais', rooms: words('K01 K02 K03 K04 K05 K06 H03 H06 B04 E04 C01'), ways: words('A01 A02 A03 A05'), ends: words('K01 K03 K04') },
    cellar: { name: 'Souterrains', rooms: words('C01 C02 C04 C05 C06 E03 J03 J06 D02 H02'), ways: WAYS, ends: words('C04 E03 C05') }
  };
  // `path` : salles de l'entrée à la fin ; `traps` : combien, au plus.
  const SIZES = { small: { rooms: 5, path: 4, traps: 2 }, medium: { rooms: 8, path: 5, traps: 3 }, large: { rooms: 12, path: 7, traps: 4 } };
  // Part des salles vides, faibles et modérées ; le reste est élevé. La salle finale est toujours élevée.
  const MOODS = { calm: [0.45, 0.85, 1], normal: [0.33, 0.55, 0.9], harsh: [0.2, 0.3, 0.7] };
  const SPOT = ({ x, y }) => `${x}:${y}`, SIDES = Object.keys(Rooms.SIDES);

  /** Cases du trajet, puis des détours : { spots, links } ; `links` : paires de cases reliées. Rend null si le tirage se bloque. */
  function plan({ rooms, path }, { die, pick }) {
    const inside = ({ x, y }) => x >= 0 && y >= 0 && x < Rooms.BOARD && y < Rooms.BOARD, taken = new Set(), around = ({ x, y }) => SIDES.map(side => ({ x: x + Rooms.STEP[side][0], y: y + Rooms.STEP[side][1] })).filter(at => inside(at) && !taken.has(SPOT(at)));
    const edge = { x: pick([0, Rooms.BOARD - 1]), y: die(Rooms.BOARD) - 1 }, start = die(2) === 1 ? edge : { x: edge.y, y: edge.x };
    const spots = [start], links = [];
    taken.add(SPOT(start));
    const join = (from, to) => { taken.add(SPOT(to)); spots.push(to); links.push([from, to]); };
    while (spots.length < path) { const free = around(spots.at(-1)); if (!free.length) return null; join(spots.at(-1), pick(free)); }
    const end = spots.at(-1);
    while (spots.length < rooms) {
      const open = spots.filter(spot => spot !== end && around(spot).length);
      if (!open.length) return null;
      const from = pick(open);
      join(from, pick(around(from)));
    }
    return { spots, links, start, end };
  }

  /**
   * Tire un donjon : { board, theme }, ou null si le thème est inconnu. `creatures`, `items` : Maps du SRD ; `levels` : niveaux des héros.
   * La salle finale se ferme par un levier, toujours dans une salle que l'on atteint avant.
   */
  function draw({ theme, size = 'medium', mood = 'normal', levers = true, traps = true, creatures, items, levels, random = Math.random }) {
    const key = theme || Object.keys(THEMES)[Math.floor(random() * Object.keys(THEMES).length)];
    if (!Object.hasOwn(THEMES, key) || !Object.hasOwn(SIZES, size) || !Object.hasOwn(MOODS, mood)) return null;
    const die = n => 1 + Math.floor(random() * n), pick = list => list[Math.floor(random() * list.length)], set = THEMES[key], shape = SIZES[size];
    let drawn = null;
    while (!drawn) drawn = plan(shape, { die, pick });
    const { spots, links, start, end } = drawn, path = spots.slice(0, shape.path), degree = spot => links.filter(link => link.includes(spot)).length;
    const sideOf = (from, to) => SIDES.find(side => from.x + Rooms.STEP[side][0] === to.x && from.y + Rooms.STEP[side][1] === to.y), lineOf = ([from, to]) => Rooms.SIDES[sideOf(from, to)](from);

    // --- Salles : aucune deux fois
    const left = new Set([...set.rooms, ...set.ways]), take = list => { const able = list.filter(id => left.has(id)), id = pick(able.length ? able : [...left]); left.delete(id); return id; };
    const rooms = new Map([[end, take(set.ends)], [start, take(set.ways)]]);
    for (const spot of spots) if (!rooms.has(spot)) rooms.set(spot, take(path.includes(spot) && random() < 0.25 ? set.ways : set.rooms));
    const has = (spot, kind) => [...Rooms.devicesOf(Rooms.roomOf({}, rooms.get(spot))).keys()].filter(name => Rooms.deviceOf(name) === kind);
    const give = (spot, kind) => { if (!has(spot, kind).length) rooms.set(spot, Rooms.equip(rooms.get(spot), [...Rooms.extrasOf(rooms.get(spot)), kind])); return has(spot, kind)[0]; };

    // --- Passages : tout ce qui n'est pas relié est fermé
    const gates = {}, linked = new Set(links.map(lineOf));
    for (const spot of spots) for (const other of spots) { const side = sideOf(spot, other); if (side && !linked.has(Rooms.SIDES[side](spot))) gates[Rooms.SIDES[side](spot)] = 'closed'; }
    const border = SIDES.filter(side => { const x = start.x + Rooms.STEP[side][0], y = start.y + Rooms.STEP[side][1]; return x < 0 || y < 0 || x >= Rooms.BOARD || y >= Rooms.BOARD; });
    gates[Rooms.SIDES[pick(border)](start)] = 'open';
    for (const link of links) if (random() < 0.35) gates[lineOf(link)] = 'door';
    const last = lineOf(links.find(link => link[1] === end)), devices = new Map(spots.map(spot => [spot, {}])), sides = spots.filter(spot => !path.includes(spot));
    gates[last] = 'door';
    let vault = null;
    if (levers) {
      const leaves = sides.filter(spot => degree(spot) === 1);
      // À partir de huit salles, un détour se ferme aussi, tant qu'il en reste un pour le premier levier.
      if (shape.rooms > 5 && sides.length > 1 && leaves.length) vault = pick(leaves);
      const near = sides.filter(spot => spot !== vault), hidden = near.length ? pick(near) : pick(path.slice(1, -1));
      const shut = (line, spot) => { gates[line] = 'locked'; devices.get(spot)[give(spot, 'lever')] = { door: line }; };
      shut(last, hidden);
      if (vault) shut(lineOf(links.find(link => link[1] === vault)), pick(spots.filter(spot => ![start, end, vault, hidden].includes(spot))));
    }
    // Une boucle, parfois : jamais vers la fin, ni vers une salle fermée.
    const loops = spots.flatMap(spot => spots.filter(other => ![spot, other].some(one => one === end || one === vault) && ['E', 'S'].includes(sideOf(spot, other))).map(other => lineOf([spot, other]))).filter(line => gates[line] === 'closed');
    if (shape.rooms > 5 && loops.length && random() < 0.6) gates[pick(loops)] = 'open';

    // --- Coffres et habitants
    for (const spot of sides) if (spot === vault || random() < 0.65) give(spot, 'chest');
    give(end, 'chest');
    const people = new Map(), populate = (spot, difficulty) => {
      const shaped = Rooms.roomOf({}, rooms.get(spot)), group = levels.length ? Dwellers.draw({ room: shaped, catalogue: creatures, levels, difficulty, random, fits: spans => Rooms.fits(shaped, spans) }) : null;
      if (group) people.set(spot, { creatures: group });
      return Boolean(group);
    };
    for (const spot of spots) {
      has(spot, 'chest').slice(0, 2).forEach((name, at) => { devices.get(spot)[name] = { loot: Dwellers.drawLoot({ catalogue: items, levels, random, rich: spot === end && !at }) }; });
      if (spot === start) continue;
      const luck = random(), [none, low, moderate] = MOODS[mood];
      if (spot === end) { if (!populate(spot, 'high')) populate(spot, 'moderate'); } else if (luck >= none) populate(spot, luck < low ? 'low' : luck < moderate ? 'moderate' : 'high');
    }

    // --- Pièges : dans les passages, jamais à l'entrée
    const hidden = {}, ways = links.map(lineOf);
    if (traps) for (let more = shape.traps - die(2) + 1; more > 0 && ways.length; more--) hidden[ways.splice(die(ways.length) - 1, 1)[0]] = { kind: pick(Rooms.TRAPS), at: die(8) - 1 };

    const board = { rooms: spots.map(spot => ({ id: rooms.get(spot), ...spot, turn: die(4) - 1, devices: devices.get(spot), ...(people.has(spot) && { dwellers: people.get(spot) }) })), gates, traps: hidden };
    return { board: Rooms.readBoard(board), theme: key, start, end };
  }
  return { THEMES, SIZES, MOODS, draw };
});
