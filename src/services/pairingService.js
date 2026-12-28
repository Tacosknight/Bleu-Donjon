'use strict';
// Second appareil du MJ : un code affiché en QR ouvre, sur le téléphone, une session de la même identité.
// Le code ne vit qu'en mémoire, deux minutes, et ne sert qu'une fois.
const { hash, secret } = require('./sessionService');
const LIFETIME = 2 * 60000;
const REFUSED = 'Ce code a expiré ou a déjà servi. Affichez-en un nouveau sur l’ordinateur du MJ.';

class PairingService {
  /** `linked` : l'appareil s'ajoute à celui du MJ. Faux pour un joueur qui revient par une nouvelle adresse. */
  constructor(sessions, { now = Date.now, lifetime = LIFETIME, linked = true, refused = REFUSED } = {}) { Object.assign(this, { sessions, now, lifetime, linked, refused }); this.codes = new Map(); }

  /** Un seul code à la fois par identité : en demander un autre annule le précédent. */
  open(identityId, target = {}) {
    this.cancel(identityId);
    for (const [key, pending] of this.codes) if (pending.expiresAt <= this.now()) this.codes.delete(key);
    const code = secret(), expiresAt = this.now() + this.lifetime;
    this.codes.set(hash(code), { identityId, expiresAt, target });
    return { code, expiresAt, seconds: Math.round(this.lifetime / 1000) };
  }
  cancel(identityId) { for (const [key, pending] of this.codes) if (pending.identityId === identityId) this.codes.delete(key); }

  /** `oldToken` : session de cet appareil avant l'appairage, fermée si elle est de la même identité. */
  async claim(code, device, oldToken) {
    const key = typeof code === 'string' && code.length <= 128 ? hash(code) : '';
    const pending = this.codes.get(key);
    this.codes.delete(key); // avant toute attente : deux demandes simultanées ne passent pas toutes les deux
    if (!pending || pending.expiresAt <= this.now()) throw Object.assign(new Error(this.refused), { status: 400 });
    const { identityId, target } = pending;
    if (this.sessions.resolve(oldToken) === identityId) await this.sessions.revoke(oldToken);
    return { identityId, target, token: await this.sessions.issue(identityId, { device, linked: this.linked }) };
  }
}

/** Nom d'appareil lisible, tiré de l'en-tête du navigateur. */
function deviceName(userAgent = '') {
  const ua = String(userAgent);
  const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Téléphone Android' : 'Tablette Android')
    : /Windows/.test(ua) ? 'Ordinateur Windows' : /Macintosh/.test(ua) ? 'Mac ou iPad' : /Linux/.test(ua) ? 'Ordinateur Linux' : 'Appareil';
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /OPR/.test(ua) ? 'Opera' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return browser ? `${kind}, ${browser}` : kind;
}
module.exports = { PairingService, deviceName };
