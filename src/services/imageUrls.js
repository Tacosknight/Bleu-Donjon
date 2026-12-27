'use strict';
// Images citées dans des données de jeu : celles d'une campagne, ou celles de la bibliothèque du MJ.
const IMAGE_URL = /^\/api\/(?:assets\/([0-9a-f-]{36})\?roomId=|library\/images\/([0-9a-f-]{36})$)/;
const idOf = value => { const match = value.match(IMAGE_URL); return match?.[1] || match?.[2] || null; };

function assetIds(value, found = new Set()) {
  if (typeof value === 'string') { const id = idOf(value); if (id) found.add(id); }
  else if (value && typeof value === 'object') for (const item of Object.values(value)) assetIds(item, found);
  return found;
}
/** Remplace chaque adresse d'image par ce que rend `replace(id)`. */
function mapUrls(value, replace) {
  if (typeof value === 'string') { const id = idOf(value); return id ? replace(id) : value; }
  if (Array.isArray(value)) return value.map(item => mapUrls(item, replace));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapUrls(item, replace)]));
  return value;
}
module.exports = { assetIds, mapUrls };
