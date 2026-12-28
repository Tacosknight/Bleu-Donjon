'use strict';

// Trait des cartes « plan bleu » : symboles de mobilier, en cases, et murs déduits du sol.
// Partagé par le script des cartes fournies, le serveur et l'aperçu du navigateur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MapArt = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const INK = '#14242e', PLAN = '#1f5f8b', LINE = '#8fb6cb';
  const range = length => Array.from({ length }, (_, at) => at);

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

  /**
   * Bords entre deux cases, en segments aussi longs que possible. `edge(a, b)` reçoit deux cases voisines [x, y] et rend
   * la nature du bord, ou rien. Rend [x1, y1, x2, y2, nature].
   */
  function outline(columns, rows, edge) {
    const lines = [];
    const trace = (count, steps, kindAt, make) => {
      for (const line of range(count + 1)) for (let at = 0, from = 0, kind = null; at <= steps; at++) {
        const next = at < steps && kindAt(line, at) || null;
        if (next === kind) continue;
        if (kind) lines.push([...make(line, from, at), kind]);
        kind = next; from = at;
      }
    };
    trace(rows, columns, (y, x) => edge([x, y - 1], [x, y]), (y, a, b) => [a, y, b, y]);
    trace(columns, rows, (x, y) => edge([x - 1, y], [x, y]), (x, a, b) => [x, a, x, b]);
    return lines;
  }
  /** Fond bleu hachuré le long des murs, sol blanc, mobilier, puis murs. `lines` : segments de murs ; `id` : unique dans la page ; `clear` : sans fond, pour une image posée sur une carte. */
  function sheet({ columns, rows, cell, isFloor, lines, water = '', art = '', id = 'hatch', attributes = '', clear = false }) {
    const cells = range(rows).flatMap(y => range(columns).filter(x => isFloor(x, y)).map(x => `M${x} ${y}h1v1h-1z`)).join('');
    const walls = lines.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${columns} ${rows}" width="${columns * cell}" height="${rows * cell}"${attributes}>
    <defs><pattern id="${id}" width=".4" height=".4" patternUnits="userSpaceOnUse"><path d="M0 .4L.4 0" stroke="${LINE}" stroke-opacity=".45" stroke-width=".04"/></pattern></defs>
    ${clear ? `<path d="${walls}" stroke="${PLAN}" stroke-width="1.1" stroke-linecap="square"/>` : `<rect width="100%" height="100%" fill="${PLAN}"/>`}<path d="${walls}" stroke="url(#${id})" stroke-width="1.1" stroke-linecap="square"/>
    <path d="${cells}" fill="#fff" stroke="${LINE}" stroke-width=".025"/>
    <g fill="none" stroke-width=".07" stroke-linecap="round">${water}</g>
    <g fill="none" stroke="${INK}" stroke-width=".07" stroke-linecap="round" stroke-linejoin="round">${art}</g>
    <path d="${walls}" stroke="${INK}" stroke-width=".17" stroke-linecap="square"/></svg>`;
  }
  return { INK, PLAN, LINE, range, box, disc, bed, barrel, table, stairs, boat, rock, waves, cracks, claws, pillar, paved, outline, sheet };
});
