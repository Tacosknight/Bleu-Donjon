'use strict';
// Dessine les cartes des parties d'exemple et les arènes des boss, et calcule leurs murs, à partir du même plan : l'image et les murs ne peuvent pas diverger.
// À relancer après un changement : node scripts/draw-example-maps.js
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const { INK, PLAN, range, box, disc, bed, barrel, table, stairs, boat, rock, waves, cracks, claws, pillar, paved, outline, sheet } = require('../public/js/shared/map-art');

const CELL = 50;
const folder = path.join(__dirname, '../src/data/example');
const arenas = path.join(__dirname, '../src/data/bosses');
const block = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const SHELTERS = [...block(7, 7), ...block(17, 7), ...block(12, 18)];

const TAU = Math.PI * 2;
const TREES = [[7, 6], [17, 6], [5, 12], [8, 10], [16, 10], [18, 12], [7, 16], [17, 16], [12, 15]];
const SHELVES = [[6, 6, 1, 4], [18, 6, 1, 4], [6, 14, 1, 4], [18, 14, 1, 4], [9, 6, 2, 1], [14, 6, 2, 1], [8, 16, 3, 1], [14, 16, 3, 1]];
/** Un arbre mort vu de haut : la ramure sur le sol, le tronc plein. */
const tree = (x, y, at) => disc(x, y, 1.15, `stroke-dasharray=".22 .18" transform="rotate(${at * 25} ${x} ${y})"`) + range(7).map(i => { const a = (i * TAU) / 7 + at, r = 0.95 + ((i * 7 + at) % 3) * 0.12; return `<path d="M${x + Math.cos(a) * 0.45} ${y + Math.sin(a) * 0.45}L${x + Math.cos(a + 0.15) * r} ${y + Math.sin(a + 0.15) * r}M${x + Math.cos(a) * 0.75} ${y + Math.sin(a) * 0.75}L${x + Math.cos(a - 0.3) * (r - 0.02)} ${y + Math.sin(a - 0.3) * (r - 0.02)}"/>`; }).join('') + disc(x, y, 0.42, `fill="${INK}"`);
/** Une touffe de ronces. */
const bramble = (x, y) => `<path d="M${x - 0.6} ${y + 0.2}q.3-.7.7-.1t.6-.3M${x - 0.3} ${y - 0.05}l-.1-.25M${x + 0.05} ${y + 0.15}l.1.25M${x + 0.4} ${y - 0.05}l.05-.25"/>`;
/** Un rayonnage plein, ses livres dessinés dessus. */
const shelf = ([x, y, w, h]) => `<rect x="${x + 0.1}" y="${y + 0.1}" width="${w - 0.2}" height="${h - 0.2}" fill="#fff"/>` + range((w > h ? w : h) * 4 - 1).map(at => { const p = 0.25 + at * 0.25; return w > h ? `<path d="M${x + p} ${y + 0.1}V${y + (at % 3 ? 0.5 : 0.42)}M${x + p} ${y + 0.9}V${y + (at % 4 ? 0.5 : 0.6)}"/>` : `<path d="M${x + 0.1} ${y + p}H${x + (at % 3 ? 0.5 : 0.42)}M${x + 0.9} ${y + p}H${x + (at % 4 ? 0.5 : 0.6)}"/>`; }).join('') + (w > h ? `<path d="M${x + 0.1} ${y + 0.5}H${x + w - 0.1}"/>` : `<path d="M${x + 0.5} ${y + 0.1}V${y + h - 0.1}"/>`);

const POSTS = [[7, 11], [19, 11], [13, 14]];
/** Le socle d'un poteau : la carte le montre, l'application y pose le poteau et dit s'il tient encore. */
const socket = ([x, y]) => disc(x + 0.5, y + 0.5, 0.62) + range(8).map(at => { const a = (at * TAU) / 8; return `<path d="M${x + 0.5 + Math.cos(a) * 0.62} ${y + 0.5 + Math.sin(a) * 0.62}L${x + 0.5 + Math.cos(a) * 0.8} ${y + 0.5 + Math.sin(a) * 0.8}"/>`; }).join('');
/** De l'eau sur le sol : un bord irrégulier, et des rides au trait bleu. */
const pool = (x, y, r) => `<path fill="#8fb6cb" fill-opacity=".35" d="M${range(24).map(at => { const a = (at * TAU) / 24, far = r + ((at * 7) % 5) * 0.12 - 0.24; return `${(x + Math.cos(a) * far).toFixed(2)} ${(y + Math.sin(a) * far).toFixed(2)}`; }).join('L')}Z"/>`;
const ripple = (x, y) => waves(x, y).replace('#fff', PLAN);
const COLUMNS_LEFT = [[6, 6], [17, 6], [6, 17], [17, 17]];

