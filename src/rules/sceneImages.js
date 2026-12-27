'use strict';
// Images posées sur une scène, sous la grille, les murs et les pions. Position : leur centre.
const { randomUUID } = require('node:crypto');
const { assetIds } = require('../services/imageUrls');

const MAX_IMAGES = 200;
const within = (min, max) => value => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const CHECKS = { x: within(-16000, 32000), y: within(-16000, 32000), w: within(10, 16000), h: within(10, 16000), rotation: within(0, 360), hidden: value => typeof value === 'boolean' };
const nameOf = value => (typeof value === 'string' ? value.trim().slice(0, 80) : '') || 'Image';
const rounded = (key, value) => key === 'hidden' ? value : key === 'rotation' ? Math.round(value) % 360 : Math.round(value);

/** Images lues d'un fichier : une entrée illisible est écartée. */
const readImages = list => (Array.isArray(list) ? list : []).filter(item => item && typeof item.imageUrl === 'string' && assetIds(item.imageUrl).size === 1 && ['x', 'y', 'w', 'h'].every(key => CHECKS[key](item[key])))
  .slice(0, MAX_IMAGES).map(({ id, name, imageUrl, x, y, w, h, rotation, hidden }) => ({ id: id || randomUUID(), name: nameOf(name), imageUrl, x, y, w, h, rotation: CHECKS.rotation(rotation) ? rotation : 0, hidden: hidden === true }));

function changesOf(fields) {
  const next = {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (!Object.hasOwn(CHECKS, key) || !CHECKS[key](value)) throw new Error('Réglage d’image invalide.');
    next[key] = rounded(key, value);
  }
  return next;
}
function addImage(room, { imageUrl, name, ...fields }) {
  const scene = room.map, images = scene.images ||= [];
  const [id] = typeof imageUrl === 'string' ? assetIds(imageUrl) : [];
  if (!id || !Object.hasOwn(room.assets || {}, id) || !imageUrl.startsWith('/api/assets/')) throw new Error('Image introuvable dans cette campagne.');
  if (images.length >= MAX_IMAGES) throw new Error(`${MAX_IMAGES} images maximum par scène.`);
  for (const key of ['x', 'y', 'w', 'h']) if (fields[key] === undefined) throw new Error('Réglage d’image invalide.');
  const image = { id: randomUUID(), name: nameOf(name), imageUrl, rotation: 0, hidden: false, ...changesOf(fields) };
  images.push(image);
  return image;
}
const findImage = (room, id) => {
  const image = (room.map.images || []).find(item => item.id === id);
  if (!image) throw new Error('Image introuvable.');
  return image;
};
const updateImage = (room, id, fields) => Object.assign(findImage(room, id), changesOf(fields));
function removeImage(room, id) { const image = findImage(room, id); room.map.images = room.map.images.filter(item => item !== image); }

/** Points répartis sur l'image tournée : en voir un suffit à la voir. `near` : aussi le point le plus proche de chacun. */
function pointsOn({ x, y, w, h, rotation = 0 }, near = []) {
  const angle = rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const at = (u, v) => ({ x: x + u * cos - v * sin, y: y + u * sin + v * cos });
  const clamp = (value, half) => Math.max(-half, Math.min(half, value));
  const steps = [-0.5, -0.25, 0, 0.25, 0.5];
  return [...near.map(p => { const dx = p.x - x, dy = p.y - y; return at(clamp(dx * cos + dy * sin, w / 2), clamp(dy * cos - dx * sin, h / 2)); }), ...steps.flatMap(i => steps.map(j => at(i * w, j * h)))];
}
module.exports = { readImages, addImage, updateImage, removeImage, pointsOn };
