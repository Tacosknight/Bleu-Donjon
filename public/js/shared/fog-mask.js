'use strict';

// Brouillard fusionné : une seule grille de cases connues, au lieu d'une liste
// de zones qui grandit à chaque pas. Partagé par le serveur et le navigateur.
//
// La grille est découpée en tuiles de 32 × 32 cases de 10 px. Une tuile absente
// est entièrement cachée, « F » est entièrement révélée, sinon 128 octets en base64.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FogMask = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const CELL = 10;
  const SIDE = 32;
  const SPAN = CELL * SIDE;
  const MAX = 16000;
  const ROW_BYTES = SIDE / 8;
  const TILE_BYTES = SIDE * ROW_BYTES;
  const FULL = 'F';
  const KEY = /^(\d{1,2}),(\d{1,2})$/;
  const TILE = /^(?:F|[A-Za-z0-9+/]{171}=)$/;

  function decode(tile) {
    const bytes = new Uint8Array(TILE_BYTES);
    if (tile === FULL) return bytes.fill(255);
    if (!tile) return bytes;
    const text = atob(tile);
    for (let i = 0; i < TILE_BYTES; i++) bytes[i] = text.charCodeAt(i);
    return bytes;
  }

  function encode(bytes) {
    if (bytes.every(b => b === 0)) return null;
    if (bytes.every(b => b === 255)) return FULL;
    return btoa(String.fromCharCode(...bytes));
  }

  const finite = (...values) => values.every(Number.isFinite);
  const clamp = value => Math.max(0, Math.min(MAX, value));

  /** Vérifie une zone reçue d'un client ; renvoie sa forme normalisée. */
  function normalizeArea(area) {
    const fail = () => { throw new Error('Zone de brouillard invalide.'); };
    if (!area || typeof area !== 'object') fail();
    if (area.type === 'polygon') {
      if (!Array.isArray(area.points) || area.points.length < 3 || area.points.length > 2000) fail();
      return { type: 'polygon', points: area.points.map(p => {
        const x = Number(p?.x), y = Number(p?.y);
        if (!finite(x, y)) fail();
        return { x: clamp(x), y: clamp(y) };
      }) };
    }
    const [x, y, w, h, r] = ['x', 'y', 'w', 'h', 'r'].map(key => Number(area[key] || 0));
    if (!finite(x, y, w, h, r)) fail();
    if (area.type === 'circle') return { type: 'circle', x: clamp(x), y: clamp(y), r: Math.max(0, Math.min(MAX, r)) };
    const x1 = clamp(Math.min(x, x + w)), y1 = clamp(Math.min(y, y + h));
    return { type: 'rect', x: x1, y: y1, w: clamp(Math.max(x, x + w)) - x1, h: clamp(Math.max(y, y + h)) - y1 };
  }

  function bounds(area) {
    if (area.type === 'circle') return [area.y - area.r, area.y + area.r];
    if (area.type === 'polygon') {
      let top = Infinity, bottom = -Infinity;
      for (const { y } of area.points) { if (y < top) top = y; if (y > bottom) bottom = y; }
      return [top, bottom];
    }
    return [area.y, area.y + area.h];
  }

  /** Intervalles horizontaux couverts à la hauteur y (règle non nulle, comme le canvas). */
  function spans(area, y) {
    if (area.type === 'circle') {
      const half = Math.sqrt(area.r * area.r - (y - area.y) ** 2);
      return half > 0 ? [[area.x - half, area.x + half]] : [];
    }
    if (area.type !== 'polygon') return [[area.x, area.x + area.w]];
    const crossings = [];
    const { points } = area;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], b = points[i];
      if ((a.y <= y) === (b.y <= y)) continue;
      crossings.push([a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y), a.y <= y ? 1 : -1]);
    }
    crossings.sort((a, b) => a[0] - b[0]);
    const result = [];
    let winding = 0, start = 0;
    for (const [x, direction] of crossings) {
      if (!winding) start = x;
      winding += direction;
      if (!winding) result.push([start, x]);
    }
    return result;
  }

  /**
   * Révèle ou recouvre une zone dans `tiles` ; renvoie true si la grille a changé.
   * Une case compte dès que son centre est dans la zone.
   */
  function paint(tiles, rawArea, reveal = true) {
    const area = normalizeArea(rawArea);
    const touched = new Map();
    const [top, bottom] = bounds(area);
    const last = MAX / CELL - 1;
    const firstRow = Math.max(0, Math.ceil(top / CELL - 0.5));
    const lastRow = Math.min(last, Math.floor(bottom / CELL - 0.5));
    for (let row = firstRow; row <= lastRow; row++) {
      const ty = Math.floor(row / SIDE);
      const offset = (row % SIDE) * ROW_BYTES;
      for (const [x1, x2] of spans(area, (row + 0.5) * CELL)) {
        const from = Math.max(0, Math.ceil(x1 / CELL - 0.5));
        const to = Math.min(last, Math.floor(x2 / CELL - 0.5));
        for (let column = from; column <= to;) {
          const tx = Math.floor(column / SIDE);
          const key = `${tx},${ty}`;
          const end = Math.min(to, (tx + 1) * SIDE - 1);
          // Rien à faire sur une tuile déjà entièrement dans l'état voulu.
          if (tiles[key] === (reveal ? FULL : undefined)) { column = end + 1; continue; }
          let bytes = touched.get(key);
          if (!bytes) touched.set(key, bytes = decode(tiles[key]));
          for (; column <= end; column++) {
            const local = column % SIDE;
            const bit = 128 >> (local % 8);
            if (reveal) bytes[offset + (local >> 3)] |= bit;
            else bytes[offset + (local >> 3)] &= ~bit;
          }
        }
      }
    }
    let changed = false;
    for (const [key, bytes] of touched) {
      const tile = encode(bytes);
      if (tile === (tiles[key] ?? null)) continue;
      changed = true;
      if (tile) tiles[key] = tile;
      else delete tiles[key];
    }
    return changed;
  }

  /** Grille déplacée et mise à l'échelle avec l'image : x → x × k + dx, y → y × k + dy. */
  function rescale(tiles, k, dx, dy) {
    const result = {};
    const known = (x, y, w, h) => paint(result, { type: 'rect', x: x * k + dx, y: y * k + dy, w: w * k, h: h * k });
    for (const [key, tile] of Object.entries(tiles)) {
      const [tx, ty] = key.split(',').map(Number);
      if (tile === FULL) { known(tx * SPAN, ty * SPAN, SPAN, SPAN); continue; }
      const bytes = decode(tile);
      for (let row = 0; row < SIDE; row++) {
        let start = -1;
        for (let column = 0; column <= SIDE; column++) {
          const lit = column < SIDE && bytes[row * ROW_BYTES + (column >> 3)] & (128 >> (column % 8));
          if (lit && start < 0) start = column;
          if (!lit && start >= 0) { known(tx * SPAN + start * CELL, ty * SPAN + row * CELL, (column - start) * CELL, CELL); start = -1; }
        }
      }
    }
    return result;
  }

  function isKnown(tiles, x, y) {
    if (!(x >= 0 && y >= 0 && x < MAX && y < MAX)) return false;
    const tile = tiles[`${Math.floor(x / SPAN)},${Math.floor(y / SPAN)}`];
    if (!tile || tile === FULL) return tile === FULL;
    const column = Math.floor(x / CELL) % SIDE, row = Math.floor(y / CELL) % SIDE;
    return Boolean(decode(tile)[row * ROW_BYTES + (column >> 3)] & (128 >> (column % 8)));
  }

  /** Une grille venue d'une archive ou d'un fichier est-elle bien formée ? */
  const isValid = tiles => Boolean(tiles) && typeof tiles === 'object' && !Array.isArray(tiles) &&
    Object.entries(tiles).every(([key, tile]) => KEY.test(key) && typeof tile === 'string' && TILE.test(tile));

  return { CELL, SIDE, SPAN, MAX, ROW_BYTES, FULL, decode, paint, rescale, isKnown, isValid, normalizeArea };
});
