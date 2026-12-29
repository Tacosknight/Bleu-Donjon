'use strict';

// Catalogue des salles toutes faites. Une salle tient dans un module de 24 cases sur 24 ; ses deux cases du milieu, de chaque côté, restent libres.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map-art'), require('./room-furniture'));
  else root.RoomList = factory(root.MapArt, root.RoomFurniture);
})(typeof self !== 'undefined' ? self : this, (Art, Furniture) => {
  const { INK, PLAN, LINE, range, box, disc, rock, cracks, claws, boat } = Art, { SIGNS, rect, inset, ring, spokes, put, drawn } = Furniture;
  const CATEGORIES = { A: 'Circulation', B: 'Forteresse', C: 'Services', D: 'Ruines et cryptes', E: 'Temples et savoir', F: 'Grottes et mines', G: 'Énigmes', H: 'Lieux sociaux', I: 'Extérieurs', J: 'Prisons et trésors', K: 'Palais et intérieurs' };

  const [column, crate, cask, sack, bench, desk, shelf, tomb, booth, stall, river, bridge] = ['column', 'crate', 'cask', 'sack', 'bench', 'desk', 'shelf', 'tomb', 'booth', 'stall', 'river', 'bridge'].map(kind => (...at) => put(kind, ...at));
  const rack = (x, y, w) => put('rack', x, y, w), plinth = (x, y, sign) => put('plinth', x, y, 1, 1, 0, sign);
  /** Plusieurs meubles d'un même type, d'une case ou à leur taille proposée. */
  const all = (kind, ...spots) => spots.map(spot => put(kind, ...spot));
  const rubble = (...cells) => { const parts = all('rubble', ...cells); return { art: parts.map(part => part.art).join(''), stops: 'H', cells, pieces: parts.flatMap(part => part.pieces) }; };
  /** Coins rognés d'un cœur qui commence à la case `n`. */
  const cut = (n, ...rows) => rows.flatMap((width, dy) => range(width).flatMap(dx => [[n + dx, n + dy], [23 - n - dx, n + dy], [n + dx, 23 - n - dy], [23 - n - dx, 23 - n - dy]]));

  /** Les mêmes cases dans les quatre coins du module. */
  const four = (...cells) => cells.flatMap(([x, y]) => [[x, y], [23 - x, y], [x, 23 - y], [23 - x, 23 - y]]);

  /** `puzzles` : énigmes de la salle, jouables avec ses pièces (voir puzzles.js) ;
   * `size` : côté du cœur ; `cut` : cases du cœur rendues au mur ; `lights` : lumières de nuit, [x, y, portée en cases], sans feu dessiné si elles viennent du ciel ('sky'). */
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
      items: [[11, 6], [11, 9], [11, 13], [11, 16]].map(([x, y]) => column(x, y)).concat([[7, 7], [7, 15], [16, 7], [16, 15]].map(at => put('pillar', ...at)),
        drawn(...[4, 19.4].flatMap(x => [6, 9, 14, 17].map(y => box(x + (x < 9 ? 0.1 : -0.1), y, 0.6, 0.9))), cracks(9.4, 12, 15), cracks(15, 11.6, 190))),
      lights: [[4.6, 4.6, 8], [19.4, 4.6, 8], [4.6, 19.4, 8], [19.4, 19.4, 8]]
    },
    A04: {
      name: 'Rotonde au puits', category: 'A', size: 16, cut: four([7, 4], [4, 7], [7, 5], [5, 7]), about: 'Un puits cerclé de pierre au centre ; on en fait le tour, avec une alcôve dans chaque coin.',
      play: 'Écouter, sonder la profondeur, examiner les traces.', variant: 'Puits sec, scellé ou rempli d’eau.',
      items: [drawn(disc(12, 12, 4.6, `stroke="${LINE}"`), disc(12, 12, 3.3, `stroke="${LINE}"`), ring(12, 12, 1, 20, (_x, _y, _n, a) => `<path stroke="${LINE}" d="M${12 + Math.cos(a) * 3.3} ${12 + Math.sin(a) * 3.3}L${12 + Math.cos(a) * 4.6} ${12 + Math.sin(a) * 4.6}"/>`)),
        put('well', 10, 10, 4), plinth(4, 4, SIGNS[1]), plinth(19, 4, SIGNS[3]), bench(4, 19, 2, 1), cask(19, 19), cask(18, 19), drawn(cracks(8, 14.8, 30), cracks(16.6, 9.4, 200))],
      lights: [[5.5, 5.5, 6], [18.5, 5.5, 6], [5.5, 18.2, 6], [18.5, 18.2, 6]]
    },
    A05: {
      name: 'Palier d’escalier', category: 'A', size: 12, about: 'Un escalier dans un angle ; les quatre passages restent au même niveau.',
      play: 'Passer à un autre étage, ou seulement traverser.', variant: 'Escalier de bois, échelle ou trappe.',
      items: [put('stairs', 13, 6, 5, 3), bench(6, 16, 3, 1), crate(16, 17), cask(17, 17), crate(17, 16), put('pillar', 7, 7), drawn(`<path d="M14.2 9.7h2.4l-.4-.3M16.6 9.7l-.4.3"/>`, cracks(8.6, 13.4, 40), cracks(9.4, 9, 150))],
      lights: [[6.5, 10, 7], [17.5, 14, 7]]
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
    B02: {
      name: 'Armurerie', category: 'B', size: 16, about: 'Des râteliers au centre, ouverts au milieu ; étagères et coffres contre les murs.',
      play: 'Fouiller, se ravitailler avec votre accord, combattre entre les râteliers.', variant: 'Armes de bois, ou réserves pillées.',
      items: [...all('rack', [11, 6, 4, 1, 1], [12, 6, 4, 1, 3], [11, 14, 4, 1, 1], [12, 14, 4, 1, 3]), shelf(4, 6, 1, 4), shelf(19, 6, 1, 4), shelf(4, 14, 1, 4), shelf(19, 14, 1, 4),
        ...all('chest', [6, 4], [7, 4], [16, 19], [17, 19]), rack(15, 4, 3), rack(6, 19, 3), put('table', 7, 8, 2, 1), put('anvil', 16, 15)],
      lights: [[4.5, 4.5, 8], [19.5, 19.5, 8], [9.5, 12, 6]]
    },
    B03: {
      name: 'Caserne et dortoir', category: 'B', size: 16, about: 'Des lits au centre et le long des murs ; deux allées et un croisement libres.',
      play: 'Surprendre une relève, trouver un journal, interroger un occupant.', variant: 'Dortoir de recrues ou quartier de mercenaires.',
      items: [...all('bed', [11, 6], [12, 6], [11, 8], [12, 8], [11, 14], [12, 14], [11, 16], [12, 16]), ...[5, 7, 9, 14, 16, 18].flatMap(y => all('bed', [4, y, 1, 2, 3], [18, y, 1, 2, 1])),
        ...all('chest', [4, 4], [5, 4], [4, 6], [4, 8], [4, 15], [4, 17], [19, 6], [19, 8], [19, 15], [19, 17]), rack(6, 4, 3), desk(15, 4, 2, 1)],
      lights: [[8, 8, 7], [16, 16, 7], [4.5, 12, 5]]
    },
    B04: {
      name: 'Salle des cartes', category: 'B', size: 16, about: 'Une grande table des cartes ; on en fait le tour, entre des panneaux de messages.',
      play: 'Lire un itinéraire, repérer un objectif, négocier un passage.', variant: 'Carte navale, plan de mine ou carte politique.',
      items: [put('maptable', 9, 9, 6, 6), ...all('stool', [8, 10], [8, 13], [15, 10], [15, 13], [10, 8], [13, 8], [10, 15], [13, 15]), desk(4, 4, 2, 1), desk(18, 19, 2, 1), shelf(4, 15, 1, 4), shelf(19, 5, 1, 4), put('chest', 4, 19), put('chest', 19, 4),
        drawn(...[[6.4, 4.1], [14.4, 4.1], [7.4, 19.3], [14.6, 19.3]].map(([x, y]) => box(x, y, 2.2, 0.6) + `<path stroke-width=".04" d="M${x + 0.3} ${y + 0.2}h.6M${x + 0.3} ${y + 0.4}h.4M${x + 1.2} ${y + 0.2}h.6M${x + 1.2} ${y + 0.4}h.5"/>`))],
      lights: [[4.6, 7.5, 8], [19.4, 16.5, 8]]
    },
    B05: {
      name: 'Cour d’entraînement', category: 'B', size: 20, about: 'Des mannequins, des cibles et des armes de bois dans les coins ; le milieu reste libre.',
      play: 'S’exercer, défier quelqu’un, répondre à l’attaque d’une patrouille.', variant: 'Cour en plein air ou salle d’escrime.',
      items: [drawn(disc(12, 12, 3.6, 'stroke-dasharray=".5 .3"'), `<path d="M11 10.4h2M11 13.6h2"/>`), ...all('dummy', [4, 4], [7, 4], [4, 7], [7, 7]), ...all('target', [15, 2], [17, 2], [19, 2]), put('bench', 15, 8, 5, 1), rack(3, 21, 4), shelf(2, 15, 1, 4), rack(5, 17, 3), bench(15, 21, 5, 1), bench(21, 15, 1, 4), ...all('cask', [21, 21], [21, 20]), put('chest', 17, 17), crate(16, 17),
        drawn(...[15.5, 17.5, 19.5].map(x => `<path stroke="${PLAN}" stroke-dasharray=".2 .25" d="M${x} 3.3V7.7"/>`))],
      lights: [[2.6, 2.6, 8], [21.4, 6.5, 8], [2.6, 20.4, 8], [19.5, 19.5, 8]]
    },
    B06: {
      name: 'Salle des officiers', category: 'B', size: 16, about: 'Un bureau, une table des cartes et un coffre de documents dans les coins ; le croisement reste libre.',
      play: 'Trouver un renseignement, négocier, s’infiltrer.', variant: 'Quartier général désert ou réunion de commandement.',
      items: [put('rug', 4, 4, 6, 5), desk(5, 6, 3, 2), put('armchair', 6, 5), put('chest', 4, 4), shelf(4, 9, 1, 2), put('maptable', 15, 6, 4, 3), ...all('stool', [14, 7], [16, 5], [17, 9], [19, 7]), shelf(15, 4, 4, 1), put('bed', 4, 16, 1, 2, 3), put('screen', 6, 16), put('chest', 4, 19), rack(6, 19, 3), desk(16, 16, 2, 1), put('stool', 16, 17), shelf(19, 15, 1, 4), ...all('chest', [16, 19], [17, 19])],
      lights: [[8.5, 5.5, 7], [14.5, 4.5, 7], [8.5, 17.5, 7], [15, 18, 7]]
    },
    C01: {
      name: 'Cuisine médiévale', category: 'C', size: 16, about: 'Des tables de préparation au centre, des foyers contre les murs, des provisions dans les coins.',
      play: 'Se cacher, demander de l’aide, voir ce que mangent les habitants.', variant: 'Cuisine d’auberge ou réfectoire de monastère.',
      items: [put('table', 11, 6, 2, 4), put('table', 11, 14, 2, 4), put('hearth', 4, 6, 1, 4), put('hearth', 19, 14, 1, 3), put('cauldron', 5, 7), put('cauldron', 18, 15), shelf(14, 4, 4, 1), shelf(6, 19, 4, 1),
        ...all('sack', [4, 18], [4, 19], [5, 19]), cask(19, 4), cask(19, 5), cask(18, 4), crate(19, 18), crate(19, 19), crate(18, 19), put('cauldron', 4, 14), put('counter', 19, 7, 1, 3)],
      lights: [[5.6, 9.6, 8], [18.4, 13.4, 8]]
    },
    C02: {
      name: 'Grenier et réserve', category: 'C', size: 12, about: 'Des étagères au centre, des caisses et des sacs contre les murs.',
      play: 'Collecte de provisions, indices de pillage, cache temporaire.', variant: 'Cellier, grenier à grain ou dépôt de charbon.',
      items: [shelf(11, 8, 2, 3), shelf(11, 13, 2, 3), crate(8, 8), crate(8, 9), crate(9, 8), cask(15, 8), cask(15, 9), sack(6, 16), sack(6, 17), sack(7, 17), crate(17, 17), crate(16, 17), cask(17, 16), cask(15, 14), cask(8, 14), sack(8, 15)],
      lights: [[8.6, 6.5, 7], [15.4, 17.4, 7]]
    },
    C03: {
      name: 'Forge', category: 'C', size: 16, about: 'Le foyer et les enclumes au centre ; les outils et les réserves contre les murs.',
      play: 'Réparer, fabriquer, couvrir ses pas par le bruit.', variant: 'Forge froide et abandonnée, ou atelier actif.',
      items: [put('hearth', 9, 9, 6, 3), put('anvil', 9, 14), put('anvil', 14, 14), cask(11, 14), cask(12, 14), put('table', 4, 6, 1, 4), rack(6, 4, 3), rack(15, 4, 3), shelf(19, 14, 1, 4), crate(4, 18), crate(4, 19), crate(5, 19), ...all('sack', [18, 19], [19, 19]), put('table', 7, 19, 3, 1),
        drawn(`<path d="M15.1 9.6l1.5-.5v2.4l-1.5-.5ZM16.6 10.3h.6M15.6 9.45v1.7M16.1 9.3v2"/>`, cracks(8, 16.6, 20))],
      lights: [[12, 13, 9], [4.6, 4.6, 6], [19.4, 6.5, 6]]
    },
    C04: {
      name: 'Citerne', category: 'C', size: 16, cut: cut(4, 2, 1), about: 'Un bassin profond entouré d’un quai sec, avec quatre vannes.',
      play: 'Gérer l’eau, fouiller les berges, suivre les conduites.', variant: 'Citerne vide, ou eau stagnante.',
      items: [put('pool', 8, 8, 8, 8), ...all('valve', [4, 8], [19, 15], [8, 19], [15, 4]),
        drawn(`<path stroke-width=".16" stroke="${INK}" d="M5 8.5h3M19 15.5h-3M8.5 19v-3M15.5 5v3"/>`, cracks(6, 13.6, 70), cracks(17.4, 9.6, 200))],
      lights: [[4.6, 14.4, 7], [19.4, 9.6, 7]]
    },
    C05: {
      name: 'Lavoir', category: 'C', size: 16, about: 'Un grand bassin au centre, des bancs et des paniers sur les côtés ; on en fait le tour.',
      play: 'Traverser, rencontrer des habitants, examiner les objets lavés.', variant: 'Lavoir devenu bassin d’alchimie.',
      items: [put('pool', 8, 9, 8, 6), bench(4, 6, 1, 4), bench(4, 14, 1, 4), bench(19, 6, 1, 4), bench(19, 14, 1, 4), ...all('cask', [5, 7], [5, 16], [18, 8], [18, 15]), put('table', 6, 4, 3, 1), put('table', 15, 19, 3, 1), put('cauldron', 19, 4), put('cauldron', 4, 19), ...all('pillar', [4, 4], [19, 19]),
        drawn(...[[14, 5.2], [6, 17.8]].map(([x, y]) => `<path d="M${x} ${y}h4"/>` + range(3).map(n => `<path stroke="${PLAN}" d="M${x + 0.4 + n * 1.2} ${y}v.9h.8v-.9"/>`).join('')), cracks(17, 11.6, 200))],
      lights: [[9.6, 5, 7], [14.4, 18.4, 7], [18.4, 5.4, 6], [5.6, 18.6, 6]]
    },
    C06: {
      name: 'Infirmerie', category: 'C', size: 16, about: 'Des lits et des paravents sur les bords, des remèdes en réserve, l’allée du milieu libre.',
      play: 'Soigner, questionner un blessé, trouver des remèdes.', variant: 'Hôpital de siège ou dispensaire de campagne.',
      items: [...all('bed', [4, 4], [6, 4], [8, 4], [15, 4], [17, 4], [19, 4], [4, 18, 1, 2, 2], [6, 18, 1, 2, 2], [8, 18, 1, 2, 2], [15, 18, 1, 2, 2], [17, 18, 1, 2, 2], [19, 18, 1, 2, 2]),
        ...all('screen', [5, 4], [7, 4], [16, 4], [18, 4], [5, 18], [7, 18], [16, 18], [18, 18]), shelf(4, 8, 1, 3), shelf(19, 13, 1, 3), put('table', 7, 8, 2, 1), put('lab', 15, 15, 2, 1), cask(4, 14), put('chest', 19, 9)],
      lights: [[6, 9.5, 7], [18, 14.5, 7], [14.5, 9.5, 6]]
    },
    D01: {
      name: 'Crypte à sarcophages', category: 'D', size: 16, about: 'Des rangées de sarcophages, et un croisement clair au milieu.',
      play: 'Examiner des épitaphes, trouver un indice ou une présence.', variant: 'Tombes intactes, profanées ou fleuries.',
      items: [tomb(11, 6, 2, 4), tomb(11, 14, 2, 4), tomb(7, 7, 2, 3), tomb(15, 7, 2, 3), tomb(7, 14, 2, 3), tomb(15, 14, 2, 3),
        drawn(...[4.1, 19.1].flatMap(x => [7, 9, 14, 16].map(y => box(x, y, 0.8, 1.2) + disc(x + 0.4, y + 0.6, 0.2))), cracks(7.4, 12, 0), cracks(14.4, 11.8, 160))],
      lights: [[4.6, 4.6, 6], [19.4, 19.4, 6], [10, 12, 5]]
    },
    D02: {
      name: 'Ossuaire', category: 'D', size: 12, about: 'Deux amas d’ossements décalés et des niches contre les murs ; le chemin serpente entre eux.',
      play: 'Identifier un symbole, chercher un objet, sentir un lieu macabre.', variant: 'Ossements rangés ou dispersés.',
      items: [put('bones', 9, 8, 4, 2), put('bones', 11, 14, 4, 2), put('bones', 6, 6, 2, 2), put('bones', 16, 16, 2, 2), put('bones', 6, 15, 1, 3), put('bones', 17, 6, 1, 3), plinth(6, 9, SIGNS[4]), plinth(17, 14, SIGNS[1]),
        drawn(...[[8.6, 6.05], [14.4, 6.05], [8.6, 17.35], [14, 17.35]].map(([x, y]) => box(x, y, 1.4, 0.6) + disc(x + 0.4, y + 0.3, 0.16) + disc(x + 1, y + 0.3, 0.16)), cracks(8.2, 12.6, 20), cracks(15.6, 11.4, 200))],
      lights: [[7.5, 13.5, 7], [16.4, 10.4, 7]]
    },
    D03: {
      name: 'Mausolée', category: 'D', size: 16, about: 'Un grand sarcophage sur une estrade, gardé par quatre statues.',
      play: 'Rendre hommage, suivre un rite, chercher un secret.', variant: 'Tombe d’un chevalier, d’un roi ou d’un érudit.',
      items: [put('dais', 8, 8, 8, 8), put('tomb', 10, 9, 4, 6), ...all('statue', [4, 4], [18, 4], [4, 18], [18, 18]), ...all('flowers', [4, 7, 1, 2], [19, 15, 1, 2]),
        drawn(...[4.1, 19.1].flatMap(x => [9.4, 13.4].map(y => box(x, y, 0.8, 1.2) + disc(x + 0.4, y + 0.6, 0.2))), cracks(7, 16.8, 10), cracks(17, 7.4, 180))],
      lights: [[8.6, 8.6, 6], [15.4, 8.6, 6], [8.6, 15.4, 6], [15.4, 15.4, 6]]
    },
    D04: {
      name: 'Hall aux statues', category: 'D', size: 20, about: 'Une sculpture monumentale au centre, des statues et des plaques gravées dans les coins.',
      play: 'Lire les postures, comprendre une civilisation ancienne.', variant: 'Statues intactes ou têtes manquantes.',
      items: [put('dais', 7, 7, 10, 10), put('statue', 9, 9, 6), ...all('statue', [3, 3], [19, 3], [3, 19], [19, 19], [3, 7], [19, 15], [15, 3], [7, 19]), plinth(6, 4, SIGNS[1]), plinth(17, 19, SIGNS[2]), plinth(4, 17, SIGNS[3]), plinth(19, 6, SIGNS[5]), rubble([4, 15], [18, 8]),
        drawn(cracks(5.6, 12, 0), cracks(18, 11.6, 160), cracks(9, 18.4, 60), cracks(14.8, 6, 220), rock(5.4, 15.6, 0.2), rock(17.6, 8.8, 0.18))],
      lights: [[7.5, 7.5, 8], [16.5, 16.5, 8], [16.5, 7.5, 8], [7.5, 16.5, 8]]
    },
    D05: {
      name: 'Chantier archéologique', category: 'D', size: 16, about: 'Deux fosses de fouille bien délimitées, et des tables d’étude dans les autres coins.',
      play: 'Fouiller, lire des fragments, parler à un chercheur.', variant: 'Fouilles clandestines ou mission officielle.',
      items: [put('pit', 5, 5, 5, 5), put('pit', 14, 14, 5, 5), put('table', 15, 6, 3, 2), put('stool', 16, 8), ...all('crate', [19, 4], [18, 4], [19, 5]), plinth(14, 4, SIGNS[2]), desk(5, 16, 2, 1), put('stool', 5, 17), rack(4, 19, 3), ...all('sack', [4, 14], [9, 19]), cask(8, 19), rubble([4, 4], [19, 13]),
        drawn(`<path d="M8.4 15.6l1.2 1.4M8.2 16.8q.9-1.4 2-1.4"/>`, rock(10.6, 7.4, 0.18), rock(13.4, 16.6, 0.2), rock(17.4, 12.8, 0.16), cracks(8, 12.8, 10))],
      lights: [[14.5, 9.4, 8], [9.4, 14.5, 8]]
    },
    D06: {
      name: 'Salle du plafond brisé', category: 'D', size: 20, cut: [...cut(2, 2, 1), [2, 8], [21, 15], [8, 21], [15, 2]], about: 'Deux îlots de pierres tombées ; la lumière descend par une brèche au milieu.',
      play: 'Repérer une sortie par le haut, explorer la ruine, craindre une embuscade.', variant: 'Racines, herbes folles ou pluie sous la brèche.',
      items: [drawn(`<path stroke="${PLAN}" stroke-dasharray=".4 .25" d="M9.6 10.2L11.4 9.2L13.6 9.6L15 11.2L14.6 13.6L12.8 14.8L10.4 14.4L9 12.6Z"/>`, ring(12, 12, 1, 9, (_x, _y, _n, a) => `<path stroke="${LINE}" d="M${12 + Math.cos(a) * 1} ${12 + Math.sin(a) * 1}L${12 + Math.cos(a) * 2} ${12 + Math.sin(a) * 2}"/>`)),
        rubble([8, 5], [9, 5], [7, 6], [8, 6], [9, 6], [10, 6], [6, 7], [7, 7], [8, 7], [9, 7], [10, 7], [7, 8], [8, 8], [9, 8]), rubble([15, 18], [14, 18], [16, 17], [15, 17], [14, 17], [13, 17], [17, 16], [16, 16], [15, 16], [14, 16], [13, 16], [16, 15], [15, 15], [14, 15]),
        ...all('tree', [17, 5, 2], [4, 16, 2]), column(4, 5), column(18, 17), drawn(rock(11.4, 5.6, 0.2), rock(5.4, 9.4, 0.24), rock(18.6, 14.4, 0.24), rock(12.6, 18.6, 0.2), rock(16, 9.4, 0.18), rock(8, 14.6, 0.2), cracks(6.6, 13.6, 30), cracks(17, 9.8, 210), ...[[6.6, 15.6], [16.4, 7.6], [7, 18.6]].map(([x, y]) => `<path stroke-width=".05" d="M${x} ${y}q-.1-.4-.3-.5M${x} ${y}v-.6M${x} ${y}q.1-.4.3-.5"/>`))],
      lights: [[12, 12, 10, 'sky'], [4.5, 4.5, 6], [19.5, 19.5, 6]]
    },
    E01: {
      name: 'Chapelle', category: 'E', size: 16, about: 'Un autel contre le mur, à l’écart des portes, et des bancs en quatre groupes.',
      play: 'Se recueillir, parler à un officiant, découvrir un texte.', variant: 'Chapelle lumineuse, déserte ou désacralisée.',
      items: [put('dais', 14, 4, 6, 3), put('altar', 15, 4, 4, 1), bench(6, 6, 4, 1), bench(6, 8, 4, 1), bench(14, 8, 4, 1), ...[14, 16, 18].flatMap(y => [bench(6, y, 4, 1), bench(14, y, 4, 1)]), put('pillar', 4, 4), put('pillar', 4, 19), put('pillar', 19, 19), desk(19, 9, 1, 1),
        drawn(`<path stroke="${PLAN}" d="M4.05 7.2h.3v1.6h-.3M4.05 15.2h.3v1.6h-.3M19.95 7.2h-.3v1.6h.3M19.95 15.2h-.3v1.6h.3"/>`)],
      lights: [[14.5, 5.6, 7], [19.4, 5.6, 7], [4.6, 12, 6], [19.4, 14, 6]]
    },
    E02: {
      name: 'Salle du rituel', category: 'E', size: 16, cut: cut(4, 2, 1), about: 'Un cercle cérémoniel infranchissable, à contourner, et trois pupitres.',
      play: 'Observer, interrompre ou compléter un rituel.', variant: 'Cercle de sel, runes, cristaux.',
      items: [put('circle', 9, 9), desk(7, 6, 1, 1), desk(17, 17, 1, 1), desk(6, 17, 1, 1),
        drawn(ring(12, 12, 3.5, 8, (x, y) => disc(x, y, 0.13, `fill="${INK}"`)))],
      lights: [[12, 12, 8], [5.6, 7.4, 5], [18.4, 16.6, 5]]
    },
    E03: {
      name: 'Laboratoire d’alchimie', category: 'E', size: 16, about: 'Deux paillasses au centre, des armoires et des cornues autour.',
      play: 'Identifier une substance, manipuler un appareil, chercher une recette.', variant: 'Laboratoire en ordre, ou potion renversée.',
      items: [put('lab', 11, 6, 2, 4), put('lab', 11, 14, 2, 4), shelf(4, 5, 1, 5), shelf(19, 14, 1, 5), shelf(6, 4, 3, 1), shelf(15, 19, 3, 1), put('lab', 19, 5, 1, 4), put('lab', 4, 15, 1, 4), ...all('cauldron', [15, 4], [16, 4], [7, 19]), put('hearth', 4, 19, 2, 1), desk(7, 7, 2, 1), cask(16, 15), cask(17, 15),
        drawn(`<path stroke="${PLAN}" d="M15 8.4q.5-.6 1.2-.2t1.2.5q.4.6-.4.9t-1.3-.1q-1-.3-.7-1.1Z"/>`, disc(17.9, 8.9, 0.14, `stroke="${PLAN}"`), disc(15.2, 9.9, 0.1, `stroke="${PLAN}"`))],
      lights: [[4.5, 13.4, 7], [19.5, 10.4, 7], [8, 18, 6]]
    },
    E04: {
      name: 'Bibliothèque', category: 'E', size: 20, about: 'De hauts rayonnages séparent deux galeries ; une coupure les relie au milieu.',
      play: 'Chercher une information, parler à un lecteur, suivre une piste.', variant: 'Bibliothèque de cour ou dépôt interdit.',
      items: [shelf(11, 4, 2, 7), shelf(11, 13, 2, 7), ...[5, 8].flatMap(y => [shelf(5, y, 4, 1), shelf(15, y, 4, 1)]), ...[15, 18].flatMap(y => [shelf(5, y, 4, 1), shelf(15, y, 4, 1)]), desk(5, 11, 2, 1), desk(17, 12, 2, 1), desk(20, 20, 2, 2), desk(2, 20, 2, 2),
        drawn(disc(6, 12.5, 0.24), disc(18, 11.5, 0.24), disc(4.6, 21, 0.24), disc(19.4, 21, 0.24))],
      lights: [[6.6, 11.5, 8], [18.6, 12.5, 8], [9.4, 2.6, 8], [14.6, 21.4, 8]]
    },
    E05: {
      name: 'Observatoire', category: 'E', size: 16, cut: cut(4, 3, 1, 1), about: 'Un grand télescope au centre, des cartes du ciel aux murs ; on en fait le tour.',
      play: 'Lire un alignement, comprendre une date, observer un phénomène.', variant: 'Observatoire ouvert au ciel ou dôme souterrain.',
      items: [put('telescope', 9, 9, 6), desk(5, 6, 1, 2), desk(16, 18, 2, 1), put('stool', 6, 6), put('stool', 16, 17), shelf(14, 4, 3, 1), shelf(7, 19, 3, 1), put('chest', 18, 6), plinth(5, 17, SIGNS[4]),
        drawn(disc(12, 12, 4.4, `stroke="${PLAN}" stroke-dasharray=".1 .5"`), ...[[7.4, 4.1], [4.1, 13.6], [19.3, 8.6], [14.8, 19.3]].map(([x, y], n) => { const [w, h] = n % 3 ? [0.6, 1.9] : [1.9, 0.6]; return box(x, y, w, h) + [[0.2, 0.3], [0.5, 0.6], [0.8, 0.35]].map(([a, b]) => disc(x + w * a, y + h * b, 0.07, `fill="${INK}"`)).join('') + `<path stroke-width=".04" d="M${x + w * 0.2} ${y + h * 0.3}L${x + w * 0.5} ${y + h * 0.6}L${x + w * 0.8} ${y + h * 0.35}"/>`; }))],
      lights: [[6.5, 8.6, 7], [17.5, 15.4, 7], [16.4, 6.5, 6], [7.6, 17.5, 6]]
    },
    E06: {
      name: 'Salle du portail', category: 'E', size: 16, about: 'Une grande dalle gravée, à plat, entre quatre colonnes ; on marche dessus sans gêne.',
      play: 'Activer un portail si vous le voulez, déchiffrer ses destinations.', variant: 'Portail éteint, miroir magique ou cercle de voyage.',
      items: [put('portal', 8, 8, 8), ...all('column', [6, 5], [16, 5], [6, 17], [16, 17]), plinth(4, 8, SIGNS[0]), plinth(19, 8, SIGNS[2]), plinth(4, 15, SIGNS[3]), plinth(19, 15, SIGNS[5]), desk(9, 4, 1, 1), shelf(14, 19, 2, 1), drawn(cracks(6.4, 14.4, 40), cracks(17.6, 9.6, 220))],
      lights: [[4.6, 4.6, 7], [19.4, 4.6, 7], [4.6, 19.4, 7], [19.4, 19.4, 7]]
    },
    F01: {
      name: 'Grotte à stalactites', category: 'F', size: 20, cut: cut(2, 5, 3, 1, 1).concat([[2, 9], [2, 14], [21, 8], [21, 15], [8, 2], [9, 2], [14, 21], [15, 21], [16, 2], [7, 21]]), about: 'Deux massifs rocheux décalés dans une grotte irrégulière ; le chemin les contourne.',
      play: 'Se cacher, repérer une créature ou des traces.', variant: 'Grotte sèche, calcaire ou glacée.',
      items: [...all('stalagmite', [6, 7, 3], [9, 7, 1], [9, 8, 2], [7, 6, 1], [15, 14, 3], [13, 14, 2], [14, 16, 1], [16, 17, 1], [17, 6, 2], [5, 16, 2], [19, 9, 1], [4, 13, 1], [15, 5, 1], [8, 18, 1]),
        drawn(rock(10.4, 11, 0.2), rock(13.4, 12.6, 0.2), rock(18.6, 12.4, 0.24), rock(5.4, 11, 0.22), rock(9.4, 4.4, 0.24), rock(14.8, 19.4, 0.22), cracks(7, 13.6, 20), cracks(16.8, 10.6, 200), cracks(11.6, 17.4, 90), disc(13.6, 8.8, 0.5, 'stroke-width=".04"'), disc(13.6, 8.8, 0.25, 'stroke-width=".04"'))],
      lights: [[12.5, 5.5, 8], [10.5, 17.5, 8]]
    },
    F02: {
      name: 'Forêt de champignons', category: 'F', size: 20, cut: cut(2, 3, 2, 1).concat([[2, 7], [21, 16], [8, 21], [15, 2], [16, 2], [2, 17]]), about: 'Des champignons géants autour d’une clairière.',
      play: 'Identifier une espèce, fouiller, contourner un nuage de spores.', variant: 'Champignons lumineux, comestibles ou desséchés.',
      items: [...all('mushroom', [5, 5, 3], [8, 3, 2], [3, 8, 2], [8, 7, 1], [16, 5, 3], [14, 3, 1], [19, 8, 2], [15, 8, 1], [5, 16, 3], [3, 14, 1], [8, 19, 2], [8, 15, 1], [16, 16, 3], [14, 19, 2], [19, 14, 2], [14, 15, 2]),
        drawn(...[[10.2, 10.4], [13.8, 13.4], [9.6, 13.8], [14.2, 9.8], [12, 7], [6.6, 12.4], [17.6, 11.6], [11.4, 17]].map(([x, y]) => disc(x, y, 0.16) + disc(x + 0.36, y + 0.16, 0.1) + disc(x + 0.12, y - 0.32, 0.08, `fill="${INK}"`)), cracks(9.4, 11.8, 30), cracks(14.6, 11.8, 190))],
      lights: [[9.5, 9.5, 8], [14.5, 13.5, 8], [18.5, 12.5, 6]]
    },
    F03: {
      name: 'Rivière souterraine', category: 'F', size: 20, cut: cut(2, 4, 2, 1, 1).concat([[2, 8], [2, 15], [21, 7], [21, 16], [21, 17], [6, 2], [17, 21]]), about: 'Une rivière coupe la grotte ; trois ponts fixes la franchissent.',
      play: 'Franchissement, repérage du courant, objets échoués.', variant: 'Eau calme, canal salé ou ravin sec.',
      items: [river(11, 2, 2, 20), bridge(11, 2, 2, 2), bridge(11, 11, 2, 2), bridge(11, 20, 2, 2), rubble([6, 6], [7, 6], [6, 7]), rubble([17, 16], [16, 17], [17, 17]), rubble([17, 6]), rubble([6, 17]),
        drawn(rock(9.4, 5.4, 0.3), rock(14.4, 8.6, 0.32), rock(9.6, 15.8, 0.26), rock(14.6, 18.6, 0.3), rock(4.4, 9.4, 0.26), rock(19.4, 14.6, 0.28), rock(8, 19.4, 0.2), rock(16.4, 4.2, 0.22), cracks(5.6, 12, 10), cracks(18, 10, 80), cracks(8.4, 9.6, 140))],
      lights: [[8.6, 11.4, 9], [15.6, 4.6, 7], [15.6, 19.4, 7]]
    },
    F04: {
      name: 'Mine à galeries', category: 'F', size: 16, cut: [[4, 4], [5, 4], [4, 5], [19, 4], [19, 5], [4, 19], [4, 18], [19, 19], [18, 19], [4, 9], [19, 14], [15, 4], [8, 19]], about: 'Des piliers de roche soutiennent deux galeries sur rails.',
      play: 'Suivre le filon, parler à des mineurs, transporter une charge.', variant: 'Mine en activité ou abandonnée.',
      items: [...all('rails', [7, 5, 1, 14], [16, 5, 1, 14]), column(11, 7), column(11, 15), rubble([11, 9], [12, 6], [11, 14], [12, 17]), ...all('cart', [7, 6], [16, 16]), ...all('crate', [5, 17], [5, 18]), cask(18, 5), cask(18, 6), rubble([5, 6], [18, 17]),
        drawn(`<path d="M9.2 7.4l1.2 1.4M9 8.6q.9-1.4 2-1.4M13.6 16l1 1.3M13.3 17q1-1.3 1.9-1.1"/>`, cracks(5.8, 14.6, 40), cracks(17.8, 9.4, 220), rock(9.4, 13.6, 0.18), rock(14.4, 10, 0.2))],
      lights: [[9.5, 5.6, 7], [14.5, 18.4, 7]]
    },
    F05: {
      name: 'Géode cristalline', category: 'F', size: 16, cut: cut(4, 3, 1, 1).concat([[4, 9], [19, 14], [14, 4], [9, 19]]), about: 'Un énorme cristal au centre, des éclats tout autour ; le chemin en fait le tour.',
      play: 'Examiner les cristaux, écouter leurs résonances, en récolter avec votre accord.', variant: 'Cristaux bleus, ambrés ou inertes.',
      items: [put('crystal', 9, 9, 6), ...all('crystal', [5, 6, 2], [16, 5, 1], [17, 6, 1], [17, 16, 2], [6, 17, 1], [7, 18, 1], [5, 14, 1], [18, 9, 1]),
        drawn(...[[8, 8, 20], [16, 8.4, 80], [7.6, 15.6, 140], [16, 15.8, 200], [12.6, 6, 50], [11.2, 17.8, 100]].map(([x, y, turn]) => `<path stroke="${PLAN}" transform="rotate(${turn} ${x} ${y})" d="M${x} ${y - 0.4}l.2.4l-.2.4l-.2-.4Z"/>`), cracks(7, 11.8, 20), cracks(17.4, 12.4, 200))],
      lights: [[8, 7, 8], [16, 17, 8]]
    },
    F06: {
      name: 'Tanière animale', category: 'F', size: 16, cut: cut(4, 4, 2, 1, 1).concat([[4, 15], [19, 8], [15, 19], [8, 4]]), about: 'Un nid de branchages au centre, des os sur les bords ; on peut le contourner.',
      play: 'Identifier l’occupant, le contourner ou l’apaiser.', variant: 'Tanière vide, repaire de loups ou nid d’un petit monstre.',
      items: [put('nest', 9, 9, 6), put('bones', 6, 6, 2, 1), put('bones', 16, 16, 2, 2), put('bones', 6, 16), rubble([16, 6], [17, 7], [14, 18]), put('stalagmite', 18, 9), put('stalagmite', 5, 8),
        drawn(claws(7, 12.6), claws(16.2, 10), ...[[13.4, 6.4], [14.2, 7.2], [10.4, 17.2], [9.4, 16.6]].map(([x, y]) => disc(x, y, 0.14, `fill="${INK}"`) + [-0.18, 0, 0.18].map(dx => disc(x + dx, y - 0.24, 0.05, `fill="${INK}"`)).join('')), rock(8, 7.8, 0.18), rock(15.6, 14.8, 0.2), cracks(6.4, 13.8, 60))],
      lights: [[15.4, 6.6, 8], [8.4, 17.4, 8]]
    },
    G01: {
      name: 'Salle des dalles à symboles', puzzles: ['slabs'], category: 'G', size: 16, about: 'Une mosaïque de dalles gravées, à plat, et quatre socles d’indices.',
      play: 'Reproduire une suite de symboles.', variant: 'Dalles à couleurs, constellations ou runes.',
      items: [drawn(range(4).flatMap(y => range(4).map(x => inset(8 + x * 2, 8 + y * 2, 2, 2, 0.08) + `<path d="${SIGNS[[0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 3, 0, 1, 2][y * 4 + x]](9 + x * 2, 9 + y * 2, 0.5)}"/>`)).join(''), box(7.75, 7.75, 8.5, 8.5)),
        { ...drawn(), pieces: range(16).map(n => ({ kind: 'slab', x: 8 + (n % 4) * 2, y: 8 + (n >> 2) * 2, w: 2, h: 2, turn: 0, sign: [0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 3, 0, 1, 2][n] })) },
        plinth(6, 6, SIGNS[0]), plinth(17, 6, SIGNS[3]), plinth(6, 17, SIGNS[4]), plinth(17, 17, SIGNS[1])],
      lights: [[4.6, 10, 7], [19.4, 14, 7], [14, 4.6, 7], [10, 19.4, 7]]
    },
    G02: {
      name: 'Galerie du mécanisme à contrepoids', category: 'G', size: 20, about: 'Des engrenages au milieu, en deux groupes ; deux allées et une traversée restent libres.',
      play: 'Lire le mécanisme, déclencher un effet, prendre la voie sûre.', variant: 'Mécanisme arrêté, engrenages visibles.',
      items: [...all('gear', [11, 5, 2], [11, 7, 2], [11, 15, 2], [11, 17, 2]), ...all('gear', [4, 5, 3], [17, 16, 3]), ...all('gear', [7, 6, 1], [16, 17, 1]), column(17, 4), column(5, 18), ...all('valve', [2, 9], [21, 14]), plinth(8, 2, SIGNS[2]), plinth(15, 21, SIGNS[5]), plinth(21, 8, SIGNS[0]), plinth(2, 15, SIGNS[3]), put('chest', 21, 2), put('chest', 2, 21),
        drawn(`<path stroke-width=".12" stroke-dasharray=".28 .16" d="M8 6.5h3M16 17.5h-3M18 6v3h3M6 18v-3h-3M5.5 8v1.5h-2.5M18.5 16v-1.5h2.5"/>`, cracks(9, 12.6, 20), cracks(15, 11.4, 200))],
      lights: [[3, 3, 8], [21, 21, 8], [14.5, 3, 7], [9.5, 21, 7]]
    },
    G03: {
      name: 'Labyrinthe de miroirs', puzzles: ['beam'], category: 'G', size: 16, about: 'Deux parois de miroirs décalées, une source de lumière et cinq miroirs pivotants ; aucun cul-de-sac.',
      play: 'Orienter les miroirs pivotants pour mener le rayon au cristal.', variant: 'Miroirs ternis ou parois de glace.',
      items: [put('mirror', 6, 8, 7), put('mirror', 11, 15, 7), put('mirror', 15, 5, 4, 1, 1), put('mirror', 8, 15, 4, 1, 1), put('mirror', 6, 5, 3), put('mirror', 15, 18, 3), put('mirror', 17, 9, 2), put('mirror', 5, 14, 2), put('emitter', 4, 15, 1, 1, 1), put('receiver', 19, 7), ...all('pivot', [16, 7], [16, 9], [7, 9], [7, 15], [19, 5]), plinth(4, 4, SIGNS[0]), plinth(19, 4, SIGNS[1]), plinth(4, 19, SIGNS[4]), plinth(19, 19, SIGNS[3]),
        drawn(...[[13.6, 4.6, 0], [18.6, 13, 2], [10.4, 19, 5], [5, 10.6, 1]].map(([x, y, n]) => `<path stroke="${PLAN}" d="${SIGNS[n](x, y, 0.28)}"/>`))],
      lights: [[4.6, 6.5, 8], [18.6, 6.5, 8], [5.4, 17.4, 8], [19.4, 16.6, 8]]
    },
    G04: {
      name: 'Salle des balances', puzzles: ['scales'], category: 'G', size: 16, about: 'Une grande balance au centre, des socles tout autour et des inscriptions dans les angles.',
      play: 'Choisir des poids d’après des indices, révéler un compartiment.', variant: 'Balance marchande, judiciaire ou runique.',
      items: [put('scales', 8, 9, 8, 6), ...[[6, 6, 0], [17, 6, 1], [6, 17, 2], [17, 17, 3], [9, 6, 5], [14, 17, 4]].map(([x, y, n]) => plinth(x, y, SIGNS[n])), put('table', 19, 7, 1, 3), put('table', 4, 14, 1, 3), put('chest', 19, 14), put('chest', 4, 9),
        drawn(...[[4.7, 4.7], [19.3, 4.7], [4.7, 19.3], [19.3, 19.3]].map(([x, y], n) => box(x - 0.55, y - 0.55, 1.1, 1.1) + `<path d="${SIGNS[n + 1](x, y, 0.3)}"/>`), cracks(8.2, 16.4, 30))],
      lights: [[4.6, 7.5, 7], [19.4, 16.5, 7], [14.5, 4.6, 7], [9.5, 19.4, 7]]
    },
    G05: {
      name: 'Chambre aux statues tournantes', puzzles: ['statues'], category: 'G', size: 16, about: 'Quatre statues sur des socles ronds ; même tournées, elles ne gênent pas le passage.',
      play: 'Orienter les regards, aligner des signes, obtenir une révélation.', variant: 'Statues d’animaux, gardiens ou totems.',
      items: [drawn(...[[7, 7], [17, 7], [7, 17], [17, 17]].map(([x, y]) => disc(x, y, 1.75) + ring(x, y, 1.6, 12, (px, py) => disc(px, py, 0.05, `fill="${INK}"`)) + `<path stroke="${PLAN}" stroke-dasharray=".25 .3" d="M${x + (x < 12 ? 1.9 : -1.9)} ${y + (y < 12 ? 1.9 : -1.9)}L${x < 12 ? 11 : 13} ${y < 12 ? 11 : 13}"/>`), disc(12, 12, 0.9), `<path d="${SIGNS[4](12, 12, 0.45)}"/>`),
        put('statue', 6, 6, 2, 2, 3), put('statue', 16, 6, 2, 2, 0), put('statue', 6, 16, 2, 2, 2), put('statue', 16, 16, 2, 2, 1), plinth(4, 9, SIGNS[0]), plinth(14, 4, SIGNS[1]), plinth(19, 14, SIGNS[2]), plinth(9, 19, SIGNS[3])],
      lights: [[4.6, 4.6, 7], [19.4, 4.6, 7], [4.6, 19.4, 7], [19.4, 19.4, 7]]
    },
    G06: {
      name: 'Salle des vannes', category: 'G', size: 16, about: 'Un réservoir rond entouré de roues ; l’anneau autour reste toujours sec.',
      play: 'Choisir un niveau d’eau, tourner une vanne, ouvrir un passage.', variant: 'Égout, aqueduc magique ou réservoir d’air.',
      items: [put('fountain', 9, 9, 6), ...all('valve', [4, 7], [4, 16], [19, 7], [19, 16], [7, 4], [16, 4], [7, 19], [16, 19]), plinth(4, 4, SIGNS[1]), plinth(19, 4, SIGNS[2]), plinth(4, 19, SIGNS[3]), plinth(19, 19, SIGNS[5]),
        drawn(...[0, 90, 180, 270].map(turn => `<path transform="rotate(${turn} 12 12)" stroke-width=".14" stroke-dasharray=".5 .18" d="M7.5 5v2.5h2.6v2M16.5 5v2.5h-2.6v2"/>`))],
      lights: [[4.6, 9.6, 7], [19.4, 14.4, 7]]
    },
    H01: {
      name: 'Salle commune d’auberge', category: 'H', size: 20, about: 'Un comptoir sur le côté, des tables par petits groupes, un passage au milieu.',
      play: 'Discuter, recruter, entendre des rumeurs, se reposer.', variant: 'Auberge rustique ou relais de voyageurs.',
      items: [shelf(2, 3, 1, 6), put('counter', 5, 3, 1, 6), ...all('stool', [6, 3], [6, 5], [6, 7]), cask(2, 9), cask(3, 2), cask(2, 2), ...[[15, 4], [19, 4], [15, 8], [4, 15], [8, 15], [4, 19], [15, 15], [19, 15], [15, 19], [19, 19]].flatMap(([x, y]) => [put('roundtable', x, y), ...all('stool', [x - 1, y], [x + 2, y + 1], [x, y + 2], [x + 1, y - 1])].filter(({ cells }) => cells.every(([cx, cy]) => cx > 1 && cy > 1 && cx < 22 && cy < 22))),
        put('hearth', 21, 7, 1, 3), put('stairs', 7, 20, 3, 2)],
      lights: [[19.5, 8.5, 9], [8.5, 4.5, 7], [2.5, 13.5, 7], [17.5, 18, 7]]
    },
    H02: {
      name: 'Refuge souterrain', category: 'H', size: 12, cut: cut(6, 1), about: 'Des lits de camp et des réserves dans les coins.',
      play: 'Se reposer si vous le permettez, échanger des nouvelles, se réorganiser.', variant: 'Cache de contrebandiers ou abri de mineurs.',
      items: [...all('bed', [7, 6], [9, 6], [14, 6], [16, 6]), ...all('bed', [7, 16, 1, 2, 2], [9, 16, 1, 2, 2]), crate(15, 17), crate(16, 17), crate(17, 16), cask(17, 15), ...all('sack', [6, 7], [6, 16]), ...all('stool', [14, 14], [15, 15]), put('chest', 17, 7), put('rug', 13, 13, 3, 3), drawn(cracks(8.8, 12, 20))],
      lights: [[6.5, 9.5, 7], [17.5, 14, 7]]
    },
    H03: {
      name: 'Salle du conseil', category: 'H', size: 16, about: 'Une grande table ronde ; on en fait le tour, sièges compris.',
      play: 'Écouter les factions, débattre, trouver un compromis.', variant: 'Conseil de village, guilde ou assemblée secrète.',
      items: [put('roundtable', 9, 9, 6), ...all('stool', [8, 9], [8, 11], [8, 12], [8, 14], [15, 9], [15, 11], [15, 12], [15, 14], [9, 8], [11, 8], [12, 8], [14, 8], [9, 15], [11, 15], [12, 15], [14, 15]), bench(6, 4, 4, 1), bench(14, 19, 4, 1), bench(4, 14, 1, 4), bench(19, 6, 1, 4), ...all('pillar', [4, 4], [19, 4], [4, 19], [19, 19]), desk(15, 4, 2, 1), shelf(6, 19, 3, 1)],
      lights: [[4.6, 6.5, 8], [19.4, 17.5, 8]]
    },
    H04: {
      name: 'Boutique et comptoir', category: 'H', size: 16, about: 'Des rayons au centre, des vitrines sur les côtés et un comptoir.',
      play: 'Acheter, marchander, questionner le marchand.', variant: 'Poterie, herboristerie ou équipement.',
      items: [shelf(11, 6, 2, 4), shelf(11, 14, 2, 4), ...all('showcase', [4, 6, 1, 4], [4, 14, 1, 4], [19, 14, 1, 4]), put('counter', 16, 6, 1, 4), put('counter', 17, 9, 3, 1), shelf(16, 4, 4, 1), put('stool', 18, 6), stall(6, 4, 3, 1), ...all('cask', [4, 19], [5, 19]), crate(18, 19), crate(19, 19), ...all('sack', [7, 19], [8, 19]), put('chest', 19, 8)],
      lights: [[18.5, 7.5, 8], [4.5, 12, 7], [14.6, 18.4, 7]]
    },
    H05: {
      name: 'Campement', category: 'H', size: 16, cut: cut(4, 2, 1), about: 'Quatre tentes autour d’un croisement libre ; le feu est à l’écart du passage.',
      play: 'Discuter, veiller, se reposer, rencontrer des voyageurs.', variant: 'Camp de pèlerins, d’éclaireurs ou de marchands.',
      items: [put('tent', 5, 5, 3, 3), put('tent', 16, 5, 3, 3), put('tent', 5, 16, 3, 3, 2), put('tent', 16, 16, 3, 3, 2), ...all('stool', [14, 14], [16, 13], [14, 16]), bench(8, 14, 1, 3), ...all('crate', [4, 9], [4, 10]), ...all('sack', [9, 5], [9, 6]), cask(19, 9), put('chest', 19, 14), ...all('tree', [14, 4, 1], [9, 19, 1]),
        drawn(disc(15.5, 14.5, 0.75, 'stroke-dasharray=".3 .16"'), ...[[10.2, 9.4], [13.8, 9], [9.8, 13.4], [4.8, 13.4], [18.8, 11.6]].map(([x, y]) => `<path stroke-width=".05" d="M${x} ${y}q-.1-.4-.3-.5M${x} ${y}v-.6M${x} ${y}q.1-.4.3-.5"/>`))],
      lights: [[15.5, 14.5, 9], [8.5, 9.5, 6]]
    },
    H06: {
      name: 'Salle du tribunal', category: 'H', size: 20, about: 'Une estrade pour le juge, à l’écart des portes, et des bancs en trois groupes.',
      play: 'Enquêter, témoigner, rendre un jugement.', variant: 'Tribunal seigneurial ou audience improvisée.',
      items: [put('dais', 14, 2, 8, 5), put('counter', 15, 4, 6, 1), put('throne', 17, 2), ...all('armchair', [15, 3], [20, 3]), put('bars', 15, 9, 3, 1), put('stool', 16, 8), desk(20, 8, 1, 2), ...[4, 6, 8].map(y => bench(4, y, 5, 1)), ...[15, 17, 19].flatMap(y => [bench(4, y, 5, 1), bench(15, y, 5, 1)]), ...all('pillar', [2, 2], [2, 21], [21, 21]), shelf(5, 2, 4, 1)],
      lights: [[14.5, 5.8, 8], [21.4, 6.4, 8], [2.6, 12, 7], [21.4, 13.6, 7], [9.6, 20.6, 7]]
    },
    I01: {
      name: 'Place de marché', category: 'I', size: 20, cut: [...rect(2, 2, 3, 1), ...rect(19, 20, 3, 2), ...rect(20, 2, 2, 2), ...rect(2, 21, 2, 1)], about: 'Quatre groupes d’étals autour d’une place pavée, entre des façades.',
      play: 'Commerce, foule, rumeurs, filature.', variant: 'Marché animé ou désert nocturne.',
      items: [stall(5, 5, 4, 2), stall(5, 8, 2, 2), crate(8, 8), cask(8, 9), stall(15, 5, 4, 2), stall(17, 8, 2, 2), cask(15, 8), stall(5, 17, 4, 2), stall(5, 14, 2, 2), crate(8, 15), crate(8, 14), stall(15, 17, 4, 2), stall(17, 14, 2, 2), sack(15, 15), sack(15, 14),
        drawn(disc(12, 12, 2.6), disc(12, 12, 1.3), spokes(12, 12, 1.3, 2.6, 16), disc(12, 12, 0.4))],
      lights: [[10.4, 8.4, 8], [13.6, 15.6, 8], [2.6, 9.6, 7], [21.4, 14.4, 7]]
    },
    I02: {
      name: 'Carrefour forestier', category: 'I', size: 16, cut: cut(4, 3, 1, 1).concat([[4, 9], [19, 14], [9, 19], [14, 4]]), about: 'Deux bosquets décalés ; les chemins mènent aux quatre côtés.',
      play: 'Choisir une direction, lire des empreintes, croiser des voyageurs.', variant: 'Forêt enneigée, d’automne ou marécageuse.',
      items: [...all('tree', [6, 7, 3], [9, 7, 2], [8, 6, 1], [14, 14, 3], [12, 15, 2], [15, 17, 1], [16, 6, 2], [18, 9, 1], [5, 15, 2], [8, 18, 1]), rubble([18, 16]),
        drawn(...[[10.4, 5.6], [13.4, 9], [10, 13.6], [7, 12.2], [16.6, 11.8], [12.6, 18.4]].map(([x, y]) => `<path stroke-width=".05" d="M${x} ${y}q-.1-.4-.3-.5M${x} ${y}v-.6M${x} ${y}q.1-.4.3-.5"/>`), `<path stroke="${PLAN}" stroke-dasharray=".35 .3" d="M12 .8V10q0 2-2 2H.8M11.4 23.2v-8.7q0-2.5 2.6-2.5h9.2"/>`,
          `<path d="M14.4 10.9v-2M13.7 9h1.5l.3.25l-.3.25h-1.5Z"/>`)],
      lights: [[13.5, 7.5, 8], [10.5, 16.5, 8]]
    },
    I03: {
      name: 'Cour de la fontaine', category: 'I', size: 16, about: 'Une fontaine au milieu de pavés, des bancs et des parterres autour.',
      play: 'Se retrouver, puiser de l’eau, chercher un témoin.', variant: 'Fontaine monumentale, puits ou bassin sec.',
      items: [drawn(`<path stroke="${LINE}" stroke-width=".05" d="${range(5).map(n => { const r = 4 + n * 0.9; return `M${12 - r} 12a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`; }).join('')}"/>`), put('fountain', 9, 9, 6), ...all('flowers', [4, 4, 4, 2], [16, 4, 4, 2], [4, 18, 4, 2], [16, 18, 4, 2]), bench(4, 7, 1, 3), bench(19, 7, 1, 3), bench(4, 14, 1, 3), bench(19, 14, 1, 3), ...all('tree', [9, 4, 1], [14, 4, 1], [9, 19, 1], [14, 19, 1])],
      lights: [[8.5, 6.5, 7], [15.5, 6.5, 7], [8.5, 17.5, 7], [15.5, 17.5, 7]]
    },
    I04: {
      name: 'Pont et berges', category: 'I', size: 20, about: 'Un canal entre deux berges ; trois ponts le franchissent.',
      play: 'Passer un contrôle, observer l’eau, négocier avec un passeur.', variant: 'Pont de bois, de pierre ou canal urbain.',
      items: [river(10, 2, 4, 20), bridge(10, 2, 4, 2), bridge(10, 10, 4, 4), bridge(10, 20, 4, 2), ...all('tree', [3, 4, 2], [5, 7, 1], [18, 17, 3], [16, 5, 1], [3, 18, 2]), ...all('crate', [17, 3], [18, 3], [18, 4]), ...all('cask', [20, 8], [20, 9]), bench(8, 6, 1, 3), bench(15, 15, 1, 3), booth(16, 8), rubble([5, 15], [20, 14]),
        drawn(boat(10.8, 6.2, 2.4, 1.2), boat(10.7, 16, 2.4, 1.2), ...[4.5, 7, 15.2, 18.6].flatMap((y, n) => (n % 2 ? [[9.6, y], [14.4, y + 0.6]] : [[14.4, y], [9.6, y + 0.5]]).map(([x, at]) => `<path stroke-width=".05" d="M${x} ${at}q-.1-.4-.3-.5M${x} ${at}v-.6M${x} ${at}q.1-.4.3-.5"/>`)))],
      lights: [[9.4, 9.4, 8], [14.6, 14.6, 8], [4.5, 11.5, 6]]
    },
    I05: {
      name: 'Cimetière', category: 'I', size: 20, cut: [...cut(2, 1), [2, 9], [21, 14]], about: 'Des rangées de stèles, deux chemins et une allée qui traverse.',
      play: 'Lire des noms, assister à une cérémonie, chercher une tombe.', variant: 'Cimetière de village, nécropole ou jardin du souvenir.',
      items: [drawn(`<path stroke="${LINE}" stroke-dasharray=".5 .3" d="M9.8 3v18M14.2 3v18M3 10.6h18M3 13.4h18"/>`), tomb(11, 5, 2, 4), tomb(11, 15, 2, 4), ...[[3, 4], [5, 4], [7, 4], [16, 4], [3, 7], [5, 7], [7, 7], [16, 7], [18, 7], [20, 7], [3, 15], [5, 15], [7, 15], [16, 15], [18, 15], [20, 15], [7, 18], [16, 18], [18, 18], [20, 18]].map(at => put('grave', ...at)), ...all('tree', [19, 3, 2], [3, 18, 2]), put('flowers', 8, 21, 2, 1), put('flowers', 14, 2, 2, 1)],
      lights: [[9.4, 9.4, 8], [14.6, 14.6, 8], [14.5, 3.6, 7], [9.5, 20.4, 7]]
    },
    I06: {
      name: 'Quai et embarcadère', category: 'I', size: 20, about: 'Des quais de bois relient les quatre côtés ; l’eau et les barques restent dans les coins.',
      play: 'Embarquer, négocier une traversée, repérer une marchandise.', variant: 'Port de mer, de rivière ou de lac.',
      items: [river(2, 2, 8, 8), river(14, 2, 8, 8), river(2, 14, 8, 8), put('pontoon', 14, 5, 5, 2), put('pontoon', 5, 14, 2, 5), put('pontoon', 6, 7, 4, 1), put('boat', 15, 3, 4, 2), put('boat', 15, 7, 4, 2), put('boat', 7, 16, 4, 2, 1), put('boat', 3, 5, 4, 2), ...all('crate', [19, 16], [20, 16], [20, 17], [16, 19], [16, 20]), ...all('cask', [17, 20], [20, 20], [19, 20]), ...all('sack', [16, 16], [17, 16]), desk(20, 14, 2, 1), rack(14, 21, 2),
        drawn(...[[10.3, 3], [13.7, 3], [3, 10.3], [3, 13.7], [10.3, 20.4], [20.6, 10.3]].map(([x, y]) => disc(x, y, 0.2, `fill="${INK}"`)))],
      lights: [[10.5, 10.5, 9], [13.6, 13.6, 9], [18.5, 18.5, 7]]
    },
    J01: {
      name: 'Bloc de cellules', category: 'J', size: 16, cut: [4, 5, 6, 17, 18, 19].flatMap(x => [[x, 7], [x, 16]]), about: 'Huit cellules derrière des grilles, un poste de garde au milieu.',
      play: 'Parler aux prisonniers, en libérer un avec votre accord.', variant: 'Prison abandonnée ou bloc gardé.',
      items: [...all('bars', [7, 4, 2, 1, 1], [16, 4, 2, 1, 1], [7, 18, 2, 1, 1], [16, 18, 2, 1, 1], [4, 10, 4, 1], [16, 10, 4, 1], [4, 13, 4, 1], [16, 13, 4, 1]), ...all('bars', [7, 8, 1, 1, 1], [16, 8, 1, 1, 1], [7, 15, 1, 1, 1], [16, 15, 1, 1, 1]), ...all('pillar', [7, 7], [16, 7], [7, 16], [16, 16]),
        ...all('bed', [4, 4], [19, 4], [4, 18], [19, 18], [4, 8, 1, 2, 3], [18, 8, 1, 2, 1], [4, 15, 1, 2, 3], [18, 15, 1, 2, 1]), put('table', 11, 7, 2, 2), rack(11, 15, 2), put('chest', 11, 16), ...all('stool', [10, 7], [13, 8])],
      lights: [[9.5, 9.5, 7], [14.5, 14.5, 7]]
    },
    J02: {
      name: 'Chambre forte', category: 'J', size: 16, about: 'Un coffre monumental au centre ; son verrou ne dépend pas des portes de la salle.',
      play: 'Ouvrir le coffre par une clé, un indice ou l’accord du gardien.', variant: 'Coffre royal, dépôt de banque ou reliquaire.',
      items: [put('dais', 8, 8, 8, 8), put('vault', 9, 9, 6), column(5, 5), column(17, 5), column(5, 17), column(17, 17), put('counter', 7, 4, 3, 1), put('counter', 14, 19, 3, 1), ...all('chest', [4, 9], [4, 14], [19, 9], [19, 14])],
      lights: [[4.6, 4.6, 7], [19.4, 4.6, 7], [4.6, 19.4, 7], [19.4, 19.4, 7]]
    },
    J03: {
      name: 'Galerie des caches', category: 'J', size: 12, about: 'Deux cloisons décalées et des niches dans les murs ; plusieurs cachettes possibles.',
      play: 'Examiner un faux panneau, trouver un compartiment ou un message.', variant: 'Panneaux de bois, de pierre ou fausses étagères.',
      items: [shelf(9, 8, 4, 1), shelf(11, 15, 4, 1), shelf(6, 6, 1, 3), shelf(17, 15, 1, 3), put('showcase', 6, 14, 1, 2), put('showcase', 17, 8, 1, 2), put('chest', 6, 17), put('chest', 17, 6), put('rug', 15, 12, 2, 2), put('trapdoor', 8, 16),
        drawn(`<path stroke-dasharray=".2 .16" d="M8.4 6.1h1.6v.5h-1.6ZM14 17.4h1.6v.5h-1.6Z"/>`, cracks(8.2, 11, 30))],
      lights: [[7.5, 10, 7], [16.4, 14.4, 7]]
    },
    J04: {
      name: 'Atelier de contrebandiers', category: 'J', size: 16, about: 'Des caisses en deux rangées au milieu, une table de tri dans un coin, deux allées libres.',
      play: 'Chercher une cargaison, parler aux occupants, relever un itinéraire.', variant: 'Entrepôt de la côte ou cache dans une mine.',
      items: [...[6, 7, 8, 9, 14, 15, 16, 17].flatMap(y => all((y * 7) % 3 === 1 ? 'cask' : 'crate', [11, y], [12, y])), put('table', 5, 5, 3, 2), ...all('stool', [6, 7], [8, 5]), put('maptable', 16, 16, 3, 2), put('stool', 15, 17), shelf(4, 14, 1, 5), shelf(16, 4, 4, 1), ...all('sack', [19, 6], [19, 7], [18, 6], [4, 9]), ...all('chest', [6, 19], [7, 19]), put('trapdoor', 18, 9), crate(19, 19), crate(18, 19)],
      lights: [[4.5, 4.5, 8], [14.5, 8.5, 7], [19.4, 14.4, 7], [8.5, 17.5, 7]]
    },
    J05: {
      name: 'Salle des reliques', category: 'J', size: 16, about: 'Une relique sur son socle, hors d’atteinte, entourée de vitrines.',
      play: 'Identifier une relique, passer une épreuve, découvrir son histoire.', variant: 'Musée, trésor d’un temple ou collection privée.',
      items: [put('relic', 9, 9, 6), ...all('showcase', [6, 4, 3, 1], [15, 4, 3, 1], [6, 19, 3, 1], [15, 19, 3, 1], [4, 6, 1, 3], [4, 15, 1, 3], [19, 6, 1, 3], [19, 15, 1, 3]), ...all('pillar', [4, 4], [19, 4], [4, 19], [19, 19]), drawn(`<path stroke-dasharray=".25 .22" d="${range(8).map(n => { const a = (n + 0.5) * Math.PI / 4; return `${n ? 'L' : 'M'}${(12 + Math.cos(a) * 4).toFixed(2)} ${(12 + Math.sin(a) * 4).toFixed(2)}`; }).join('')}Z"/>`)],
      lights: [[8.5, 8.5, 6], [15.5, 8.5, 6], [8.5, 15.5, 6], [15.5, 15.5, 6]]
    },
    J06: {
      name: 'Cache de passage', category: 'J', size: 12, cut: [[6, 6], [17, 17], [17, 6]], about: 'Un banc de pierre et une trappe dans un coin ; le croisement reste ouvert à tous.',
      play: 'Trouver un raccourci, laisser un message caché.', variant: 'Tunnel de service, niche de voleur ou cache de messager.',
      items: [bench(7, 6, 3, 1), put('trapdoor', 15, 15, 2), crate(14, 17), cask(15, 17), put('chest', 6, 16), sack(6, 17), shelf(15, 6, 2, 1), plinth(17, 8, SIGNS[3]), drawn(`<path stroke-dasharray=".2 .16" d="M6.1 7.6h.5v1.8h-.5Z"/>`, cracks(9, 13.6, 20), cracks(15.6, 9.4, 200))],
      lights: [[6.6, 14.5, 7], [16.5, 10.4, 7]]
    },
    K01: {
      name: 'Salle du trône', category: 'K', size: 20, about: 'Un trône sur son estrade, à l’écart des portes, entre deux rangs de colonnes.',
      play: 'Demander audience, négocier, proclamer, enquêter.', variant: 'Petite cour de seigneur ou palais somptueux.',
      items: [put('dais', 14, 2, 8, 5), put('rug', 17, 5, 2, 5), put('throne', 17, 2), ...all('statue', [14, 2, 1], [21, 2, 1]), ...[[4, 5], [8, 5], [4, 17], [8, 17], [14, 17], [18, 17]].map(at => column(...at)), column(14, 8), column(20, 8), bench(3, 2, 6, 1), bench(3, 21, 6, 1), bench(15, 21, 6, 1), bench(2, 5, 1, 4), bench(2, 15, 1, 4), bench(21, 14, 1, 4), bench(5, 9, 4, 1), bench(5, 14, 4, 1)],
      lights: [[15.5, 5.5, 8], [20.5, 5.5, 8], [7, 7.5, 8], [7, 16.4, 8], [17, 16.4, 8]]
    },
    K02: {
      name: 'Chambre noble', category: 'K', size: 16, about: 'Un lit à baldaquin, un paravent, un bureau et un coffre dans les coins ; le milieu reste libre.',
      play: 'Parler en privé, fouiller, rendre une visite officielle.', variant: 'Chambre d’invité ou appartement déserté.',
      items: [put('rug', 4, 4, 6, 6), put('canopy', 5, 4, 3, 4), put('chest', 6, 8), plinth(4, 4, SIGNS[3]), plinth(8, 4, SIGNS[5]), put('screen', 16, 4, 1, 3), put('showcase', 17, 4, 2, 1), put('mirror', 19, 6, 3, 1, 1), put('stool', 18, 7), desk(5, 17, 3, 1), put('armchair', 6, 16), shelf(4, 19, 4, 1), put('hearth', 19, 14, 1, 3), put('rug', 15, 14, 4, 4), ...all('armchair', [17, 15, 1, 1, 1], [17, 16, 1, 1, 1]), put('roundtable', 15, 15), put('flowers', 15, 19, 2, 1)],
      lights: [[9.5, 4.6, 7], [14.6, 4.6, 6], [9.4, 18.5, 7], [18.5, 18.6, 6]]
    },
    K03: {
      name: 'Grand salon', category: 'K', size: 20, cut: four([8, 2], [2, 8]), about: 'Une table et des fauteuils au centre, des alcôves sur les côtés ; on en fait le tour.',
      play: 'Recevoir un invité, écouter une conversation, négocier.', variant: 'Salon de thé, club privé ou retraite d’artiste.',
      items: [put('rug', 7, 7, 10, 10), put('roundtable', 10, 10, 4), ...all('armchair', [11, 9], [12, 9]), ...all('armchair', [11, 14, 1, 1, 2], [12, 14, 1, 1, 2]), ...all('armchair', [9, 11, 1, 1, 3], [9, 12, 1, 1, 3]), ...all('armchair', [14, 11, 1, 1, 1], [14, 12, 1, 1, 1]), put('hearth', 4, 2, 3, 1), ...all('armchair', [4, 4, 1, 1, 2], [6, 4, 1, 1, 2]), shelf(16, 2, 5, 1), desk(18, 4, 2, 1), bench(2, 17, 1, 4), put('counter', 4, 20, 4, 1), put('flowers', 20, 20, 2, 2), bench(17, 21, 3, 1), ...all('statue', [2, 2, 1], [21, 4, 1], [2, 21, 1], [21, 17, 1])],
      lights: [[7.5, 7.5, 8], [16.5, 7.5, 8], [7.5, 16.5, 8], [16.5, 16.5, 8]]
    },
    K04: {
      name: 'Salle de bal', category: 'K', size: 20, cut: cut(2, 2, 1), about: 'Une grande piste libre, des musiciens dans un angle et des tables dans les autres.',
      play: 'Danser, rencontrer un puissant, suivre quelqu’un parmi les invités.', variant: 'Bal masqué, réception ou salle vide.',
      items: [drawn(disc(12, 12, 5.4), disc(12, 12, 5.1, `stroke="${PLAN}"`), disc(12, 12, 2), ...range(16).map(n => `<path stroke="${PLAN}" transform="rotate(${n * 22.5} 12 12)" d="M12 6.9L12.95 10.3L12 12"/>`)), put('dais', 3, 4, 5, 4), ...all('stool', [4, 5], [6, 5], [5, 6], [7, 6]), put('desk', 4, 3, 3, 1),
        ...[[17, 4], [19, 7], [4, 15], [6, 18], [16, 18], [18, 15]].flatMap(([x, y]) => [put('roundtable', x, y), ...all('stool', [x - 1, y], [x + 2, y + 1], [x, y + 2], [x + 1, y - 1])]), ...all('column', [9, 3], [14, 3], [9, 19], [14, 19]),
        drawn(`<path d="M5.2 5.1v1.1M5.2 5.1l.5.14M7.2 6.2v-.9l-.4-.1"/>`)],
      lights: [[8.5, 8.5, 8], [15.5, 8.5, 8], [8.5, 15.5, 8], [15.5, 15.5, 8]]
    },
    K05: {
      name: 'Jardin d’hiver', category: 'K', size: 20, cut: cut(2, 2, 1), about: 'Un grand parterre au centre, une promenade autour, des plantes et des bancs dans les angles.',
      play: 'Avoir une conversation secrète, observer, faire une rencontre inattendue.', variant: 'Serre tropicale ou jardin gelé.',
      items: [put('flowers', 8, 8, 6, 2), put('flowers', 14, 8, 2, 6), put('flowers', 10, 14, 6, 2), put('flowers', 8, 10, 2, 6), put('pool', 10, 10, 4, 4), ...all('tree', [3, 3, 3], [18, 3, 3], [3, 18, 3], [18, 18, 3]), bench(8, 2, 2, 1), bench(14, 21, 2, 1), bench(2, 14, 1, 3), bench(21, 7, 1, 3), ...all('flowers', [2, 7, 1, 3], [21, 14, 1, 3], [14, 2, 3, 1], [7, 21, 3, 1]),
        drawn(box(6.8, 6.8, 10.4, 10.4, `stroke="${LINE}"`), box(7.3, 7.3, 9.4, 9.4, `stroke="${LINE}"`))],
      lights: [[7.4, 7.4, 8], [16.6, 7.4, 8], [7.4, 16.6, 8], [16.6, 16.6, 8]]
    },
    K06: {
      name: 'Bureau du magistrat', category: 'K', size: 16, about: 'Des dossiers et des paravents au milieu, des bureaux contre les murs, deux allées libres.',
      play: 'Consulter des actes ou des plans, interroger un fonctionnaire.', variant: 'Bureau de guilde, de scribe ou de notaire.',
      items: [shelf(11, 6, 2, 2), put('screen', 11, 8, 1, 2), shelf(11, 16, 2, 2), put('screen', 12, 14, 1, 2), put('rug', 4, 4, 5, 5), desk(5, 6, 3, 1), put('armchair', 6, 5), put('stool', 6, 8), shelf(4, 14, 1, 5), shelf(15, 4, 5, 1), desk(18, 7, 1, 2), put('stool', 17, 7), put('maptable', 15, 15, 3, 3), put('chest', 19, 19), put('chest', 18, 19), bench(6, 19, 3, 1), shelf(19, 14, 1, 3), put('chest', 4, 4)],
      lights: [[8.5, 4.6, 7], [14.5, 6.5, 7], [6.5, 16.5, 7], [15.5, 19.4, 7]]
    }
  };
  return { ROOMS, CATEGORIES };
});
