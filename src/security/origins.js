'use strict';
const os = require('node:os');

// Adresses qu'un site externe ne peut pas usurper par « DNS rebinding » : IP
// privées littérales (dont 100.64/10, utilisée par Tailscale), localhost, noms
// mDNS (.local) et noms de machine sans domaine.
function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = v4.slice(1).map(Number);
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.includes(':')) return host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
  return /^[a-z0-9-]+(\.local)?$/.test(host);
}

/**
 * Une origine est admise si elle est déclarée, ou — accès local activé — si la
 * page vient de ce même serveur via une adresse privée. `relay` : adresse Internet ouverte par le MJ.
 */
function createOriginCheck({ allowedOrigins = [], allowLan = false, relay = () => null } = {}) {
  return (origin, host) => {
    if (!origin || allowedOrigins.includes(origin)) return true;
    if (origin === relay()) return origin === `https://${host}`;
    if (!allowLan || !host) return false;
    try {
      const url = new URL(origin);
      return url.protocol === 'http:' && url.host === String(host).toLowerCase() && isPrivateHost(url.hostname);
    } catch { return false; }
  };
}

/** Adresses à transmettre aux joueurs : origines déclarées, puis réseau local. */
function shareableOrigins({ allowedOrigins = [], allowLan = false, port, interfaces = os.networkInterfaces() } = {}) {
  const isLoopback = origin => /^https?:\/\/(localhost|127\.|\[::1\])/.test(origin);
  const result = allowedOrigins.filter(origin => origin && !isLoopback(origin));
  if (allowLan && port) for (const [name, addresses] of Object.entries(interfaces)) for (const address of addresses || []) {
    if (/^(docker|br-|veth|virbr|vboxnet|vmnet)/.test(name)) continue; // réseaux internes à la machine
    if (!address.internal && address.family === 'IPv4' && isPrivateHost(address.address)) result.push(`http://${address.address}:${port}`);
  }
  return [...new Set(result)];
}

module.exports = { createOriginCheck, isPrivateHost, shareableOrigins };