const FLOORS = [0, 13, 26]; // trois étages du phare, côte à côte
const PLANS = {
  // Arène de Brasecime : une cour de 18 cases sur 18, trois pans de mur contre le souffle, une porte au sud.
  brasecime: {
    size: [26, 26], arena: { corner: [4, 4], boss: [13, 13], entry: [12.5, 22.5], refuges: SHELTERS },
    floor: [[4, 4, 18, 18], [11, 22, 3, 3]],
    inner: [[9, 7, 9, 9], [7, 9, 9, 9], [17, 7, 17, 9], [17, 9, 19, 9], [12, 18, 14, 18], [12, 18, 12, 19], [14, 18, 14, 19]],
    art: [paved(SHELTERS), rock(10.3, 9.7, 0.45), rock(9.8, 6.6, 0.3), rock(16.2, 9.6, 0.4), rock(19.6, 8.5, 0.35), rock(15, 18.6, 0.4), rock(11.2, 19.3, 0.3), rock(5, 20.8, 0.6), rock(20.8, 20.6, 0.7), rock(4.9, 5, 0.5), rock(20.9, 13.6, 0.45),
      claws(6.4, 14.4), claws(17.6, 15.8), cracks(13, 6, 10), cracks(8, 17.4, -30), cracks(18.6, 12, 60), cracks(13.4, 15.8, 200),
      `<path d="M5.2 11.2l2.6-1 .5 1.1-2.6 1ZM6 10.9l.5 1.1M6.9 10.6l.5 1.1"/>`],
    water: []
  },
  // Arène du Gardien : une salle de temple de 15 cases sur 15, quatre piliers, une entrée au sud.
  basalte: {
    size: [23, 25], arena: { corner: [4, 4], boss: [11, 11], entry: [10.5, 19.5], refuges: [] },
    floor: [[4, 4, 15, 15], [10, 19, 3, 3]], holes: [[6, 6, 1, 1], [16, 6, 1, 1], [6, 16, 1, 1], [16, 16, 1, 1]],
    inner: [],
    art: [[6, 6], [16, 6], [6, 16], [16, 16]].map(([x, y]) => pillar(x, y)).concat([
      disc(11.5, 11.5, 3.4), disc(11.5, 11.5, 3), `<path d="M11.5 8.5L14.5 11.5L11.5 14.5L8.5 11.5ZM9.38 9.38H13.62V13.62H9.38Z"/>`, range(12).map(at => { const a = (at * Math.PI) / 6; return `<path d="M${11.5 + Math.cos(a) * 3.05} ${11.5 + Math.sin(a) * 3.05}L${11.5 + Math.cos(a) * 3.35} ${11.5 + Math.sin(a) * 3.35}"/>`; }).join(''),
      box(10, 4.3, 3, 0.9), disc(10.6, 4.75, 0.22), disc(12.4, 4.75, 0.22), [8.5, 10.5, 12.5, 14.5].map(y => box(4.3, y - 0.3, 0.5, 0.7) + box(18.2, y - 0.3, 0.5, 0.7)).join(''), cracks(8, 7.4, 20), cracks(15, 15, -40), cracks(7.4, 14.6, 90)
    ]),
    water: []
  },
  // Arène de Roncevieille : une clairière de 16 cases sur 16. Chaque tronc est un mur, sa ramure ne l'est pas.
  roncevieille: {
    size: [24, 26], arena: { corner: [3, 3], boss: [12, 8], entry: [12.5, 21], refuges: [] },
    floor: [[4, 4, 16, 16], [11, 20, 3, 3]], holes: TREES.map(([x, y]) => [x, y, 1, 1]),
    inner: [],
    art: [TREES.map(([x, y], at) => tree(x + 0.5, y + 0.5, at)).join(''),
      `<path stroke-dasharray=".3 .3" d="M11.6 22.6C11.4 19 9.6 17.6 9.6 15S11.4 11.6 11.4 9.6M13.6 22.6C13.6 19 15.4 17.4 15.4 15S13.8 11.6 13.8 9.6"/>`,
      disc(12.5, 8.5, 1.9, 'stroke-dasharray=".35 .25"'), range(9).map(at => { const a = (at * TAU) / 9; return disc(12.5 + Math.cos(a) * 2.35, 8.5 + Math.sin(a) * 2.35, 0.14); }).join(''),
      [[5.4, 9.6], [18.6, 9.2], [10, 19.2], [15.6, 12.4], [9.2, 12.6], [18.4, 18.6]].map(([x, y]) => bramble(x, y)).join(''), rock(4.8, 15.2, 0.4), rock(19.2, 14.8, 0.45), rock(12.6, 4.8, 0.35), rock(16.8, 19.2, 0.3)],
    water: []
  },
  // Arène de la Liche : une bibliothèque de 16 cases sur 16. Les rayonnages coupent la vue, jamais tous les chemins.
  liche: {
    size: [24, 26], arena: { corner: [3, 3], boss: [12, 12], entry: [12.5, 21], refuges: [] },
    floor: [[4, 4, 16, 16], [11, 20, 3, 3]], holes: SHELVES,
    inner: [],
    art: [SHELVES.map(shelf).join(''), disc(12.5, 12.5, 2.6), disc(12.5, 12.5, 2.2), range(12).map(at => { const a = (at * TAU) / 12; return `<path d="M${12.5 + Math.cos(a) * 1.8} ${12.5 + Math.sin(a) * 1.8}L${12.5 + Math.cos(a) * 2.2} ${12.5 + Math.sin(a) * 2.2}"/>`; }).join(''),
      '<path d="M12.5 12.5L12.5 10.9M12.5 12.5L13.7 13.2"/>', box(8.6, 18.4, 1.8, 1), box(14.6, 18.4, 1.8, 1), `<path d="M9 18.7l.5.1.5-.1v.5l-.5.1-.5-.1ZM15 18.7l.5.1.5-.1v.5l-.5.1-.5-.1Z"/>`,
      stairs(11.2, 4.1, 2.6, 0.9), cracks(9.4, 9.6, 30), cracks(15.8, 15.2, -50), cracks(5.2, 12.4, 80), [[4.5, 4.5], [19.5, 4.5], [4.5, 19.5], [19.5, 19.5]].map(([x, y]) => disc(x, y, 0.3) + disc(x, y, 0.12)).join('')],
    water: []
  },
  // Arène de Brise-Fer : une cour de 18 cases sur 14. Trois poteaux sur les axes, deux galeries derrière des balustrades.
  brisefer: {
    size: [26, 24], arena: { corner: [4, 4], boss: [13, 9], entry: [13.5, 19], refuges: [], posts: POSTS },
    floor: [[4, 4, 18, 14], [12, 18, 3, 3]],
    inner: [[7, 6, 11, 6], [16, 6, 20, 6], [6, 16, 10, 16], [17, 16, 21, 16]],
    art: [POSTS.map(socket).join(''), disc(14, 10, 2.4, 'stroke-dasharray=".5 .3"'), `<path d="M5 10H11.2M16.8 10H21M5 13.5H11M16 13.5H21" stroke-dasharray=".2 .35"/>`,
      [[8.4, 7.2], [16.4, 11.2], [11, 11.4]].map(([x, y]) => claws(x, y)).join(''), cracks(6, 8, 20), cracks(18.6, 8.4, -30), cracks(10.4, 14.8, 70), cracks(16.6, 14.6, 10),
      box(4.3, 4.3, 1.6, 0.7), box(20.1, 4.3, 1.6, 0.7), barrel(4.7, 16.9), barrel(5.5, 17.3), barrel(21.2, 17.2), rock(8.6, 17.2, 0.25), rock(18.8, 4.8, 0.3), `<path d="M12.6 4.2v.9M14.4 4.2v.9M12.6 4.6h1.8"/>`],
    water: []
  },
  // Arène de l'Hydre : un bassin de 16 cases sur 16. Le tour de l'eau reste libre, et l'eau se traverse.
  hydre: {
    size: [24, 26], arena: { corner: [4, 4], boss: [11, 11], entry: [12.5, 21], refuges: [] },
    floor: [[4, 4, 16, 16], [11, 20, 3, 3]], holes: COLUMNS_LEFT.map(([x, y]) => [x, y, 1, 1]),
    inner: [[4, 11, 5, 11], [19, 13, 20, 13]],
    art: [pool(11.7, 11.6, 4.6), COLUMNS_LEFT.map(([x, y]) => pillar(x, y)).join(''),
      [[8.4, 9.6], [12.6, 8.6], [9, 13.2], [13.2, 14.2], [10.8, 15], [13.6, 11.2], [8, 11.6]].map(([x, y]) => ripple(x, y)).join(''),
      [[8.2, 7], [15.6, 7.8], [16.2, 14.6], [7.4, 15.6]].map(([x, y]) => `<path d="M${x} ${y}q-.1-.5-.35-.7M${x} ${y}q0-.6 0-.9M${x} ${y}q.1-.5.35-.7"/>`).join(''),
      rock(9.6, 16.8, 0.4), rock(16.8, 10.6, 0.35), rock(6.4, 9.4, 0.35), rock(14.2, 5.4, 0.45), cracks(5.6, 14, 40), cracks(17.6, 18.8, -20), cracks(9.4, 5.2, 10), box(4.3, 4.3, 1.4, 0.6), box(17.9, 18.9, 1.8, 0.7, 'transform="rotate(-12 18.8 19.2)"')],
    water: []
  },
  // Une auberge au bord d'une rivière : chambres à l'ouest, écurie au nord, quai au sud, cave cachée à l'est.
  inn: {
    floor: [[5, 4, 7, 14], [12, 8, 19, 10], [14, 2, 10, 6], [10, 18, 21, 6], [19, 24, 2, 4], [31, 15, 2, 1], [33, 12, 6, 10]],
    inner: [[12, 9, 12, 10], [12, 11, 12, 15], [12, 16, 12, 18], [5, 9, 12, 9], [5, 13, 12, 13], [14, 8, 17, 8], [18, 8, 24, 8], [24, 8, 24, 10], [24, 11, 24, 18], [24, 13, 27, 13], [28, 13, 31, 13], [10, 18, 18, 18], [19, 18, 31, 18]],
    art: [
      bed(5.4, 4.4), box(9.6, 4.4, 1.8, 0.9), bed(5.4, 9.4), bed(10.4, 11), box(6.4, 14.4, 2.4, 1.2), disc(7.6, 16.1, 0.3), box(5.2, 16.8, 2.4, 0.8),
      table(15.5, 11.5), table(20, 11), table(15.5, 15.5), box(20, 14, 3.4, 0.8), [20.4, 21.4, 22.4].map(x => disc(x, 15.3, 0.2)).join(''),
      box(26, 8.2, 3, 0.9), disc(26.7, 8.65, 0.28), disc(28.3, 8.65, 0.28), box(27, 10.6, 2.6, 1),
      barrel(25, 17.4), barrel(26, 17.4), barrel(30.4, 14), barrel(30.4, 17.2), barrel(29.5, 17.4), box(24.4, 14, 1.2, 1.2),
      [16, 18.5, 21].map(x => `<path d="M${x} 2.2V4.6"/>`).join(''), box(22.4, 6.2, 1.2, 1.2), disc(15, 6.6, 0.45),
      box(12, 20, 1.2, 1.2), box(13.4, 20.4, 0.9, 0.9), barrel(28.6, 22.8), barrel(29.6, 22.4),
      boat(22, 24.6, 3, 2.4), box(34, 12.6, 1.4, 1.4), box(37, 19.6, 1.4, 1.4), barrel(38.2, 13), `<path d="M35.4 17.6q.1-1.6 1-1.6t1 1.6l.3.4h-2.6Z"/>`
    ],
    water: [[3, 26], [8, 27.4], [13, 26.2], [15, 28.4], [27, 26.4], [31, 28], [34, 25.6], [36.6, 27.6], [5.4, 24]]
  },
  // L'île vue de haut : un ponton au sud, une épave à l'ouest, le phare au nord.
  island: {
    floor: [[12, 20, 16, 6], [19, 26, 2, 4], [6, 17, 8, 7], [4, 19, 2, 3], [16, 12, 6, 8], [13, 5, 14, 7], [15, 3, 10, 2], [26, 16, 7, 6], [33, 18, 2, 3]],
    holes: [[18, 3, 4, 4], [18, 7, 1, 1], [21, 7, 1, 1]],
    inner: [],
    art: [
      disc(20, 5.4, 1.7, 'fill="#fff" stroke-width=".16"'), disc(20, 5.4, 0.8, 'fill="#fff"'), range(8).map(at => { const a = (at * Math.PI) / 4; return `<path d="M${20 + Math.cos(a) * 0.8} ${5.4 + Math.sin(a) * 0.8}L${20 + Math.cos(a) * 1.7} ${5.4 + Math.sin(a) * 1.7}"/>`; }).join(''),
      `<g transform="rotate(-14 9.5 20.5)">${boat(7, 19.2, 5, 2.6)}<path d="M9.5 19.4V16.8M9.5 17l1.6 1.2"/></g>`,
      rock(14.2, 24.6, 0.6), rock(26.6, 24.8, 0.7), rock(17, 13.4, 0.5), rock(20.9, 17.6, 0.55), rock(14, 9.6, 0.6), rock(25.8, 6, 0.5), rock(28.4, 17, 0.5), rock(31.8, 20.8, 0.6), rock(24.4, 10.8, 0.4),
      `<path stroke-dasharray=".3 .25" d="M20 25.4C20 22 17.6 20 18.8 17S20 12 20 8.4"/>`, `<path d="M29 18.6q1-1 2 0t1.4 1.2-1.6 1-2.4-.6Z" fill="${PLAN}"/>`
    ],
    water: [[2, 5], [6, 9], [4, 13], [9, 3], [31, 6], [35, 10], [30, 12], [36, 15], [4, 27], [10, 28], [25, 28], [31, 25.4], [36, 24], [35.6, 28.6], [1.4, 23.6]]
  },
  // L'intérieur du phare : rez-de-chaussée, chambre du gardien et lanterne, reliés par des escaliers.
  tower: {
    floor: [...FLOORS.flatMap(x => [[x + 4, 10, 9, 9], [x + 5, 9, 7, 11], [x + 6, 8, 5, 13]]), [8, 21, 1, 1]],
    inner: [[17, 15, 21, 15], [22, 15, 26, 15]],
    art: [
      stairs(10.1, 11, 1.8, 1), stairs(23.1, 11, 1.8, 1), stairs(18.1, 11, 1.8, 1), stairs(31.1, 11, 1.8, 1),
      barrel(5, 17.4), barrel(5.7, 18.2), barrel(6.4, 18.9), box(10.6, 16.6, 1.6, 1), `<path d="M10.8 14.4q.8-.8 1.4 0t-1.2.6"/>`,
      box(20.4, 8.3, 2.4, 0.7), box(23.6, 13, 1.2, 0.8), bed(18.4, 16.4), box(23, 17.4, 1.6, 1), disc(22.6, 17.9, 0.22), box(20.6, 19.8, 2, 0.8),
      disc(34.5, 14.5, 1.5, 'stroke-width=".14"'), disc(34.5, 14.5, 0.7), range(12).map(at => { const a = (at * Math.PI) / 6; return `<path d="M${34.5 + Math.cos(a) * 1.5} ${14.5 + Math.sin(a) * 1.5}L${34.5 + Math.cos(a) * 1.85} ${14.5 + Math.sin(a) * 1.85}"/>`; }).join(''),
      `<path d="M36 18.4l1.4.5M36.2 19l1-.7M36.8 18.1l.1 1.1M31.6 17.6l1.2.6M31.8 18.2l.9-.7"/>`
    ],
    water: [[2, 4], [12, 3], [25, 4.4], [36, 3.4], [3, 26], [14, 25], [24, 27], [34, 25.6]]
  }
};

