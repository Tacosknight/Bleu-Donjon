'use strict';

// Suite du dessin des sorts : formes, matières et effets finaux ajoutés en v2.14.
// spell-fx.js prête ses outils ; chaque dessin suit les mêmes règles que les siens.
window.SpellShapes = tools => {
  const { TAU, CELL, clamp, ease, rgba, sequence, kept, halo, image, turned, strand, sigil, grain, sow } = tools;
  const mix = SpellParts.mix;

  // --- Matières ------------------------------------------------------------------------------------
  const stuff = {
    force: { shape: 'facet', lift: -8, spread: 34, life: 0.9, glow: true, strand: 'beam' },
    thunder: { shape: 'ripple', lift: 0, spread: 120, life: 0.6, strand: 'sound' },
    mind: { shape: 'spiral', lift: -18, spread: 30, life: 1.3, glow: true, strand: 'helix' },
    spirit: { shape: 'soul', lift: -46, spread: 26, life: 1.4, glow: true, strand: 'helix' },
    web: { shape: 'thread', lift: 6, spread: 22, life: 1.3, strand: 'web' }
  };
  const hexagon = (ctx, r) => { ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos(i * TAU / 6) * r, Math.sin(i * TAU / 6) * r); ctx.closePath(); };
  const paint = {
    facet(ctx, r, [body, core]) {
      hexagon(ctx, r * 0.78);
      ctx.fillStyle = rgba(body, 0.4); ctx.fill();
      ctx.lineJoin = 'round'; ctx.strokeStyle = core; ctx.lineWidth = r * 0.14; ctx.stroke();
    },
    ripple(ctx, r, [body, core]) {
      ctx.lineCap = 'round';
      for (const [size, color] of [[0.85, body], [0.55, core], [0.25, core]]) { ctx.strokeStyle = color; ctx.lineWidth = r * 0.15; ctx.beginPath(); ctx.arc(0, 0, r * size, -0.8, 0.8); ctx.stroke(); }
    },
    spiral(ctx, r, [body, core]) {
      ctx.lineCap = 'round';
      for (const [width, color] of [[0.34, rgba(body, 0.75)], [0.13, core]]) {
        ctx.strokeStyle = color; ctx.lineWidth = r * width; ctx.beginPath();
        for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU * 1.9, d = r * 0.8 * i / 40; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
        ctx.stroke();
      }
    },
    /** Une âme : tête ronde, deux yeux, traîne qui ondule vers le bas. */
    soul(ctx, r, [body, core]) {
      const shade = ctx.createLinearGradient(0, -r * 0.9, 0, r);
      shade.addColorStop(0, core); shade.addColorStop(0.45, rgba(body, 0.85)); shade.addColorStop(1, rgba(body, 0));
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.arc(0, -r * 0.4, r * 0.45, Math.PI, 0); ctx.bezierCurveTo(r * 0.5, r * 0.3, r * 0.05, r * 0.4, r * 0.3, r); ctx.bezierCurveTo(-r * 0.2, r * 0.6, -r * 0.45, r * 0.3, -r * 0.45, -r * 0.4); ctx.fill();
      ctx.fillStyle = mix(body, '#000000', 0.75);
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * 0.17, -r * 0.42, r * 0.08, r * 0.13, 0, 0, TAU); ctx.fill(); }
    },
    thread(ctx, r, [body, core]) {
      ctx.lineCap = 'round';
      for (const [width, color] of [[0.16, body], [0.07, core]]) {
        ctx.strokeStyle = color; ctx.lineWidth = r * width;
        for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); ctx.lineTo(-Math.cos(a) * r * 0.9, -Math.sin(a) * r * 0.9); ctx.stroke(); }
        hexagon(ctx, r * 0.45); ctx.stroke();
      }
    }
  };
  /** Traits propres aux nouvelles matières ; le repère est déjà posé au départ du trait. */
  const strands = {
    sound(ctx, line, { body, core, length, width, clock }) {
      line(rgba(body, 0.3), width * 1.2, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      for (let x = (clock * 260) % 24; x < length; x += 24) {
        const r = width * (0.55 + 0.35 * Math.sin(x / 40 + clock * 5) ** 2);
        line(body, 7, () => ctx.arc(x - r * 0.7, 0, r * 1.3, -0.75, 0.75)); line(core, 3, () => ctx.arc(x - r * 0.7, 0, r * 1.3, -0.75, 0.75));
      }
    },
    helix(ctx, line, { body, core, length, width, clock }) {
      line(rgba(body, 0.25), width * 1.6, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      for (const [side, color, thick] of [[1, body, 0.34], [-1, core, 0.22]]) line(color, Math.max(3, width * thick), () => { for (let x = 0; x <= length; x += 6) ctx.lineTo(x, side * Math.sin(x / 22 - clock * 8) * width * 0.6); });
    },
    web(ctx, line, { body, core, length, width }) {
      const sag = x => Math.sin(x / length * Math.PI) * width * 0.25;
      for (const [color, thick] of [[mix(body, '#000000', 0.45), 4.5], [core, 2]]) line(color, thick, () => {
        for (const side of [-0.55, 0, 0.55]) { ctx.moveTo(0, side * width * 0.4); for (let x = 0; x <= length; x += 12) ctx.lineTo(x, side * width + sag(x) * side); }
        for (let x = 14; x < length; x += 26) { ctx.moveTo(x, -0.55 * width); ctx.quadraticCurveTo(x + 9, 0, x, 0.55 * width); }
      });
    }
  };

  /** Toile tendue dans une zone : rayons, puis fils qui tournent. */
  function cobweb(ctx, { seed, colors: [body, core] }, x, y, r, alpha) {
    if (r < 6) return;
    const picture = kept(`cobweb${seed % 5}${body}${core}`, 512, (paint, half) => {
      const random = sequence(seed % 5 + 40), spokes = Array.from({ length: 11 }, (_, i) => (i + (random() - 0.5) * 0.5) * TAU / 11);
      paint.lineCap = paint.lineJoin = 'round';
      for (const [color, width] of [[rgba(mix(body, '#000000', 0.6), 0.6), 7], [core, 3]]) {
        paint.strokeStyle = color; paint.lineWidth = width; paint.beginPath();
        for (const a of spokes) { paint.moveTo(0, 0); paint.lineTo(Math.cos(a) * half * 0.97, Math.sin(a) * half * 0.97); }
        for (let ring = 1; ring < 7; ring++) spokes.forEach((a, i) => {
          const b = spokes[(i + 1) % 11] + (i === 10 ? TAU : 0), d = half * 0.95 * ring / 6, mid = (a + b) / 2;
          paint.moveTo(Math.cos(a) * d, Math.sin(a) * d); paint.quadraticCurveTo(Math.cos(mid) * d * 0.8, Math.sin(mid) * d * 0.8, Math.cos(b) * d, Math.sin(b) * d);
        });
        paint.stroke();
      }
    });
    image(ctx, picture, x, y, r, alpha);
  }

  // --- Volée ---------------------------------------------------------------------------------------
  const GAP = 0.13; // place gardée pour chaque trait dans la durée du sort
  const SHIFT = 0.09; // secondes entre deux départs
  const darts = size => (size > 6 ? 5 : size > 3 ? 4 : 3);
  /** Position d'un trait sur sa courbe. Un sur deux passe de l'autre côté. */
  function curve({ from, to, distance, angle }, i, k) {
    const side = (i % 2 ? -1 : 1) * (0.18 + 0.09 * i) * Math.min(distance, 420), mx = (from.x + to.x) / 2 - Math.sin(angle) * side, my = (from.y + to.y) / 2 + Math.cos(angle) * side, u = 1 - k;
    return { x: u * u * from.x + 2 * u * k * mx + k * k * to.x, y: u * u * from.y + 2 * u * k * my + k * k * to.y };
  }
  const flight = distance => clamp(distance / 750, 0.35, 0.9);
  /** Le dernier trait part avec SHIFT de retard et arrive juste à la fin du trajet. */
  const airtime = effect => effect.deploy - (darts(effect.size) - 1) * SHIFT;
  /** Avancée de chaque trait, de 0 à 1 et au-delà une fois arrivé. */
  const steps = (effect, k) => Array.from({ length: darts(effect.size) }, (_, i) => { const at = (k * effect.deploy - i * SHIFT) / airtime(effect); return at > 0 && at < 1 ? at ** 1.35 : at; });

  // --- Dôme ------------------------------------------------------------------------------------------
  /** Coque vue de dessus : bord vif, centre clair, facettes qui se resserrent vers le bord. */
  const shell = colors => kept(`shell${colors}`, 512, (ctx, r) => {
    const [body, core] = colors, shade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, alpha] of [[0, 0.1], [0.6, 0.2], [0.9, 0.5], [0.965, 0.95], [1, 0]]) shade.addColorStop(at, rgba(body, alpha));
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    const bend = (x, y) => { const d = Math.min(1, Math.hypot(x, y)); return d ? [x / d * Math.sin(d * Math.PI / 2) * r * 0.95, y / d * Math.sin(d * Math.PI / 2) * r * 0.95] : [0, 0]; };
    ctx.lineJoin = 'round';
    for (const [color, width] of [[rgba(body, 0.55), 7], [rgba(core, 0.75), 2.5]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      for (let row = -6; row <= 6; row++) for (let col = -6; col <= 6; col++) {
        const s = 0.17, x = col * s * 1.5, y = (row + (col % 2 ? 0.5 : 0)) * s * Math.sqrt(3);
        if (Math.hypot(x, y) > 1) continue;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) ctx.lineTo(...bend(x + Math.cos(i * TAU / 6) * s, y + Math.sin(i * TAU / 6) * s));
        ctx.stroke();
      }
    }
    ctx.strokeStyle = core; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, TAU); ctx.stroke();
    // Reflet, en haut à gauche.
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.76, Math.PI * 1.08, Math.PI * 1.36); ctx.stroke();
  });

  // --- Colonne du ciel -------------------------------------------------------------------------------
  /** Colonne fondue vers le haut et sur les bords. */
  const column = colors => kept(`column${colors}`, 256, (ctx, r) => {
    const across = ctx.createLinearGradient(-r, 0, r, 0), up = ctx.createLinearGradient(0, -r, 0, r);
    for (const [at, color, alpha] of [[0, 0, 0], [0.16, 0, 0.55], [0.36, 1, 0.8], [0.5, 1, 1], [0.64, 1, 0.8], [0.84, 0, 0.55], [1, 0, 0]]) across.addColorStop(at, rgba(colors[color], alpha));
    ctx.fillStyle = across; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    up.addColorStop(0, 'rgba(0,0,0,0)'); up.addColorStop(0.55, 'rgba(0,0,0,0.75)'); up.addColorStop(1, '#000');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = up;
    // Pied arrondi : la lumière tombe sur un disque.
    ctx.beginPath(); ctx.moveTo(-r, -r); ctx.lineTo(-r, r * 0.72); ctx.ellipse(0, r * 0.72, r, r * 0.27, 0, Math.PI, 0, true); ctx.lineTo(r, -r); ctx.fill();
  });
  const height = radius => 260 + radius * 1.4;

  // --- Arme ------------------------------------------------------------------------------------------
  const ARMS = { stone: 'hammer', thunder: 'hammer', lightning: 'hammer', blood: 'axe', brambles: 'axe', ice: 'axe', shadow: 'axe', spirit: 'axe', tentacles: 'axe', insects: 'axe', sand: 'hammer', music: 'hammer' };
  /** Arme pointée vers le haut, manche en bas. */
  const arm = (kind, colors) => kept(`arm${kind}${colors}`, 256, (ctx, r) => {
    const [body, core] = colors, dark = mix(body, '#000000', 0.55), shape = new Path2D(), grip = new Path2D();
    const poly = (path, points) => { points.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x * r, y * r)); path.closePath(); };
    if (kind === 'sword') {
      poly(shape, [[0, -0.92], [0.12, -0.72], [0.1, 0.42], [-0.1, 0.42], [-0.12, -0.72]]);
      poly(grip, [[-0.32, 0.42], [0.32, 0.42], [0.28, 0.54], [0.06, 0.54], [0.06, 0.82], [-0.06, 0.82], [-0.06, 0.54], [-0.28, 0.54]]);
    } else if (kind === 'axe') {
      poly(grip, [[-0.055, -0.8], [0.055, -0.8], [0.055, 0.88], [-0.055, 0.88]]);
      for (const side of [1, -1]) { shape.moveTo(side * 0.05 * r, -0.62 * r); shape.quadraticCurveTo(side * 0.3 * r, -0.66 * r, side * 0.5 * r, -0.86 * r); shape.quadraticCurveTo(side * 0.72 * r, -0.45 * r, side * 0.5 * r, -0.04 * r); shape.quadraticCurveTo(side * 0.3 * r, -0.24 * r, side * 0.05 * r, -0.28 * r); shape.closePath(); }
    } else {
      poly(grip, [[-0.06, -0.3], [0.06, -0.3], [0.06, 0.88], [-0.06, 0.88]]);
      poly(shape, [[-0.5, -0.82], [0.5, -0.82], [0.56, -0.72], [0.56, -0.36], [0.5, -0.26], [-0.5, -0.26], [-0.56, -0.36], [-0.56, -0.72]]);
    }
    ctx.lineJoin = 'round';
    ctx.shadowColor = body; ctx.shadowBlur = 26;
    ctx.fillStyle = rgba(body, 0.9); ctx.fill(grip); ctx.fill(shape);
    ctx.shadowBlur = 0;
    const shine = ctx.createLinearGradient(-r * 0.5, 0, r * 0.5, 0);
    shine.addColorStop(0, core); shine.addColorStop(0.5, rgba(core, 0.65)); shine.addColorStop(0.52, rgba(body, 0.9)); shine.addColorStop(1, body);
    ctx.fillStyle = shine; ctx.fill(shape);
    for (const [color, width] of [[dark, 9], [core, 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(grip); ctx.stroke(shape); }
  });
  /** Un coup : l'arme se lève, s'abat, puis revient. `k` de 0 à 1 ; rend l'angle par rapport à la cible. */
  const swing = k => (k < 0.45 ? -0.5 - 1.5 * ease(k / 0.45) : k < 0.62 ? -2 + 2.35 * ((k - 0.45) / 0.17) ** 2 : 0.35 - 0.85 * ease((k - 0.62) / 0.38));
  const BLOW = 1.5; // secondes par coup

  // --- Chaîne ------------------------------------------------------------------------------------------
  const HOP = 0.14; // secondes par saut
  /** Points touchés dans l'ordre. Un `null` coupe le trait : une cible que ce joueur ne voit pas. */
  const pathOf = ({ to, more }) => [to, ...(more || [])];
  const linksOf = effect => { const path = pathOf(effect); return path.map((point, i) => [i ? path[i - 1] : effect.loose ? null : effect.from, point]); };

  // --- Gardiens ----------------------------------------------------------------------------------------
  /** Place de chaque esprit autour du lanceur, vue un peu de biais. */
  const ring = ({ to, radius, size, seed }, clock) => Array.from({ length: size > 6 ? 6 : size > 3 ? 5 : 4 }, (_, i, all = size > 6 ? 6 : size > 3 ? 5 : 4) => { const a = i * TAU / all + clock * 1.5 + seed % 6; return { x: to.x + Math.cos(a) * radius * 0.8, y: to.y + Math.sin(a) * radius * 0.8 + Math.sin(clock * 3 + i * 2) * 5, a }; });

  // --- Carré -------------------------------------------------------------------------------------------
  /** Pose le repère sur le carré, tourné comme le lancer. */
  function framed(ctx, { to, angle }, draw) { ctx.save(); ctx.translate(to.x, to.y); ctx.rotate(angle); draw(); ctx.restore(); }

  const deploy = {
    volley: (effect, distance) => (effect.from ? flight(distance) + (darts(effect.size) - 1) * GAP : 0),
    guardians: () => 0.6, chain: effect => HOP * pathOf(effect).length,
    dome: () => 0.4, sky: () => 0.6, weapon: () => BLOW * 0.62, square: () => 0.35
  };
  /** Corps de chaque forme. `k` : déploiement ; `alpha` : présence ; `clock` : secondes depuis le départ. */
  const bodies = {
    volley(ctx, effect, k, alpha, clock) {
      const { from, to, colors, size, seed, matter, stuff: own } = effect;
      if (!from) return;
      steps(effect, k).forEach((at, i) => {
        if (at <= 0) return;
        if (at >= 1) { const since = (at - 1) * airtime(effect) / 0.28; if (since < 1) image(ctx, halo(colors[1]), to.x, to.y, 22 + 34 * ease(since), 1 - since); return; }
        for (let j = 7; j > 0; j--) { const back = at - j * 0.032; if (back > 0) { const p = curve(effect, i, back); image(ctx, halo(colors[0]), p.x, p.y, (13 + size) * (1 - j * 0.09), 0.75 - j * 0.09); } }
        const p = curve(effect, i, at), next = curve(effect, i, Math.min(1, at + 0.02)), heading = Math.atan2(next.y - p.y, next.x - p.x);
        image(ctx, halo(colors[1]), p.x, p.y, 15 + size, 1);
        if (effect.picture) image(ctx, effect.picture, p.x, p.y, 13 + size * 1.4, 1);
        else turned(ctx, grain(matter, colors, (seed + i) % 8), p.x, p.y, 12 + size * 1.2, ['flame', 'shard', 'soul'].includes(own.shape) ? heading + (own.shape === 'shard' ? Math.PI / 2 : -Math.PI / 2) : clock * 9, 1);
      });
    },
    dome(ctx, effect, k, alpha, clock) {
      const { to, radius, colors } = effect, r = radius * ease(k);
      image(ctx, halo(colors[0]), to.x, to.y, r * 1.35, alpha * 0.5);
      image(ctx, shell(colors), to.x, to.y, r * (1 + Math.sin(clock * 3) * 0.008), alpha);
      // Une onde court sur la coque.
      const at = (clock * 0.55) % 1;
      ctx.globalAlpha = clamp(alpha * Math.sin(at * Math.PI) * 0.8);
      ctx.strokeStyle = colors[1]; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(to.x, to.y, Math.max(1, r * 0.95 * Math.sin(at * Math.PI / 2)), 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      if (effect.stuff.strand === 'web') cobweb(ctx, effect, to.x, to.y, r * 0.95, alpha);
      effect.inlay(ctx, effect, to.x, to.y, r * 0.95, clock, alpha * 0.8);
      if (['bolt', 'vine'].includes(effect.stuff.strand) && r > 5) for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.6; strand(ctx, { ...effect, seed: effect.seed + i }, { x: to.x + Math.cos(a) * r * 0.93, y: to.y + Math.sin(a) * r * 0.93 }, { x: to.x + Math.cos(a + TAU / 4) * r * 0.93, y: to.y + Math.sin(a + TAU / 4) * r * 0.93 }, 9, clock, alpha * 0.8); }
    },
    sky(ctx, effect, k, alpha, clock) {
      const { to, radius, colors, seed } = effect, tall = height(radius), warn = ease(k / 0.55), fall = clamp((k - 0.55) / 0.45) ** 2, half = Math.max(24, radius * 0.92);
      // Une ombre annonce le point de chute, puis la lumière la remplace.
      image(ctx, halo('#0a0f14'), to.x, to.y, radius * 1.15 * warn, alpha * 0.75 * (1 - fall));
      image(ctx, halo(colors[0]), to.x, to.y, radius * 1.5, alpha * fall);
      turned(ctx, sigil(seed, colors), to.x, to.y, radius * warn, clock * 0.4, alpha * (0.45 + fall * 0.55));
      if (fall <= 0) return;
      const foot = to.y - tall * (1 - fall), wide = half * (0.94 + Math.sin(clock * 9) * 0.03);
      ctx.globalAlpha = clamp(alpha * 0.82);
      ctx.drawImage(column(colors), to.x - wide, foot - tall, wide * 2, tall + radius * 0.55);
      ctx.globalAlpha = 1;
      if (['bolt', 'vine', 'helix', 'sound', 'tentacle', 'staff'].includes(effect.stuff.strand)) for (let i = -1; i < 2; i++) strand(ctx, { ...effect, seed: seed + i + 3 }, { x: to.x + i * half * 0.4, y: foot - tall * 0.9 }, { x: to.x + i * half * 0.45, y: foot + (i ? 0 : radius * 0.2) }, 13, clock, alpha * 0.9);
      if (fall >= 1) effect.inlay(ctx, effect, to.x, to.y, radius, clock, alpha);
      if (fall >= 1) image(ctx, halo(colors[1]), to.x, to.y, radius * 0.75, alpha * 0.8);
    },
    weapon(ctx, effect, k, alpha, clock) {
      const { to, radius, colors, angle, matter } = effect, long = Math.max(74, radius * 1.7);
      // `clock` commence avec l'incantation : on compte les coups depuis l'apparition de l'arme.
      const t = k < 1 ? k * 0.62 : ((clock - effect.gather) / BLOW) % 1, turn = swing(t), px = to.x - Math.cos(angle) * long * 0.82, py = to.y - Math.sin(angle) * long * 0.82, show = alpha * clamp(k * 5);
      if (t > 0.45 && t < 0.85) {
        const since = (t - 0.45) / 0.4, tip = Math.min(turn, 0.35), tail = Math.max(-2, tip - 1.7 * (1 - since));
        ctx.save(); ctx.translate(px, py); ctx.rotate(angle);
        const shade = ctx.createRadialGradient(0, 0, long * 0.35, 0, 0, long * 1.02);
        shade.addColorStop(0, rgba(colors[0], 0)); shade.addColorStop(0.75, rgba(colors[0], 0.6)); shade.addColorStop(1, rgba(colors[1], 0.95));
        ctx.globalAlpha = clamp(show * (1 - since)); ctx.fillStyle = shade;
        ctx.beginPath(); ctx.arc(0, 0, long * 1.02, tail, tip); ctx.arc(0, 0, long * 0.4, tip, tail, true); ctx.fill();
        ctx.restore();
      }
      if (t > 0.6 && t < 0.85) image(ctx, halo(colors[1]), to.x, to.y, 26 + 60 * (t - 0.6) / 0.25, show * (1 - (t - 0.6) / 0.25));
      const lean = angle + turn, mid = long * 0.5, x = px + Math.cos(lean) * mid, y = py + Math.sin(lean) * mid;
      image(ctx, halo(colors[0]), x, y, long * 0.75, show * 0.55);
      turned(ctx, arm(ARMS[matter] || 'sword', colors), x, y, long * 0.56, lean + Math.PI / 2, show);
    },
    chain(ctx, effect, k, alpha, clock) {
      const { colors, size, seed } = effect, links = linksOf(effect), front = k * links.length;
      links.forEach(([a, b], i) => {
        const own = clamp(front - i);
        if (!b || own <= 0) return;
        if (a) strand(ctx, { ...effect, seed: seed + i }, a, { x: a.x + (b.x - a.x) * own, y: a.y + (b.y - a.y) * own }, 9 + size * 2, clock, alpha);
        if (own < 1) return;
        const pulse = 1 + Math.sin(clock * 9 + i) * 0.07;
        image(ctx, halo(colors[0]), b.x, b.y, (30 + size * 7) * pulse, alpha * 0.9);
        image(ctx, halo(colors[1]), b.x, b.y, (14 + size * 3) * pulse, alpha);
        if (effect.picture) image(ctx, effect.picture, b.x, b.y, 18 + size * 3, alpha);
      });
    },
    guardians(ctx, effect, k, alpha, clock) {
      const { to, radius, colors, seed, stuff: own, matter } = effect, r = radius * ease(k), big = 17 + effect.size * 1.6, near = { ...effect, radius: r };
      const shade = ctx.createRadialGradient(to.x, to.y, r * 0.55, to.x, to.y, Math.max(1, r));
      shade.addColorStop(0, rgba(colors[0], 0)); shade.addColorStop(0.8, rgba(colors[0], 0.3)); shade.addColorStop(1, rgba(colors[0], 0.08));
      ctx.globalAlpha = clamp(alpha); ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(to.x, to.y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = colors[1]; ctx.lineWidth = 2.5; ctx.setLineDash([12, 14]); ctx.lineDashOffset = -clock * 30; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      // La traîne d'abord, puis l'esprit par-dessus.
      for (let j = 6; j > 0; j--) for (const p of ring(near, clock - j * 0.055)) image(ctx, halo(colors[0]), p.x, p.y, big * (1.25 - j * 0.12), alpha * (0.6 - j * 0.08));
      ring(near, clock).forEach((p, i) => {
        image(ctx, halo(colors[1]), p.x, p.y, big * 1.2, alpha * 0.6);
        if (effect.picture) image(ctx, effect.picture, p.x, p.y, big, alpha);
        else turned(ctx, grain(matter, colors, (seed + i) % 8), p.x, p.y, big, own.shape === 'soul' ? Math.sin(clock * 3 + i) * 0.2 : p.a + Math.PI, alpha);
      });
    },
    square(ctx, effect, k, alpha, clock) {
      const { radius, colors, seed, stuff: own } = effect, r = radius * ease(k);
      if (r < 1) return;
      framed(ctx, effect, () => {
        const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.42);
        shade.addColorStop(0, rgba(colors[0], 0.42)); shade.addColorStop(1, rgba(colors[0], 0.24));
        ctx.globalAlpha = clamp(alpha); ctx.fillStyle = shade; ctx.fillRect(-r, -r, 2 * r, 2 * r);
        ctx.lineJoin = 'round';
        for (const [color, width] of [[rgba(colors[0], 0.6), 11], [colors[1], 3.5]]) {
          ctx.strokeStyle = color; ctx.lineWidth = width; ctx.strokeRect(-r, -r, 2 * r, 2 * r);
          // Équerres dans les coins.
          for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = r * 0.84, b = r * 0.55; ctx.beginPath(); ctx.moveTo(sx * a, sy * b); ctx.lineTo(sx * a, sy * a); ctx.lineTo(sx * b, sy * a); ctx.stroke(); }
        }
        ctx.strokeStyle = colors[1]; ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) { const at = (clock * 0.7 + i / 3) % 1; ctx.globalAlpha = clamp(alpha * (1 - at) * 0.8); ctx.strokeRect(-r * at, -r * at, 2 * r * at, 2 * r * at); }
        ctx.globalAlpha = 1;
        if (own.strand !== 'web') turned(ctx, sigil(seed, colors), 0, 0, r * 0.62, clock * 0.4, alpha * 0.75);
        effect.inlay(ctx, effect, 0, 0, r, clock, alpha);
        if (own.strand === 'web') { ctx.beginPath(); ctx.rect(-r, -r, 2 * r, 2 * r); ctx.clip(); cobweb(ctx, effect, 0, 0, r * 1.42, alpha); }
        else if (['bolt', 'vine', 'shards', 'rocks'].includes(own.strand)) [[-1, -0.6, 1, 0.2], [-0.3, 1, 0.5, -1], [-1, 0.7, 1, 0.75]].forEach(([a, b, c, d], i) => strand(ctx, { ...effect, seed: seed + i }, { x: a * r, y: b * r }, { x: c * r, y: d * r }, 10, clock, alpha * 0.9));
      });
    }
  };
  /** Grains de chaque forme. `due(n)` rend combien en semer pendant ce pas, pour n par seconde. */
  const sprinkle = {
    chain(effect, phase, k, due) {
      const links = linksOf(effect).filter(([, b], i) => b && k * pathOf(effect).length > i);
      for (let n = links.length ? due(26 + links.length * 10) : 0; n--;) { const [a, b] = links[Math.floor(effect.random() * links.length)], at = a ? effect.random() : 1, start = a || b; sow(effect, start.x + (b.x - start.x) * at, start.y + (b.y - start.y) * at, 0, 0, 0.8); }
    },
    guardians(effect, phase, k, due) { const places = ring(effect, (effect.clock || 0)); for (let n = due(16 + effect.size * 2); n--;) { const p = places[Math.floor(effect.random() * places.length)]; sow(effect, p.x, p.y, 0, 0, 0.55); } },
    volley(effect, phase, k, due) {
      if (phase !== 'deploy' || !effect.from) return;
      const live = steps(effect, k).map((at, i) => [at, i]).filter(([at]) => at > 0 && at < 1);
      for (let n = live.length ? due(60) : 0; n--;) { const [at, i] = live[Math.floor(effect.random() * live.length)], p = curve(effect, i, at); sow(effect, p.x, p.y, 0, 0, 0.6 + effect.size * 0.05); }
    },
    dome({ to, radius, random, ...rest }, phase, k, due, effect) { for (let n = due(10 + rest.size * 5); n--;) { const a = random() * TAU; sow(effect, to.x + Math.cos(a) * radius * 0.93, to.y + Math.sin(a) * radius * 0.93, Math.cos(a) * 24, Math.sin(a) * 24, 0.8); } },
    sky({ to, radius, random, size }, phase, k, due, effect) { if (phase === 'deploy' && k < 0.7) return; for (let n = due(22 + size * 8); n--;) sow(effect, to.x + (random() - 0.5) * radius * 1.5, to.y - random() * height(radius) * 0.6, 0, 190, 0.9); },
    weapon({ to, random }, phase, k, due, effect) { for (let n = due(20); n--;) sow(effect, to.x + (random() - 0.5) * 50, to.y + (random() - 0.5) * 50, 0, 0, 0.8); },
    square({ to, radius, random, angle, size }, phase, k, due, effect) {
      for (let n = due(12 + size * 7); n--;) { const a = (random() * 2 - 1) * radius, b = (random() * 2 - 1) * radius; sow(effect, to.x + a * Math.cos(angle) - b * Math.sin(angle), to.y + a * Math.sin(angle) + b * Math.cos(angle)); }
    }
  };

  // --- Effets finaux ----------------------------------------------------------------------------------
  const lasting = { bless: 1.6, shatter: 1.2, target: 2.2, pull: 1.5, ash: 1.8 };
  const amounts = { bless: 14, shatter: 16, target: 6, pull: 0, ash: 0 };
  const finales = {
    /** Une couronne descend et se pose. */
    bless(ctx, { at, reach, colors: [main, core] }, k, clock) {
      const land = ease(k * 1.9), alpha = Math.min(1, k * 7, (1 - k) * 3), y = at.y - reach * 1.5 * (1 - land) - reach * 0.12, wide = Math.max(26, reach * 0.62);
      image(ctx, halo(core), at.x, at.y, reach * 1.35, alpha * land * 0.7);
      ctx.globalAlpha = clamp(alpha * 0.45);
      ctx.drawImage(column([main, core]), at.x - wide * 1.1, at.y - reach * 2.4, wide * 2.2, reach * 2.6);
      ctx.lineCap = 'round';
      for (const [color, width] of [[main, 11], [core, 4.5]]) {
        ctx.globalAlpha = clamp(alpha); ctx.strokeStyle = color; ctx.lineWidth = width;
        ctx.beginPath(); ctx.ellipse(at.x, y, wide, wide * 0.42, 0, 0, TAU); ctx.stroke();
        ctx.lineWidth = width * 0.7;
        ctx.beginPath();
        for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + clock * 0.8, x = Math.cos(a), z = Math.sin(a) * 0.42, tall = i % 2 ? 1.22 : 1.42; ctx.moveTo(at.x + x * wide * 1.13, y + z * wide * 1.13); ctx.lineTo(at.x + x * wide * tall, y + z * wide * tall); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
    /** Le cercle se fend, puis vole en éclats. */
    shatter(ctx, { at, reach, colors, seed }, k) {
      const picture = sigil(seed, colors), broke = clamp((k - 0.22) / 0.78), random = sequence(seed + 11), pieces = 9, cuts = Array.from({ length: pieces }, (_, i) => (i + (random() - 0.5) * 0.6) * TAU / pieces), size = reach * 1.15;
      image(ctx, halo(colors[1]), at.x, at.y, reach * 1.5, k < 0.22 ? k * 3 : (1 - broke * 2.5) * 0.9);
      for (let i = 0; i < pieces; i++) {
        const a = cuts[i], b = i + 1 < pieces ? cuts[i + 1] : cuts[0] + TAU, mid = (a + b) / 2, push = ease(broke) * reach * (0.55 + random() * 0.6), spin = (random() - 0.5) * 2.4 * broke;
        ctx.save();
        ctx.translate(at.x + Math.cos(mid) * (push + size * 0.5), at.y + Math.sin(mid) * (push + size * 0.5));
        ctx.rotate(spin);
        ctx.translate(-Math.cos(mid) * size * 0.5, -Math.sin(mid) * size * 0.5);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, size, a, b); ctx.closePath();
        ctx.save(); ctx.clip();
        ctx.globalAlpha = clamp((1 - broke) * 1.4) * 0.35; ctx.fillStyle = colors[0]; ctx.fill();
        image(ctx, picture, 0, 0, size, (1 - broke) * 1.4);
        ctx.restore();
        ctx.globalAlpha = clamp((1 - broke) * 1.2) * clamp(k * 8); ctx.strokeStyle = colors[1]; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    /** Quatre griffes se referment sur la cible, puis un signe reste au-dessus d'elle. */
    target(ctx, { at, reach, colors: [main, core] }, k, clock) {
      const shut = ease(k * 3.2), alpha = Math.min(1, k * 10, (1 - k) * 4), r = Math.max(34, reach * 0.7) * (1.9 - shut * 0.9) * (1 + Math.sin(clock * 6) * 0.02), dark = mix(main, '#000000', 0.6);
      image(ctx, halo(main), at.x, at.y, r * 1.5, alpha * 0.55);
      ctx.save(); ctx.translate(at.x, at.y); ctx.rotate((1 - shut) * 2.2 + Math.PI / 4); ctx.globalAlpha = clamp(alpha); ctx.lineCap = ctx.lineJoin = 'round';
      for (const [color, width] of [[dark, 12], [main, 7.5], [core, 3]]) {
        ctx.strokeStyle = color; ctx.lineWidth = width;
        for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); ctx.beginPath(); ctx.arc(0, 0, r, -0.5, 0.5); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 0.62, 0); ctx.stroke(); }
      }
      ctx.restore();
    },
    /** Tout tombe vers un centre noir, qui se referme. */
    pull(ctx, { at, reach, colors: [main, core], seed }, k) {
      const open = k < 0.7 ? ease(k / 0.35) : 1 - ((k - 0.7) / 0.3) ** 2, alpha = Math.min(1, k * 8, (1 - k) * 6), random = sequence(seed + 21), hole = reach * 0.42 * open;
      image(ctx, halo('#05060a'), at.x, at.y, reach * 1.35 * open, alpha * 0.85);
      ctx.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const own = (random() + k * 2.1) % 1, a = random() * TAU + own * 3.4, d = hole + (reach * 1.5 - hole) * (1 - own) ** 1.4, long = 0.16 + own * 0.5;
        ctx.globalAlpha = clamp(alpha * Math.sin(own * Math.PI)); ctx.strokeStyle = i % 3 ? main : core; ctx.lineWidth = 2 + (1 - own) * 3;
        ctx.beginPath(); ctx.arc(at.x, at.y, Math.max(1, d), a, a + long); ctx.stroke();
      }
      if (hole > 1) {
        ctx.globalAlpha = clamp(alpha); ctx.fillStyle = '#05060a';
        ctx.beginPath(); ctx.arc(at.x, at.y, hole, 0, TAU); ctx.fill();
        for (const [color, width] of [[main, 9], [core, 3.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      if (k > 0.86) image(ctx, halo(core), at.x, at.y, reach * 0.9, Math.sin((k - 0.86) / 0.14 * Math.PI));
    },
    /** La matière s'effrite de gauche à droite et part au vent. */
    ash(ctx, { at, reach, colors: [main, core], seed }, k) {
      const random = sequence(seed + 31), grey = '#3a3836';
      image(ctx, halo(grey), at.x, at.y, reach * 1.1, (1 - k * 1.5) * 0.9);
      for (let i = 0; i < 90; i++) {
        const a = random() * TAU, d = Math.sqrt(random()) * reach * 0.85, x = Math.cos(a) * d, y = Math.sin(a) * d, start = (x / reach + 0.85) * 0.24 + random() * 0.12, own = clamp((k - start) / (1 - start)), size = 4 + random() * 7, drift = random();
        const px = at.x + x + own * reach * (0.7 + drift * 1.3), py = at.y + y - own * reach * (0.25 + drift * 0.7) + Math.sin(own * 7 + i) * 7, s = size * (1 - own * 0.6);
        ctx.globalAlpha = clamp((1 - own) * 1.5) * clamp(k * 10);
        // Le bord de chaque flocon rougeoie en se détachant.
        ctx.fillStyle = own > 0 && own < 0.25 ? core : own < 0.45 && i % 3 === 0 ? main : i % 2 ? grey : '#8b8782';
        ctx.save(); ctx.translate(px, py); ctx.rotate(i + own * 5); ctx.fillRect(-s / 2, -s / 2, s, s * 0.7); ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  };
  /** Pose immobile d'une volée : toutes les courbes à la fois. */
  function still(ctx, effect) {
    const { from, to, colors } = effect;
    if (from) for (const [color, width] of [[rgba(colors[0], 0.6), 9], [colors[1], 3]]) for (let i = 0; i < darts(effect.size); i++) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath();
      for (let j = 0; j <= 20; j++) { const p = curve(effect, i, j / 20); ctx.lineTo(p.x, p.y); }
      ctx.stroke();
    }
    image(ctx, halo(colors[0]), to.x, to.y, effect.reach, 0.9);
    if (effect.picture) image(ctx, effect.picture, to.x, to.y, effect.reach * 0.7, 1);
  }
  return { stuff, paint, strands, deploy, bodies, sprinkle, lasting, amounts, finales, still, cobweb, pathOf };
};
