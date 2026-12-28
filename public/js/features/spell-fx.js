'use strict';

// Dessin des sorts : une forme, une matière, un effet final. Tout est tracé ici, sans fichier d'image.
// Chaque scène a son propre canevas : animer un sort ne redessine jamais la carte.
window.SpellFx = (() => {
  const TAU = Math.PI * 2, CELL = 50, Feel = window.GameFeel;
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const ease = k => 1 - (1 - clamp(k)) ** 3;
  const rgba = (hex, alpha) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},${alpha})`;
  /** Suite de nombres tirée d'une graine : mêmes formes sur tous les écrans. */
  const sequence = seed => { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  // --- Matières --------------------------------------------------------------------------------
  // shape : grain ; lift : montée (négatif) ou chute ; spread : dispersion ; life : secondes ; glow : lumineuse ; strand : trait d'un rayon ou d'un mur.
  const STUFF = {
    none: { shape: 'rune', lift: -22, spread: 14, life: 1.3, glow: true, strand: 'beam' },
    fire: { shape: 'flame', lift: -95, spread: 34, life: 0.75, glow: true, strand: 'beam', rate: 1.5 },
    ice: { shape: 'shard', lift: -6, spread: 40, life: 0.95, glow: true, strand: 'shards' },
    lightning: { shape: 'spark', lift: 0, spread: 190, life: 0.3, glow: true, strand: 'bolt' },
    brambles: { shape: 'leaf', lift: 4, spread: 26, life: 1.2, strand: 'vine' },
    stone: { shape: 'rock', lift: 70, spread: 46, life: 0.8, strand: 'rocks' },
    water: { shape: 'drop', lift: 60, spread: 60, life: 0.8, strand: 'wave' },
    wind: { shape: 'swirl', lift: -10, spread: 150, life: 0.8, strand: 'wave' },
    light: { shape: 'spark', lift: -30, spread: 30, life: 1, glow: true, strand: 'beam' },
    shadow: { shape: 'smoke', lift: -14, spread: 26, life: 1.5, strand: 'wave' },
    poison: { shape: 'bubble', lift: -36, spread: 24, life: 1.2, strand: 'wave' },
    blood: { shape: 'drop', lift: 46, spread: 44, life: 0.95, strand: 'wave' },
    arcane: { shape: 'rune', lift: -30, spread: 24, life: 1.2, glow: true, strand: 'beam' }
  };
  const GLYPHS = [
    [[0, -1, 0, 1], [0, -1, 0.7, -0.3]], [[-0.5, -1, -0.5, 1], [-0.5, 0, 0.6, -0.8], [-0.5, 0, 0.6, 0.8]], [[0, -1, 0, 1], [-0.6, -0.4, 0.6, 0.4]],
    [[-0.6, 1, 0, -1], [0, -1, 0.6, 1]], [[-0.6, -1, 0.6, 0], [0.6, 0, -0.6, 1]], [[-0.5, -1, -0.5, 1], [0.5, -1, 0.5, 1], [-0.5, -0.3, 0.5, 0.3]],
    [[0, -1, 0.7, 0], [0.7, 0, 0, 1], [0, 1, -0.7, 0], [-0.7, 0, 0, -1]], [[0, 1, 0, -0.2], [0, -0.2, -0.6, -1], [0, -0.2, 0.6, -1]]
  ];
  function glyph(ctx, index, x, y, size, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    for (const [a, b, c, d] of GLYPHS[index % GLYPHS.length]) { ctx.moveTo(a * size, b * size); ctx.lineTo(c * size, d * size); }
    ctx.stroke();
    ctx.restore();
  }

  // --- Dessins préparés une fois ------------------------------------------------------------------
  const cache = new Map();
  /** Petit dessin gardé en mémoire : le poser cent fois ne coûte presque rien. */
  function kept(key, side, paint) {
    let image = cache.get(key);
    if (!image) {
      image = document.createElement('canvas');
      image.width = image.height = side;
      const ctx = image.getContext('2d');
      ctx.translate(side / 2, side / 2);
      paint(ctx, side / 2);
      if (cache.size > 160) cache.delete(cache.keys().next().value);
      cache.set(key, image);
    }
    return image;
  }
  const halo = color => kept(`halo${color}`, 128, (ctx, r) => {
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, alpha] of [[0, 1], [0.25, 0.62], [0.6, 0.16], [1, 0]]) shade.addColorStop(at, rgba(color, alpha));
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
  });
  const PAINT = {
    flame(ctx, r, [body, core]) {
      for (const [size, color] of [[0.9, body], [0.5, core]]) {
        ctx.fillStyle = rgba(color, 0.9);
        ctx.beginPath();
        ctx.moveTo(0, -r * size);
        ctx.bezierCurveTo(r * size * 0.9, 0, r * size * 0.5, r * size, 0, r * size);
        ctx.bezierCurveTo(-r * size * 0.5, r * size, -r * size * 0.9, 0, 0, -r * size);
        ctx.fill();
      }
    },
    shard(ctx, r, [body, core]) {
      for (const [side, color] of [[1, body], [-1, core]]) { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, -r * 0.95); ctx.lineTo(side * r * 0.34, r * 0.1); ctx.lineTo(0, r * 0.8); ctx.fill(); }
    },
    spark(ctx, r, [, core]) {
      ctx.fillStyle = core;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8, d = i % 2 ? r * 0.16 : r * 0.9; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
      ctx.fill();
    },
    leaf(ctx, r, [body, core]) {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.38, r * 0.85, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = core;
      ctx.lineWidth = r * 0.12;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.9); ctx.stroke();
    },
    rock(ctx, r, [body, core]) {
      const points = [[-0.8, 0.2], [-0.4, -0.7], [0.3, -0.8], [0.85, -0.1], [0.5, 0.75], [-0.3, 0.8]];
      ctx.fillStyle = body;
      ctx.beginPath(); points.forEach(([x, y]) => ctx.lineTo(x * r, y * r)); ctx.fill();
      ctx.fillStyle = core;
      ctx.beginPath(); [points[1], points[2], [0.05, -0.1]].forEach(([x, y]) => ctx.lineTo(x * r, y * r)); ctx.fill();
    },
    drop(ctx, r, [body, core]) {
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.9); ctx.quadraticCurveTo(r * 0.75, r * 0.2, 0, r * 0.75); ctx.quadraticCurveTo(-r * 0.75, r * 0.2, 0, -r * 0.9); ctx.fill();
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(-r * 0.12, r * 0.2, r * 0.15, 0, TAU); ctx.fill();
    },
    swirl(ctx, r, [body, core]) {
      ctx.lineCap = 'round';
      for (const [size, color, width] of [[0.8, body, 0.16], [0.5, core, 0.12]]) { ctx.strokeStyle = color; ctx.lineWidth = r * width; ctx.beginPath(); ctx.arc(0, 0, r * size, 0.4, 3.6); ctx.stroke(); }
    },
    smoke(ctx, r, [body]) {
      const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      shade.addColorStop(0, rgba(body, 0.75)); shade.addColorStop(0.55, rgba(body, 0.4)); shade.addColorStop(1, rgba(body, 0));
      ctx.fillStyle = shade;
      ctx.fillRect(-r, -r, 2 * r, 2 * r);
    },
    bubble(ctx, r, [body, core]) {
      ctx.fillStyle = rgba(body, 0.55);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, TAU); ctx.fill();
      ctx.strokeStyle = body; ctx.lineWidth = r * 0.16; ctx.stroke();
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.25, r * 0.18, 0, TAU); ctx.fill();
    },
    rune(ctx, r, [body, core], variant) {
      ctx.lineCap = 'round';
      for (const [width, color] of [[0.42, rgba(body, 0.55)], [0.17, core]]) { ctx.strokeStyle = color; ctx.lineWidth = r * width; glyph(ctx, variant, 0, 0, r * 0.62); }
    }
  };
  const grain = (matter, colors, variant) => kept(`${matter}${colors}${variant}`, 48, (ctx, r) => PAINT[STUFF[matter].shape](ctx, r, colors, variant));
  /** Cercle de runes. Sa figure dépend de la graine. */
  const sigil = (seed, colors) => kept(`sigil${seed}${colors}`, 512, (ctx, r) => {
    const random = sequence(seed), sides = 3 + Math.floor(random() * 5), count = 8 + Math.floor(random() * 5), step = sides > 4 ? 2 : 1;
    ctx.lineCap = ctx.lineJoin = 'round';
    // D'abord un halo large, puis le trait clair : lisible sur une carte sombre comme sur une carte claire.
    for (const [color, width] of [[rgba(colors[0], 0.55), 15], [colors[1], 5]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const k of [0.94, 0.72]) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, TAU); ctx.stroke(); }
      ctx.beginPath();
      for (let i = 0; i <= sides; i++) { const a = i * step * TAU / sides; ctx.lineTo(Math.sin(a) * r * 0.72, -Math.cos(a) * r * 0.72); }
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, TAU); ctx.stroke();
      ctx.lineWidth = width * 0.8;
      const letters = sequence(seed + 1);
      for (let i = 0; i < count; i++) { const a = i * TAU / count; glyph(ctx, Math.floor(letters() * GLYPHS.length), Math.sin(a) * r * 0.83, -Math.cos(a) * r * 0.83, r * 0.062, a); }
    }
  });

  // Les formes, matières et effets de spell-shapes.js et spell-bricks.js se dessinent avec les mêmes outils.
  const TOOLS = { glyph, TAU, CELL, clamp, ease, rgba, sequence, kept, halo, image, turned, strand, sigil, grain, sow };
  const MORE = window.SpellShapes(TOOLS), LAST = window.SpellBricks(TOOLS);
  for (const [key, part] of Object.entries(LAST)) if (typeof part === 'object') MORE[key] = { ...part, ...MORE[key] };
  Object.assign(STUFF, MORE.stuff);
  Object.assign(PAINT, MORE.paint);

  // --- Un sort en cours -----------------------------------------------------------------------------
  const DEPLOY = { ray: 0.14, cone: 0.35, wall: 0.4, circle: 0.35, aura: 0.35, self: 0.35, teleport: 0.4 };
  function prepare(cast) {
    const { from, to } = cast, colors = SpellParts.colorsOf(cast), radius = cast.size * CELL / 2;
    const effect = { ...cast, colors, radius, stuff: STUFF[cast.matter], random: sequence(cast.seed), inlay: LAST.inlay, grains: [], motifs: 0, owed: 0, marks: null, lit: {} };
    const distance = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
    effect.distance = distance;
    effect.angle = distance > 1 ? Math.atan2(to.y - from.y, to.x - from.x) : cast.angle ?? -Math.PI / 2;
    effect.gather = from ? 0.45 : 0;
    // La cible est hors de vue : on ne voit que le lanceur qui incante.
    if (!to) { effect.gather = 1; effect.deploy = effect.hold = 0; effect.end = 0.3; return effect; }
    effect.at = cast.form === 'cone' ? { x: (from || to).x + Math.cos(effect.angle) * cast.size * CELL * (from ? 0.65 : 0), y: (from || to).y + Math.sin(effect.angle) * cast.size * CELL * (from ? 0.65 : 0) } : LAST.landing[cast.form]?.(effect) || to;
    effect.deploy = cast.form === 'projectile' ? (from ? clamp(distance / 900, 0.25, 0.95) : 0) : MORE.deploy[cast.form]?.(effect, distance) ?? DEPLOY[cast.form];
    const thrown = cast.form === 'projectile' || cast.form === 'volley'; // arrivé, il n'en reste que l'effet final
    effect.hold = thrown ? 0 : cast.duration + (cast.form === 'chain' ? 0.02 * MORE.pathOf(effect).length : 0);
    effect.end = cast.ending === 'none' ? 0.5 : cast.ending === 'mark' ? Math.max(4, cast.duration) : Math.max(MORE.lasting[cast.ending] || 1.1, thrown ? cast.duration : 0);
    // Il va rester posé : l'image du lancer s'efface pendant que l'autre apparaît, sans effet final.
    if (cast.stays) { effect.hold = 0; effect.end = 0.4; effect.ending = 'none'; }
    effect.contact = effect.gather + effect.deploy;
    effect.reach = thrown || ['ray', 'weapon', 'chain'].includes(cast.form) ? Math.max(35, radius) : cast.form === 'wall' ? radius * 0.7 : LAST.spans[cast.form]?.(effect) || radius;
    return effect;
  }
  /** Le sort fait un trajet : il touche en arrivant. Les autres se déploient sur place. */
  const TRAVELS = ['projectile', 'volley', 'ray', 'chain', 'cone', 'tether', 'sky'];
  const thrownForm = form => form === 'projectile' || form === 'volley';
  /** Endroits touchés : chaque cible d'une chaîne, sinon le point d'impact. */
  const placesOf = effect => (effect.form === 'chain' && effect.to ? MORE.pathOf(effect).filter(Boolean) : [effect.at]);
  const GLIDE = 600; // ms pour rejoindre sa nouvelle place, quand le MJ déplace un sort posé
  /** Sort posé redessiné à sa nouvelle place, avec ses grains. `was` : son décalage de départ, qui s'efface en glissant. */
  function carry(next, old, now) {
    const { to, angle } = next.effect, last = old.effect, turn = Math.atan2(Math.sin(last.angle - angle), Math.cos(last.angle - angle)), cos = Math.cos(-turn), sin = Math.sin(-turn);
    for (const grain of last.grains) { const dx = grain.x - last.to.x, dy = grain.y - last.to.y; grain.x = to.x + dx * cos - dy * sin; grain.y = to.y + dx * sin + dy * cos; }
    Object.assign(next.effect, { grains: last.grains, picture: last.picture });
    // Déplacé de nouveau en plein glissement : il repart de là où on le voit.
    const left = glideLeft(old, now), was = old.was;
    next.was = { x: last.to.x + (was ? was.x * left : 0) - to.x, y: last.to.y + (was ? was.y * left : 0) - to.y, turn: turn + (was ? was.turn * left : 0), at: now };
  }
  const glideLeft = ({ was }, now) => (was ? 1 - Feel.ease.out(clamp((now - was.at) / GLIDE)) : 0);
  const lasts = effect => effect.gather + effect.deploy + effect.hold + effect.end;

  function image(ctx, picture, x, y, radius, alpha) {
    if (!(alpha > 0) || radius <= 0) return;
    ctx.globalAlpha = clamp(alpha);
    ctx.drawImage(picture, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }
  function turned(ctx, picture, x, y, radius, angle, alpha) {
    if (!(alpha > 0) || radius <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    image(ctx, picture, 0, 0, radius, alpha);
    ctx.restore();
  }
  /** Rayon, mur ou liane entre deux points. */
  function strand(ctx, effect, a, b, width, clock, alpha) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 2 || !(alpha > 0)) return;
    const [body, core] = effect.colors, { strand: style } = effect.stuff;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    ctx.globalAlpha = clamp(alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    const line = (color, thick, path) => { ctx.strokeStyle = color; ctx.lineWidth = thick; ctx.beginPath(); path(); ctx.stroke(); };
    if (MORE.strands[style]) MORE.strands[style](ctx, line, { body, core, length, width, clock, alpha, seed: effect.seed, picture: variant => grain(effect.matter, effect.colors, variant % 8) });
    else if (style === 'bolt') {
      // Un éclair change de tracé, sans clignoter.
      const random = sequence(effect.seed + Math.floor(clock * 8)), steps = Math.max(3, Math.round(length / 28)), points = [];
      for (let i = 0; i <= steps; i++) points.push([length * i / steps, i && i < steps ? (random() - 0.5) * width * 2.2 : 0]);
      const main = () => points.forEach(([x, y]) => ctx.lineTo(x, y));
      line(rgba(body, 0.35), width, main); line(body, width * 0.4, main); line(core, width * 0.17, main);
      for (const [x, y] of points) if (random() < 0.4) { const [dx, dy] = [14 + random() * 26, (random() - 0.5) * 70]; line(core, width * 0.1, () => { ctx.moveTo(x, y); ctx.lineTo(x + dx * 0.5, y + dy * 0.7); ctx.lineTo(x + dx, y + dy); }); }
    } else if (style === 'vine') {
      const random = sequence(effect.seed);
      for (let k = 0; k < 3; k++) {
        const phase = random() * TAU, swing = width * (0.45 + 0.25 * k), at = x => Math.sin(x / 34 + phase) * swing;
        const path = () => { for (let x = 0; x <= length; x += 8) ctx.lineTo(x, at(x)); };
        line(SpellParts.mix(body, '#000000', 0.45), width * 0.36, path); line(body, width * 0.22, path);
        ctx.fillStyle = core;
        for (let x = 10 + k * 7; x < length; x += 26) { const side = random() < 0.5 ? -1 : 1, y = at(x); ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x + 3, y); ctx.lineTo(x + 2, y + side * width * 0.42); ctx.fill(); }
      }
    } else if (style === 'rocks' || style === 'shards') {
      const random = sequence(effect.seed), picture = grain(effect.matter, effect.colors, 0);
      line(rgba(body, 0.4), width * 1.1, () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); });
      const pace = Math.max(8, width * 0.55), size = Math.max(10, width * 0.85);
      for (let x = pace / 2; x < length; x += pace) turned(ctx, picture, x, (random() - 0.5) * width * 0.7, size * (0.7 + random() * 0.6), style === 'shards' ? (random() - 0.5) * 1.6 : random() * TAU, alpha);
    } else if (style === 'wave') {
      [[body, 1, 0.45], [body, 0.55, 0.9], [core, 0.18, 0.95]].forEach(([color, thick, strength], k) => line(rgba(color, strength), width * thick, () => { for (let x = 0; x <= length; x += 7) ctx.lineTo(x, Math.sin(x / 26 - clock * 7 + k * 1.3) * width * 0.35); }));
    } else {
      const pulse = 1 + Math.sin(clock * 22) * 0.08, path = () => { ctx.moveTo(0, 0); ctx.lineTo(length, 0); };
      line(rgba(body, 0.28), width * 1.9 * pulse, path); line(rgba(body, 0.85), width * pulse, path); line(core, width * 0.42 * pulse, path);
    }
    ctx.restore();
  }

  /** Ajoute un grain. `x, y` : départ ; `dx, dy` : élan en plus de celui de la matière. */
  function sow(effect, x, y, dx = 0, dy = 0, scale = 1) {
    const { stuff, random } = effect, a = random() * TAU, push = stuff.spread * random();
    effect.grains.push({ x, y, vx: Math.cos(a) * push + dx, vy: Math.sin(a) * push + dy, age: 0, life: stuff.life * (0.6 + random() * 0.7), size: (7 + random() * 8) * scale, angle: stuff.shape === 'flame' || stuff.shape === 'drop' ? (random() - 0.5) * 0.5 : random() * TAU, spin: (random() - 0.5) * 3, variant: stuff.shape === 'rune' ? Math.floor(random() * GLYPHS.length) : stuff.variants ? Math.floor(random() * stuff.variants) : 0 });
    if (stuff.upright) Object.assign(effect.grains.at(-1), { angle: 0, spin: 0 });
  }
  const inside = (effect, radius) => { const a = effect.random() * TAU, d = Math.sqrt(effect.random()) * radius; return [Math.cos(a) * d, Math.sin(a) * d]; };
  /** Grains semés pendant ce pas, selon la forme. */
  function spawn(effect, phase, k, seconds, density) {
    const { form, from, to, radius, random, angle, stuff } = effect, rate = (stuff.rate || 1) * density;
    const due = perSecond => { effect.owed += perSecond * rate * seconds; const n = Math.min(12, Math.floor(effect.owed)); effect.owed -= n; return n; };
    if (phase === 'gather') { for (let n = due(26); n--;) { const a = random() * TAU, d = 24 + random() * 26; sow(effect, from.x + Math.cos(a) * d, from.y + Math.sin(a) * d, -Math.cos(a) * d * 1.6, -Math.sin(a) * d * 1.6, 0.6); } return; }
    if (MORE.sprinkle[form]) return MORE.sprinkle[form](effect, phase, k, due, effect);
    if (form === 'projectile') { if (phase === 'deploy') { const go = Feel.ease.launch(k), x = from.x + (to.x - from.x) * go, y = from.y + (to.y - from.y) * go; for (let n = due(80); n--;) sow(effect, x, y, -Math.cos(angle) * 90, -Math.sin(angle) * 90, 0.7 + effect.size * 0.08); } return; }
    if (form === 'ray') { const start = from || to; for (let n = due(24 + effect.distance / 12); n--;) { const at = random() * (phase === 'deploy' ? k : 1); sow(effect, start.x + (to.x - start.x) * at, start.y + (to.y - start.y) * at, 0, 0, 0.8); } return; }
    if (form === 'cone') { const start = from || to; for (let n = due(28 + effect.size * 10); n--;) { const a = angle + (random() - 0.5) * 0.9, speed = effect.size * CELL * (0.7 + random() * 0.5); sow(effect, start.x + Math.cos(a) * 18, start.y + Math.sin(a) * 18, Math.cos(a) * speed, Math.sin(a) * speed, 0.9); } return; }
    if (form === 'wall') { for (let n = due(16 + effect.size * 8); n--;) { const at = (random() - 0.5) * effect.size * CELL * (phase === 'deploy' ? k : 1); sow(effect, to.x - Math.sin(angle) * at, to.y + Math.cos(angle) * at, 0, 0, 0.9); } return; }
    if (form === 'teleport') { for (const place of [from, to]) if (place) for (let n = due(20); n--;) { const [x, y] = inside(effect, radius * 0.8); sow(effect, place.x + x, place.y + y, 0, -40, 0.8); } return; }
    for (let n = due(14 + effect.size * 7); n--;) {
      if (form === 'aura') { const a = random() * TAU; sow(effect, to.x + Math.cos(a) * radius * 0.9, to.y + Math.sin(a) * radius * 0.9, -Math.sin(a) * 40, Math.cos(a) * 40); }
      else { const [x, y] = inside(effect, radius * (form === 'self' ? 0.5 : 0.9)); sow(effect, to.x + x, to.y + y, 0, form === 'self' ? -50 : 0); }
    }
  }
  function burst(effect, count, speed, scale = 1) {
    const { x, y } = effect.at;
    for (let i = 0; i < count; i++) { const a = effect.random() * TAU, push = speed * (0.35 + effect.random() * 0.8); sow(effect, x, y, Math.cos(a) * push, Math.sin(a) * push, scale); }
  }
  function drawGrains(ctx, effect, seconds) {
    const { stuff, colors, matter } = effect, puffs = stuff.shape === 'smoke' || stuff.puffs, beat = stuff.pulse ? LAST.beat(effect.clock || 0) : 1;
    if (stuff.glow) ctx.globalCompositeOperation = 'lighter';
    effect.grains = effect.grains.filter(item => {
      item.age += seconds;
      const k = item.age / item.life;
      if (k >= 1) return false;
      const slow = Math.max(0, 1 - 1.8 * seconds);
      item.vx *= slow; item.vy *= slow;
      if (stuff.wander) { item.vx += (effect.random() - 0.5) * stuff.wander * seconds * 4; item.vy += (effect.random() - 0.5) * stuff.wander * seconds * 4; item.angle = Math.atan2(item.vy, item.vx) + Math.PI / 2; }
      item.vy += stuff.lift * seconds * 2.2;
      item.x += item.vx * seconds; item.y += item.vy * seconds;
      item.angle += (stuff.shape === 'flame' || stuff.shape === 'drop' ? 0 : item.spin) * seconds;
      const size = item.size * beat * (puffs ? 1.4 + k * 1.6 : 1 - k * 0.45), alpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      turned(ctx, grain(matter, colors, item.variant), item.x, item.y, size, item.angle, alpha * (puffs ? 0.8 : 1));
      return true;
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Corps du sort. `k` : déploiement de 0 à 1 ; `alpha` : présence. */
  function body(ctx, effect, k, alpha, clock) {
    const { form, from, to, radius, colors, seed, angle, size } = effect, glow = halo(colors[0]), grow = ease(k), spin = clock * 0.5;
    if (MORE.bodies[form]) MORE.bodies[form](ctx, effect, k, alpha, clock);
    else if (form === 'projectile') {
      if (!from || k >= 1) return;
      const go = Feel.ease.launch(k), x = from.x + (to.x - from.x) * go, y = from.y + (to.y - from.y) * go, r = 11 + size * 4, pace = clamp(k * 1.6);
      // Traîne qui s'amincit, puis tête étirée dans le sens du vol.
      const long = Math.min(effect.distance * go, r * (2 + pace * 4.5));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (long > 2) {
        for (const [color, wide, strength] of [['#0a0f14', 0.95, 0.22], [colors[0], 0.8, 0.75], [colors[1], 0.34, 0.9]]) {
          const shade = ctx.createLinearGradient(0, 0, -long, 0);
          shade.addColorStop(0, rgba(color, strength)); shade.addColorStop(1, rgba(color, 0));
          ctx.fillStyle = shade;
          ctx.beginPath(); ctx.moveTo(0, -r * wide); ctx.quadraticCurveTo(-long * 0.35, -r * wide * 0.7, -long, 0); ctx.quadraticCurveTo(-long * 0.35, r * wide * 0.7, 0, r * wide); ctx.fill();
        }
      }
      ctx.scale(1 + pace * 0.22, 1 - pace * 0.1);
      image(ctx, glow, 0, 0, r * 2.4, 0.95);
      ctx.restore();
      image(ctx, halo(colors[1]), x, y, r * 1.1, 1);
      if (effect.picture) image(ctx, effect.picture, x, y, r * 1.3, 1);
      else turned(ctx, grain(effect.matter, colors, seed % GLYPHS.length), x, y, r * 1.15, effect.stuff.shape === 'flame' ? angle - Math.PI / 2 : effect.stuff.shape === 'shard' ? angle + Math.PI / 2 : clock * 9, 1);
    } else if (form === 'ray') {
      const start = from || to;
      strand(ctx, effect, start, { x: start.x + (to.x - start.x) * grow, y: start.y + (to.y - start.y) * grow }, (8 + size * 2.6) * (k < 1 ? 0.3 + k * 0.7 : clock < effect.contact ? 1 : 1 + 0.35 * Math.exp((effect.contact - clock) * 9)), clock, alpha);
      image(ctx, glow, start.x + (to.x - start.x) * grow, start.y + (to.y - start.y) * grow, 20 + size * 8, alpha * 0.9);
    } else if (form === 'wall') {
      const half = size * CELL / 2 * grow, dx = -Math.sin(angle) * half, dy = Math.cos(angle) * half;
      strand(ctx, effect, { x: to.x - dx, y: to.y - dy }, { x: to.x + dx, y: to.y + dy }, 24, clock, alpha);
    } else if (form === 'cone') {
      const start = from || to, reach = size * CELL * grow, half = 0.47;
      ctx.save();
      ctx.translate(start.x, start.y);
      ctx.rotate(angle);
      ctx.globalAlpha = clamp(alpha);
      const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, reach));
      shade.addColorStop(0, rgba(colors[1], 0.85)); shade.addColorStop(0.35, rgba(colors[0], 0.6)); shade.addColorStop(1, rgba(colors[0], 0.12));
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, reach, -half, half); ctx.fill();
      ctx.strokeStyle = colors[1];
      for (let i = 0; i < 3; i++) { const at = (clock * 0.9 + i / 3) % 1; ctx.globalAlpha = clamp(alpha * (1 - at) * 0.9); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, reach * at, -half, half); ctx.stroke(); }
      ctx.restore();
      if (['bolt', 'vine', 'rocks', 'shards', 'tentacle', 'prisms', 'blades', 'staff'].includes(effect.stuff.strand)) for (const turn of [-0.3, 0, 0.3]) strand(ctx, { ...effect, seed: seed + Math.round(turn * 10) + 7 }, start, { x: start.x + Math.cos(angle + turn) * reach * 0.95, y: start.y + Math.sin(angle + turn) * reach * 0.95 }, 9, clock, alpha);
    } else if (form === 'teleport') {
      for (const [place, share] of [[from, 1 - k * 0.35], [to, grow]]) if (place) {
        image(ctx, glow, place.x, place.y, radius * 1.4 * share, alpha * 0.8);
        turned(ctx, sigil(seed, colors), place.x, place.y, radius * share, spin * 3, alpha);
        ctx.globalAlpha = clamp(alpha * 0.55);
        const column = ctx.createLinearGradient(0, place.y - radius * 2, 0, place.y);
        column.addColorStop(0, rgba(colors[1], 0)); column.addColorStop(1, rgba(colors[1], 0.9));
        ctx.fillStyle = column;
        const half = radius * 0.45 * share;
        ctx.beginPath(); ctx.ellipse(place.x, place.y, half, half * 0.35, 0, 0, Math.PI); ctx.lineTo(place.x - half, place.y - radius * 2); ctx.lineTo(place.x + half, place.y - radius * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      const r = radius * grow;
      if (r < 1) return;
      const shade = ctx.createRadialGradient(to.x, to.y, 0, to.x, to.y, r);
      const [middle, rim] = form === 'aura' ? [0.04, 0.6] : [0.45, 0.26];
      shade.addColorStop(0, rgba(colors[0], middle)); shade.addColorStop(0.7, rgba(colors[0], (middle + rim) / 2)); shade.addColorStop(1, rgba(colors[0], rim));
      ctx.globalAlpha = clamp(alpha);
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.arc(to.x, to.y, r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      turned(ctx, sigil(seed, colors), to.x, to.y, r, spin, alpha);
      if (effect.stuff.strand === 'web' && form !== 'self') MORE.cobweb(ctx, effect, to.x, to.y, r, alpha);
      if (form !== 'self') LAST.inlay(ctx, effect, to.x, to.y, r, clock, alpha);
      if (form === 'self') { ctx.globalCompositeOperation = 'lighter'; image(ctx, halo(colors[1]), to.x, to.y - radius * 0.3, radius * (0.8 + Math.sin(clock * 6) * 0.06), alpha * 0.55); ctx.globalCompositeOperation = 'source-over'; }
      if (['bolt', 'vine'].includes(effect.stuff.strand) && form !== 'self') for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + seed % 7; strand(ctx, { ...effect, seed: seed + i }, { x: to.x + Math.cos(a) * r, y: to.y + Math.sin(a) * r }, { x: to.x + Math.cos(a + 2.1) * r, y: to.y + Math.sin(a + 2.1) * r }, 10, clock, alpha * 0.9); }
    }
    if (effect.picture && !['projectile', 'volley', 'chain', 'guardians'].includes(form)) { const { x, y } = effect.at; image(ctx, effect.picture, x, y, effect.reach * 0.8, alpha); }
  }

  /** Effet final. `k` va de 0 à 1. */
  function finale(ctx, effect, k, clock) {
    const { ending, at, reach, colors, seed } = effect, [main, core] = colors, fade = 1 - k;
    const ring = (radius, width, color, alpha) => { if (radius <= 0 || alpha <= 0) return; ctx.globalAlpha = clamp(alpha); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(at.x, at.y, radius, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; };
    // Une chaîne finit sur chacune de ses cibles.
    if (effect.form === 'chain' && !effect.single) return MORE.pathOf(effect).forEach((point, i) => { if (point) finale(ctx, { ...effect, single: true, at: point, seed: seed + i }, k, clock); });
    if (MORE.finales[ending]) MORE.finales[ending](ctx, effect, k, clock);
    else if (ending === 'explosion') {
      const grow = ease(k * 1.6);
      image(ctx, halo(main), at.x, at.y, reach * (0.8 + grow * 1.6), fade * 1.1);
      image(ctx, halo(core), at.x, at.y, reach * (0.5 + grow * 0.7), (1 - k * 1.8) * (effect.light === false ? 0.35 : 1));
      ring(reach * (0.3 + grow * 1.2), 12 * fade, core, fade);
    } else if (ending === 'wave') {
      for (let i = 0; i < 3; i++) { const own = clamp(k * 1.5 - i * 0.22); ring(reach * 1.6 * ease(own), 9 * (1 - own), i % 2 ? core : main, (1 - own) * (own > 0 ? 1 : 0)); }
    } else if (ending === 'heal') {
      image(ctx, halo(core), at.x, at.y, reach * 1.3, Math.sin(k * Math.PI) * 0.6);
      ctx.strokeStyle = core;
      ctx.lineCap = 'round';
      const random = sequence(seed + 3);
      for (let i = 0; i < 9; i++) {
        const a = random() * TAU, d = Math.sqrt(random()) * reach * 0.85, own = clamp(k * 1.5 - random() * 0.5), size = 6 + random() * 7, x = at.x + Math.cos(a) * d, y = at.y + Math.sin(a) * d - own * 60;
        ctx.globalAlpha = Math.sin(own * Math.PI);
        for (const [color, width] of [[main, 7], [core, 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x - size, y); ctx.lineTo(x + size, y); ctx.moveTo(x, y - size); ctx.lineTo(x, y + size); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    } else if (ending === 'bind') {
      const tight = ease(k * 2), r = reach * (1.4 - tight * 0.75), alpha = k > 0.75 ? (1 - k) * 4 : 1;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + 0.3; strand(ctx, { ...effect, seed: seed + i }, { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r }, { x: at.x - Math.cos(a) * r, y: at.y - Math.sin(a) * r }, 9, clock, alpha * tight); }
      ring(r, 7, main, alpha); ring(r, 2.5, core, alpha);
    } else if (ending === 'summon') {
      const rise = ease(k * 1.8), alpha = k > 0.6 ? (1 - k) * 2.5 : 1, half = reach * 0.6 * rise;
      turned(ctx, sigil(seed + 9, colors), at.x, at.y, reach * (0.4 + rise * 0.8), -clock * 2.4, alpha);
      const column = ctx.createLinearGradient(at.x - half, 0, at.x + half, 0);
      column.addColorStop(0, rgba(main, 0)); column.addColorStop(0.5, rgba(core, 0.95)); column.addColorStop(1, rgba(main, 0));
      ctx.globalAlpha = clamp(alpha);
      ctx.fillStyle = column;
      if (half > 1) { ctx.beginPath(); ctx.ellipse(at.x, at.y, half, half * 0.35, 0, 0, Math.PI); ctx.lineTo(at.x - half, at.y - reach * 2.4 * rise); ctx.lineTo(at.x + half, at.y - reach * 2.4 * rise); ctx.fill(); }
      ctx.globalAlpha = 1;
    } else if (ending === 'vanish') {
      const shrink = 1 - ease(k * 1.2);
      image(ctx, halo(main), at.x, at.y, reach * 1.6 * shrink, 0.9 * fade);
      turned(ctx, sigil(seed, colors), at.x, at.y, reach * 1.2 * shrink, k * 7, fade);
      ring(reach * 1.5 * shrink, 5, core, fade);
      if (k > 0.65) image(ctx, halo(core), at.x, at.y, reach * 0.5 * Math.sin((k - 0.65) / 0.35 * Math.PI), 1);
    } else if (ending === 'mark') {
      const alpha = Math.min(1, k * 12, (1 - k) * 2.5), dark = SpellParts.mix(main, '#000000', 0.6);
      const blot = kept(`blot${seed}${dark}`, 256, (paint, r) => {
        const random = sequence(seed + 5);
        for (let i = 0; i < 26; i++) { const a = random() * TAU, d = random() * r * 0.62, s = r * (0.14 + random() * 0.22); paint.drawImage(halo(dark), Math.cos(a) * d - s, Math.sin(a) * d - s, 2 * s, 2 * s); }
      });
      image(ctx, blot, at.x, at.y, reach * 1.25, alpha);
      turned(ctx, sigil(seed, [dark, main]), at.x, at.y, reach * 0.8, 0.4, alpha * 0.55);
    }
  }

  const DENSE = 420; // grains au plus, tous sorts confondus
  // Sorts posés pour plusieurs manches : plus transparents, moins de grains, moins d'images par seconde.
  const PALE = 0.62, SPARSE = 120, PACE = 66; // ms entre deux images quand rien d'autre ne bouge
  /**
   * Scène de sorts posée sur un canevas. `view()` rend { x, y, zoom } : où se trouve la carte dans ce canevas.
   * `over(ctx, sort, secondes)` dessine par-dessus, dans le repère de la carte.
   * `follow(sort)` rend la place actuelle du lanceur, ou null s'il n'est plus visible : les Gardiens et les sorts posés sur un pion le suivent.
   */
  function stage(canvas, view, { over, follow, onStrong, alert } = {}) {
    const ctx = canvas.getContext('2d');
    let effects = [], placed = [], blows = [], acts = [], timer = 0, loop = 0, before = 0, density = 1, frames = 0, late = 0;
    let marks = []; // monstres qui chargent une attaque
    const touched = []; // derniers endroits touchés par un sort, pour ne pas y rejouer un coup
    const ended = new Set(); // terminés ici : un état encore en route ne doit pas les ramener
    function paint(now, seconds) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5) * (density < 0.5 ? 0.7 : 1), width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      const { x, y, zoom } = view();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * x, ratio * y);
      const still = !window.motionAllowed();
      placed = placed.filter(item => drawPlaced(item, now, seconds, still));
      canvas.dataset.placed = placed.length;
      effects = effects.filter(effect => {
        // L'image peut être plus ancienne que le départ : jamais de temps négatif.
        const t = Math.max(0, now - effect.start) / 1000, total = still ? (effect.stays && effect.to ? 0 : Math.max(2, effect.duration)) : lasts(effect);
        if (t >= total) return false;
        if (effect.form === 'guardians' && follow) {
          const place = follow(effect);
          if (!place) return false;
          effect.from = effect.to = effect.at = { x: place.x, y: place.y };
        }
        effect.clock = t;
        if (still) freeze(effect); else play(effect, t, seconds);
        ctx.globalAlpha = 1;
        over?.(ctx, effect, t);
        return true;
      });
      canvas.dataset.casts = effects.length;
      for (const id of marks) { const place = follow?.({ tokenId: id }); if (place) alert?.(ctx, { ...place, size: (tacticalMapState.tokens || []).find(token => token.id === id)?.size }, zoom, now / 1000, still); }
      blows = blows.filter(blow => {
        const t = Math.max(0, now - blow.at) / 1000, place = still ? null : t < Feel.LASTS[blow.kind] && (blow.where?.() || blow);
        if (!place) return false;
        blow.motifs = Feel.blow(ctx, { image, halo }, { ...blow, x: place.x, y: place.y }, t);
        return true;
      });
      acts = acts.filter(act => {
        const t = Math.max(0, now - act.start) / 1000;
        if (t >= (still ? 2 : act.length)) return false;
        ctx.save();
        if (still) act.still(ctx, zoom); else act.draw(ctx, t, seconds, Math.max(0, Math.floor(DENSE * density) - load()));
        ctx.restore();
        return true;
      });
    }
    /** Un sort posé. Rend false quand il a fini de s'effacer. */
    function drawPlaced(item, now, seconds, still) {
      const { effect } = item, t = Math.max(0, now - item.born) / 1000, leaving = item.gone ? 1 - (now - item.gone) / 250 : 1;
      if (leaving <= 0 || (still && item.gone)) return false;
      if (now < item.born && !still) return true; // son lancer se joue encore
      if (!SpellParts.needsAim(effect.form)) {
        const place = follow?.(effect);
        if (!place) { effect.grains = []; return true; } // pion hors de vue : il reviendra avec lui
        effect.to = effect.at = { x: place.x, y: place.y };
      }
      const clock = still ? 0 : t, left = still ? 0 : glideLeft(item, now);
      if (still || now - item.was?.at >= GLIDE) delete item.was;
      ctx.save();
      if (item.was) {
        const { x, y } = effect.to;
        ctx.translate(x + item.was.x * left, y + item.was.y * left);
        ctx.rotate(item.was.turn * left);
        ctx.translate(-x, -y);
      }
      effect.calm = true;
      effect.clock = clock;
      // L'arme se tient près de sa cible, entre deux coups : frapper pendant des manches fatiguerait l'œil.
      body(ctx, effect, 1, PALE * leaving * (still ? 1 : clamp(t / 0.4)), effect.form === 'weapon' ? effect.gather + 1.42 : clock);
      if (!still) {
        if (!item.gone && placed.reduce((sum, { effect: { grains, motifs } }) => sum + grains.length + motifs, 0) < SPARSE * density) spawn(effect, 'hold', 1, seconds, density * 0.35);
        drawGrains(ctx, effect, seconds);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      return true;
    }
    const load = () => effects.reduce((sum, item) => sum + item.grains.length + item.motifs, 0) + blows.reduce((sum, item) => sum + item.motifs, 0) + acts.reduce((sum, item) => sum + item.grains.length, 0);
    const busy = () => effects.length || blows.length || acts.length;
    /** Contacts d'un sort : à l'arrivée s'il a fait un trajet, puis à son effet final. */
    function touch(effect, t, feel) {
      const { contact, hold, form, ending } = effect, last = contact + hold, arrives = TRAVELS.includes(form) && !(thrownForm(form) || hold < 0.15);
      const strike = (key, at, own, rings) => {
        const since = t - at;
        if (since < 0 || since >= Feel.HIT) return;
        if (!(key in effect.lit)) {
          effect.lit[key] = key === 'end' && effect.light !== undefined ? effect.light : Feel.flash(performance.now());
          if (key === 'end' && own.shake) onStrong?.(effect);
          for (const place of placesOf(effect)) touched.push({ ...place, reach: effect.reach, at: performance.now() });
          if (touched.length > 24) touched.splice(0, touched.length - 24);
          // Quelques éclats, dans la limite commune.
          const [low, high] = own.bits, places = placesOf(effect), count = Math.min(Math.round((low + (high - low) * effect.random()) * density / places.length), Math.max(0, Math.floor(DENSE * density) - load()));
          if (rings !== null) for (const at of places) burst({ ...effect, at }, count, Math.min(effect.reach, 90) * 1.8, 0.7);
        }
        for (const { x, y } of placesOf(effect)) Feel.impact(ctx, { image, halo }, { x, y, reach: effect.reach, colors: effect.colors, feel: own, t: since, light: effect.lit[key], rings: rings || 0 });
      };
      const quiet = Feel.profile('quiet', Feel.prefs().intensity);
      if (arrives) strike('arrival', contact, quiet, 0);
      if (effect.stays) return;
      if (ending !== 'none') strike('end', last, feel, Feel.RINGED.includes(ending) ? 0 : feel.rings);
      else if (thrownForm(form)) strike('end', last, quiet, 0);
    }
    function play(effect, t, seconds) {
      // Près du plafond, traînes et poussières cessent d'abord : il reste de quoi montrer les contacts.
      const { gather, deploy, hold, end } = effect, room = load() < DENSE * density * 0.86;
      let phase = 'gather', k = gather ? t / gather : 1;
      if (t >= gather) { phase = 'deploy'; k = deploy ? (t - gather) / deploy : 1; }
      if (t >= gather + deploy) { phase = 'hold'; k = hold ? (t - gather - deploy) / hold : 1; }
      if (t >= gather + deploy + hold) { phase = 'end'; k = (t - gather - deploy - hold) / end; }
      if (effect.from && t < gather + 0.35) {
        const own = t / (gather + 0.35), alpha = own < 0.2 ? own * 5 : 1 - (own - 0.2) / 0.8;
        image(ctx, halo(effect.colors[0]), effect.from.x, effect.from.y, 62, alpha * 0.7);
        // La rune se resserre, puis s'ouvre quand le sort part.
        const tight = t < gather ? 1.22 - 0.36 * Feel.ease.in(t / gather) : 0.86 + 0.3 * Feel.ease.out((t - gather) / 0.2);
        turned(ctx, sigil(effect.seed + 2, effect.colors), effect.from.x, effect.from.y, 44 * tight, own * 2.4, alpha);
      }
      const feel = Feel.profile(Feel.nameOf(effect.ending), Feel.prefs().intensity);
      if (effect.from && effect.to && t >= gather && t < gather + 0.13) {
        // Libération : bref éclat à la source, allongé vers la cible.
        const own = (t - gather) / 0.13;
        ctx.save(); ctx.translate(effect.from.x, effect.from.y); ctx.rotate(effect.angle); ctx.scale(SpellParts.needsAim(effect.form) ? 1.5 : 1, 0.85);
        image(ctx, halo(effect.colors[1]), 0, 0, 20 + 22 * Feel.ease.out(own), (1 - own) * 0.75 * feel.share);
        ctx.restore();
      }
      if (phase === 'end' && effect.ending === 'mark') finale(ctx, effect, k, t);
      if (effect.to && phase !== 'gather') {
        if (phase === 'deploy') body(ctx, effect, k, 1, t);
        else if (phase === 'hold') body(ctx, effect, 1, 1, t);
        else if (effect.form !== 'projectile' && effect.form !== 'volley') body(ctx, effect, 1, 1 - k * end / 0.45, t);
      }
      if (phase === 'end') {
        if (!effect.marks) {
          effect.marks = true;
          if (effect.ending !== 'none') effect.light = Feel.flash(performance.now());
          const amount = { explosion: 46, wave: 14, heal: 16, bind: 10, summon: 34, vanish: 8, mark: 10, none: effect.form === 'projectile' || effect.form === 'volley' ? 12 : 0, ...MORE.amounts }[effect.ending];
          const places = placesOf(effect), left = Math.max(0, Math.floor(DENSE * density) - load());
          if (effect.to) for (const at of places) burst({ ...effect, at }, Math.min(Math.round(amount * density / places.length), Math.floor(left / places.length)), effect.reach * (effect.ending === 'explosion' ? 4.5 : 1.6), 1.1);
        }
        if (effect.to && effect.ending !== 'mark') finale(ctx, effect, k, t);
        // Forme tenue, sans effet final : une dernière pulsation, sans sortir de la zone.
        if (effect.to && !effect.stays && effect.ending === 'none' && !TRAVELS.includes(effect.form) && !['wall', 'square', 'teleport', 'weapon', 'crescent'].includes(effect.form)) Feel.ring(ctx, effect.at.x, effect.at.y, effect.radius * (0.45 + 0.5 * Feel.ease.out(k)), 5 * (1 - k), effect.colors[1], (1 - k) * 0.6 * feel.share);
      } else if (room) spawn(effect, phase, k, seconds, density);
      if (effect.to) touch(effect, t, feel);
      drawGrains(ctx, effect, seconds);
    }
    /** Animations coupées : le sort se montre, sans bouger. */
    function freeze(effect) {
      if (!effect.to) return turned(ctx, sigil(effect.seed + 2, effect.colors), effect.from.x, effect.from.y, 44, 0, 1);
      if (effect.form === 'projectile') { if (effect.from) strand(ctx, { ...effect, stuff: { ...effect.stuff, strand: 'beam' } }, effect.from, effect.to, 6, 0, 0.8); image(ctx, halo(effect.colors[0]), effect.to.x, effect.to.y, effect.reach, 0.9); if (effect.picture) image(ctx, effect.picture, effect.to.x, effect.to.y, effect.reach * 0.7, 1); }
      else if (effect.form === 'volley') MORE.still(ctx, effect);
      else body(ctx, effect, 1, 1, effect.form === 'weapon' ? effect.gather + 0.9 : 0); // l'arme se fige au bout de son coup
      if (effect.ending !== 'none') finale(ctx, effect, 0.4, 0);
    }
    function tick(now) {
      loop = 0;
      clearTimeout(timer);
      const calm = !busy();
      const since = before ? now - before : 16;
      before = now;
      if (!calm && since < 1000 && window.motionAllowed()) {
        frames++;
        if (since > 40) late++;
        // Appareil à la peine : moins de grains plutôt qu'une carte saccadée.
        if (frames >= 30) { if (late > 10 && density > 0.3) density *= 0.65; frames = late = 0; }
      }
      paint(now, Math.min(since, calm ? 100 : 60) / 1000);
      const moving = window.motionAllowed();
      if (!busy() && !(moving && placed.some(item => item.was))) {
        // Rien que des sorts posés : cadence réduite. Immobiles, ils attendent que la carte bouge.
        if ((placed.length || marks.length) && moving) timer = setTimeout(() => { if (!loop) loop = requestAnimationFrame(tick); }, canvas.clientWidth ? PACE : 500);
        else before = 0;
        return;
      }
      if (moving) loop = requestAnimationFrame(tick);
      else setTimeout(() => { if (!loop && busy()) loop = requestAnimationFrame(tick); }, 200);
    }
    const wake = () => { if (!loop && (busy() || placed.length || marks.length)) loop = requestAnimationFrame(tick); };
    return {
      cast(spell) {
        const effect = prepare(spell);
        effect.start = performance.now();
        if (spell.imageUrl) { const picture = new Image(); picture.onload = () => { effect.picture = picture; }; picture.src = spell.imageUrl; }
        effects = [...effects.slice(-5), effect]; // six à la fois au plus
        wake();
        return effect;
      },
      /** Sorts posés à montrer, tels que l'état de la carte les donne : { id, x, y, angle… }. */
      keep(spells) {
        const now = performance.now(), known = new Map(placed.map(item => [item.effect.id, item]));
        for (const id of ended) if (!spells.some(spell => spell.id === id)) ended.delete(id);
        for (const spell of spells) {
          if (ended.has(spell.id)) continue;
          const item = known.get(spell.id), look = JSON.stringify([spell.size, spell.imageUrl]), sign = JSON.stringify([look, spell.x, spell.y, spell.angle]);
          known.delete(spell.id);
          if (item && item.sign === sign && !item.gone) continue;
          const effect = prepare({ ...spell, from: null, to: { x: spell.x || 0, y: spell.y || 0 }, duration: 1 }), cast = effects.find(one => one.id === spell.id);
          if (spell.imageUrl) { const picture = new Image(); picture.onload = () => { effect.picture = picture; wake(); }; picture.src = spell.imageUrl; }
          // Encore en train d'être lancé : il prend la suite.
          const next = { effect, look, sign, spell, born: item?.born ?? (cast ? cast.start + (cast.gather + cast.deploy) * 1000 : now) };
          if (item && item.look === look && !item.gone && SpellParts.needsAim(spell.form) && now > item.born && window.motionAllowed()) carry(next, item, now);
          if (item) placed[placed.indexOf(item)] = next; else placed.push(next);
        }
        for (const item of known.values()) item.gone ||= now;
        wake();
      },
      /** Le sort posé `id` se termine : son effet final se joue là où il est. */
      finish(id) {
        const item = placed.find(({ effect }) => effect.id === id);
        if (!item || item.gone) return;
        placed = placed.filter(other => other !== item);
        ended.add(id);
        if (window.motionAllowed()) {
          const effect = prepare({ ...item.spell, from: null, to: item.effect.to, duration: 1 });
          effect.picture = item.effect.picture;
          effect.start = performance.now() - (effect.gather + effect.deploy + effect.hold) * 1000;
          effects = [...effects.slice(-5), effect];
        }
        if (loop || effects.length) wake(); else paint(performance.now(), 0);
      },
      /** Retour d'un événement confirmé : { kind, x, y, radius, angle, heavy, seed, where() }. Il partage le plafond de grains des sorts. */
      strike(blow) {
        const now = performance.now(), feel = Feel.profile(blow.heavy ? 'strong' : 'normal', Feel.prefs().intensity);
        if (!window.motionAllowed() || !(feel.share > 0)) return;
        const wanted = blow.kind === 'pulse' ? 0 : Math.round(feel.bits[0] + (feel.bits[1] - feel.bits[0]) * sequence(blow.seed || 1)()), motifs = Math.max(0, Math.min(wanted, Math.floor(DENSE * density) - load()));
        blows = [...blows.slice(-7), { ...blow, feel, bits: motifs, motifs, at: now, light: blow.kind === 'hit' && Feel.flash(now) }]; // huit à la fois au plus
        wake();
      },
      /** Attaque de boss (boss-fx.js) : { length, grains, draw(ctx, t, secondes, grains permis), still(ctx, zoom) }. Même canevas, même plafond de grains. */
      /** Pions qui portent un « ! » : ils le gardent tant que leur attaque se charge. */
      mark(ids) { if (ids.join() === marks.join()) return; marks = ids; if (marks.length) wake(); else if (!loop) paint(performance.now(), 0); },
      act(act) { acts = [...acts.slice(-1), { ...act, start: performance.now() }]; wake(); },
      /** Un sort vient-il de toucher cet endroit, ou va-t-il le faire ? */
      reached(x, y, now = performance.now()) {
        const near = place => Math.hypot(place.x - x, place.y - y) <= place.reach + 25;
        return touched.some(place => now - place.at < 2500 && near(place)) || effects.some(effect => effect.to && !effect.stays && placesOf(effect).some(place => near({ ...place, reach: effect.reach })));
      },
      clear() { placed = []; effects = []; blows = []; acts = []; touched.length = 0; wake(); paint(performance.now(), 0); },
      /** Immobiles, ils suivent quand même la carte qu'on déplace. */
      redraw() {
        if (!window.motionAllowed()) { if (busy() || placed.length || marks.length) paint(performance.now(), 0); }
        // Entre deux images à cadence réduite, la carte a bougé : les sorts posés la suivent sans retard.
        else if (!busy() && (placed.length || marks.length) && !loop) tick(performance.now());
      },
      status: () => ({ acts: acts.map(({ name, grains }) => ({ name, grains: grains.length })), casts: effects.map(({ id, form, matter, ending, from, to, more, name }) => ({ id, form, matter, ending, from, to, ...(more && { more }), name })), placed: placed.filter(item => !item.gone).map(({ was, effect: { id, form, size, to, angle } }) => ({ id, form, size, to, angle, ...(was && { gliding: true }) })), blows: blows.map(({ kind, heavy = false, angle = null, x, y }) => ({ kind, heavy, angle, x, y })), grains: blows.reduce((sum, item) => sum + item.motifs, 0) + [...effects, ...placed.map(item => item.effect)].reduce((sum, item) => sum + item.grains.length + item.motifs, 0), moving: Boolean(loop) && window.motionAllowed(), density })
    };
  }
  return { stage, tools: { ...TOOLS, STUFF, drawGrains }, lasts: spell => lasts(prepare(spell)), rhythm: spell => { const { gather, contact = gather, hold } = prepare(spell); return { gather, contact, last: contact + hold }; }, beforeEnd: spell => { const { gather, deploy, hold } = prepare(spell); return gather + deploy + hold; } };
})();
