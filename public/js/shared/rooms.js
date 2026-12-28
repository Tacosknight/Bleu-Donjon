'use strict';

// Salles toutes faites : catalogue, plateau d'assemblage, murs et dessin. Le serveur crée la carte avec ce code, le navigateur en tire l'aperçu.
// Une salle tient dans un module de 24 cases sur 24, avec une ouverture de deux cases au milieu de chaque côté.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map-art'));
  else root.Rooms = factory(root.MapArt);
})(typeof self !== 'undefined' ? self : this, Art => {
  const { INK, PLAN, LINE, range, box, disc, barrel, rock, cracks, pillar, outline, sheet } = Art;
  const MODULE = 24, BOARD = 4, GAP = [11, 12];
  const CATEGORIES = { A: 'Circulation', B: 'Forteresse', C: 'Services', D: 'Ruines et cryptes', E: 'Temples et savoir', F: 'Grottes et mines', G: 'Énigmes', I: 'Extérieurs' };

  // --- Mobilier. Chaque meuble : son dessin, ses cases, et ce qu'il arrête : 'H' pions et vue, 'L' pions seulement, '.' ou rien : rien. ---
  const item = (art, stops = '', ...cells) => ({ art, stops, cells });
  const rect = (x, y, w, h) => range(h).flatMap(dy => range(w).map(dx => [x + dx, y + dy]));
  const inset = (x, y, w, h, by = 0.1, more) => box(x + by, y + by, w - 2 * by, h - 2 * by, more);
  const fire = (x, y) => disc(x, y, 0.36, 'fill="#fff"') + `<path d="M${x} ${y - 0.24}q.26.2.12.4q-.12.12-.24 0q-.14-.2.12-.4Z" fill="${INK}"/>`;
  const column = (x, y) => item(inset(x, y, 2, 2, 0.12) + disc(x + 1, y + 1, 0.72, `fill="${INK}"`), 'H', ...rect(x, y, 2, 2));
  const crate = (x, y) => item(inset(x, y, 1, 1, 0.08) + `<path d="M${x + 0.1} ${y + 0.1}l.8.8M${x + 0.9} ${y + 0.1}l-.8.8"/>`, 'L', [x, y]);
  const cask = (x, y) => item(barrel(x + 0.5, y + 0.5), 'L', [x, y]);
  const sack = (x, y) => item(`<path d="M${x + 0.2} ${y + 0.85}q-.2-.5.18-.62l-.08-.13h.4l-.08.13q.38.12.18.62Z"/>`, 'L', [x, y]);
  const bench = (x, y, w, h) => item(inset(x, y, w, h, 0.2) + (h > w ? range(h - 1).map(at => `<path d="M${x + 0.2} ${y + at + 1}h${w - 0.4}"/>`) : range(w - 1).map(at => `<path d="M${x + at + 1} ${y + 0.2}v${h - 0.4}"/>`)).join(''), 'L', ...rect(x, y, w, h));
  const desk = (x, y, w, h) => item(inset(x, y, w, h) + `<path d="M${x + 0.35} ${y + 0.35}h${Math.min(1, w - 0.7)}M${x + 0.35} ${y + 0.6}h${Math.min(0.7, w - 0.7)}"/>`, 'L', ...rect(x, y, w, h));
  /** Étagère pleine de livres ou de bocaux : on ne voit pas à travers. */
  const shelf = (x, y, w, h) => item(inset(x, y, w, h, 0.08) + (h > w
    ? `<path d="M${x + w / 2} ${y + 0.08}v${h - 0.16}"/>` + range(h * 3 - 1).map(at => `<path d="M${x + 0.08} ${y + (at + 1) / 3}h${w - 0.16}" stroke-width=".04"/>`).join('')
    : `<path d="M${x + 0.08} ${y + h / 2}h${w - 0.16}"/>` + range(w * 3 - 1).map(at => `<path d="M${x + (at + 1) / 3} ${y + 0.08}v${h - 0.16}" stroke-width=".04"/>`).join('')), 'H', ...rect(x, y, w, h));
  const rack = (x, y, w) => item(inset(x, y, w, 1, 0.15) + range(w * 2 - 1).map(at => `<path d="M${x + 0.5 + at / 2} ${y - 0.15}v1.2M${x + 0.38 + at / 2} ${y + 0.1}h.24"/>`).join(''), 'L', ...rect(x, y, w, 1));
  const tomb = (x, y, w, h) => item(inset(x, y, w, h, 0.08) + inset(x, y, w, h, 0.26) + disc(x + w / 2, y + 0.75, 0.24) + `<path d="M${x + w / 2 - 0.36} ${y + 1.2}h.72l-.12 ${h - 1.9}h-.48Z"/>`, 'L', ...rect(x, y, w, h));
  const plinth = (x, y, sign) => item(inset(x, y, 1, 1, 0.08) + `<path d="${sign(x + 0.5, y + 0.5, 0.26)}"/>`, 'L', [x, y]);
  const booth = (x, y) => item(inset(x, y, 2, 2, 0.06) + `<path d="M${x + 0.06} ${y + 0.06}l1.88 1.88M${x + 1.94} ${y + 0.06}l-1.88 1.88"/>` + disc(x + 1, y + 1, 0.16, `fill="${INK}"`), 'H', ...rect(x, y, 2, 2));
  const stall = (x, y, w, h) => item(inset(x, y, w, h, 0.06) + range((w + h) * 2 - 1).map(at => {
    const d = (at + 1) / 2, a = [x + Math.min(d, w), y + Math.max(0, d - w)], b = [x + Math.max(0, d - h), y + Math.min(d, h)];
    return `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke-width=".05"/>`;
  }).join(''), 'L', ...rect(x, y, w, h));
  /** Gravats ou rochers sur des cases entières : tirage fixe, pour une image toujours identique. */
  const rubble = (...cells) => item(cells.map(([x, y]) => {
    const roll = n => ((Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453) % 1 + 1) % 1;
    return rock(x + 0.38 + roll(1) * 0.2, y + 0.4 + roll(2) * 0.2, 0.34 + roll(3) * 0.14) + rock(x + 0.72, y + 0.74, 0.16 + roll(4) * 0.12);
  }).join(''), 'H', ...cells);
  const river = (x, y, w, h) => item(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PLAN}" stroke="${INK}"/>` + range(h - 1).map(at => `<path stroke="#fff" d="M${x + 0.15 + (at % 2) * 0.4} ${y + at + 1}q.32-.25.64 0t.64 0"/>`).join(''), 'L', ...rect(x, y, w, h));
  const bridge = (x, y, w, h) => item(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>` + range(w * 2 - 1).map(at => `<path d="M${x + (at + 1) / 2} ${y}v${h}" stroke-width=".05"/>`).join('') + `<path d="M${x - 0.2} ${y}h${w + 0.4}M${x - 0.2} ${y + h}h${w + 0.4}" stroke-width=".13"/>`, '.', ...rect(x, y, w, h));
  const drawn = (...art) => item(art.join(''));

  // Signes gravés, sans rapport avec une écriture ou une religion existante.
  const SIGNS = [
    (x, y, r) => `M${x} ${y - r}L${x + r} ${y + r * 0.8}H${x - r}Z`, (x, y, r) => `M${x - r} ${y}q${r}${-1.4 * r} ${2 * r} 0M${x - r} ${y + r * 0.5}q${r}${-1.4 * r} ${2 * r} 0`,
    (x, y, r) => `M${x - r} ${y - r}H${x + r}V${y + r}M${x - r} ${y - r}V${y + r}`, (x, y, r) => `M${x} ${y - r}V${y + r}M${x - r} ${y - r * 0.5}L${x} ${y}L${x + r} ${y - r * 0.5}`,
    (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0M${x} ${y - r}V${y + r}`, (x, y, r) => `M${x - r} ${y + r}L${x} ${y - r}L${x + r} ${y + r}M${x - r} ${y - r * 0.2}H${x + r}`
  ];
  const ring = (x, y, r, count, make) => range(count).map(at => { const a = (at * 2 * Math.PI) / count; return make(x + Math.cos(a) * r, y + Math.sin(a) * r, at, a); }).join('');
  const spokes = (x, y, from, to, count) => ring(x, y, 1, count, (_x, _y, _at, a) => `<path d="M${x + Math.cos(a) * from} ${y + Math.sin(a) * from}L${x + Math.cos(a) * to} ${y + Math.sin(a) * to}"/>`);
  /** Coins rognés d'un cœur qui commence à la case `n`. */
  const cut = (n, ...rows) => rows.flatMap((width, dy) => range(width).flatMap(dx => [[n + dx, n + dy], [23 - n - dx, n + dy], [n + dx, 23 - n - dy], [23 - n - dx, 23 - n - dy]]));

  /** `size` : côté du cœur ; `cut` : cases du cœur rendues au mur ; `lights` : lumières de nuit, [x, y, portée en cases]. */
  const ROOMS = {
    A01: {
      name: 'Vestibule de pierre', category: 'A', size: 12, about: 'Deux bancs, un seuil gravé, quatre braseros. Le centre reste dégagé.',
      play: 'Accueil, inspection des traces et choix de direction.', variant: 'Entrée effondrée, cendres ou guirlandes.',
      items: [bench(8, 14, 1, 3), bench(15, 14, 1, 3), bench(8, 8, 1, 2), bench(15, 8, 1, 2), drawn(disc(12, 12, 1.7), disc(12, 12, 1.45), ring(12, 12, 1.05, 4, (x, y, n) => `<path d="${SIGNS[n](x, y, 0.2)}"/>`), disc(12, 12, 0.3)),
        drawn(cracks(8.6, 11.8, 30), cracks(16, 12.4, 200))],
      lights: [[6.6, 6.6, 7], [17.4, 6.6, 7], [6.6, 17.4, 7], [17.4, 17.4, 7]]
    },
    A02: {
      name: 'Carrefour aux quatre arches', category: 'A', size: 12, cut: cut(6, 3, 2, 1), about: 'Quatre arches et une dalle de repère au croisement.',
      play: 'Orientation, carte gravée ou indice vers une aile.', variant: 'Signalétique de guilde ou marques de craie.',
      items: [drawn(...[0, 90, 180, 270].map(a => `<g transform="rotate(${a} 12 12)"><path d="M10.4 6.1v.9h.6v-.9M13 6.1v.9h.6v-.9M11 7Q12 5.9 13 7"/><path d="M12 8.6l.5.7h-.3v.8h-.4v-.8h-.3Z" fill="${INK}"/></g>`),
        `<path d="M12 10.3L13.7 12L12 13.7L10.3 12Z"/>`, disc(12, 12, 0.5), ...[45, 135, 225, 315].map((a, n) => `<g transform="rotate(${a} 12 12)"><path d="${SIGNS[n + 1](12, 7.6, 0.3)}"/></g>`))],
      lights: [[7.6, 9.6, 8], [16.4, 14.4, 8]]
    },
    A03: {
      name: 'Galerie des colonnes', category: 'A', size: 16, about: 'Deux allées séparées par des piliers ; la traversée centrale est libre.',
      play: 'Couvert léger, observation, rencontre de patrouille.', variant: 'Colonnes brisées ou sculptures.',
      items: [[11, 6], [11, 9], [11, 13], [11, 16]].map(([x, y]) => column(x, y)).concat([[7, 7], [7, 15], [16, 7], [16, 15]].map(([x, y]) => item(pillar(x, y) + inset(x, y, 1, 1, 0.02), 'H', [x, y])),
        drawn(...[4, 19.4].flatMap(x => [6, 9, 14, 17].map(y => box(x + (x < 9 ? 0.1 : -0.1), y, 0.6, 0.9))), cracks(9.4, 12, 15), cracks(15, 11.6, 190))),
      lights: [[4.6, 4.6, 8], [19.4, 4.6, 8], [4.6, 19.4, 8], [19.4, 19.4, 8]]
    },
    A06: {
      name: 'Passage partiellement effondré', category: 'A', size: 16, cut: [[4, 4], [5, 4], [4, 5], [19, 19], [18, 19], [19, 18], [19, 4], [4, 19]], about: 'Deux amas de gravats décalés ; un chemin sinueux passe entre eux.',
      play: 'Fouille, contournement, indice d’un effondrement ancien.', variant: 'Gravats de bois, neige ou terre.',
      items: [rubble([6, 7], [7, 6], [7, 7], [8, 6], [8, 7], [9, 6], [9, 7], [10, 7], [11, 6], [11, 7], [12, 7], [8, 8]), rubble([11, 16], [12, 16], [12, 17], [13, 16], [13, 17], [14, 17], [15, 16], [15, 17], [16, 16], [16, 17], [17, 16], [15, 15]),
        drawn(rock(6.4, 6.4, 0.22), rock(13.4, 8.5, 0.24), rock(10.4, 8.5, 0.18), rock(10.5, 15.4, 0.2), rock(17.7, 18.4, 0.24), rock(5.6, 13.6, 0.18), cracks(8.4, 11, 20), cracks(14.6, 11.4, -35), cracks(8, 16.4, 70), cracks(16.8, 9.4, 120), cracks(12.6, 13.4, 200))],
      lights: [[18.4, 5.4, 9], [5.4, 18.4, 9]]
    },
    B01: {
      name: 'Corps de garde', category: 'B', size: 16, about: 'Deux guérites au nord, une table de contrôle et des râteliers au sud.',
      play: 'Parlementer, se dissimuler, contrôler une patrouille.', variant: 'Poste abandonné ou garde en activité.',
      items: [booth(7, 7), booth(15, 7), desk(7, 15, 3, 1), rack(5, 19, 4), rack(15, 19, 4), crate(17, 15), crate(16, 15), cask(17, 16),
        drawn(disc(7.6, 14.5, 0.24), disc(9.4, 14.5, 0.24), disc(8.5, 16.6, 0.24), `<path d="M10.2 9.6h3.6M10.2 14.4h3.6" stroke-dasharray=".3 .25"/>`)],
      lights: [[4.6, 4.6, 8], [19.4, 4.6, 8], [8.5, 15.4, 7]]
    },
    C02: {
      name: 'Grenier et réserve', category: 'C', size: 12, about: 'Des étagères au centre, des caisses et des sacs contre les murs.',
      play: 'Collecte de provisions, indices de pillage, cache temporaire.', variant: 'Cellier, grenier à grain ou dépôt de charbon.',
      items: [shelf(11, 8, 2, 3), shelf(11, 13, 2, 3), crate(8, 8), crate(8, 9), crate(9, 8), cask(15, 8), cask(15, 9), sack(6, 16), sack(6, 17), sack(7, 17), crate(17, 17), crate(16, 17), cask(17, 16), cask(15, 14), cask(8, 14), sack(8, 15)],
      lights: [[8.6, 6.5, 7], [15.4, 17.4, 7]]
    },
    D01: {
      name: 'Crypte à sarcophages', category: 'D', size: 16, about: 'Des rangées de sarcophages, et un croisement clair au milieu.',
      play: 'Examiner des épitaphes, trouver un indice ou une présence.', variant: 'Tombes intactes, profanées ou fleuries.',
      items: [tomb(11, 6, 2, 4), tomb(11, 14, 2, 4), tomb(7, 7, 2, 3), tomb(15, 7, 2, 3), tomb(7, 14, 2, 3), tomb(15, 14, 2, 3),
        drawn(...[4.1, 19.1].flatMap(x => [7, 9, 14, 16].map(y => box(x, y, 0.8, 1.2) + disc(x + 0.4, y + 0.6, 0.2))), cracks(7.4, 12, 0), cracks(14.4, 11.8, 160))],
      lights: [[4.6, 4.6, 6], [19.4, 19.4, 6], [10, 12, 5]]
    },
    E02: {
      name: 'Salle du rituel', category: 'E', size: 16, cut: cut(4, 2, 1), about: 'Un cercle cérémoniel infranchissable, à contourner, et trois pupitres.',
      play: 'Observer, interrompre ou compléter un rituel.', variant: 'Cercle de sel, runes, cristaux.',
      items: [item(disc(12, 12, 2.9) + disc(12, 12, 2.6) + disc(12, 12, 1.6) + ring(12, 12, 2.1, 12, (x, y, n) => `<path d="${SIGNS[n % 6](x, y, 0.2)}"/>`) + `<path d="M12 10.4L13.6 12L12 13.6L10.4 12Z"/>` + disc(12, 12, 0.45) + spokes(12, 12, 0.45, 1.1, 8), 'L',
        ...rect(9, 9, 6, 6).filter(([x, y]) => Math.hypot(x - 11.5, y - 11.5) < 3.4)), desk(7, 6, 1, 1), desk(17, 17, 1, 1), desk(6, 17, 1, 1),
        drawn(ring(12, 12, 3.5, 8, (x, y) => disc(x, y, 0.13, `fill="${INK}"`)))],
      lights: [[12, 12, 8], [5.6, 7.4, 5], [18.4, 16.6, 5]]
    },
    E04: {
      name: 'Bibliothèque', category: 'E', size: 20, about: 'De hauts rayonnages séparent deux galeries ; une coupure les relie au milieu.',
      play: 'Chercher une information, parler à un lecteur, suivre une piste.', variant: 'Bibliothèque de cour ou dépôt interdit.',
      items: [shelf(11, 4, 2, 7), shelf(11, 13, 2, 7), ...[5, 8].flatMap(y => [shelf(5, y, 4, 1), shelf(15, y, 4, 1)]), ...[15, 18].flatMap(y => [shelf(5, y, 4, 1), shelf(15, y, 4, 1)]), desk(5, 11, 2, 1), desk(17, 12, 2, 1), desk(20, 20, 2, 2), desk(2, 20, 2, 2),
        drawn(disc(6, 12.5, 0.24), disc(18, 11.5, 0.24), disc(4.6, 21, 0.24), disc(19.4, 21, 0.24))],
      lights: [[6.6, 11.5, 8], [18.6, 12.5, 8], [9.4, 2.6, 8], [14.6, 21.4, 8]]
    },
    F03: {
      name: 'Rivière souterraine', category: 'F', size: 20, cut: cut(2, 4, 2, 1, 1).concat([[2, 8], [2, 15], [21, 7], [21, 16], [21, 17], [6, 2], [17, 21]]), about: 'Une rivière coupe la grotte ; trois ponts fixes la franchissent.',
      play: 'Franchissement, repérage du courant, objets échoués.', variant: 'Eau calme, canal salé ou ravin sec.',
      items: [river(11, 2, 2, 20), bridge(11, 2, 2, 2), bridge(11, 11, 2, 2), bridge(11, 20, 2, 2), rubble([6, 6], [7, 6], [6, 7]), rubble([17, 16], [16, 17], [17, 17]), rubble([17, 6]), rubble([6, 17]),
        drawn(rock(9.4, 5.4, 0.3), rock(14.4, 8.6, 0.32), rock(9.6, 15.8, 0.26), rock(14.6, 18.6, 0.3), rock(4.4, 9.4, 0.26), rock(19.4, 14.6, 0.28), rock(8, 19.4, 0.2), rock(16.4, 4.2, 0.22), cracks(5.6, 12, 10), cracks(18, 10, 80), cracks(8.4, 9.6, 140))],
      lights: [[8.6, 11.4, 9], [15.6, 4.6, 7], [15.6, 19.4, 7]]
    },
    G01: {
      name: 'Salle des dalles à symboles', category: 'G', size: 16, about: 'Une mosaïque de dalles gravées, à plat, et quatre socles d’indices.',
      play: 'Reproduire une suite de symboles.', variant: 'Dalles à couleurs, constellations ou runes.',
      items: [drawn(range(4).flatMap(y => range(4).map(x => inset(8 + x * 2, 8 + y * 2, 2, 2, 0.08) + `<path d="${SIGNS[[0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 3, 0, 1, 2][y * 4 + x]](9 + x * 2, 9 + y * 2, 0.5)}"/>`)).join(''), box(7.75, 7.75, 8.5, 8.5)),
        plinth(6, 6, SIGNS[0]), plinth(17, 6, SIGNS[3]), plinth(6, 17, SIGNS[4]), plinth(17, 17, SIGNS[1])],
      lights: [[4.6, 10, 7], [19.4, 14, 7], [14, 4.6, 7], [10, 19.4, 7]]
    },
    I01: {
      name: 'Place de marché', category: 'I', size: 20, cut: [...rect(2, 2, 3, 1), ...rect(19, 20, 3, 2), ...rect(20, 2, 2, 2), ...rect(2, 21, 2, 1)], about: 'Quatre groupes d’étals autour d’une place pavée, entre des façades.',
      play: 'Commerce, foule, rumeurs, filature.', variant: 'Marché animé ou désert nocturne.',
      items: [stall(5, 5, 4, 2), stall(5, 8, 2, 2), crate(8, 8), cask(8, 9), stall(15, 5, 4, 2), stall(17, 8, 2, 2), cask(15, 8), stall(5, 17, 4, 2), stall(5, 14, 2, 2), crate(8, 15), crate(8, 14), stall(15, 17, 4, 2), stall(17, 14, 2, 2), sack(15, 15), sack(15, 14),
        drawn(disc(12, 12, 2.6), disc(12, 12, 1.3), spokes(12, 12, 1.3, 2.6, 16), disc(12, 12, 0.4))],
      lights: [[10.4, 8.4, 8], [13.6, 15.6, 8], [2.6, 9.6, 7], [21.4, 14.4, 7]]
    }
  };
  for (const [id, room] of Object.entries(ROOMS)) {
    const start = (MODULE - room.size) / 2, core = n => n >= start && n < MODULE - start;
    const grid = range(MODULE).map(y => range(MODULE).map(x => (core(x) && core(y)) || GAP.includes(x) || GAP.includes(y) ? '.' : '#'));
    for (const [x, y] of room.cut || []) grid[y][x] = '#';
    for (const { stops, cells } of room.items) if (stops) for (const [x, y] of cells) grid[y][x] = stops;
    Object.assign(room, { id, start, grid });
  }

  // --- Plateau ---------------------------------------------------------------------------------
  // { rooms: [{ id, x, y, turn }], gates: { 'h:x:y' | 'v:x:y': 'closed' | 'open' | 'door' | 'locked' } }
  // `h:x:y` : la ligne au-dessus de la case (x, y) ; `v:x:y` : la ligne à sa gauche. Sans réglage : ouvert entre deux salles, fermé ailleurs.
  const GATES = ['closed', 'open', 'door', 'locked'];
  const SIDES = { N: ({ x, y }) => `h:${x}:${y}`, E: ({ x, y }) => `v:${x + 1}:${y}`, S: ({ x, y }) => `h:${x}:${y + 1}`, W: ({ x, y }) => `v:${x}:${y}` };
  const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const roomAt = (board, x, y) => board.rooms.find(room => room.x === x && room.y === y) || null;
  const beside = (board, room, side) => roomAt(board, room.x + STEP[side][0], room.y + STEP[side][1]);
  const gateOf = (board, room, side) => board.gates[SIDES[side](room)] || (beside(board, room, side) ? 'open' : 'closed');

  const isSpot = n => Number.isInteger(n) && n >= 0 && n < BOARD;
  /** Lecture stricte d'un plateau reçu ou enregistré. Rend null s'il est illisible. */
  function readBoard(input) {
    if (!Array.isArray(input?.rooms) || !input.rooms.length || input.rooms.length > BOARD * BOARD) return null;
    const rooms = [];
    for (const room of input.rooms) {
      if (!room || typeof room.id !== 'string' || !Object.hasOwn(ROOMS, room.id) || !isSpot(room.x) || !isSpot(room.y) || ![0, 1, 2, 3].includes(room.turn)) return null;
      if (rooms.some(other => other.x === room.x && other.y === room.y)) return null;
      rooms.push({ id: room.id, x: room.x, y: room.y, turn: room.turn });
    }
    const gates = {}, board = { rooms, gates };
    for (const room of rooms) for (const side of Object.keys(SIDES)) {
      const key = SIDES[side](room), gate = input.gates && Object.hasOwn(input.gates, key) ? input.gates[key] : undefined;
      if (gate === undefined) continue;
      if (!GATES.includes(gate)) return null;
      if (gate !== (beside(board, room, side) ? 'open' : 'closed')) gates[key] = gate;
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
    const grid = range(rows).map(() => Array(columns).fill('#')), lights = [], rooms = [], entries = [], doors = [], open = new Set();
    for (const placed of board.rooms) {
      const room = ROOMS[placed.id], ox = (placed.x - left) * MODULE, oy = (placed.y - top) * MODULE;
      for (const y of range(MODULE)) for (const x of range(MODULE)) { const [tx, ty] = turnCell(x, y, placed.turn); grid[oy + ty][ox + tx] = room.grid[y][x]; }
      for (const side of Object.keys(SIDES)) {
        const gate = gateOf(board, placed, side), flat = side === 'N' || side === 'S', far = side === 'S' || side === 'E';
        // Côté fermé : le couloir est rebouché jusqu'à la salle.
        if (gate === 'closed') { for (const n of range(room.start)) for (const g of GAP) { const d = far ? MODULE - 1 - n : n; grid[oy + (flat ? d : g)][ox + (flat ? g : d)] = '#'; } continue; }
        const edge = far ? MODULE : 0, line = flat ? [ox + GAP[0], oy + edge, ox + GAP[1] + 1, oy + edge] : [ox + edge, oy + GAP[0], ox + edge, oy + GAP[1] + 1];
        const outside = !beside(board, placed, side);
        if (outside) { const inside = far ? MODULE - room.start - 1 : room.start + 1; entries.push(flat ? { x: ox + 12, y: oy + inside } : { x: ox + inside, y: oy + 12 }); open.add(line.join()); }
        if (gate !== 'open' && (outside || side === 'N' || side === 'W')) doors.push({ line, locked: gate === 'locked' });
      }
      for (const [x, y, reach] of room.lights) { const [tx, ty] = turnPoint(x, y, placed.turn); lights.push({ x: ox + tx, y: oy + ty, reach }); }
      rooms.push({ ...placed, ox, oy, name: room.name });
    }
    const kindAt = ([x, y]) => grid[y]?.[x] || '#', inGate = new Set([...open].flatMap(key => { const [a, b, c, d] = key.split(',').map(Number); return a === c ? range(d - b).map(n => `v${a},${b + n}`) : range(c - a).map(n => `h${a + n},${b}`); }));
    const walls = outline(columns, rows, (a, b) => {
      const one = kindAt(a), two = kindAt(b);
      if (one === two || inGate.has(`${a[0] === b[0] ? 'h' : 'v'}${b[0]},${b[1]}`)) return null;
      const pair = one + two;
      if (pair.includes('#')) return pair.includes('H') ? null : 'wall';
      return pair.includes('H') ? 'wall' : 'low';
    });
    return { columns, rows, grid, walls, doors, lights, rooms, entries };
  }

  /** Dessin de la carte. `cell` : pixels par case ; `doors` : avec les portes, que la carte dessine d'habitude elle-même. */
  function draw(map, { cell = 40, id = 'rooms-hatch', attributes = '', clear = false, doors = false } = {}) {
    const art = map.rooms.map(({ id: key, ox, oy, turn }) => `<g transform="translate(${ox} ${oy})${turn ? ` rotate(${turn * 90} 12 12)` : ''}">${ROOMS[key].items.map(entry => entry.art).join('')}${ROOMS[key].lights.map(([x, y]) => fire(x, y)).join('')}</g>`).join('');
    const leaves = doors ? map.doors.map(({ line: [x1, y1, x2, y2], locked }) => box(x1 - (x1 === x2 ? 0.45 : 0), y1 - (y1 === y2 ? 0.45 : 0), x2 - x1 || 0.9, y2 - y1 || 0.9, `fill="${locked ? INK : '#fff'}" stroke-width=".2"`)).join('') : '';
    // Contour épais des vrais murs ; un obstacle bas garde le trait de son dessin.
    const lines = map.walls.filter(wall => wall[4] === 'wall' && !furniture(map, wall));
    return sheet({ columns: map.columns, rows: map.rows, cell, id, attributes, clear, lines, art: art + leaves, isFloor: (x, y) => map.grid[y][x] !== '#' });
  }
  /** Bord d'un meuble haut : son dessin suffit. */
  function furniture(map, [x1, y1, x2]) {
    const sides = x1 === x2 ? [[x1 - 1, y1], [x1, y1]] : [[x1, y1 - 1], [x1, y1]];
    return !sides.some(([x, y]) => (map.grid[y]?.[x] || '#') === '#');
  }
  /** Aperçu d'une salle seule, ses quatre côtés ouverts. */
  const single = (id, turn = 0, gate = 'open') => ({ rooms: [{ id, x: 0, y: 0, turn }], gates: Object.fromEntries(Object.values(SIDES).map(key => [key({ x: 0, y: 0 }), gate])) });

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
  /** Ce qui mérite un avertissement : 'entry' (aucune entrée), 'split' (salles sans lien), 'locked' (salle derrière une porte verrouillée). */
  function warnings(board) {
    if (!board.rooms.length) return [];
    const list = [], entry = (room, gates) => Object.keys(SIDES).some(side => !beside(board, room, side) && gates.includes(gateOf(board, room, side)));
    const starts = board.rooms.filter(room => entry(room, ['open', 'door', 'locked']));
    if (!starts.length) list.push('entry');
    if (reach(board, board.rooms[0], gate => gate !== 'closed').size < board.rooms.length) list.push('split');
    else {
      const easy = board.rooms.filter(room => entry(room, ['open', 'door'])), from = easy.length ? easy : [board.rooms[0]];
      if ((starts.length && !easy.length) || new Set(from.flatMap(room => [...reach(board, room, gate => gate === 'open' || gate === 'door')])).size < board.rooms.length) list.push('locked');
    }
    return list;
  }
  return { ROOMS, CATEGORIES, MODULE, BOARD, GATES, SIDES, STEP, LINE, roomAt, beside, gateOf, readBoard, build, draw, single, crossed, warnings };
});
