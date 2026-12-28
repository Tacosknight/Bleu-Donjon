'use strict';
// Dessine les cartes des parties d'exemple et les arènes des boss, et calcule leurs murs, à partir du même plan : l'image et les murs ne peuvent pas diverger.
// À relancer après un changement : node scripts/draw-example-maps.js
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const CELL = 50, INK = '#14242e', PLAN = '#1f5f8b', LINE = '#8fb6cb';
const folder = path.join(__dirname, '../src/data/example');
const arenas = path.join(__dirname, '../src/data/bosses');
const range = length => Array.from({ length }, (_, at) => at);

// Mobilier, en cases.
const box = (x, y, w, h, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".12" ${more}/>`;
const disc = (x, y, r, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" ${more}/>`;
const bed = (x, y) => box(x, y, 1, 2) + box(x + 0.15, y + 0.15, 0.7, 0.45);
const barrel = (x, y) => disc(x, y, 0.38) + disc(x, y, 0.22);
const table = (x, y) => disc(x, y, 0.8) + [[-1.1, 0], [1.1, 0], [0, -1.1], [0, 1.1]].map(([dx, dy]) => disc(x + dx, y + dy, 0.2)).join('');
const stairs = (x, y, w, h) => range(7).map(at => `<path d="M${x + (at * w) / 6} ${y + (at * h) / 16}V${y + h - (at * h) / 16}"/>`).join('');
const boat = (x, y, w, h) => `<path fill="#fff" d="M${x} ${y + h * 0.2}Q${x + w / 2} ${y - h * 0.3} ${x + w} ${y + h * 0.2}V${y + h * 0.75}Q${x + w / 2} ${y + h * 1.15} ${x} ${y + h * 0.75}Z"/><path d="M${x} ${y + h * 0.35}H${x + w}M${x} ${y + h * 0.62}H${x + w}"/>`;
const rock = (x, y, r) => `<path fill="${INK}" d="M${x - r} ${y + r * 0.6}L${x - r * 0.5} ${y - r * 0.7}L${x + r * 0.3} ${y - r}L${x + r} ${y + r * 0.1}L${x + r * 0.6} ${y + r * 0.8}Z"/>`;
const waves = (x, y) => `<path fill="none" stroke="#fff" d="M${x} ${y}q.35-.25.7 0t.7 0 .7 0"/>`;

const cracks = (x, y, turn = 0) => `<path transform="rotate(${turn} ${x} ${y})" d="M${x - 0.8} ${y - 0.3}l.6.25.3-.35.5.5.6-.1M${x - 0.1} ${y - 0.1}l-.1.6"/>`;
const claws = (x, y) => [0, 0.35, 0.7].map(at => `<path d="M${x + at} ${y}q.5.7.2 1.7"/>`).join('');
const pillar = (x, y) => `<rect x="${x + 0.14}" y="${y + 0.14}" width=".72" height=".72" fill="${INK}"/>`;
/** Sol pavé d'un abri : il se reconnaît sans la moindre couleur. */
const paved = cells => cells.map(([x, y]) => `<path stroke="${PLAN}" stroke-width=".05" d="M${x} ${y + 0.33}h1M${x} ${y + 0.67}h1M${x + 0.5} ${y}v.33M${x + 0.25} ${y + 0.33}v.34M${x + 0.75} ${y + 0.33}v.34M${x + 0.5} ${y + 0.67}v.33"/>`).join('');
const block = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const SHELTERS = [...block(7, 7), ...block(17, 7), ...block(12, 18)];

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
  const isFloor = (x, y) => within(floor)(x, y) && !within(holes)(x, y), walls = [];
  const trace = (lines, steps, edge, make) => {
    for (const line of range(lines + 1)) for (let at = 0, from = null; at <= steps; at++) {
      const wall = at < steps && edge(line, at);
      if (wall && from === null) from = at;
      if (!wall && from !== null) { walls.push(make(line, from, at)); from = null; }
    }
  };
  trace(ROWS, COLUMNS, (y, x) => isFloor(x, y) !== isFloor(x, y - 1), (y, a, b) => [a, y, b, y]);
  trace(COLUMNS, ROWS, (x, y) => isFloor(x, y) !== isFloor(x - 1, y), (x, a, b) => [x, a, x, b]);
  return { isFloor, walls: [...walls, ...inner] };
}
async function draw(name) {
  const plan = PLANS[name], [COLUMNS, ROWS] = plan.size || [40, 30], { isFloor, walls } = wallsOf(plan);
  const cells = range(ROWS).flatMap(y => range(COLUMNS).filter(x => isFloor(x, y)).map(x => `M${x} ${y}h1v1h-1z`)).join('');
  const lines = walls.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COLUMNS} ${ROWS}" width="${COLUMNS * CELL}" height="${ROWS * CELL}">
    <defs><pattern id="hatch" width=".4" height=".4" patternUnits="userSpaceOnUse"><path d="M0 .4L.4 0" stroke="${LINE}" stroke-opacity=".45" stroke-width=".04"/></pattern></defs>
    <rect width="100%" height="100%" fill="${PLAN}"/><path d="${lines}" stroke="url(#hatch)" stroke-width="1.1" stroke-linecap="square"/>
    <path d="${cells}" fill="#fff" stroke="${LINE}" stroke-width=".025"/>
    <g fill="none" stroke-width=".07" stroke-linecap="round">${plan.water.map(([x, y]) => waves(x, y)).join('')}</g>
    <g fill="none" stroke="${INK}" stroke-width=".07" stroke-linecap="round" stroke-linejoin="round">${plan.art.join('')}</g>
    <path d="${lines}" stroke="${INK}" stroke-width=".17" stroke-linecap="square"/></svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(path.join(plan.arena ? arenas : folder, `${name}.webp`));
  const list = `[\n${walls.map(line => `  ${JSON.stringify(line.map(value => value * CELL))}`).join(',\n')}\n]`;
  if (!plan.arena) fs.writeFileSync(path.join(folder, `${name}.json`), `${list}\n`);
  else {
    const { corner, boss, entry, refuges } = plan.arena, at = ([x, y]) => ({ x: x * CELL, y: y * CELL });
    fs.writeFileSync(path.join(arenas, `${name}.json`), `{ "corner": ${JSON.stringify(corner)}, "boss": ${JSON.stringify(at(boss.map(cell => cell + 0.5)))}, "entry": ${JSON.stringify(at(entry))}, "refuges": ${JSON.stringify(refuges)}, "walls": ${list} }\n`);
  }
  return `${name} : ${walls.length} murs`;
}
Promise.all(Object.keys(PLANS).map(draw)).then(done => console.log(done.join('\n')));
