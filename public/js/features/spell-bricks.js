'use strict';

// Dessin des sorts, troisième partie : formes, matières et effets finaux ajoutés en v2.15.
// Même contrat que spell-shapes.js : spell-fx.js prête ses outils et range chaque dessin avec les siens.
window.SpellBricks = tools => {
  const { TAU, CELL, clamp, ease, rgba, sequence, kept, halo, image, turned, strand, sigil, grain, sow } = tools;
  const mix = SpellParts.mix;
  const darker = (color, k = 0.6) => mix(color, '#000000', k);
  /** Temps de la musique : une pulsation douce, la même pour tout le sort. */
  const beat = clock => 1 + 0.2 * Math.max(0, Math.cos(clock * TAU * 1.5)) ** 3;

  // --- Matières ------------------------------------------------------------------------------------
  // En plus de spell-fx.js : wander, vol irrégulier ; variants, nombre de dessins ; upright, reste droit ;
  // puffs, grossit en s'effaçant ; pulse, bat la mesure ; inlay, s'étire aussi à l'intérieur des zones.
  const stuff = {
    tentacles: { shape: 'sucker', lift: -4, spread: 24, life: 1.3, strand: 'tentacle', inlay: true },
    insects: { shape: 'bug', lift: -6, spread: 70, life: 1.3, strand: 'swarm', wander: 900 },
    crystal: { shape: 'prism', lift: -4, spread: 34, life: 1.1, strand: 'prisms', inlay: true },
    sand: { shape: 'dust', lift: 12, spread: 76, life: 1, strand: 'dust', variants: 3, rate: 1.4 },
    mist: { shape: 'wisp', lift: -7, spread: 22, life: 1.7, strand: 'veil', puffs: true, rate: 0.7 },
    music: { shape: 'note', lift: -34, spread: 30, life: 1.4, strand: 'staff', variants: 3, upright: true, pulse: true },
    metal: { shape: 'blade', lift: 26, spread: 130, life: 0.7, strand: 'blades', variants: 2, inlay: true }
  };
  /** Remplit puis cerne : le bord sombre tient sur une carte claire, le cœur sur une carte sombre. */
  const outlined = (ctx, r, fill, edge, width = 0.09) => { ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = edge; ctx.lineWidth = r * width; ctx.stroke(); ctx.fillStyle = fill; ctx.fill(); };
  const poly = (ctx, r, points) => { ctx.beginPath(); for (const [x, y] of points) ctx.lineTo(x * r, y * r); ctx.closePath(); };
  const paint = {
    /** Ventouse. */
    sucker(ctx, r, [body, core]) {
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.72, r * 0.6, 0, 0, TAU); outlined(ctx, r, body, darker(body), 0.16);
      ctx.strokeStyle = core; ctx.lineWidth = r * 0.13; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.4, r * 0.32, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = darker(body); ctx.beginPath(); ctx.arc(0, 0, r * 0.15, 0, TAU); ctx.fill();
    },
    /** Insecte vu de dessus, tête en haut. */
    bug(ctx, r, [body, core]) {
      const dark = darker(body, 0.35);
      ctx.lineCap = 'round'; ctx.strokeStyle = dark; ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      for (const side of [-1, 1]) { for (const [y, reach] of [[-0.12, -0.42], [0.12, 0.12], [0.34, 0.62]]) { ctx.moveTo(0, y * r); ctx.lineTo(side * r * 0.62, reach * r); } ctx.moveTo(side * r * 0.08, -r * 0.6); ctx.lineTo(side * r * 0.3, -r * 0.92); }
      ctx.stroke();
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * 0.36, r * 0.18, r * 0.2, r * 0.56, side * -0.55, 0, TAU); ctx.fillStyle = rgba(core, 0.72); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(0, r * 0.22, r * 0.22, r * 0.5, 0, 0, TAU); outlined(ctx, r, body, dark);
      ctx.beginPath(); ctx.arc(0, -r * 0.46, r * 0.2, 0, TAU); outlined(ctx, r, body, dark);
      ctx.strokeStyle = core; ctx.lineWidth = r * 0.1; ctx.beginPath(); for (const y of [0.12, 0.38]) { ctx.moveTo(-r * 0.15, y * r); ctx.lineTo(r * 0.15, y * r); } ctx.stroke();
    },
    /** Prisme à six faces, taillé en pointe. */
    prism(ctx, r, [body, core]) {
      poly(ctx, r, [[0, -0.95], [0.38, -0.5], [0.38, 0.55], [0, 0.92], [-0.38, 0.55], [-0.38, -0.5]]); outlined(ctx, r, body, darker(body, 0.55), 0.12);
      ctx.fillStyle = core; poly(ctx, r, [[0, -0.95], [-0.38, -0.5], [-0.12, -0.36]]); ctx.fill(); poly(ctx, r, [[-0.38, -0.5], [-0.12, -0.36], [-0.12, 0.66], [-0.38, 0.55]]); ctx.fill();
      ctx.fillStyle = mix(body, core, 0.45); poly(ctx, r, [[0, -0.95], [0.14, -0.36], [-0.12, -0.36]]); ctx.fill();
      ctx.fillStyle = darker(body, 0.25); poly(ctx, r, [[0.14, -0.36], [0.38, -0.5], [0.38, 0.55], [0.14, 0.7]]); ctx.fill();
    },
    dust(ctx, r, [body, core], variant) {
      const random = sequence(variant % 3 + 71);
      for (let i = 0; i < 15; i++) { const a = random() * TAU, d = Math.sqrt(random()) * r * 0.82; ctx.fillStyle = i % 3 ? (i % 2 ? body : darker(body, 0.3)) : core; ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.07 + random() * 0.11), 0, TAU); ctx.fill(); }
    },
    wisp(ctx, r, [body, core]) {
      for (const [x, y, size, color, alpha] of [[0, 0, 1, body, 0.5], [-0.22, -0.18, 0.6, core, 0.5], [0.28, 0.12, 0.5, core, 0.3]]) {
        const shade = ctx.createRadialGradient(x * r, y * r, 0, x * r, y * r, r * size * 0.98);
        shade.addColorStop(0, rgba(color, alpha)); shade.addColorStop(0.5, rgba(color, alpha * 0.5)); shade.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = shade; ctx.fillRect(-r, -r, 2 * r, 2 * r);
      }
    },
    /** Noire, croche, puis deux croches liées. */
    note(ctx, r, [body, core], variant) {
      const kind = variant % 3, heads = kind === 2 ? [-0.48, 0.38] : [-0.18];
      for (const [width, color] of [[0.3, darker(body, 0.35)], [0.13, core]]) {
        ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = r * width; ctx.lineCap = ctx.lineJoin = 'round';
        for (const x of heads) {
          ctx.beginPath(); ctx.ellipse(x * r, r * 0.55, r * 0.25, r * 0.18, -0.4, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo((x + 0.24) * r, r * 0.5); ctx.lineTo((x + 0.24) * r, -r * 0.7); if (kind === 1) ctx.quadraticCurveTo(r * 0.2, -r * 0.35, r * 0.5, -r * 0.1); ctx.stroke();
        }
        if (kind === 2) { ctx.beginPath(); ctx.moveTo(-r * 0.24, -r * 0.7); ctx.lineTo(r * 0.62, -r * 0.7); ctx.moveTo(-r * 0.24, -r * 0.46); ctx.lineTo(r * 0.62, -r * 0.46); ctx.stroke(); }
      }
    },
    /** Lame, ou étincelle de forge. */
    blade(ctx, r, [body, core], variant) {
      if (variant % 2) { ctx.lineCap = 'round'; for (const [width, color] of [[0.3, '#e08a2a'], [0.13, '#fff3cf']]) { ctx.strokeStyle = color; ctx.lineWidth = r * width; ctx.beginPath(); ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, r * 0.55); ctx.stroke(); } return; }
      poly(ctx, r, [[0, -0.95], [0.3, 0.05], [0.12, 0.85], [-0.12, 0.85], [-0.3, 0.05]]); outlined(ctx, r, body, darker(body), 0.13);
      ctx.fillStyle = core; poly(ctx, r, [[0, -0.95], [-0.3, 0.05], [-0.12, 0.85], [0, 0.85]]); ctx.fill();
    }
  };

  /** Bras effilé qui ondule le long de l'axe x, avec ses ventouses. */
  function arm(ctx, { body, core, length, width, clock }, phase, thick, sway) {
    const at = x => { const t = x / length; return Math.sin(x / 34 - clock * 2.6 + phase) * sway * (0.25 + t * 0.75); }, half = x => Math.max(1.2, thick * (1 - x / length * 0.88)), step = Math.max(6, length / 40);
    ctx.beginPath();
    for (let x = 0; x <= length; x += step) ctx.lineTo(x, at(x) - half(x));
    ctx.lineTo(length, at(length));
    for (let x = length; x >= 0; x -= step) ctx.lineTo(x, at(x) + half(x));
    ctx.quadraticCurveTo(-thick * 1.1, at(0), 0, at(0) - thick);
    ctx.closePath();
    ctx.strokeStyle = darker(body, 0.65); ctx.lineWidth = 3.5; ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = core;
    for (let x = 6; x < length * 0.92; x += Math.max(8, half(x) * 1.9)) { ctx.beginPath(); ctx.arc(x, at(x) + half(x) * 0.42, Math.max(1, half(x) * 0.34), 0, TAU); ctx.fill(); }
  }
  /** Traits des nouvelles matières ; le repère est déjà posé au départ du trait. */
  const strands = {
    tentacle(ctx, line, own) { const sway = Math.min(26, own.length * 0.09); arm(ctx, own, own.seed % 7 + 2.4, own.width * 0.26, Math.max(own.width * 0.8, sway)); arm(ctx, own, own.seed % 7, own.width * 0.42, Math.max(own.width * 0.55, sway)); },
    swarm(ctx, line, { length, width, clock, seed, picture, alpha, body }) {
      line(rgba(body, 0.22), width * 1.3, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      const random = sequence(seed), count = Math.min(30, Math.max(4, Math.round(length / 13)));
      for (let i = 0; i < count; i++) {
        const own = random(), pace = 0.1 + random() * 0.12, x = ((own + clock * pace) % 1) * length, y = (random() - 0.5) * width * 1.3 + Math.sin(clock * (5 + own * 6) + i) * 5;
        turned(ctx, picture(0), x, y, Math.max(8, Math.min(15, width * 0.42)), Math.PI / 2 + Math.sin(clock * (6 + own * 5) + i * 2) * 0.6, alpha);
      }
    },
    prisms(ctx, line, { body, core, length, width, seed, picture, alpha }) {
      line(rgba(body, 0.45), width * 0.8, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); }); line(rgba(core, 0.8), 2, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      const random = sequence(seed), pace = Math.max(11, width * 0.75);
      for (let x = pace / 2, i = 0; x < length; x += pace, i++) turned(ctx, picture(0), x, (random() - 0.5) * width * 0.4, Math.max(11, width * (0.75 + random() * 0.55)), (i % 2 ? Math.PI : 0) + (random() - 0.5) * 1.1, alpha);
    },
    dust(ctx, line, { body, core, length, width, clock, seed, picture, alpha }) {
      const wave = (x, side) => Math.sin(x / 30 - clock * 6 + side * 2) * width * 0.22;
      for (const [color, thick] of [[rgba(body, 0.35), 1.3], [rgba(body, 0.6), 0.6], [rgba(core, 0.6), 0.14]]) line(color, width * thick, () => { for (let x = 0; x <= length; x += 8) ctx.lineTo(x, wave(x, 0)); });
      const random = sequence(seed);
      for (let i = 0, count = Math.min(26, Math.round(length / 14)); i < count; i++) { const x = ((random() + clock * 0.55) % 1) * length; turned(ctx, picture(i), x, wave(x, 0) + (random() - 0.5) * width * 1.2, Math.max(9, width * 0.55), clock * 2 + i, alpha); }
    },
    veil(ctx, line, { body, core, length, width, clock, seed, picture, alpha }) {
      line(rgba(body, 0.28), width * 1.5, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      const random = sequence(seed), pace = Math.max(12, width * 0.7);
      for (let x = 0, i = 0; x <= length; x += pace, i++) turned(ctx, picture(0), x, Math.sin(clock * 1.3 + i) * width * 0.25, width * (1.1 + random() * 0.5), i + clock * 0.4, alpha);
      line(rgba(core, 0.7), 2.5, () => { for (let x = 0; x <= length; x += 8) ctx.lineTo(x, Math.sin(x / 40 - clock * 2) * width * 0.35); });
    },
    /** Portée ondulante ; les notes avancent, tout bat la même mesure. */
    staff(ctx, line, { body, core, length, width, clock, picture, alpha }) {
      const gap = Math.max(4, width * 0.26) * beat(clock), wave = x => Math.sin(x / 46 - clock * 3) * gap;
      for (const [color, thick] of [[darker(body, 0.35), 4.5], [core, 1.8]]) line(color, thick, () => { for (let row = -2; row <= 2; row++) { ctx.moveTo(0, row * gap + wave(0)); for (let x = 0; x <= length; x += 10) ctx.lineTo(x, row * gap + wave(x)); } });
      const pace = 44;
      for (let x = (clock * 60) % pace, i = 0; x < length; x += pace, i++) turned(ctx, picture(i + 8 - Math.floor(clock * 60 / pace) % 6), x, wave(x) + ((i * 7) % 5 - 2) * gap * 0.5, Math.max(12, gap * 2.2) * beat(clock), 0, alpha);
    },
    blades(ctx, line, { body, core, length, width, clock, seed, picture, alpha }) {
      line(rgba(body, 0.4), width * 0.9, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); }); line(core, 2.2, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      const random = sequence(seed), pace = Math.max(13, width * 0.9);
      for (let x = (clock * 90) % pace; x < length; x += pace) turned(ctx, picture(0), x, (random() - 0.5) * width * 0.5, Math.max(12, width * 0.85), Math.PI / 2 + (random() - 0.5) * 0.5, alpha);
    }
  };
  /** Tentacules, cristaux ou lames plantés sur le bord d'une zone et tournés vers son centre. */
  function inlay(ctx, effect, x, y, r, clock, alpha) {
    if (!effect.stuff.inlay || r < 12) return;
    const count = effect.stuff.strand === 'tentacle' ? 6 : 5, thick = clamp(r * 0.16, 7, 26);
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count + effect.seed % 7, lean = a + (i % 2 ? 0.5 : -0.5);
      strand(ctx, { ...effect, seed: effect.seed + i }, { x: x + Math.cos(a) * r * 0.98, y: y + Math.sin(a) * r * 0.98 }, { x: x + Math.cos(lean) * r * 0.42, y: y + Math.sin(lean) * r * 0.42 }, thick, clock, alpha * 0.92);
    }
  }

  // --- Outils communs aux formes --------------------------------------------------------------------
  const HEADED = { flame: 0, drop: 0, soul: 0, note: 0, shard: Math.PI, prism: Math.PI, blade: Math.PI, bug: Math.PI };
  /** Motif de la matière. `heading` : sens de la marche, pour ceux qui ont une tête ou une pointe. */
  const motif = (ctx, effect, i, x, y, size, heading, spin, alpha) => {
    const shape = effect.stuff.shape, own = shape === 'note' ? 0 : shape in HEADED ? heading - Math.PI / 2 + HEADED[shape] : spin;
    turned(ctx, grain(effect.matter, effect.colors, shape === 'blade' ? 0 : i % 8), x, y, size * (effect.stuff.pulse ? beat(effect.clock || 0) : 1), own, alpha);
  };
  /** Motifs dessinés par une forme : ils comptent dans le plafond de particules. Un sort posé en montre peu. */
  const quota = (effect, count) => { effect.motifs = Math.round(Math.min(count, effect.calm ? 12 : 34)); return effect.motifs; };
  /** Sol d'une zone ronde : teinte légère et contour discret, sous les motifs. */
  function ground(ctx, { to, colors }, r, alpha, strength = 0.24) {
    ctx.globalAlpha = clamp(alpha);
    const shade = ctx.createRadialGradient(to.x, to.y, 0, to.x, to.y, r);
    shade.addColorStop(0, rgba(colors[0], strength)); shade.addColorStop(0.8, rgba(colors[0], strength * 1.2)); shade.addColorStop(1, rgba(colors[0], strength * 0.5));
    ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(to.x, to.y, r, 0, TAU); ctx.fill();
    for (const [color, width] of [[rgba(darker(colors[0], 0.3), 0.55), 5], [rgba(colors[1], 0.85), 2]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }
    ctx.globalAlpha = 1;
  }

  // --- Pluie -----------------------------------------------------------------------------------------
  const FALL = 0.5; // part d'un cycle passée à tomber ; le reste montre l'impact
  const trail = colors => kept(`trail${colors}`, 128, (ctx, r) => {
    const up = ctx.createLinearGradient(0, -r, 0, r);
    up.addColorStop(0, rgba(colors[0], 0)); up.addColorStop(0.7, rgba(colors[0], 0.6)); up.addColorStop(1, rgba(colors[1], 0.95));
    ctx.fillStyle = up; ctx.beginPath(); ctx.moveTo(-r * 0.06, -r); ctx.lineTo(r * 0.06, -r); ctx.lineTo(r * 0.3, r * 0.8); ctx.quadraticCurveTo(0, r * 1.15, -r * 0.3, r * 0.8); ctx.fill();
  });
  /** Chute numéro `i` : où elle en est, et son point d'impact, qui change à chaque cycle. */
  function fall({ to, radius, seed, calm }, i, clock) {
    const own = sequence(seed + i * 97), period = (0.85 + own() * 0.5) * (calm ? 2.2 : 1), time = clock / period + own(), cycle = Math.floor(time), spot = sequence(seed + i * 97 + cycle * 7919 + 1), a = spot() * TAU, d = Math.sqrt(spot()) * radius * 0.88;
    return { u: time - cycle, x: to.x + Math.cos(a) * d, y: to.y + Math.sin(a) * d };
  }

  // --- Croissant -------------------------------------------------------------------------------------
  const SWEEP = 0.55, BLADE = 0.8; // demi-balayage, demi-largeur de la lame (radians)
  /** Centre du balayage. Sans lanceur visible, la lame passe sur la cible, sous un angle tiré au sort. */
  const hubOf = ({ from, to, angle, size }) => from || { x: to.x - Math.cos(angle) * size * CELL * 0.85, y: to.y - Math.sin(angle) * size * CELL * 0.85 };
  /** Place de la lame, de -1 à 1. Elle traverse au déploiement, puis va et vient sans à-coup. */
  const sweep = ({ gather, deploy }, k, clock) => { if (k < 1) return ease(k) * 2 - 1; const t = clock - gather - deploy; return t < 0 ? 0.15 : Math.cos(t * Math.PI / 1.1); };
  const crescentShape = r => { const path = new Path2D(), x = Math.cos(BLADE) * r, y = Math.sin(BLADE) * r; path.arc(0, 0, r, -BLADE, BLADE); path.quadraticCurveTo(r * 0.93, 0, x, -y); path.closePath(); return path; };

  // --- Lien ------------------------------------------------------------------------------------------
  /** Point du fil à `t`, de 0 au lanceur à 1 à la cible : il pend un peu et ondule, sauf aux deux bouts. */
  function along({ from, to, distance, angle, seed }, t, clock) {
    const loose = Math.sin(t * Math.PI), side = loose * (Math.min(60, distance * 0.13) * (seed % 2 ? 1 : -1) + Math.sin(t * 9 - clock * 3.2) * Math.min(16, distance * 0.05));
    return { x: from.x + (to.x - from.x) * t - Math.sin(angle) * side, y: from.y + (to.y - from.y) * t + Math.cos(angle) * side };
  }
  function loop(ctx, { colors: [body, core], size }, { x, y }, clock, alpha) {
    const r = 24 + size * 2.5;
    ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round';
    for (const [color, width] of [[darker(body, 0.5), 8], [body, 5.5], [core, 2]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = clamp(alpha);
      for (const lean of [0.5, -0.5]) { ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.55, lean + clock * 0.5, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }

  // --- Nuage -----------------------------------------------------------------------------------------
  /** Flocon de nuage : plein au centre, fondu au bord. */
  const puff = color => kept(`puff${color}`, 128, (ctx, r) => {
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, alpha] of [[0, 0.4], [0.6, 0.42], [0.84, 0.24], [1, 0]]) shade.addColorStop(at, rgba(color, alpha));
    ctx.fillStyle = shade; ctx.fillRect(-r, -r, 2 * r, 2 * r);
  });

  const deploy = { rain: () => 0.5, vortex: () => 0.55, crescent: () => 0.45, tether: () => 0.4, cloud: () => 0.6 };
  /** Corps de chaque forme. `k` : déploiement ; `alpha` : présence ; `clock` : secondes depuis le départ. */
  const bodies = {
    rain(ctx, effect, k, alpha, clock) {
      const { to, radius, colors, size, seed } = effect, r = radius * ease(k * 1.6), count = quota(effect, 7 + size * 2.2), tall = 190 + radius * 0.5;
      if (r < 1) return;
      ground(ctx, effect, r, alpha);
      image(ctx, sigil(seed, colors), to.x, to.y, r * 0.9, alpha * 0.25);
      const drops = Array.from({ length: count }, (_, i) => ({ ...fall(effect, i, clock), i })).filter(({ i }) => i < count * k * 1.2);
      for (const { u, x, y } of drops) if (u >= FALL) {
        // Impact : deux ondes posées au sol et une lueur courte, jamais un éclair.
        const own = (u - FALL) / (1 - FALL), wide = (9 + size * 1.6) * (0.5 + ease(own) * 1.5);
        image(ctx, halo(colors[0]), x, y, wide * 1.2, alpha * (1 - own) * 0.55);
        for (const [color, width, part] of [[darker(colors[0], 0.25), 4, 1], [colors[1], 2, 1], [colors[1], 1.5, 0.55]]) { ctx.globalAlpha = clamp(alpha * (1 - own)); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.ellipse(x, y, wide * part, wide * part * 0.5, 0, 0, TAU); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      for (const { u, x, y, i } of drops) if (u < FALL) {
        const own = u / FALL, foot = y - tall * (1 - own ** 1.6), big = 9 + size * 0.7, show = alpha * clamp(own * 4);
        image(ctx, halo('#0a0f14'), x, y, big * (0.6 + own * 0.7), alpha * own * 0.45);
        ctx.globalAlpha = clamp(show * 0.85); ctx.drawImage(trail(colors), x - big * 0.7, foot - big * 4.2, big * 1.4, big * 4.4); ctx.globalAlpha = 1;
        motif(ctx, effect, i, x, foot, big, Math.PI / 2, i + clock * 5, show);
      }
    },
    vortex(ctx, effect, k, alpha, clock) {
      const { to, radius, colors: [body, core], size } = effect, r = radius * ease(k), turn = clock * 1.7, arms = 3, reach = 3.6;
      if (r < 2) return;
      ground(ctx, effect, r, alpha, 0.2);
      const at = (i, t) => { const d = r * (0.97 - t * 0.87), a = i * TAU / arms + t * reach + turn; return { x: to.x + Math.cos(a) * d, y: to.y + Math.sin(a) * d, a }; };
      ctx.lineCap = ctx.lineJoin = 'round';
      // Bras de plus en plus fins vers l'œil.
      for (const [color, thick, strength] of [[darker(body, 0.35), 0.2, 0.45], [body, 0.14, 0.75], [core, 0.045, 0.95]]) for (let i = 0; i < arms; i++) for (let j = 0; j < 7; j++) {
        ctx.globalAlpha = clamp(alpha * strength); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.4, r * thick * (1 - j * 0.12)); ctx.beginPath();
        for (let step = 0; step <= 4; step++) { const p = at(i, (j + step / 4) / 7); ctx.lineTo(p.x, p.y); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      image(ctx, halo(core), to.x, to.y, r * 0.2, alpha * 0.9);
      const count = quota(effect, 9 + size * 2), big = clamp(8 + size * 1.3, 9, 20);
      // Les motifs descendent le long des bras, vers le centre.
      for (let n = 0; n < count; n++) { const t = (n / count + clock * 0.16) % 1, p = at(n, t); motif(ctx, effect, n, p.x, p.y, big * (1.15 - t * 0.6), p.a + Math.PI / 2 + 0.4, p.a, alpha * Math.min(1, t * 8, (1 - t) * 5)); }
    },
    crescent(ctx, effect, k, alpha, clock) {
      const { angle, size, colors: [body, core] } = effect, hub = hubOf(effect), r = size * CELL, place = sweep(effect, k, clock), before = sweep(effect, k, clock - 0.12), side = place >= before ? -1 : 1, show = alpha * clamp(k * 6);
      ctx.save(); ctx.translate(hub.x, hub.y); ctx.rotate(angle + place * SWEEP);
      // Traînée derrière la lame.
      for (let j = 5; j > 0; j--) { ctx.save(); ctx.rotate(side * j * 0.11); ctx.globalAlpha = clamp(show * (0.3 - j * 0.045)); ctx.fillStyle = body; ctx.fill(crescentShape(r * (1 - j * 0.012))); ctx.restore(); }
      const shape = crescentShape(r), shade = ctx.createRadialGradient(0, 0, r * 0.76, 0, 0, r);
      shade.addColorStop(0, rgba(body, 0.55)); shade.addColorStop(0.6, body); shade.addColorStop(0.9, core); shade.addColorStop(1, core);
      ctx.globalAlpha = clamp(show); ctx.lineJoin = 'round'; ctx.strokeStyle = darker(body); ctx.lineWidth = 5; ctx.stroke(shape); ctx.fillStyle = shade; ctx.fill(shape); ctx.strokeStyle = core; ctx.lineWidth = 1.8; ctx.stroke(shape);
      const count = quota(effect, 5 + size * 0.5), big = clamp(r * 0.065, 8, 20);
      for (let i = 0; i < count; i++) { const a = ((i + 0.5) / count * 2 - 1) * BLADE * 0.86, d = r * (0.92 + 0.015 * Math.sin(clock * 7 + i)); motif(ctx, effect, i, Math.cos(a) * d, Math.sin(a) * d, big * (1.1 - Math.abs(a) * 0.6), a, i, show); }
      ctx.restore();
      ctx.globalAlpha = 1;
    },
    tether(ctx, effect, k, alpha, clock) {
      const { from, to, colors: [body, core], size, distance } = effect, front = ease(k), thick = 4 + size * 0.9;
      if (from && distance > 1) {
        const steps = Math.max(8, Math.min(60, Math.round(distance / 9)));
        ctx.lineCap = ctx.lineJoin = 'round';
        for (const [color, width] of [[darker(body, 0.5), thick + 5], [body, thick], [core, Math.max(1.6, thick * 0.32)]]) { ctx.globalAlpha = clamp(alpha); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); for (let j = 0; j <= steps; j++) { const p = along(effect, front * j / steps, clock); ctx.lineTo(p.x, p.y); } ctx.stroke(); }
        ctx.globalAlpha = 1;
        const count = quota(effect, distance / 34), big = 9 + size * 0.9;
        for (let i = 0; i < count; i++) { const t = (i + 0.5) / count; if (t > front) break; const p = along(effect, t, clock), q = along(effect, Math.min(1, t + 0.02), clock); motif(ctx, effect, i, p.x, p.y, big, Math.atan2(q.y - p.y, q.x - p.x), i + clock, alpha); }
        // Une pulsation court du lanceur à la cible.
        for (const shift of [0, 0.5]) { const t = (clock * 0.55 + shift) % 1; if (t < front) { const p = along(effect, t, clock); image(ctx, halo(core), p.x, p.y, thick * 2.4 + 8, alpha * Math.sin(t * Math.PI) * 0.9); } }
        loop(ctx, effect, from, clock, alpha * clamp(k * 4));
      } else quota(effect, 0);
      image(ctx, halo(body), to.x, to.y, 40 + size * 5, alpha * clamp((k - 0.7) / 0.3) * 0.7);
      loop(ctx, effect, to, -clock, alpha * clamp((k - 0.7) / 0.3));
    },
    cloud(ctx, effect, k, alpha, clock) {
      const { to, radius, colors: [body, core], size, seed } = effect, r = radius * ease(k), random = sequence(seed + 17), lobes = 9;
      if (r < 2) return;
      const spots = Array.from({ length: lobes }, (_, i) => { const a = (i + random() * 0.7) * TAU / lobes + clock * 0.07, breath = Math.sin(clock * (0.7 + random() * 0.5) + i * 2) * 0.05, d = r * (0.5 + random() * 0.16 + breath), s = r * (0.36 + random() * 0.12 - breath); return [to.x + Math.cos(a) * d, to.y + Math.sin(a) * d * 0.92, s]; });
      // Une ombre décalée donne du volume ; le cœur clair éclaire le haut de chaque lobe.
      const under = darker(body, 0.35);
      for (const [x, y, s] of spots) image(ctx, puff(under), x, y + r * 0.05, s * 1.1, alpha * 0.7);
      image(ctx, puff(body), to.x, to.y, r * 0.6, alpha * 0.5);
      for (const [x, y, s] of spots) image(ctx, puff(body), x, y, s, alpha * 0.85);
      for (const [x, y, s] of spots) image(ctx, puff(core), x - s * 0.16, y - s * 0.24, s * 0.6, alpha * 0.5);
      const count = quota(effect, effect.stuff.wander ? 12 + size * 3 : 5 + size * 1.4), big = clamp(8 + size, 9, 17), restless = effect.stuff.wander ? 5 : 1;
      for (let i = 0; i < count; i++) {
        const a = random() * TAU, d = Math.sqrt(random()) * r * 0.78, w = 0.5 + random() * 0.7, drift = r * 0.11;
        const place = t => ({ x: to.x + Math.cos(a) * d + Math.sin(t * w * restless + i) * drift, y: to.y + Math.sin(a) * d + Math.cos(t * w * restless * 0.8 + i * 2) * drift });
        const p = place(clock), q = place(clock + 0.03);
        motif(ctx, effect, i, p.x, p.y, big, Math.atan2(q.y - p.y, q.x - p.x), i + clock * 0.6, alpha * (0.75 + 0.25 * Math.sin(clock * w * 2 + i)));
      }
    }
  };
  const within = (random, radius) => { const a = random() * TAU, d = Math.sqrt(random()) * radius; return [Math.cos(a) * d, Math.sin(a) * d]; };
  /** Grains de chaque forme. `due(n)` rend combien en semer pendant ce pas, pour n par seconde. */
  const sprinkle = {
    rain(effect, phase, k, due) { for (let n = due(12 + effect.size * 4); n--;) { const { u, x, y } = fall(effect, Math.floor(effect.random() * 20), effect.clock || 0); if (u > FALL) sow(effect, x, y, (effect.random() - 0.5) * 50, -50 - effect.random() * 40, 0.5); } },
    vortex(effect, phase, k, due) { const { to, radius, random, size } = effect; for (let n = due(14 + size * 5); n--;) { const a = random() * TAU, d = radius * (0.35 + random() * 0.6) * k; sow(effect, to.x + Math.cos(a) * d, to.y + Math.sin(a) * d, -Math.sin(a) * d * 1.9 - Math.cos(a) * 40, Math.cos(a) * d * 1.9 - Math.sin(a) * 40, 0.7); } },
    crescent(effect, phase, k, due) { const hub = hubOf(effect), place = sweep(effect, phase === 'deploy' ? k : 1, effect.clock || 0), r = effect.size * CELL; for (let n = due(24 + effect.size * 5); n--;) { const a = effect.angle + place * SWEEP + (effect.random() * 2 - 1) * BLADE; sow(effect, hub.x + Math.cos(a) * r * 0.95, hub.y + Math.sin(a) * r * 0.95, Math.cos(a) * 60, Math.sin(a) * 60, 0.7); } },
    tether(effect, phase, k, due) { for (let n = due(14 + effect.distance / 26); n--;) { const p = effect.from ? along(effect, effect.random() * (phase === 'deploy' ? k : 1), effect.clock || 0) : { x: effect.to.x + (effect.random() - 0.5) * 50, y: effect.to.y + (effect.random() - 0.5) * 50 }; sow(effect, p.x, p.y, 0, 0, 0.6); } },
    cloud(effect, phase, k, due) { for (let n = due(8 + effect.size * 4); n--;) { const [x, y] = within(effect.random, effect.radius * 0.85 * k); sow(effect, effect.to.x + x, effect.to.y + y, 0, 0, 0.8); } }
  };

  // --- Effets finaux ----------------------------------------------------------------------------------
  const lasting = { freeze: 1.9, petrify: 2.3, sleep: 2.4, dazzle: 1.4, corrupt: 2.2, slash: 1.2 };
  const amounts = { freeze: 12, petrify: 8, sleep: 0, dazzle: 0, corrupt: 6, slash: 12 };
  /** Grande pointe de cristal, dressée vers le haut. */
  const spike = colors => kept(`spike${colors}`, 128, (ctx, r) => {
    const [body, core] = colors;
    poly(ctx, r, [[0, -0.95], [0.3, -0.05], [0.2, 0.9], [-0.2, 0.9], [-0.3, -0.05]]); outlined(ctx, r, body, darker(body, 0.5), 0.1);
    ctx.fillStyle = core; poly(ctx, r, [[0, -0.95], [-0.3, -0.05], [-0.2, 0.9], [-0.04, 0.9], [-0.06, 0]]); ctx.fill();
    ctx.fillStyle = mix(body, core, 0.4); poly(ctx, r, [[0, -0.95], [0.12, 0], [0.08, 0.9], [-0.04, 0.9], [-0.06, 0]]); ctx.fill();
  });
  const finales = {
    /** Des cristaux se referment autour de la cible, givrent le sol, puis se dissipent. */
    freeze(ctx, { at, reach, colors, seed }, k) {
      const shut = ease(k * 3.4), alpha = Math.min(1, k * 9, (1 - k) * 3), random = sequence(seed + 41), count = 11, r = Math.max(30, reach * 0.74), big = Math.max(16, r * 0.5);
      image(ctx, halo(colors[1]), at.x, at.y, r * 1.6 * shut, alpha * 0.55);
      ctx.save(); ctx.translate(at.x, at.y); ctx.lineCap = 'round';
      for (const [color, width] of [[darker(colors[0], 0.35), 4.5], [colors[1], 2]]) {
        ctx.globalAlpha = clamp(alpha * shut * 0.9); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
        // Givre : six branches, chacune avec ses barbes. Le centre reste libre pour lire le pion.
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.26, c = Math.cos(a), s = Math.sin(a); ctx.moveTo(c * r * 0.42, s * r * 0.42); ctx.lineTo(c * r * shut, s * r * shut); for (const d of [0.6, 0.8]) for (const turn of [0.75, -0.75]) { ctx.moveTo(c * r * d * shut, s * r * d * shut); ctx.lineTo(c * r * d * shut + Math.cos(a + turn) * r * 0.17, s * r * d * shut + Math.sin(a + turn) * r * 0.17); } }
        ctx.stroke();
      }
      ctx.restore();
      for (let i = 0; i < count; i++) { const a = (i + random() * 0.5) * TAU / count, d = r * (1.75 - shut * 0.8); turned(ctx, spike(colors), at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, big * (0.75 + random() * 0.5) * (0.4 + shut * 0.6), a + Math.PI / 2 + (random() - 0.5) * 0.5, alpha); }
    },
    /** Des plaques de pierre se ferment en anneau autour de la cible, se fendent, puis s'effritent. */
    petrify(ctx, { at, reach, colors: [main], seed }, k) {
      const random = sequence(seed + 43), stone = mix(main, '#8d877c', 0.72), light = mix(stone, '#ffffff', 0.42), dark = darker(stone, 0.62), r = Math.max(32, reach * 0.9), count = 11, broke = clamp((k - 0.62) / 0.38);
      ctx.globalAlpha = clamp(Math.min(1, k * 5, (1 - k) * 3) * 0.32); ctx.fillStyle = stone; ctx.beginPath(); ctx.arc(at.x, at.y, r * 0.6, 0, TAU); ctx.fill();
      ctx.lineJoin = 'round';
      for (let i = 0; i < count; i++) {
        const a = i * TAU / count, b = (i + 1) * TAU / count, mid = (a + b) / 2, come = ease((k * 4.5 - i / count * 0.9)), out = ease(broke) * r * (0.2 + random() * 0.35), inner = r * (0.5 + random() * 0.08), outer = r * (0.92 + random() * 0.14), drop = broke ** 2 * 26, spin = (random() - 0.5) * broke;
        if (come <= 0) continue;
        const d = (1 - come) * r * 0.5 + out;
        ctx.save(); ctx.translate(at.x + Math.cos(mid) * d, at.y + Math.sin(mid) * d + drop); ctx.rotate(spin); ctx.globalAlpha = clamp(come * (1 - broke * 1.05));
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner); ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer); ctx.lineTo(Math.cos(mid) * outer * 1.07, Math.sin(mid) * outer * 1.07); ctx.lineTo(Math.cos(b) * outer * 0.98, Math.sin(b) * outer * 0.98); ctx.lineTo(Math.cos(b) * inner * 1.04, Math.sin(b) * inner * 1.04); ctx.closePath();
        ctx.fillStyle = i % 3 ? stone : light; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 3; ctx.stroke();
        // Une fêlure par plaque.
        ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(Math.cos(mid - 0.08) * inner * 1.1, Math.sin(mid - 0.08) * inner * 1.1); ctx.lineTo(Math.cos(mid + 0.06) * r * 0.76, Math.sin(mid + 0.06) * r * 0.76); ctx.lineTo(Math.cos(mid - 0.04) * outer, Math.sin(mid - 0.04) * outer); ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    /** Des Z montent en grandissant et s'effacent. */
    sleep(ctx, { at, reach, colors: [main, core] }, k) {
      image(ctx, halo(main), at.x, at.y, reach * 1.2, Math.sin(clamp(k) * Math.PI) * 0.6);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (let i = 0; i < 4; i++) {
        const own = clamp((k - i * 0.15) / 0.55);
        if (own <= 0 || own >= 1) continue;
        const s = (6 + own * 11) * (1 + Math.min(1, reach / 200) * 0.4), x = at.x + (i % 2 ? -6 : 10) + own * 46, y = at.y - 4 - own * (96 + reach * 0.5);
        ctx.save(); ctx.translate(x, y); ctx.rotate(-0.18 + Math.sin(own * 4 + i) * 0.12);
        for (const [color, width] of [[darker(main, 0.55), 0.62], [core, 0.3]]) { ctx.globalAlpha = Math.sin(own * Math.PI) ** 0.6; ctx.strokeStyle = color; ctx.lineWidth = s * width; ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.7); ctx.lineTo(s * 0.6, -s * 0.7); ctx.lineTo(-s * 0.6, s * 0.7); ctx.lineTo(s * 0.6, s * 0.7); ctx.stroke(); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    /** Une seule montée de lumière, bornée à la zone, puis un long fondu : jamais de clignotement. */
    dazzle(ctx, { at, reach, colors: [main, core], seed, light }, k) {
      const shine = (k < 0.22 ? ease(k / 0.22) : (1 - (k - 0.22) / 0.78) ** 1.4) * (light === false ? 0.4 : 1), r = Math.max(40, reach) * 1.5;
      image(ctx, halo(main), at.x, at.y, r, shine * 0.8);
      ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(seed % 6);
      for (const [color, wide, far] of [[main, 0.1, 1], [core, 0.045, 0.94]]) for (let i = 0; i < 12; i++) { const a = i * TAU / 12, long = r * far * (i % 2 ? 0.62 : 0.96) * (0.45 + 0.55 * ease(k * 4)); ctx.globalAlpha = clamp(shine * 0.85); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(Math.cos(a) * long, Math.sin(a) * long); ctx.lineTo(Math.cos(a + 1.5) * r * wide, Math.sin(a + 1.5) * r * wide); ctx.lineTo(Math.cos(a - 1.5) * r * wide, Math.sin(a - 1.5) * r * wide); ctx.fill(); }
      ctx.restore();
      ctx.globalAlpha = 1;
      image(ctx, halo(core), at.x, at.y, r * 0.5, shine * 0.9);
    },
    /** Des fissures sombres se ramifient depuis la cible, puis s'effacent. */
    corrupt(ctx, { at, reach, colors: [main], seed }, k) {
      const random = sequence(seed + 47), grow = ease(k * 1.9), alpha = Math.min(1, k * 8, (1 - k) * 2.6), r = Math.max(36, reach * 1.1), night = '#0c0712', lines = [];
      image(ctx, halo(night), at.x, at.y, r * 1.05 * grow, alpha * 0.6);
      for (let i = 0; i < 9; i++) {
        let a = (i + random() * 0.6) * TAU / 9, x = Math.cos(a) * r * 0.14, y = Math.sin(a) * r * 0.14;
        const path = [[x, y]];
        for (let j = 0; j < 6; j++) { a += (random() - 0.5) * 0.95; const long = r * 0.155 * (0.8 + random() * 0.5); x += Math.cos(a) * long; y += Math.sin(a) * long; path.push([x, y]); if (j === 2 || j === 4) { const b = a + (random() < 0.5 ? 0.85 : -0.85); lines.push([[[x, y], [x + Math.cos(b) * r * 0.13, y + Math.sin(b) * r * 0.13], [x + Math.cos(b + 0.3) * r * 0.24, y + Math.sin(b + 0.3) * r * 0.24]], (j + 1) / 7]); } }
        lines.push([path, 0]);
      }
      ctx.save(); ctx.translate(at.x, at.y); ctx.lineCap = ctx.lineJoin = 'round';
      for (const [color, width] of [[mix(main, '#ffffff', 0.25), 7.5], [night, 4.5]]) for (const [path, start] of lines) {
        const shown = clamp((grow - start) / (1 - start)) * (path.length - 1);
        if (shown <= 0) continue;
        ctx.globalAlpha = clamp(alpha); ctx.strokeStyle = color; ctx.lineWidth = width * (start ? 0.65 : 1); ctx.beginPath(); ctx.moveTo(...path[0]);
        for (let j = 1; j < path.length && j - 1 < shown; j++) { const t = Math.min(1, shown - j + 1), [ax, ay] = path[j - 1], [bx, by] = path[j]; ctx.lineTo(ax + (bx - ax) * t, ay + (by - ay) * t); }
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    },
    /** Trois entailles, l'une après l'autre. */
    slash(ctx, { at, reach, colors: [main, core], seed }, k) {
      const r = Math.max(38, reach * 1.05), base = -0.75 + (seed % 5) * 0.08;
      for (let i = 0; i < 3; i++) {
        const own = (k - i * 0.15) / 0.62;
        if (own <= 0 || own >= 1) continue;
        const cut = ease(own * 4.5), fade = clamp((1 - own) * 1.7), shift = (i - 1) * r * 0.34;
        ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(base + (i === 1 ? 0.12 : 0)); ctx.translate(-r + r * cut, shift);
        for (const [color, thick] of [[darker(main), 0.12], [main, 0.085], [core, 0.045]]) { const half = r * thick * (0.5 + fade * 0.5), long = r * cut; ctx.globalAlpha = clamp(fade); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-long, 0); ctx.quadraticCurveTo(long * 0.2, -half * 2, long, 0); ctx.quadraticCurveTo(long * 0.2, half * 0.7, -long, 0); ctx.fill(); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  };
  /** Point d'impact, pour les formes qui n'arrivent pas droit sur la visée. */
  const landing = { crescent: ({ from, to, angle, size }) => (from ? { x: from.x + Math.cos(angle) * size * CELL * 0.85, y: from.y + Math.sin(angle) * size * CELL * 0.85 } : to) };
  /** Portée de l'effet final quand elle n'est pas celle de la zone. */
  const spans = { crescent: ({ radius }) => Math.max(35, radius * 0.75), tether: ({ radius }) => Math.max(35, radius * 0.8) };
  return { stuff, paint, strands, deploy, bodies, sprinkle, lasting, amounts, finales, landing, spans, inlay, beat };
};