/** Murs : le bord du sol, en segments aussi longs que possible, puis les cloisons. */
function wallsOf({ floor, holes = [], inner, size: [COLUMNS, ROWS] = [40, 30] }) {
  const within = list => (x, y) => list.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h);
  const isFloor = (x, y) => within(floor)(x, y) && !within(holes)(x, y);
  const walls = outline(COLUMNS, ROWS, (a, b) => isFloor(...a) !== isFloor(...b)).map(line => line.slice(0, 4));
  return { isFloor, walls: [...walls, ...inner] };
}
async function draw(name) {
  const plan = PLANS[name], [COLUMNS, ROWS] = plan.size || [40, 30], { isFloor, walls } = wallsOf(plan);
  const svg = sheet({ columns: COLUMNS, rows: ROWS, cell: CELL, isFloor, lines: walls, water: plan.water.map(([x, y]) => waves(x, y)).join(''), art: plan.art.join('') });
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(path.join(plan.arena ? arenas : folder, `${name}.webp`));
  const list = `[\n${walls.map(line => `  ${JSON.stringify(line.map(value => value * CELL))}`).join(',\n')}\n]`;
  if (!plan.arena) fs.writeFileSync(path.join(folder, `${name}.json`), `${list}\n`);
  else {
    const { corner, boss, entry, refuges, posts } = plan.arena, at = ([x, y]) => ({ x: x * CELL, y: y * CELL });
    fs.writeFileSync(path.join(arenas, `${name}.json`), `{ "corner": ${JSON.stringify(corner)}, "boss": ${JSON.stringify(at(boss.map(cell => cell + 0.5)))}, "entry": ${JSON.stringify(at(entry))}, "refuges": ${JSON.stringify(refuges)}, ${posts ? `"posts": ${JSON.stringify(posts)}, ` : ''}"walls": ${list} }\n`);
  }
  return `${name} : ${walls.length} murs`;
}
Promise.all(Object.keys(PLANS).map(draw)).then(done => console.log(done.join('\n')));
