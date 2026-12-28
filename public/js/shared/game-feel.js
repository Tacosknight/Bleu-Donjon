'use strict';

// Ressenti des actions : courbes, intensités et dessin d'un contact. Commun aux sorts, aux coups et à la carte.
// Rien ici ne change la partie : tout part d'un événement déjà reçu par cet appareil.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameFeel = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const TAU = Math.PI * 2;
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const ease = {
    out: k => 1 - (1 - clamp(k)) ** 3,
    in: k => clamp(k) ** 2,
    /** Départ retenu, puis accélération : un projectile arrive vite. */
    launch: k => clamp(k) ** 1.45,
    /** Dépasse un peu sa taille, puis s'y pose. */
    settle: k => { const x = clamp(k) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2; }
  };

  // --- Intensités -----------------------------------------------------------------------------------
  // scale : noyau au contact ; peak : durée du pic ; bits : éclats ; stop : pose tenue d'un coup ; rings : anneaux.
  const PROFILES = Object.freeze({
    quiet: { scale: 1.08, peak: 0.05, bits: [3, 5], stop: 0, rings: 0, shake: 0 },
    normal: { scale: 1.18, peak: 0.075, bits: [6, 10], stop: 0.035, rings: 1, shake: 0 },
    strong: { scale: 1.3, peak: 0.1, bits: [10, 16], stop: 0.05, rings: 2, shake: 1 }
  });
  /** Choisie par l'effet final, jamais par la taille ni la durée : un sort n'annonce pas de dégâts. */
  const QUIET = ['none', 'heal', 'bless', 'sleep', 'vanish', 'mark'], STRONG = ['explosion', 'shatter'];
  const nameOf = ending => (STRONG.includes(ending) ? 'strong' : QUIET.includes(ending) ? 'quiet' : 'normal');
  /** Effets finaux qui tracent déjà leurs propres anneaux ou leur propre contour. */
  const RINGED = ['explosion', 'wave', 'vanish', 'bind', 'target', 'petrify', 'freeze', 'heal', 'bless', 'summon', 'pull'];
  /** Intensité réduite par le réglage de l'appareil, de 0 (aucun accent) à 1. */
  function profile(name, intensity = 1) {
    const base = PROFILES[name] || PROFILES.normal, share = clamp(Number.isFinite(intensity) ? intensity : 1);
    return { ...base, scale: 1 + (base.scale - 1) * share, bits: base.bits.map(n => Math.round(n * share)), stop: base.stop * share, rings: Math.round(base.rings * share), shake: base.shake * share, share };
  }

  // --- Éclats lumineux --------------------------------------------------------------------------------
  /** Au plus `max` montées de lumière par `span` millisecondes, tous effets confondus. */
  function flashGuard(max = 2, span = 1000) {
    let given = [];
    return now => {
      given = given.filter(at => now - at < span);
      if (given.length >= max) return false;
      given.push(now);
      return true;
    };
  }
  const guard = flashGuard();
  /** Réglages de cet appareil. */
  const prefs = () => (typeof window !== 'undefined' && window.vttDisplay?.feel?.()) || { intensity: 1, shake: 0, flash: true };
  const flash = now => prefs().flash && prefs().intensity > 0 && guard(now);

  // --- Secousse, facultative et dessinée seulement ------------------------------------------------------
  const SHAKE = 100;
  let shaken = null;
  function shake(now, force = 1) {
    const strength = prefs().shake * force;
    if (strength > 0 && window.motionAllowed()) shaken = { at: now, reach: 3 * clamp(strength) };
  }
  /** Décalage du dessin de la carte. Le pointeur, lui, lit toujours la vraie place. */
  function shakeOffset(now) {
    const k = shaken ? (now - shaken.at) / SHAKE : 1;
    if (!(k >= 0 && k < 1)) { shaken = null; return { x: 0, y: 0 }; }
    const left = shaken.reach * (1 - k);
    return { x: Math.sin(k * 14) * left, y: Math.cos(k * 11) * left * 0.6 };
  }

  // --- Dessin -------------------------------------------------------------------------------------------
  const HIT = 0.45; // secondes que dure un contact
  function ring(ctx, x, y, radius, width, color, alpha) {
    if (!(radius > 0) || !(alpha > 0) || !(width > 0)) return;
    ctx.globalAlpha = clamp(alpha);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  /**
   * Contact d'un sort, `t` secondes après l'impact. `halo` et `image` sont ceux de spell-fx.js ;
   * `light` : a droit à un éclat ; `rings` : anneaux en plus de ceux de l'effet final.
   */
  function impact(ctx, { image, halo }, { x, y, reach, colors: [main, core], feel, t, light, rings = feel.rings }) {
    if (t < 0 || t >= HIT || !(feel.share > 0)) return;
    const { peak, scale, share } = feel, size = Math.min(reach, 95) * 0.62 * scale;
    // Le noyau atteint sa taille d'un coup, tient le temps du pic, puis se contracte.
    const alive = t < peak ? 1 : 1 - (t - peak) / (HIT * 0.5);
    if (alive > 0) {
      const wide = size * (0.55 + 0.45 * ease.out(t / (peak * 0.6))) * (t < peak ? 1 : 0.6 + alive * 0.4);
      image(ctx, halo('#0a0f14'), x, y, wide * 1.35, alive * 0.34 * share); // liseré : lisible sur une carte claire
      image(ctx, halo(main), x, y, wide * 1.1, alive * 0.9 * share);
      image(ctx, halo(core), x, y, wide * 0.62, alive * (light ? 0.95 : 0.3) * share);
    }
    for (let i = 0; i < rings; i++) {
      const k = clamp((t - i * 0.07) / (HIT - i * 0.07));
      if (k <= 0) continue;
      const radius = reach * (0.25 + 0.75 * ease.out(k)), width = 7 * (1 - k);
      ring(ctx, x, y, radius, width + 3, '#0a0f14', (1 - k) * 0.4 * share);
      ring(ctx, x, y, radius, width, i ? main : core, (1 - k) * share);
    }
  }

  // --- Événements de la partie --------------------------------------------------------------------------
  // Un coup : élan jusqu'à 0,06 s, balayage jusqu'à 0,13 s, contact, puis éclats qui ralentissent.
  const SWEEP = [0.06, 0.13];
  const LASTS = { hit: 0.55, heal: 0.9, fall: 0.8, pulse: 0.45 };
  const spread = (seed, i) => { const v = Math.sin((seed % 997) * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
  /** Dessine l'instant `t` d'un événement et rend le nombre de petits motifs qu'il occupe. */
  function blow(ctx, { image, halo }, { kind, x, y, radius = 20, angle, heavy, seed = 1, bits, feel, light }, t) {
    const share = feel.share, dark = '#0a0f14';
    ctx.save();
    ctx.lineCap = 'round';
    if (kind === 'hit') {
      const aimed = Number.isFinite(angle), wide = radius * (heavy ? 1.75 : 1.4);
      if (aimed && t < SWEEP[1] + 0.12) {
        // Un trait courbe traverse la cible dans le sens du coup, puis s'efface depuis son départ.
        const front = clamp((t - SWEEP[0]) / (SWEEP[1] - SWEEP[0])), back = clamp((t - SWEEP[1]) / 0.12);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const at = u => [(1 - (2 * u - 1) ** 2) * radius * 0.7 - radius * 0.35, (2 * u - 1) * wide];
        if (t < SWEEP[0]) { const own = t / SWEEP[0], [px, py] = at(0); image(ctx, halo('#ffffff'), px - own * 5, py, 6 + own * 7, own * 0.7 * share); }
        else for (const [color, thick, alpha] of [[dark, 9, 0.55], ['#ffffff', heavy ? 6 : 4.5, 0.95]]) for (let j = 0; j < 9; j++) {
          const a = back + (front - back) * j / 9, b = back + (front - back) * (j + 1) / 9;
          if (b <= a) break;
          ctx.globalAlpha = clamp(alpha * share * (1 - back)); ctx.strokeStyle = color; ctx.lineWidth = thick * Math.sin((j + 1) / 10 * Math.PI) + 1;
          ctx.beginPath(); ctx.moveTo(...at(a)); ctx.lineTo(...at(b)); ctx.stroke();
        }
        ctx.restore();
      }
      const since = t - SWEEP[1];
      if (since >= 0) {
        // La pose du contact est tenue un instant ; seul ce dessin s'arrête, jamais la table.
        const own = since < feel.stop ? 0 : since - feel.stop, k = clamp(own / (LASTS.hit - SWEEP[1] - feel.stop)), quick = clamp(own / 0.16);
        const cx = x + (aimed ? Math.cos(angle) * radius * 0.25 : 0), cy = y + (aimed ? Math.sin(angle) * radius * 0.25 : 0);
        if (quick < 1) {
          const points = heavy ? 9 : 7, big = wide * 0.72 * feel.scale * (1 - quick * 0.45);
          if (light) image(ctx, halo('#ffffff'), cx, cy, big * 1.3, (1 - quick) * 0.6 * share);
          for (const [color, size] of [[dark, 1.16], ['#ffffff', 1], ['#e9a23b', 0.55]]) {
            ctx.globalAlpha = clamp((1 - quick) * share); ctx.fillStyle = color; ctx.beginPath();
            for (let i = 0; i < points * 2; i++) { const a = i * Math.PI / points + (aimed ? angle : 0), d = big * size * (i % 2 ? 0.36 : 0.72 + spread(seed, i) * 0.34); ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
            ctx.fill();
          }
        }
        for (let i = 0; i < feel.rings; i++) { const own2 = clamp((k - i * 0.14) / (1 - i * 0.14)); if (own2 > 0) { const r = radius * (0.8 + (heavy ? 1.7 : 1.1) * ease.out(own2)); ring(ctx, x, y, r, 6 * (1 - own2) + 2.5, dark, (1 - own2) * 0.4 * share); ring(ctx, x, y, r, 5 * (1 - own2), '#ffffff', (1 - own2) * 0.85 * share); } }
        for (let i = 0; i < bits; i++) {
          const a = (aimed ? angle + (spread(seed, i) - 0.5) * 2.2 : spread(seed, i) * TAU), far = radius * (0.5 + (0.9 + spread(seed, i + 40) * (heavy ? 1.9 : 1.2)) * ease.out(k)), long = (4 + spread(seed, i + 80) * 6) * (1 - k);
          const px = cx + Math.cos(a) * far, py = cy + Math.sin(a) * far + k * k * 8;
          for (const [color, thick] of [[dark, 5], [i % 3 ? '#ffffff' : '#e9a23b', 2.6]]) { ctx.globalAlpha = clamp((1 - k) * 1.4 * share); ctx.strokeStyle = color; ctx.lineWidth = thick * (1 - k * 0.6); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - Math.cos(a) * long, py - Math.sin(a) * long); ctx.stroke(); }
        }
      }
    } else if (kind === 'heal') {
      const k = t / LASTS.heal;
      image(ctx, halo('#8fe0a0'), x, y, radius * 2, Math.sin(k * Math.PI) * 0.5 * share);
      for (let i = 0; i < bits; i++) {
        // Elles convergent vers le pion, puis montent.
        const own = clamp(k * 1.35 - spread(seed, i) * 0.35), a = spread(seed, i + 20) * TAU, d = radius * (1.7 - 1.1 * ease.out(own * 1.6)), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.8 - own * own * 34, size = (3.5 + spread(seed, i + 60) * 3) * Math.sin(clamp(own) * Math.PI);
        if (size <= 0.2) continue;
        for (const [color, thick] of [['#1f5c33', 5], ['#dcffe2', 2.4]]) { ctx.globalAlpha = clamp(share); ctx.strokeStyle = color; ctx.lineWidth = thick; ctx.beginPath(); ctx.moveTo(px - size, py); ctx.lineTo(px + size, py); ctx.moveTo(px, py - size); ctx.lineTo(px, py + size); ctx.stroke(); }
      }
    } else if (kind === 'fall') {
      const k = t / LASTS.fall, r = radius * (2.3 - 1.25 * ease.out(k));
      ring(ctx, x, y, r, 6, dark, Math.sin(k * Math.PI) * 0.7 * share); ring(ctx, x, y, r, 2.5, '#ffffff', Math.sin(k * Math.PI) * 0.85 * share);
      for (let i = 0; i < bits; i++) { const a = spread(seed, i) * TAU, d = radius * (1 + spread(seed, i + 30) * 1.1) * (1 - 0.25 * k); image(ctx, halo('#c9d8e2'), x + Math.cos(a) * d, y + Math.sin(a) * d + k * 14, 5.5 * (1 - k), (1 - k) * 0.95 * share); }
    } else {
      const k = t / LASTS.pulse, r = radius * (0.7 + 0.9 * ease.out(k));
      ring(ctx, x, y, r, 8 * (1 - k) + 2, dark, (1 - k) * 0.5 * share); ring(ctx, x, y, r, 6 * (1 - k), '#ffffff', (1 - k) * share);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    return bits; // réservés dès le départ, même avant le contact
  }
  /** Recul du dessin d'un pion touché : quelques pixels, puis retour exact à sa place. */
  function recoil(t, angle, heavy, share) {
    const own = t - SWEEP[1];
    if (!Number.isFinite(angle) || own < 0 || own > 0.24) return null;
    const push = (heavy ? 7 : 4.5) * share * (own < 0.04 ? own / 0.04 : (1 - (own - 0.04) / 0.2) ** 2);
    return { x: Math.cos(angle) * push, y: Math.sin(angle) * push };
  }

  return { LASTS, CONTACT: SWEEP[1], blow, recoil, ease, clamp, PROFILES, HIT, RINGED, nameOf, profile, flashGuard, flash, prefs, shake, shakeOffset, ring, impact };
});
