'use strict';

// Mobilier des salles : un type par meuble, avec son dessin et ce qu'il arrête. Lu par le catalogue, l'éditeur de salle et le serveur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map-art'));
  else root.RoomFurniture = factory(root.MapArt);
})(typeof self !== 'undefined' ? self : this, Art => {
  const { INK, PLAN, LINE, range, box, disc, barrel, rock, pillar } = Art;
  const rect = (x, y, w, h) => range(h).flatMap(dy => range(w).map(dx => [x + dx, y + dy]));
  const inset = (x, y, w, h, by = 0.1, more) => box(x + by, y + by, w - 2 * by, h - 2 * by, more);
  const fire = (x, y) => disc(x, y, 0.36, 'fill="#fff"') + `<path d="M${x} ${y - 0.24}q.26.2.12.4q-.12.12-.24 0q-.14-.2.12-.4Z" fill="${INK}"/>`;

  // Signes gravés, sans rapport avec une écriture ou une religion existante.
  const SIGNS = [
    (x, y, r) => `M${x} ${y - r}L${x + r} ${y + r * 0.8}H${x - r}Z`, (x, y, r) => `M${x - r} ${y}q${r}${-1.4 * r} ${2 * r} 0M${x - r} ${y + r * 0.5}q${r}${-1.4 * r} ${2 * r} 0`,
    (x, y, r) => `M${x - r} ${y - r}H${x + r}V${y + r}M${x - r} ${y - r}V${y + r}`, (x, y, r) => `M${x} ${y - r}V${y + r}M${x - r} ${y - r * 0.5}L${x} ${y}L${x + r} ${y - r * 0.5}`,
    (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0M${x} ${y - r}V${y + r}`, (x, y, r) => `M${x - r} ${y + r}L${x} ${y - r}L${x + r} ${y + r}M${x - r} ${y - r * 0.2}H${x + r}`
  ];
  const ring = (x, y, r, count, make) => range(count).map(at => { const a = (at * 2 * Math.PI) / count; return make(x + Math.cos(a) * r, y + Math.sin(a) * r, at, a); }).join('');
  const spokes = (x, y, from, to, count) => ring(x, y, 1, count, (_x, _y, _at, a) => `<path d="M${x + Math.cos(a) * from} ${y + Math.sin(a) * from}L${x + Math.cos(a) * to} ${y + Math.sin(a) * to}"/>`);

  const stripes = (x, y, w, h, step, more = '') => (w >= h ? range(Math.round(w / step) - 1).map(at => `<path d="M${x + (at + 1) * step} ${y}v${h}" ${more}/>`) : range(Math.round(h / step) - 1).map(at => `<path d="M${x} ${y + (at + 1) * step}h${w}" ${more}/>`)).join('');
  const ripple = (x, y) => `<path stroke="#fff" d="M${x} ${y}q.32-.25.64 0t.64 0"/>`;
  /** Rayon régulier d'un contour découpé : `n` pointes entre `from` et `to`. */
  const burst = (x, y, from, to, n, more = '') => `<path ${more} d="M${range(n * 2).map(at => { const a = (at * Math.PI) / n - Math.PI / 2, r = at % 2 ? from : to; return `${+(x + Math.cos(a) * r).toFixed(3)} ${+(y + Math.sin(a) * r).toFixed(3)}`; }).join('L')}Z"/>`;
  const petals = (x, y, r, n, size, more = '') => ring(x, y, r, n, (px, py) => disc(+px.toFixed(3), +py.toFixed(3), size, more));
  const fixed = (x, y) => n => ((Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453) % 1 + 1) % 1;
  /** Cases d'un meuble rond : les coins restent libres à partir de quatre cases. */
  const round = (w, h) => (w < 4 ? rect(0, 0, w, h) : rect(0, 0, w, h).filter(([x, y]) => Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) < w / 2 - 0.05));

  const GROUPS = { home: 'Mobilier', store: 'Rangement', work: 'Atelier', stone: 'Pierre et culte', nature: 'Nature et eau', floor: 'Au sol' };
  /**
   * Types de meubles. `w`, `h` : taille proposée ; `wide`, `tall` : tailles permises ; `square` : autant de large que de haut.
   * `stops` : 'H' arrête pions et vue, 'L' les pions seulement, '.' rouvre le passage (un pont), '' ne change rien. `cells` : cases occupées, toutes par défaut.
   */
  const KINDS = {
    table: { name: 'Table', group: 'home', w: 3, h: 2, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h) + stripes(x + 0.1, y + 0.1, w - 0.2, h - 0.2, (Math.max(w, h) - 0.2) / Math.max(w, h), 'stroke-width=".04"') },
    roundtable: { name: 'Table ronde', group: 'home', w: 2, h: 2, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => disc(x + w / 2, y + w / 2, w / 2 - 0.15) + (w > 2 ? disc(x + w / 2, y + w / 2, w / 2 - 0.4) + `<path d="${SIGNS[4](x + w / 2, y + w / 2, w / 8)}"/>` : disc(x + w / 2, y + w / 2, 0.16, `fill="${INK}"`)) },
    maptable: { name: 'Table des cartes', group: 'home', w: 4, h: 3, wide: [2, 6], tall: [2, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h) + inset(x, y, w, h, 0.35, 'stroke-width=".04"') + `<path d="M${x + 0.35} ${y + h * 0.6}q${w * 0.15} ${-h * 0.25} ${w * 0.3} ${-h * 0.05}t${w * 0.25} ${-h * 0.12}t${w * 0.2} ${-h * 0.2}"/>` + burst(x + w * 0.72, y + h * 0.7, 0.1, 0.36, 4, `fill="${INK}"`) + disc(x + w * 0.25, y + h * 0.3, 0.12) + `<path stroke-dasharray=".2 .2" d="M${x + w * 0.25} ${y + h * 0.3}L${x + w * 0.6} ${y + h * 0.36}"/>` },
    desk: { name: 'Bureau', group: 'home', w: 2, h: 1, wide: [1, 4], tall: [1, 3], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h) + `<path d="M${x + 0.35} ${y + 0.35}h${Math.min(1, w - 0.7)}M${x + 0.35} ${y + 0.6}h${Math.min(0.7, w - 0.7)}"/>` },
    counter: { name: 'Comptoir', group: 'home', w: 4, h: 1, wide: [1, 10], tall: [1, 10], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + inset(x, y, w, h, 0.3, 'stroke-width=".04"') },
    bench: {
      name: 'Banc', group: 'home', w: 3, h: 1, wide: [1, 6], tall: [1, 6], stops: 'L',
      art: (x, y, w, h) => inset(x, y, w, h, 0.2) + (h > w ? range(h - 1).map(at => `<path d="M${x + 0.2} ${y + at + 1}h${w - 0.4}"/>`) : range(w - 1).map(at => `<path d="M${x + at + 1} ${y + 0.2}v${h - 0.4}"/>`)).join('')
    },
    stool: { name: 'Tabouret (n’arrête personne)', group: 'home', w: 1, h: 1, stops: '', art: (x, y) => disc(x + 0.5, y + 0.5, 0.24) },
    bed: { name: 'Lit', group: 'home', w: 1, h: 2, wide: [1, 2], tall: [2, 2], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + box(x + 0.18, y + 0.18, w - 0.36, 0.42) + `<path d="M${x + 0.06} ${y + 0.85}h${w - 0.12}M${x + 0.06} ${y + 1.02}h${w - 0.12}"/>` },
    throne: { name: 'Trône', group: 'home', w: 2, h: 2, stops: 'L', art: (x, y) => box(x + 0.25, y + 0.1, 1.5, 0.45, `fill="${INK}"`) + box(x + 0.35, y + 0.55, 1.3, 1.05) + box(x + 0.15, y + 0.55, 0.3, 1.15) + box(x + 1.55, y + 0.55, 0.3, 1.15) + `<path d="${SIGNS[0](x + 1, y + 1.1, 0.28)}"/>` },
    screen: { name: 'Paravent', group: 'home', w: 1, h: 2, wide: [1, 1], tall: [2, 4], stops: 'H', art: (x, y, w, h) => `<path stroke-width=".15" d="M${x + 0.3} ${y + 0.08}${range(h * 2).map(at => `l${at % 2 ? -0.4 : 0.4} ${(h - 0.16) / (h * 2)}`).join('')}"/>` },
    armchair: { name: 'Fauteuil', group: 'home', w: 1, h: 1, stops: 'L', art: (x, y) => box(x + 0.1, y + 0.08, 0.8, 0.26, `fill="${INK}"`) + box(x + 0.08, y + 0.2, 0.2, 0.68) + box(x + 0.72, y + 0.2, 0.2, 0.68) + box(x + 0.28, y + 0.34, 0.44, 0.5) },
    canopy: { name: 'Lit à baldaquin', group: 'home', w: 3, h: 3, wide: [2, 4], tall: [3, 4], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + inset(x, y, w, h, 0.24, 'stroke-dasharray=".22 .16"') + [0.4, w / 2 + 0.08].map(dx => box(x + dx, y + 0.42, w / 2 - 0.48, 0.55)).join('') + `<path d="M${x + 0.24} ${y + 1.25}h${w - 0.48}M${x + 0.24} ${y + 1.45}h${w - 0.48}"/>` + [[0.15, 0.15], [w - 0.15, 0.15], [0.15, h - 0.15], [w - 0.15, h - 0.15]].map(([dx, dy]) => disc(x + dx, y + dy, 0.13, `fill="${INK}"`)).join('') },
    mirror: { name: 'Miroir', group: 'home', w: 3, h: 1, wide: [1, 8], tall: [1, 1], stops: 'H', art: (x, y, w) => box(x + 0.05, y + 0.28, w - 0.1, 0.44, 'stroke-width=".11"') + range(w).map(at => `<path stroke="${PLAN}" d="M${x + at + 0.3} ${y + 0.62}l.2-.24M${x + at + 0.5} ${y + 0.62}l.2-.24"/>`).join('') },
    showcase: { name: 'Vitrine', group: 'home', w: 2, h: 1, wide: [1, 4], tall: [1, 4], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + inset(x, y, w, h, 0.24, 'stroke-width=".04"') + range(Math.max(w, h)).map(at => { const cx = x + (w >= h ? at + 0.5 : w / 2), cy = y + (w >= h ? h / 2 : at + 0.5); return `<path d="${SIGNS[(at * 3 + 5) % 6](cx, cy, 0.15)}"/>`; }).join('') },

    crate: { name: 'Caisse', group: 'store', w: 1, h: 1, stops: 'L', art: (x, y) => inset(x, y, 1, 1, 0.08) + `<path d="M${x + 0.1} ${y + 0.1}l.8.8M${x + 0.9} ${y + 0.1}l-.8.8"/>` },
    cask: { name: 'Tonneau', group: 'store', w: 1, h: 1, stops: 'L', art: (x, y) => barrel(x + 0.5, y + 0.5) },
    sack: { name: 'Sac', group: 'store', w: 1, h: 1, stops: 'L', art: (x, y) => `<path d="M${x + 0.2} ${y + 0.85}q-.2-.5.18-.62l-.08-.13h.4l-.08.13q.38.12.18.62Z"/>` },
    chest: { name: 'Coffre', group: 'store', w: 1, h: 1, stops: 'L', art: (x, y) => box(x + 0.1, y + 0.2, 0.8, 0.6) + `<path d="M${x + 0.1} ${y + 0.45}h.8"/>` + box(x + 0.42, y + 0.38, 0.16, 0.2, `fill="${INK}"`) },
    shelf: {
      name: 'Étagère', group: 'store', w: 3, h: 1, wide: [1, 8], tall: [1, 8], stops: 'H', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + (h > w
        ? `<path d="M${x + w / 2} ${y + 0.08}v${h - 0.16}"/>` + range(h * 3 - 1).map(at => `<path d="M${x + 0.08} ${y + (at + 1) / 3}h${w - 0.16}" stroke-width=".04"/>`).join('')
        : `<path d="M${x + 0.08} ${y + h / 2}h${w - 0.16}"/>` + range(w * 3 - 1).map(at => `<path d="M${x + (at + 1) / 3} ${y + 0.08}v${h - 0.16}" stroke-width=".04"/>`).join(''))
    },
    rack: { name: 'Râtelier d’armes', group: 'store', w: 3, h: 1, wide: [1, 6], tall: [1, 1], stops: 'L', art: (x, y, w) => inset(x, y, w, 1, 0.15) + range(w * 2 - 1).map(at => `<path d="M${x + 0.5 + at / 2} ${y - 0.15}v1.2M${x + 0.38 + at / 2} ${y + 0.1}h.24"/>`).join('') },
    vault: { name: 'Chambre forte', group: 'store', w: 4, h: 4, wide: [2, 6], tall: [2, 6], square: true, stops: 'H', art: (x, y, w) => { const c = [x + w / 2, y + w / 2]; return inset(x, y, w, w, 0.06, 'stroke-width=".16"') + inset(x, y, w, w, 0.4) + disc(...c, w * 0.22) + disc(...c, w * 0.09, `fill="${INK}"`) + spokes(...c, w * 0.09, w * 0.28, 6) + [[0.23, 0.23], [w - 0.23, 0.23], [0.23, w - 0.23], [w - 0.23, w - 0.23]].map(([dx, dy]) => disc(x + dx, y + dy, 0.07, `fill="${INK}"`)).join(''); } },
    booth: { name: 'Guérite', group: 'store', w: 2, h: 2, stops: 'H', art: (x, y) => inset(x, y, 2, 2, 0.06) + `<path d="M${x + 0.06} ${y + 0.06}l1.88 1.88M${x + 1.94} ${y + 0.06}l-1.88 1.88"/>` + disc(x + 1, y + 1, 0.16, `fill="${INK}"`) },
    stall: {
      name: 'Étal', group: 'store', w: 4, h: 2, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + range((w + h) * 2 - 1).map(at => {
        const d = (at + 1) / 2, a = [x + Math.min(d, w), y + Math.max(0, d - w)], b = [x + Math.max(0, d - h), y + Math.min(d, h)];
        return `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke-width=".05"/>`;
      }).join('')
    },

    hearth: { name: 'Foyer', group: 'work', w: 2, h: 1, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.05, 'stroke-width=".14"') + inset(x, y, w, h, 0.25, 'stroke-width=".04"') + range(Math.max(w, h)).map(at => { const cx = x + (w >= h ? at + 0.5 : w / 2), cy = y + (w >= h ? h / 2 : at + 0.5); return `<path fill="${INK}" d="M${cx} ${cy - 0.24}q.26.2.12.4q-.12.12-.24 0q-.14-.2.12-.4Z"/>`; }).join('') },
    anvil: { name: 'Enclume', group: 'work', w: 1, h: 1, stops: 'L', art: (x, y) => `<path fill="${INK}" d="M${x + 0.08} ${y + 0.3}h.84q-.02.22-.27.24v.14l.15.16h-.6l.15-.16v-.14q-.25 0-.27-.24Z"/>` },
    cauldron: { name: 'Chaudron', group: 'work', w: 1, h: 1, stops: 'L', art: (x, y) => disc(x + 0.5, y + 0.5, 0.4, 'stroke-width=".13"') + disc(x + 0.4, y + 0.45, 0.08) + disc(x + 0.6, y + 0.58, 0.06) },
    lab: { name: 'Paillasse', group: 'work', w: 2, h: 4, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h) + rect(0, 0, w, h).filter(([dx, dy]) => (dx + dy) % 2 === 0).map(([dx, dy]) => { const cx = x + dx + 0.5, cy = y + dy + 0.5; return dy % 3 === 1 ? disc(cx, cy, 0.22) + disc(cx, cy, 0.08, `fill="${INK}"`) : `<path d="M${cx - 0.08} ${cy - 0.28}h.16v.2l.18.36h-.52l.18-.36Z"/>`; }).join('') },
    cart: { name: 'Wagonnet', group: 'work', w: 1, h: 2, stops: 'L', art: (x, y) => inset(x, y, 1, 2, 0.12) + inset(x, y, 1, 2, 0.28, 'stroke-width=".05"') + [[0.05, 0.45], [0.95, 0.45], [0.05, 1.55], [0.95, 1.55]].map(([dx, dy]) => `<path stroke-width=".14" d="M${x + dx} ${y + dy - 0.18}v.36"/>`).join('') + rock(x + 0.42, y + 0.8, 0.13) + rock(x + 0.58, y + 1.2, 0.14) },
    valve: { name: 'Roue de vanne', group: 'work', w: 1, h: 1, stops: 'L', art: (x, y) => disc(x + 0.5, y + 0.5, 0.38, 'stroke-width=".11"') + spokes(x + 0.5, y + 0.5, 0.1, 0.38, 6) + disc(x + 0.5, y + 0.5, 0.1, `fill="${INK}"`) },
    gear: { name: 'Engrenage', group: 'work', w: 2, h: 2, wide: [1, 4], tall: [1, 4], square: true, stops: 'L', art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2, n = 6 + w * 2; return ring(...c, r * 0.84, n, (px, py, _at, a) => `<rect x="${px - r * 0.12}" y="${py - r * 0.12}" width="${r * 0.24}" height="${r * 0.24}" fill="${INK}" transform="rotate(${(a * 180) / Math.PI} ${px} ${py})"/>`) + disc(...c, r * 0.74, 'fill="#fff" stroke-width=".11"') + spokes(...c, r * 0.24, r * 0.7, 5) + disc(...c, r * 0.24, `fill="${INK}"`); } },
    scales: { name: 'Balance', group: 'work', w: 6, h: 4, wide: [3, 8], tall: [2, 6], stops: 'L', art: (x, y, w, h) => { const cy = y + h / 2, r = Math.min(w / 5, h / 2 - 0.15), a = x + r + 0.12, b = x + w - r - 0.12; return `<path stroke-width=".16" d="M${a} ${cy}H${b}"/>` + [a, b].map((cx, n) => disc(cx, cy, r, 'fill="#fff"') + disc(cx, cy, r * 0.78) + `<path d="${SIGNS[n * 4](cx, cy, r * 0.32)}"/>`).join('') + burst(x + w / 2, cy, 0.28, 0.5, 4, `fill="${INK}"`) + `<path d="M${x + w / 2} ${y + 0.2}V${y + h - 0.2}M${x + w / 2 - 0.5} ${y + 0.2}h1M${x + w / 2 - 0.5} ${y + h - 0.2}h1"/>`; } },
    telescope: { name: 'Télescope', group: 'work', w: 4, h: 4, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r - 0.1) + disc(...c, r * 0.8) + ring(...c, r * 0.87, 24, (px, py) => disc(px, py, 0.035, `fill="${INK}"`)) + `<g transform="rotate(-38 ${c[0]} ${c[1]})">` + box(c[0] - r * 0.62, c[1] - r * 0.11, r * 0.5, r * 0.22, 'fill="#fff"') + box(c[0] - r * 0.14, c[1] - r * 0.17, r * 0.5, r * 0.34, 'fill="#fff"') + box(c[0] + r * 0.34, c[1] - r * 0.24, r * 0.4, r * 0.48, `fill="${INK}"`) + '</g>' + disc(...c, r * 0.1, 'fill="#fff"'); } },
    dummy: { name: 'Mannequin', group: 'work', w: 1, h: 1, stops: 'L', art: (x, y) => `<path stroke-width=".16" d="M${x + 0.1} ${y + 0.5}h.8"/>` + box(x + 0.32, y + 0.34, 0.36, 0.4, 'fill="#fff"') + disc(x + 0.5, y + 0.46, 0.17, `fill="${INK}"`) + `<path d="M${x + 0.2} ${y + 0.9}l.6-.1M${x + 0.2} ${y + 0.8}l.6.1"/>` },
    target: { name: 'Cible', group: 'work', w: 1, h: 1, stops: 'L', art: (x, y) => disc(x + 0.5, y + 0.5, 0.42) + disc(x + 0.5, y + 0.5, 0.26) + disc(x + 0.5, y + 0.5, 0.1, `fill="${INK}"`) },
    bars: { name: 'Grille', group: 'work', w: 3, h: 1, wide: [1, 8], tall: [1, 1], stops: 'L', art: (x, y, w) => `<path stroke-width=".1" d="M${x} ${y + 0.36}h${w}M${x} ${y + 0.64}h${w}"/>` + range(w * 3).map(at => disc(+(x + (at + 0.5) / 3).toFixed(3), y + 0.5, 0.1, `fill="${INK}"`)).join('') },

    column: { name: 'Colonne', group: 'stone', w: 2, h: 2, stops: 'H', art: (x, y) => inset(x, y, 2, 2, 0.12) + disc(x + 1, y + 1, 0.72, `fill="${INK}"`) },
    pillar: { name: 'Pilier', group: 'stone', w: 1, h: 1, stops: 'H', art: (x, y) => pillar(x, y) + inset(x, y, 1, 1, 0.02) },
    statue: { name: 'Statue', group: 'stone', w: 2, h: 2, wide: [1, 6], tall: [1, 6], square: true, stops: 'H', art: (x, y, w) => { const k = w / 2, c = [x + k, y + k]; return inset(x, y, w, w, 0.06) + (w > 2 ? inset(x, y, w, w, 0.35, 'stroke-width=".04"') : '') + `<path d="M${c[0] - 0.62 * k} ${c[1] + 0.45 * k}q${0.05 * k}${-0.62 * k} ${0.62 * k}${-0.62 * k}t${0.62 * k} ${0.62 * k}q${-0.62 * k} ${0.35 * k} ${-1.24 * k} 0Z"/>` + disc(c[0], c[1] - 0.22 * k, 0.24 * k, `fill="${INK}"`); } },
    altar: { name: 'Autel', group: 'stone', w: 3, h: 1, wide: [2, 4], tall: [1, 2], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + inset(x, y, w, h, 0.2, 'stroke-width=".04"') + `<path d="${SIGNS[4](x + w / 2, y + h / 2, 0.22)}"/>` + [0.45, w - 0.45].map(dx => disc(x + dx, y + h / 2, 0.1, `fill="${INK}"`)).join('') },
    tomb: { name: 'Sarcophage', group: 'stone', w: 2, h: 3, wide: [2, 4], tall: [3, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + inset(x, y, w, h, 0.26) + disc(x + w / 2, y + 0.375 * w, 0.12 * w) + `<path d="M${x + w / 2 - 0.18 * w} ${y + 0.6 * w}h${0.36 * w}l${-0.06 * w} ${h - 0.95 * w}h${-0.24 * w}Z"/>` },
    plinth: { name: 'Socle gravé', group: 'stone', w: 1, h: 1, stops: 'L', art: (x, y, _w, _h, sign = SIGNS[0]) => inset(x, y, 1, 1, 0.08) + `<path d="${sign(x + 0.5, y + 0.5, 0.26)}"/>` },
    relic: { name: 'Reliquaire', group: 'stone', w: 4, h: 4, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r - 0.12) + burst(...c, r * 0.72, r * 0.72, 4) + burst(...c, r * 0.18, r * 0.5, 4, `fill="${INK}"`) + petals(...c, r * 0.82, 8, 0.07, `fill="${INK}"`); } },
    grave: { name: 'Stèle', group: 'stone', w: 1, h: 2, wide: [1, 1], tall: [1, 2], stops: 'L', art: (x, y, _w, h) => `<path fill="#fff" d="M${x + 0.14} ${y + 0.62}v-.24q0-.28.36-.28t.36.28v.24Z"/><path stroke-width=".05" d="M${x + 0.32} ${y + 0.34}h.36M${x + 0.32} ${y + 0.48}h.24"/>` + (h > 1 ? box(x + 0.18, y + 0.76, 0.64, h - 0.9, 'stroke-dasharray=".16 .12"') : '') },
    bones: { name: 'Tas d’os', group: 'stone', w: 2, h: 2, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => rect(x, y, w, h).map(([cx, cy]) => { const roll = fixed(cx, cy), a = roll(1) * 180, mx = cx + 0.5, my = cy + 0.5; return `<g transform="rotate(${a.toFixed(1)} ${mx} ${my})"><path stroke-width=".09" d="M${mx - 0.36} ${my + 0.18}h.72"/>` + [[-0.36, 0.13], [-0.36, 0.24], [0.36, 0.13], [0.36, 0.24]].map(([dx, dy]) => disc(mx + dx, my + dy, 0.05, `fill="${INK}"`)).join('') + '</g>' + ((cx + cy) % 2 ? `<path stroke-width=".07" d="M${cx + 0.2} ${cy + 0.2}l.5.5"/>` : disc(mx, my - 0.12, 0.22, 'fill="#fff"') + disc(mx - 0.08, my - 0.12, 0.045, `fill="${INK}"`) + disc(mx + 0.08, my - 0.12, 0.045, `fill="${INK}"`) + `<path d="M${mx - 0.07} ${my + 0.1}v.09M${mx + 0.07} ${my + 0.1}v.09"/>`); }).join('') },
    pit: { name: 'Fosse de fouille', group: 'stone', w: 4, h: 4, wide: [2, 8], tall: [2, 8], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + inset(x, y, w, h, 0.4, `fill="${LINE}" fill-opacity=".45"`) + `<path stroke-width=".04" d="${range(w - 1).map(at => `M${x + at + 1} ${y + 0.4}v${h - 0.8}`).join('')}${range(h - 1).map(at => `M${x + 0.4} ${y + at + 1}h${w - 0.8}`).join('')}"/>` + `<path d="${SIGNS[2](x + w * 0.35, y + h * 0.62, 0.22)}${SIGNS[1](x + w * 0.68, y + h * 0.36, 0.22)}"/>` + [[0.08, 0.08], [w - 0.08, 0.08], [0.08, h - 0.08], [w - 0.08, h - 0.08]].map(([dx, dy]) => disc(x + dx, y + dy, 0.1, `fill="${INK}"`)).join('') },
    circle: {
      name: 'Cercle rituel', group: 'stone', w: 6, h: 6, stops: 'L', cells: () => rect(0, 0, 6, 6).filter(([x, y]) => Math.hypot(x - 2.5, y - 2.5) < 3.4),
      art: (x0, y0) => { const x = x0 + 3, y = y0 + 3; return disc(x, y, 2.9) + disc(x, y, 2.6) + disc(x, y, 1.6) + ring(x, y, 2.1, 12, (px, py, n) => `<path d="${SIGNS[n % 6](px, py, 0.2)}"/>`) + `<path d="M${x} ${y - 1.6}L${x + 1.6} ${y}L${x} ${y + 1.6}L${x - 1.6} ${y}Z"/>` + disc(x, y, 0.45) + spokes(x, y, 0.45, 1.1, 8); }
    },

    rubble: { name: 'Gravats', group: 'nature', w: 1, h: 1, stops: 'H', art: (x, y) => { const roll = fixed(x, y); return rock(x + 0.38 + roll(1) * 0.2, y + 0.4 + roll(2) * 0.2, 0.34 + roll(3) * 0.14) + rock(x + 0.72, y + 0.74, 0.16 + roll(4) * 0.12); } },
    stalagmite: { name: 'Stalagmite', group: 'nature', w: 1, h: 1, wide: [1, 3], tall: [1, 3], square: true, stops: 'H', art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return burst(...c, r * 0.78, r * 0.97, 7, 'fill="#fff"') + burst(...c, r * 0.45, r * 0.62, 6) + burst(...c, r * 0.14, r * 0.28, 5, `fill="${INK}"`); } },
    tree: { name: 'Arbre', group: 'nature', w: 2, h: 2, wide: [1, 4], tall: [1, 4], square: true, stops: 'H', art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return petals(...c, r * 0.62, 8, r * 0.34, 'fill="#fff"') + disc(...c, r * 0.62, 'fill="#fff" stroke="none"') + petals(...c, r * 0.4, 5, r * 0.16, `stroke="${PLAN}"`) + disc(...c, r * 0.14, `fill="${INK}"`); } },
    mushroom: { name: 'Champignon géant', group: 'nature', w: 2, h: 2, wide: [1, 3], tall: [1, 3], square: true, stops: 'H', art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r * 0.92, 'fill="#fff"') + disc(...c, r * 0.76, 'stroke-width=".04"') + petals(...c, r * 0.5, 5, r * 0.14, `fill="${INK}"`) + disc(...c, r * 0.17, `fill="${INK}"`); } },
    crystal: { name: 'Amas de cristal', group: 'nature', w: 2, h: 2, wide: [1, 6], tall: [1, 6], square: true, stops: 'H', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return burst(...c, r * 0.6, r * 0.94, w > 2 ? 9 : 5, `fill="#fff" stroke="${INK}"`) + `<g stroke="${PLAN}" stroke-width=".05" transform="rotate(-90 ${c[0]} ${c[1]})">${spokes(...c, 0, r * 0.86, w > 2 ? 9 : 5)}</g>` + burst(...c, r * 0.24, r * 0.5, w > 2 ? 6 : 4, `fill="${PLAN}"`); } },
    nest: { name: 'Nid', group: 'nature', w: 4, h: 4, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return range(9).map(at => `<ellipse cx="${c[0]}" cy="${c[1]}" rx="${(r * (0.92 - (at % 3) * 0.1)).toFixed(3)}" ry="${(r * (0.78 - (at % 3) * 0.1)).toFixed(3)}" stroke-width=".05" transform="rotate(${at * 37} ${c[0]} ${c[1]})"/>`).join('') + ring(...c, r * 0.24, 3, (px, py) => `<ellipse cx="${px}" cy="${py}" rx="${r * 0.13}" ry="${r * 0.18}" fill="#fff"/>`); } },
    tent: { name: 'Tente', group: 'nature', w: 3, h: 3, wide: [2, 5], tall: [2, 5], stops: 'H', art: (x, y, w, h) => inset(x, y, w, h, 0.08) + `<path stroke-width=".12" d="M${x + w / 2} ${y + 0.08}V${y + h - 0.08}"/><path d="M${x + 0.08} ${y + 0.08}L${x + w / 2} ${y + 0.5}L${x + w - 0.08} ${y + 0.08}"/><path fill="${INK}" d="M${x + w / 2 - 0.4} ${y + h - 0.08}L${x + w / 2} ${y + h - 1}L${x + w / 2 + 0.4} ${y + h - 0.08}Z"/>` },
    flowers: { name: 'Parterre', group: 'nature', w: 3, h: 2, wide: [1, 6], tall: [1, 6], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + rect(x, y, w, h).map(([cx, cy]) => (cx + cy) % 2 ? disc(cx + 0.5, cy + 0.5, 0.09, `fill="${INK}"`) + petals(cx + 0.5, cy + 0.5, 0.2, 5, 0.09) : `<path d="M${cx + 0.3} ${cy + 0.7}q.2-.1.2-.4q0 .3.2.4M${cx + 0.5} ${cy + 0.75}v-.4"/>`).join('') },
    river: { name: 'Eau', group: 'nature', w: 2, h: 4, wide: [1, 20], tall: [1, 20], stops: 'L', art: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PLAN}" stroke="${INK}"/>` + (w === 2 ? range(h - 1).map(at => `<path stroke="#fff" d="M${x + 0.15 + (at % 2) * 0.4} ${y + at + 1}q.32-.25.64 0t.64 0"/>`).join('') : range(h).flatMap(dy => range(Math.floor(w / 2)).map(at => ripple(x + 0.15 + at * 2 + (dy % 2) * 0.4, y + dy + 0.6))).join('')) },
    pool: { name: 'Bassin', group: 'nature', w: 4, h: 4, wide: [2, 10], tall: [2, 10], stops: 'L', art: (x, y, w, h) => inset(x, y, w, h, 0.05) + `<rect x="${x + 0.45}" y="${y + 0.45}" width="${w - 0.9}" height="${h - 0.9}" fill="${PLAN}"/>` + range(h - 1).flatMap(dy => range(Math.floor((w - 1) / 2)).map(at => ripple(x + 0.7 + at * 2 + (dy % 2) * 0.35, y + dy + 1))).join('') },
    fountain: { name: 'Fontaine', group: 'nature', w: 4, h: 4, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r - 0.08) + disc(...c, r * 0.8, `fill="${PLAN}"`) + disc(...c, r * 0.36, 'fill="#fff"') + disc(...c, r * 0.14, `fill="${INK}"`) + ring(...c, r * 0.58, 8, (px, py) => disc(+px.toFixed(3), +py.toFixed(3), 0.08, 'fill="#fff" stroke="none"')); } },
    well: { name: 'Puits', group: 'nature', w: 2, h: 2, wide: [2, 6], tall: [2, 6], square: true, stops: 'L', cells: round, art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r - 0.08) + spokes(...c, r * 0.62, r - 0.08, 6 + w * 2) + disc(...c, r * 0.62, `fill="${INK}"`) + `<path stroke="#fff" d="M${c[0] - r * 0.3} ${c[1] + r * 0.1}q${r * 0.15} ${-r * 0.14} ${r * 0.3} 0t${r * 0.3} 0"/>` + `<path stroke-width=".13" stroke="#fff" d="M${c[0] - r * 0.6} ${c[1] - r * 0.2}h${r * 1.2}"/><path stroke-width=".08" d="M${c[0] - r * 0.9} ${c[1] - r * 0.2}h${r * 1.8}"/>`; } },
    boat: { name: 'Barque', group: 'nature', w: 4, h: 2, wide: [2, 6], tall: [1, 3], stops: 'L', art: (x, y, w, h) => Art.boat(x + 0.1, y + h * 0.12, w - 0.2, h * 0.76) },

    bridge: { name: 'Pont', group: 'floor', w: 4, h: 2, wide: [1, 10], tall: [2, 6], stops: '.', art: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>` + range(w * 2 - 1).map(at => `<path d="M${x + (at + 1) / 2} ${y}v${h}" stroke-width=".05"/>`).join('') + `<path d="M${x - 0.2} ${y}h${w + 0.4}M${x - 0.2} ${y + h}h${w + 0.4}" stroke-width=".13"/>` },
    pontoon: { name: 'Ponton', group: 'floor', w: 2, h: 4, wide: [1, 20], tall: [1, 20], stops: '.', art: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>` + (h >= w ? range(h * 2 - 1).map(at => `<path d="M${x} ${y + (at + 1) / 2}h${w}" stroke-width=".05"/>`) : range(w * 2 - 1).map(at => `<path d="M${x + (at + 1) / 2} ${y}v${h}" stroke-width=".05"/>`)).join('') + [[0.12, 0.12], [w - 0.12, 0.12], [0.12, h - 0.12], [w - 0.12, h - 0.12]].map(([dx, dy]) => disc(x + dx, y + dy, 0.12, `fill="${INK}"`)).join('') },
    stairs: { name: 'Escalier', group: 'floor', w: 4, h: 2, wide: [1, 6], tall: [1, 6], stops: '', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + range(w * 2 - 1).map(at => `<path d="M${x + (at + 1) / 2} ${+(y + 0.06 + (at * (h - 0.4)) / (w * 5)).toFixed(3)}V${+(y + h - 0.06 - (at * (h - 0.4)) / (w * 5)).toFixed(3)}"/>`).join('') },
    trapdoor: { name: 'Trappe', group: 'floor', w: 1, h: 1, wide: [1, 2], tall: [1, 2], square: true, stops: '', art: (x, y, w) => inset(x, y, w, w, 0.08) + `<path d="M${x + w / 3} ${y + 0.08}v${w - 0.16}M${x + (w * 2) / 3} ${y + 0.08}v${w - 0.16}"/>` + disc(x + w / 2, y + w * 0.78, 0.09) },
    rails: { name: 'Rails', group: 'floor', w: 1, h: 6, wide: [1, 1], tall: [1, 20], stops: '', art: (x, y, _w, h) => range(h * 2).map(at => `<path stroke-width=".05" d="M${x + 0.05} ${y + at / 2 + 0.25}h.9"/>`).join('') + `<path d="M${x + 0.22} ${y}v${h}M${x + 0.78} ${y}v${h}"/>` },
    dais: { name: 'Estrade', group: 'floor', w: 5, h: 3, wide: [2, 12], tall: [2, 12], stops: '', art: (x, y, w, h) => inset(x, y, w, h, 0.06) + inset(x, y, w, h, 0.28, 'stroke-width=".04"') },
    portal: { name: 'Dalle de portail', group: 'floor', w: 6, h: 6, wide: [3, 8], tall: [3, 8], square: true, stops: '', art: (x, y, w) => { const c = [x + w / 2, y + w / 2], r = w / 2; return disc(...c, r - 0.08) + disc(...c, r * 0.7) + disc(...c, r * 0.64, `stroke="${PLAN}"`) + ring(...c, r * 0.83, 8, (px, py, n) => `<path d="${SIGNS[n % 6](px, py, r * 0.075)}"/>`) + range(3).map(n => `<path stroke="${PLAN}" transform="rotate(${n * 120} ${c[0]} ${c[1]})" d="M${c[0]} ${c[1]}q${r * 0.1} ${-r * 0.4} ${r * 0.52} ${-r * 0.3}"/>`).join('') + disc(...c, r * 0.1); } },
    rug: { name: 'Tapis', group: 'floor', w: 4, h: 3, wide: [1, 12], tall: [1, 12], stops: '', art: (x, y, w, h) => inset(x, y, w, h, 0.12, `stroke="${PLAN}"`) + inset(x, y, w, h, 0.34, `stroke="${PLAN}" stroke-dasharray=".18 .14"`) + stripes(x + 0.12, y - 0.02, w - 0.24, 0.12, 0.25, `stroke="${PLAN}" stroke-width=".04"`) + stripes(x + 0.12, y + h - 0.1, w - 0.24, 0.12, 0.25, `stroke="${PLAN}" stroke-width=".04"`) }
  };
  for (const kind of Object.values(KINDS)) { kind.wide ||= [kind.w, kind.w]; kind.tall ||= [kind.h, kind.h]; }

  /** Place prise sur la grille : un quart de tour échange largeur et hauteur. */
  const spanOf = ({ w, h, turn = 0 }) => (turn % 2 ? [h, w] : [w, h]);
  const turned = ([x, y], w, h, turn) => { for (let n = 0; n < turn; n++) { [x, y] = [h - 1 - y, x]; [w, h] = [h, w]; } return [x, y]; };
  function cellsOf(piece) {
    const kind = KINDS[piece.kind], { x, y, w, h, turn = 0 } = piece;
    return (kind.cells ? kind.cells(w, h) : rect(0, 0, w, h)).map(cell => turned(cell, w, h, turn)).map(([dx, dy]) => [x + dx, y + dy]);
  }
  function artOf(piece, extra) {
    const { x, y, w, h, turn = 0 } = piece, { art } = KINDS[piece.kind];
    if (!turn) return art(x, y, w, h, extra);
    const [sw, sh] = spanOf(piece), cx = x + sw / 2, cy = y + sh / 2;
    return `<g transform="rotate(${turn * 90} ${cx} ${cy})">${art(cx - w / 2, cy - h / 2, w, h, extra)}</g>`;
  }
  /** Meuble posé : son dessin, ses cases, ce qu'il arrête, et de quoi le reprendre dans l'éditeur. */
  function put(kind, x, y, w = KINDS[kind].w, h = KINDS[kind].square ? w : KINDS[kind].h, turn = 0, extra) {
    const piece = { kind, x, y, w, h, turn };
    return { art: artOf(piece, extra), stops: KINDS[kind].stops, cells: cellsOf(piece), pieces: [piece] };
  }
  /** Décor sans effet : gravures, fissures. */
  const drawn = (...art) => ({ art: art.join(''), stops: '', cells: [], pieces: [] });
  return { GROUPS, KINDS, SIGNS, INK, PLAN, LINE, rect, inset, ring, spokes, fire, spanOf, cellsOf, artOf, put, drawn };
});
