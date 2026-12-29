'use strict';

// Attaques des monstres : vingt-quatre gestes tracés par le code, teintés selon les dégâts, puis le dé de chaque
// héros au-dessus de son pion. Un coup évité tombe à côté.
window.monsterFx = (() => {
  const { TAU, CELL, clamp, ease, sequence, halo, image, strand, sigil, turned, sow, drawGrains, STUFF } = window.SpellFx.tools, Feel = window.GameFeel;
  const { front, crack, slash, seed, somewhere, inCells, outline, spot, span, INK } = window.bossFx.tools;
  const MATTER = { fire: 'fire', cold: 'ice', lightning: 'lightning', acid: 'poison', poison: 'poison', necrotic: 'shadow', radiant: 'light', psychic: 'mind', force: 'force', thunder: 'thunder', bludgeoning: 'stone', piercing: 'blood', slashing: 'blood' };
  const HIT = 0.42; // s : le coup porte
  const DIE = { roll: 0.72, length: 2.5, quick: 0.45 }; // `quick` : dans une suite d'attaques, le dé se pose plus vite et laisse la place au suivant (`target.brief`)
  const NAMES = { dodge: tr('Esquive'), perception: tr('Perception'), strength: tr('Force'), endurance: tr('Résistance'), will: tr('Volonté') };
  const WORDS = { hit: tr('Touché'), half: tr('Moitié'), safe: { dodge: tr('Esquivé'), perception: tr('Déjoué') } };
  const wordOf = ({ out, die }) => (out === 'safe' ? WORDS.safe[die] || tr('Résiste') : WORDS[out]);
  const line = (ctx, points, color, width, alpha = 1) => { ctx.globalAlpha = clamp(alpha); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); for (const { x, y } of points) ctx.lineTo(x, y); ctx.stroke(); ctx.globalAlpha = 1; };
  const between = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  /** Éclat du contact : un anneau et quelques grains, une seule fois. */
  function impact(ctx, act, t, seconds, room, { at = act.aim, from = HIT, size = 46, grains = 160 } = {}) {
    const k = span(t, from, 0.4);
    if (!(k > 0) || k >= 1) return;
    Feel.ring(ctx, at.x, at.y, 12 + size * ease(k), 8 * (1 - k), act.colors[0], 1 - k);
    if (t < from + 0.1) seed(act, grains, seconds, room, random => { const turn = random() * TAU, fast = 90 + random() * 110; sow(act, at.x, at.y, Math.cos(turn) * fast, Math.sin(turn) * fast, 0.7); });
  }
  /** Quelque chose file du monstre à sa cible. */
  function flight(ctx, act, t, paint) {
    const k = Feel.ease.in(span(t, 0.08, HIT - 0.08));
    if (k > 0 && k < 1) { const at = between(act.edge0, act.aim, k); ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(act.angle); paint(k); ctx.restore(); }
  }
  const jaw = (ctx, act, side, open, alpha) => {
    const { aim, angle } = act, size = act.reach;
    ctx.save();
    ctx.translate(aim.x, aim.y);
    ctx.rotate(angle);
    ctx.translate(0, side * open);
    ctx.globalAlpha = clamp(alpha);
    ctx.lineJoin = 'round';
    for (const [color, width] of [[INK, 7], ['#fff6e4', 0]]) {
      ctx.beginPath();
      ctx.moveTo(-size, side * size * 0.55);
      for (let i = 0; i <= 4; i++) { const x = -size + i * size / 2; ctx.lineTo(x, side * (8 + Math.abs(i - 2) * 5)); if (i < 4) ctx.lineTo(x + size / 4, side * -7); }
      ctx.lineTo(size, side * size * 0.55);
      ctx.quadraticCurveTo(0, side * size * 0.95, -size, side * size * 0.55);
      if (width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); } else { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = act.colors[0]; ctx.lineWidth = 2.5; ctx.stroke(); }
    }
    ctx.restore();
  };
  const bite = (ctx, act, t, seconds, room) => { const shut = Feel.ease.in(span(t, 0.12, HIT - 0.12)); for (const side of [-1, 1]) jaw(ctx, act, side, 34 * (1 - shut) + 1, span(t, 0, 0.12) * (1 - span(t, 0.75, 0.3))); impact(ctx, act, t, seconds, room); };
  const blow = (cracks, size) => (ctx, act, t, seconds, room) => {
    const { aim, angle } = act, fade = 1 - span(t, 0.85, 0.4), drop = Feel.ease.in(span(t, 0.05, HIT - 0.05));
    if (t < HIT) image(ctx, halo(INK), aim.x, aim.y, size * 1.5 - size * 0.5 * drop, 0.25 + drop * 0.6);
    for (let i = 0; i < cracks; i++) crack(ctx, act, aim, angle + i * TAU / cracks + 0.3, size * 1.15, span(t, HIT, 0.12), fade, i);
    impact(ctx, act, t, seconds, room, { size });
    impact(ctx, act, t, 0, 0, { size: size * 1.3, from: HIT + 0.09 });
  };
  /** Un arc balayé par une lame ou une queue. */
  const sweep = (wide, blade) => (ctx, act, t, seconds, room) => {
    const { aim, angle, reach } = act, k = Feel.ease.out(span(t, 0.2, 0.26)), fade = 1 - span(t, 0.6, 0.35), r = reach * 1.7, centre = spot(aim.x, aim.y, -r * 0.8, angle), from = angle - wide / 2;
    if (!(k > 0)) return;
    for (const [color, width] of [[INK, blade ? 20 : 26], [act.colors[0], blade ? 13 : 19], [act.colors[1], blade ? 5 : 8]]) { ctx.globalAlpha = clamp(fade); ctx.strokeStyle = color; ctx.lineWidth = width * (1 - k * 0.35); ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(centre.x, centre.y, r, from + wide * Math.max(0, k - 0.8), from + wide * k); ctx.stroke(); }
    ctx.globalAlpha = 1;
    impact(ctx, act, t, seconds, room);
  };
  /** Une pointe qui part du monstre, touche et se retire. */
  const lunge = color => (ctx, act, t, seconds, room) => {
    const k = t < HIT ? Feel.ease.in(span(t, 0.14, HIT - 0.14)) : 1 - Feel.ease.out(span(t, HIT + 0.06, 0.3)), tip = between(act.edge0, act.aim, k), back = between(act.edge0, act.aim, Math.max(0, k - 0.45));
    if (k > 0.02) { line(ctx, [back, tip], INK, 13); line(ctx, [back, tip], color, 7); line(ctx, [between(back, tip, 0.8), tip], '#ffffff', 4); }
    impact(ctx, act, t, seconds, room);
  };
  const rush = (ctx, act, t, seconds, room) => {
    const { edge0, aim, angle } = act, k = Feel.ease.in(span(t, 0.05, HIT - 0.05)), fade = 1 - span(t, HIT, 0.3);
    for (let i = 0; i < 5; i++) { const side = (i - 2) * 13, head = between(edge0, aim, k), tail = between(edge0, aim, Math.max(0, k - 0.5)), off = p => ({ x: p.x - Math.sin(angle) * side, y: p.y + Math.cos(angle) * side }); if (k > 0) line(ctx, [off(tail), off(head)], i % 2 ? act.colors[1] : INK, i % 2 ? 4 : 5, fade * 0.8); }
    impact(ctx, act, t, seconds, room, { size: 64, grains: 220 });
    for (let i = 0; i < 4; i++) crack(ctx, act, aim, angle + (i - 1.5) * 0.7, 58, span(t, HIT, 0.12), 1 - span(t, 0.8, 0.35), i);
  };
  /** Bras souples qui rejoignent la cible et l'enserrent. */
  const wrap = count => (ctx, act, t, seconds, room) => {
    const { edge0, aim, angle, reach } = act, k = ease(span(t, 0.08, HIT - 0.08)), fade = 1 - span(t, 0.95, 0.35), tight = 1 + 0.35 * (1 - span(t, HIT, 0.3));
    for (let n = 0; n < count; n++) {
      const points = [], bend = (n - (count - 1) / 2) * 34;
      for (let i = 0; i <= 14; i++) { const at = between(edge0, aim, i / 14 * k), wave = Math.sin(i / 14 * Math.PI) * bend + Math.sin(i * 0.8 + t * 9 + n) * 5; points.push({ x: at.x - Math.sin(angle) * wave, y: at.y + Math.cos(angle) * wave }); }
      line(ctx, points, INK, 14, fade); line(ctx, points, act.colors[0], 9, fade); line(ctx, points, act.colors[1], 2.5, fade);
    }
    if (t > HIT) for (let i = 0; i < 2; i++) { ctx.globalAlpha = clamp(fade); for (const [color, width] of [[INK, 11], [act.colors[0], 6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.ellipse(aim.x, aim.y, reach * 0.75 * tight, reach * 0.3 * tight, angle + 1.2 + i * 1.1, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1; }
    impact(ctx, act, t, seconds, room);
  };
  const beam = wide => (ctx, act, t, seconds, room) => {
    const k = span(t, 0.18, 0.2), fade = 1 - span(t, 0.65, 0.35);
    image(ctx, halo(act.colors[1]), act.edge0.x, act.edge0.y, 40, span(t, 0, 0.18) * fade * 0.9);
    if (k) strand(ctx, act, act.edge0, between(act.edge0, act.aim, k), wide, t, fade);
    impact(ctx, act, t, seconds, room);
  };
  const waves = (count, from) => (ctx, act, t, seconds, room) => {
    const start = act.shape === 'disc' ? act.aim : act.from, far = act.far;
    act.within(ctx, () => {
      front(ctx, act, start, far * ease(span(t, from, 0.55)), far * 0.6, (1 - span(t, 0.95, 0.45)) * 0.75 * span(t, from, 0.1));
      for (let i = 0; i < count; i++) { const own = span(t, from + i * 0.16, 0.6); if (own > 0) Feel.ring(ctx, start.x, start.y, far * (0.12 + 0.88 * ease(own)), 11 * (1 - own) + 2, i % 2 ? act.colors[1] : INK, 1 - own); }
    });
    if (act.cells.length && t > from && t < 1) seed(act, 110, seconds, room, () => { const at = somewhere(act); sow(act, at.x, at.y, 0, -70, 1); });
  };
  const breath = (ctx, act, t, seconds, room) => {
    const { from, angle, far } = act, reach = far * ease(span(t, 0.12, 0.55)), fade = 1 - span(t, 1.05, 0.45);
    image(ctx, halo(act.colors[1]), from.x, from.y, from.size * 0.9, span(t, 0, 0.12) * fade * 0.8);
    act.within(ctx, () => {
      front(ctx, act, from, reach, reach * 0.8, fade * 0.66);
      for (let i = 0; i < 9; i++) {
        const go = (t * 1.5 + (i * 0.37) % 1) % 1, head = go * reach * 1.05, wide = 9 + head / 10;
        ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(angle + (i / 8 - 0.5) * 0.95); ctx.globalAlpha = clamp(fade * Math.sin(Math.PI * go) * 0.9);
        for (const [color, share] of [[act.colors[0], 1], [act.colors[1], 0.5]]) { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(head * 0.35, 0); ctx.quadraticCurveTo(head * 0.75, -wide * share, head, 0); ctx.quadraticCurveTo(head * 0.75, wide * share, head * 0.35, 0); ctx.fill(); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    });
    if (t > 0.1 && t < 1.05) seed(act, 90, seconds, room, random => { const turn = angle + (random() - 0.5) * 0.9, at = spot(from.x, from.y, from.size / 2 + random() * reach * 0.5, turn); sow(act, at.x, at.y, Math.cos(turn) * 300, Math.sin(turn) * 300, 0.9); });
  };
  const gaze = (ctx, act, t, seconds, room) => {
    const { edge0, aim } = act, fade = 1 - span(t, 0.85, 0.4), k = span(t, 0.12, 0.25);
    for (let i = 0; i < 5; i++) { const own = clamp(k * 1.5 - i * 0.12), at = between(edge0, aim, own * (0.2 + i * 0.2)); if (own > 0) Feel.ring(ctx, at.x, at.y, 7 + i * 3.5, 4, i % 2 ? act.colors[1] : act.colors[0], fade * own); }
    if (t < HIT - 0.05) return;
    const open = ease(span(t, HIT - 0.05, 0.18)), w = 40, h = 24 * open;
    ctx.globalAlpha = clamp(fade); ctx.lineJoin = 'round';
    for (const [color, width] of [[INK, 9], [act.colors[1], 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(aim.x - w, aim.y); ctx.quadraticCurveTo(aim.x, aim.y - h * 2, aim.x + w, aim.y); ctx.quadraticCurveTo(aim.x, aim.y + h * 2, aim.x - w, aim.y); ctx.stroke(); }
    ctx.fillStyle = act.colors[0]; ctx.beginPath(); ctx.ellipse(aim.x, aim.y, 6, Math.max(0.1, h * 0.85), 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    if (t < HIT + 0.1) seed(act, 60, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 60, Math.sin(turn) * 60, 0.8); });
  };
  const touch = (ctx, act, t, seconds, room) => {
    const { edge0, aim } = act, k = span(t, HIT, 0.6), fade = 1 - span(t, 0.95, 0.35);
    image(ctx, halo(act.colors[0]), aim.x, aim.y, 60 * ease(span(t, 0.2, 0.25)), fade * 0.9);
    turned(ctx, sigil(act.seed, act.colors), aim.x, aim.y, 34, t * 2, span(t, 0.2, 0.2) * fade);
    // Ce qu'il prend revient vers lui.
    for (let i = 0; i < 6; i++) { const own = clamp(k * 1.4 - i * 0.07); if (own > 0 && own < 1) { const at = between(aim, edge0, own); image(ctx, halo(act.colors[1]), at.x + Math.sin(i * 2 + t * 8) * 10, at.y + Math.cos(i * 3 + t * 7) * 10, 13, 0.9); } }
    impact(ctx, act, t, seconds, room, { grains: 60 });
  };
  const swarm = (ctx, act, t, seconds, room) => {
    const { edge0, aim, reach } = act, k = ease(span(t, 0.05, HIT)), fade = 1 - span(t, 1, 0.35), centre = between(edge0, aim, k);
    ctx.globalAlpha = clamp(fade * span(t, 0, 0.15));
    for (let i = 0; i < 34; i++) {
      const own = i * 2.399 + t * (4 + i % 3), r = reach * (0.25 + (i * 0.37 % 1) * 0.95), x = centre.x + Math.cos(own) * r, y = centre.y + Math.sin(own * 1.15) * r * 0.9;
      ctx.save(); ctx.translate(x, y); ctx.rotate(own); ctx.fillStyle = i % 3 ? INK : act.colors[0]; ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(0, 0); ctx.lineTo(7, -4); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
    impact(ctx, act, t, seconds, room, { grains: 70 });
  };
  const swallow = (ctx, act, t, seconds, room) => {
    const { aim, reach } = act, k = Feel.ease.in(span(t, 0.08, HIT - 0.08)), fade = 1 - span(t, 0.95, 0.35), r = reach * (2 - 0.9 * k);
    ctx.globalAlpha = clamp(fade * (0.3 + 0.5 * k));
    ctx.fillStyle = act.colors[0];
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, own = r * (1 + 0.07 * Math.sin(a * 5 + t * 9)); ctx.lineTo(aim.x + Math.cos(a) * own, aim.y + Math.sin(a) * own); }
    ctx.arc(aim.x, aim.y, Math.max(0.1, r * (1 - k)), 0, TAU, true);
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
    Feel.ring(ctx, aim.x, aim.y, r, 7, INK, fade);
    impact(ctx, act, t, seconds, room);
  };
  const shaft = (ctx, act) => { for (const [color, width] of [[INK, 7], [act.colors[1], 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(16, 0); ctx.stroke(); } ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(8, -8); ctx.lineTo(8, 8); ctx.closePath(); ctx.fill(); };

  // Geste → { length, draw }, et `melee` si le monstre s'élance.
  const ACTS = {
    bite: { melee: true, draw: bite }, swallow: { melee: true, draw: swallow },
    claw: { melee: true, draw(ctx, act, t, seconds, room) { for (let i = 0; i < 3; i++) slash(ctx, act, act.aim, act.angle + 0.9, act.reach * 1.25, (i - 1) * 17, span(t, 0.26 + i * 0.06, 0.16), 1 - span(t, 0.7, 0.4)); impact(ctx, act, t, seconds, room); } },
    slam: { melee: true, draw: blow(6, 48) }, stomp: { melee: true, draw: blow(9, 72) },
    tail: { melee: true, draw: sweep(2.4, false) }, blade: { melee: true, draw: sweep(1.9, true) },
    charge: { melee: true, draw: rush }, gore: { melee: true, draw: rush },
    sting: { melee: true, draw: lunge('#3b2f1c') }, thrust: { melee: true, draw: lunge('#cfd8dd') },
    tentacle: { draw: wrap(2) }, grip: { melee: true, draw: wrap(3) },
    web: { draw(ctx, act, t, seconds, room) { const own = { ...act, stuff: STUFF.web }, k = span(t, 0.1, HIT - 0.1); strand(ctx, own, act.edge0, between(act.edge0, act.aim, k), 8, t, 1 - span(t, 0.7, 0.4)); if (t > HIT) turned(ctx, sigil(act.seed, ['#c3c9cd', '#ffffff']), act.aim.x, act.aim.y, act.reach * 1.3 * ease(span(t, HIT, 0.2)), 0.4, 1 - span(t, 1, 0.35)); impact(ctx, act, t, seconds, room, { grains: 40 }); } },
    shoot: { draw(ctx, act, t, seconds, room) { flight(ctx, act, t, () => shaft(ctx, act)); impact(ctx, act, t, seconds, room); } },
    throw: { draw(ctx, act, t, seconds, room) { flight(ctx, act, t, k => { ctx.translate(0, -Math.sin(k * Math.PI) * 26); ctx.rotate(k * 7); ctx.fillStyle = act.colors[0]; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, r = 15 + (i % 2) * 4; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.stroke(); ctx.fill(); }); impact(ctx, act, t, seconds, room, { size: 54 }); } },
    bolt: { draw(ctx, act, t, seconds, room) { flight(ctx, act, t, () => { image(ctx, halo(act.colors[0]), 0, 0, 34, 1); image(ctx, halo(act.colors[1]), 0, 0, 18, 1); }); if (t > 0.08 && t < HIT) seed(act, 90, seconds, room, () => { const at = between(act.edge0, act.aim, Feel.ease.in(span(t, 0.08, HIT - 0.08))); sow(act, at.x, at.y, 0, 0, 0.5); }); impact(ctx, act, t, seconds, room, { size: 56 }); } },
    ray: { draw: beam(12) }, gaze: { draw: gaze }, touch: { melee: true, draw: touch }, swarm: { draw: swarm },
    breath: { draw: breath }, roar: { draw: waves(4, 0.1) }, burst: { draw: waves(2, 0.12) }
  };
  /** Une zone garde ses cases ; un geste fait pour une seule cible y devient une onde ou un souffle. */
  const lookOf = ({ act, shape }) => (shape === 'single' ? ACTS[act] || ACTS.slam : ACTS[shape === 'cone' || shape === 'line' ? 'breath' : act === 'roar' ? 'roar' : 'burst']);

  const face = new Path2D();
  for (let i = 0; i < 6; i++) face.lineTo(Math.cos(i * TAU / 6 - TAU / 4) * 21, Math.sin(i * TAU / 6 - TAU / 4) * 21);
  face.closePath();
  /** Le dé d'un héros, puis son résultat en toutes lettres. Jamais ce qu'il fallait atteindre. */
  function verdict(ctx, zoom, target, t, random) {
    const { size, natural, total, out, die } = target, place = window.tokenPlace?.(target.tokenId) || target, scale = clamp(1 / zoom, 0.8, 2.2), { length, roll } = target.brief ? { length: target.brief, roll: DIE.quick } : DIE, rolling = t < roll, alpha = clamp(t / 0.12) * (1 - span(t, length - 0.35, 0.35));
    ctx.save();
    ctx.translate(place.x, place.y - (Number(size) || 40) / 2 - 16 * scale);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const said = rolling && die ? NAMES[die] : wordOf(target), tone = out === 'safe' ? '#b8f0b4' : out === 'half' ? '#ffe08a' : '#ff9a92';
    // Sans jet, ou quand le jet d'une créature n'est pas dit : le résultat seul.
    const face20 = die && (rolling || total !== null);
    if (face20) {
      ctx.save();
      ctx.translate(0, -30);
      if (rolling) ctx.rotate(t * 9); else { const pop = 1 + 0.3 * Math.max(0, 1 - (t - roll) / 0.16); ctx.scale(pop, pop); }
      ctx.fillStyle = INK; ctx.strokeStyle = rolling ? '#ffffff' : tone; ctx.lineWidth = 3;
      ctx.fill(face); ctx.stroke(face);
      ctx.restore();
      ctx.font = '700 19px "Hanken Grotesk", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(rolling ? 1 + Math.floor(random(Math.floor(t * 18)) * 20) : natural === 20 || natural === 1 ? natural : total), 0, -29);
    }
    ctx.font = '700 17px "Hanken Grotesk", sans-serif';
    ctx.lineWidth = 6; ctx.strokeStyle = INK;
    ctx.strokeText(said, 0, 0);
    ctx.fillStyle = rolling ? '#ffffff' : tone;
    ctx.fillText(said, 0, 0);
    ctx.restore();
  }
  /** Annonce du serveur, déjà réduite à ce que cet appareil a le droit de voir. */
  /** `show` et `zoom` : pour l'aperçu d'une attaque, qui ne se joue que dans sa fenêtre, sans bruit. */
  function play(note, { show = null, zoom = null } = {}) {
    if (note.type !== 'strike') return;
    const { act: name, matter, shape, cells = [], targets = [], from, aim, angle = 0, wide, radius, range } = note, key = MATTER[matter] || (name === 'web' ? 'web' : 'stone');
    if (!cells.length && !targets.length && !from) return;
    const number = [...`${note.tokenId}${name}${targets.map(({ natural }) => natural)}`].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7), { fill, edge } = outline(cells), look = lookOf(note), single = shape === 'single';
    const at = aim || (targets[0] && { x: targets[0].x, y: targets[0].y }) || (cells.length ? Bosses.centerOf(cells[Math.floor(cells.length / 2)]) : from), source = from || { ...at, size: 40 };
    const missed = single && (note.missed || targets.every(({ out }) => out === 'safe')), beside = missed ? { x: at.x - Math.sin(angle) * 40 + Math.cos(angle) * 10, y: at.y + Math.cos(angle) * 40 + Math.sin(angle) * 10 } : at;
    const heading = from ? Math.atan2(beside.y - source.y, beside.x - source.x) : angle, start = shape === 'disc' ? at : source, share = Feel.prefs().intensity;
    const act = {
      name, shape, cells, from: source, aim: single ? beside : at, angle: single ? heading : angle, edge0: spot(source.x, source.y, Math.min(source.size / 2, Math.hypot(at.x - source.x, at.y - source.y)), heading), reach: Math.max(28, (Number(targets[0]?.size) || 40) / 2 + 8),
      colors: SpellParts.colorsOf({ matter: key }), matter: key, stuff: STUFF[key], seed: number % 9973, random: sequence(number), grains: [], owed: 0, share, fill, edge,
      far: wide ? 700 : Math.max(CELL, (radius || range || 1) * CELL + (shape === 'disc' ? 0 : source.size / 2), ...cells.flatMap(([x, y]) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([cx, cy]) => Math.hypot(cx * CELL - start.x, cy * CELL - start.y)))),
      within(ctx, paint) { if (cells.length) inCells(ctx, this, paint); else paint(); }
    };
    const rolls = step => sequence(number + step)();
    const own = look.length || 1.5;
    if (!show && from && look.melee && single) window.lungeToken?.(note.tokenId, heading);
    (show || window.showAct)({ ...act, length: Math.max(targets[0]?.brief && !window.motionAllowed() ? 0 : own, targets.length ? targets[0].brief || DIE.length : 0),
      draw(ctx, t, seconds, room) {
        if (t < own && (from || !single)) {
          ctx.save();
          look.draw(ctx, this, t, seconds, room);
          if (!single && cells.length) ctx.clip(this.fill);
          ctx.globalAlpha = 1;
          drawGrains(ctx, this, seconds);
          ctx.restore();
          ctx.globalAlpha = 1;
        } else this.grains = [];
        for (const target of targets) verdict(ctx, zoom || mapCamera.zoom, target, t, rolls);
      },
      still(ctx, seen) {
        for (const [color, width] of [[INK, 9], [act.colors[1], 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(act.edge); }
        for (const target of targets) verdict(ctx, seen, target, Math.min(1.2, (target.brief || 9) / 2), rolls);
      }
    });
    if (!show) window.soundBoss?.(ROAR[name] || (single ? 'hit_blunt' : 'hit_wave'));
  }
  // Une dizaine de bruits suffisent aux vingt-quatre gestes.
  const ROAR = { bite: 'hit_bite', swallow: 'hit_soft', claw: 'hit_blade', blade: 'hit_blade', slam: 'hit_blunt', stomp: 'hit_blunt', tail: 'hit_blunt', charge: 'hit_blunt', gore: 'hit_blunt', sting: 'hit_point', thrust: 'hit_point', shoot: 'hit_point', throw: 'hit_blunt',
    tentacle: 'hit_soft', grip: 'hit_soft', web: 'hit_soft', bolt: 'hit_magic', ray: 'hit_magic', gaze: 'hit_magic', touch: 'hit_magic', swarm: 'hit_swarm', breath: 'hit_breath', roar: 'hit_roar', burst: 'hit_wave' };

  /** « ! » au-dessus d'un monstre qui charge, dans le repère de la carte. Immobile si les animations sont coupées. */
  function alert(ctx, token, zoom, seconds, still) {
    const scale = clamp(1 / zoom, 0.9, 2.2), beat = still ? 0 : Math.abs(Math.sin(seconds * 3.2)), y = token.y - (Number(token.size) || 40) / 2 - (18 + 7 * beat) * scale;
    ctx.save();
    ctx.translate(token.x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';
    for (const [color, grow] of [[INK, 9], ['#ffffff', 4], ['#d3222a', 0]]) {
      ctx.fillStyle = ctx.strokeStyle = color; ctx.lineWidth = grow;
      for (const paint of [() => { ctx.moveTo(-6, -38); ctx.lineTo(6, -38); ctx.lineTo(3.4, -13); ctx.lineTo(-3.4, -13); ctx.closePath(); }, () => ctx.arc(0, -4, 4.6, 0, TAU)]) { ctx.beginPath(); paint(); if (grow) ctx.stroke(); ctx.fill(); }
    }
    ctx.restore();
  }
  /** Les dés des héros au-dessus d'une attaque de boss : { length, draw, still }. */
  function verdicts(targets, seed, zoom) {
    const rolls = step => sequence(seed + step)();
    return { length: targets.length ? DIE.length : 0, draw(ctx, t) { for (const target of targets) verdict(ctx, zoom || mapCamera.zoom, target, t, rolls); }, still(ctx, seen) { for (const target of targets) verdict(ctx, seen, target, 1.2, rolls); } };
  }
  /** Un sort posé réagit : un anneau de sa matière se referme sur chaque pion touché, puis le dé tombe. */
  function scorch({ spellId, matter, color, targets }) {
    const [main, core] = SpellParts.colorsOf({ matter, color }), dice = verdicts(targets, [...spellId].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)), stuff = STUFF[matter], share = Feel.prefs().intensity;
    const ring = (ctx, target, k, alpha) => {
      const { x, y } = window.tokenPlace?.(target.tokenId) || target, r = (Number(target.size) || 40) / 2;
      ctx.globalAlpha = alpha;
      for (const [tone, width] of [[main, 7], [core, 2.5]]) { ctx.strokeStyle = tone; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(x, y, r + 4 + 26 * (1 - k), 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
    };
    window.showAct({
      name: 'scorch', matter, stuff, grains: [], owed: 0, share, colors: [main, core], length: dice.length,
      draw(ctx, t, ...rest) { for (const target of targets) if (target.out !== 'safe' && t < 0.7) ring(ctx, target, Math.min(1, t / 0.32) ** 2, t < 0.32 ? 0.4 + t : clamp((0.7 - t) / 0.38)); dice.draw(ctx, t, ...rest); },
      still(ctx, seen) { for (const target of targets) if (target.out !== 'safe') ring(ctx, target, 1, 0.9); dice.still(ctx, seen); }
    });
    window.soundSpellEnd?.({ ending: matter === 'fire' ? 'ash' : 'bind' });
  }
  return { play, alert, verdicts, scorch, matterOf: type => MATTER[type] || 'stone', ACTS: Object.keys(ACTS) };
})();
