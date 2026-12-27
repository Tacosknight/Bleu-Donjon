'use strict';
// Lecture des cartes « Universal VTT » (.dd2vtt, .uvtt, .df2vtt) : un JSON avec l'image en
// base64 et, en nombre de cases, les murs, portes et lumières. Le fichier vient d'un tiers :
// tout ce qui n'est pas un nombre utilisable est écarté et compté, jamais deviné.
const { CELL } = require('../../public/js/shared/grid');
const { fail } = require('./assetService');

const MAX_CELLS = 320;      // 16 000 px, limite du brouillard
const MAX_WALLS = 5000;
const MAX_LIGHTS = 500;
const list = value => Array.isArray(value) ? value : [];
const positive = value => Number.isFinite(value) && value > 0;

/** Couleur RVB. Sur huit chiffres, les deux premiers sont l'opacité. */
function colorOf(value) {
  const hex = typeof value === 'string' && value.replace(/^#/, '').match(/^(?:[0-9a-f]{2})?([0-9a-f]{6})$/i)?.[1];
  return hex ? `#${hex.toLowerCase()}` : undefined;
}
/** Points alignés d'une même ligne : inutiles, et coûteux pour le calcul de la vue. */
function simplify(points) {
  const result = [];
  for (const point of points) {
    const [a, b] = result.slice(-2);
    if (b && b.x === point.x && b.y === point.y) continue;
    if (a && b) {
      const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
      const forward = (b.x - a.x) * (point.x - b.x) + (b.y - a.y) * (point.y - b.y) > 0;
      if (cross === 0 && forward) result.pop();
    }
    result.push(point);
  }
  return result;
}

/**
 * @param {Buffer|string} content
 * @param {{ objects?: boolean }} options objects : garder les contours d'objets (colonnes, meubles)
 * @returns {{ image: Buffer, cells: {w, h}, walls, lights, counts, warnings }} positions en pixels du monde
 */
function parseUvtt(content, { objects = true } = {}) {
  let data;
  try { data = JSON.parse(content.toString('utf8').replace(/^\uFEFF/, '')); } catch { throw fail(400, 'Ce fichier n’est pas une carte Universal VTT lisible.'); }
  const resolution = data?.resolution, size = resolution?.map_size;
  if (typeof data?.image !== 'string' || !positive(size?.x) || !positive(size?.y)) throw fail(400, 'Ce fichier n’est pas une carte Universal VTT : image ou dimensions absentes.');
  if (size.x > MAX_CELLS || size.y > MAX_CELLS) throw fail(400, `Carte trop grande : ${MAX_CELLS} cases de côté au maximum.`);
  const image = Buffer.from(data.image.replace(/^data:[^,]*,/, ''), 'base64');
  if (!image.length) throw fail(400, 'Ce fichier ne contient pas d’image.');

  const origin = { x: Number(resolution.map_origin?.x) || 0, y: Number(resolution.map_origin?.y) || 0 };
  const width = size.x * CELL, height = size.y * CELL;
  let ignored = 0, outside = 0;
  const pointOf = raw => Number.isFinite(raw?.x) && Number.isFinite(raw?.y)
    ? { x: Math.round((raw.x - origin.x) * CELL), y: Math.round((raw.y - origin.y) * CELL) } : null;
  const isOutside = points => [['x', width], ['y', height]].some(([axis, max]) => points.every(p => p[axis] < 0) || points.every(p => p[axis] > max));

  const walls = [];
  const addWall = (a, b, extra) => {
    if (a.x === b.x && a.y === b.y) return false;
    if (isOutside([a, b])) { outside++; return false; }
    walls.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...extra });
    return true;
  };
  for (const line of [...list(data.line_of_sight), ...(objects ? list(data.objects_line_of_sight) : [])]) {
    const points = list(line).map(pointOf);
    if (points.length < 2 || points.includes(null)) { ignored++; continue; }
    simplify(points).forEach((point, index, all) => { if (index) addWall(all[index - 1], point, { wallType: 'wall' }); });
  }
  const wallCount = walls.length;
  let doors = 0;
  for (const portal of list(data.portals)) {
    const [a, b] = list(portal?.bounds).map(pointOf);
    if (!a || !b) { ignored++; continue; }
    if (addWall(a, b, { wallType: 'door', isOpen: portal.closed === false })) doors++;
  }
  if (walls.length > MAX_WALLS) throw fail(400, `Carte trop détaillée : ${walls.length} murs, ${MAX_WALLS} au maximum. Réessayez sans les contours d’objets.`);

  const lights = [];
  for (const light of list(data.lights)) {
    const position = pointOf(light?.position);
    if (!position || !positive(light.range)) { ignored++; continue; }
    if (isOutside([position])) { outside++; continue; }
    lights.push({ ...position, radius: light.range * CELL, color: colorOf(light.color), label: 'Lumière' });
  }
  if (lights.length > MAX_LIGHTS) throw fail(400, `Carte trop détaillée : ${lights.length} lumières, ${MAX_LIGHTS} au maximum.`);

  const warnings = [];
  if (outside) warnings.push(`${outside} élément${outside > 1 ? 's' : ''} hors de l’image, non repris.`);
  if (ignored) warnings.push(`${ignored} élément${ignored > 1 ? 's' : ''} illisible${ignored > 1 ? 's' : ''}, non repris.`);
  if (!wallCount && !doors) warnings.push('Ce fichier ne contient aucun mur.');
  return { image, cells: { w: size.x, h: size.y }, walls, lights, counts: { walls: wallCount, doors, lights: lights.length }, warnings };
}
module.exports = { parseUvtt, MAX_CELLS, MAX_WALLS };
