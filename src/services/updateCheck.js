'use strict';
// Signale une version publiée plus récente. Rien n'est téléchargé ni installé.
const { version } = require('../../package.json');
const LATEST = 'https://api.github.com/repos/Tacosknight/FoundryLite/releases/latest';
const DAY = 86400000;

const parts = value => String(value).match(/^v?(\d+)\.(\d+)(?:\.(\d+))?$/)?.slice(1).map(n => Number(n || 0));
function isNewer(candidate, current) {
  const a = parts(candidate), b = parts(current);
  if (!a || !b) return false; // préversion ou nom inattendu : ne rien annoncer
  const i = a.findIndex((n, index) => n !== b[index]);
  return i >= 0 && a[i] > b[i];
}
function createUpdateCheck({ enabled = false, fetch = globalThis.fetch, current = version, now = Date.now } = {}) {
  let checkedAt = -Infinity, pending = null, latest = null;
  async function refresh() {
    try {
      const response = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'foundry-lite' }, signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const { tag_name: tag, html_url: url } = await response.json();
      latest = isNewer(tag, current) && /^https:\/\/github\.com\//.test(url) ? { version: tag.replace(/^v/, ''), url } : null;
    } catch { /* hors ligne : nouvel essai demain */ }
  }
  return async () => {
    if (enabled && now() - checkedAt > DAY) { checkedAt = now(); pending = refresh(); }
    await pending;
    return { version: current, latest };
  };
}
module.exports = { createUpdateCheck, isNewer };
