'use strict';

// Attaques de boss : trente-trois animations et six changements de phase, tracés par le code sur le canevas des sorts.
// L'image remplit exactement les cases touchées : ce que l'on voit est ce que le serveur a compté.
window.bossFx = (() => {
  const { TAU, CELL, clamp, ease, rgba, sequence, halo, image, strand, sigil, turned, glyph, sow, drawGrains, STUFF } = window.SpellFx.tools, Feel = window.GameFeel;
  const FIRE = ['#d9480f', '#ffd166'], CLAW = ['#b4532a', '#fff1c9'], DUST = ['#8a6f55', '#e8d9c0'], WIND = ['#5b7f95', '#ffffff'], STONE = ['#66737d', '#9ff0e2'], RUNE = ['#0f8f83', '#b8fff2'];
  const VINE = ['#4c6b2f', '#d3e89a'], BLOOM = ['#93479b', '#f7c1ea'], NIGHT = ['#5b4a86', '#dccfff'], PALE = ['#7f8fc4', '#eef2ff'];
  const STEEL = ['#7f8d99', '#ffffff'], HIDE = ['#7a4a2b', '#f0d5ad'], WATER = ['#2a7d94', '#d9f5fb'], VENOM = ['#5a962a', '#e2f7a3'], BONE = ['#9a8a6c', '#f6eeda'];
  const INK = '#14242e', SAFE = '#1f7a4d';
  const spot = (x, y, distance, angle) => ({ x: x + Math.cos(angle) * distance, y: y + Math.sin(angle) * distance });
  const span = (t, from, length) => clamp((t - from) / length);

  /** Nappe qui avance depuis `at` jusqu'à `radius`, puis s'éteint. Un seul dégradé, quelle que soit la surface. */
  function front(ctx, act, at, radius, thick, alpha, colors = act.colors) {
    if (radius < 2 || !(alpha > 0)) return;
    const shade = ctx.createRadialGradient(at.x, at.y, Math.max(0, radius - thick), at.x, at.y, radius);
    shade.addColorStop(0, rgba(colors[0], 0.16)); shade.addColorStop(0.55, rgba(colors[0], 0.7)); shade.addColorStop(0.88, rgba(colors[1], 0.95)); shade.addColorStop(1, rgba(colors[1], 0));
    ctx.globalAlpha = clamp(alpha);
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.arc(at.x, at.y, radius, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  /** Fissure brisée, toujours la même pour une même graine. */
  function crack(ctx, act, at, angle, length, k, alpha, seed) {
    if (!(k > 0) || !(alpha > 0)) return;
    const random = sequence(act.seed + seed), steps = Math.max(3, Math.round(length / 26)), points = [at];
    for (let i = 1; i <= steps; i++) { const own = spot(at.x, at.y, length * i / steps, angle), off = (random() - 0.5) * 20; points.push({ x: own.x - Math.sin(angle) * off, y: own.y + Math.cos(angle) * off }); }
    const shown = points.slice(0, Math.max(2, Math.ceil(points.length * k)));
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.globalAlpha = clamp(alpha);
    for (const [color, width] of [[INK, 8], [act.colors[1], 2.6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); for (const { x, y } of shown) ctx.lineTo(x, y); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  /** Coup de griffe : un trait qui s'ouvre en son milieu et finit en pointe. */
  function slash(ctx, act, at, angle, reach, offset, k, alpha) {
    if (!(k > 0) || !(alpha > 0)) return;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(angle);
    ctx.translate(0, offset);
    ctx.globalAlpha = clamp(alpha);
    const from = -reach, to = -reach + 2 * reach * ease(k);
    for (const [color, wide] of [[INK, 9], [act.colors[0], 6.5], [act.colors[1], 2.5]]) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(from, -6); ctx.quadraticCurveTo((from + to) / 2, 10 - wide * 1.6, to, 0); ctx.quadraticCurveTo((from + to) / 2, 10 + wide * 1.6, from, -6); ctx.fill();
    }
    ctx.restore();
  }
  /** Grains semés à ce rythme, dans la limite commune. */
  function seed(act, rate, seconds, room, make) {
    act.owed += rate * act.share * seconds;
    for (let n = Math.min(14, Math.floor(act.owed)); n--;) { act.owed--; if (room-- > 0) make(act.random); }
    act.owed = Math.min(act.owed, 3);
  }
  const somewhere = act => { const [x, y] = act.cells[Math.floor(act.random() * act.cells.length)]; return { x: (x + act.random()) * CELL, y: (y + act.random()) * CELL }; };
  const inCells = (ctx, act, paint) => { ctx.save(); ctx.clip(act.fill); paint(); ctx.restore(); };

  /** Liane épineuse, le long d'une courbe, dessinée jusqu'à `k`. */
  function vine(ctx, act, from, bend, to, width, k, alpha) {
    if (!(k > 0) || !(alpha > 0)) return;
    const at = u => ({ x: (1 - u) ** 2 * from.x + 2 * u * (1 - u) * bend.x + u * u * to.x, y: (1 - u) ** 2 * from.y + 2 * u * (1 - u) * bend.y + u * u * to.y });
    const steps = 18, points = Array.from({ length: steps + 1 }, (_, i) => at(k * i / steps));
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalAlpha = clamp(alpha);
    const spikes = new Path2D();
    for (let i = 2; i < steps; i += 2) {
      const a = points[i], b = points[i + 1], turn = Math.atan2(b.y - a.y, b.x - a.x) + (i % 4 ? 1 : -1) * 1.1, tip = spot(a.x, a.y, (width * 1.3 + 5) * Math.min(1, k * 1.5), turn);
      spikes.moveTo(a.x, a.y); spikes.lineTo(tip.x, tip.y);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(3, width * 0.45); ctx.stroke(spikes);
    // La liane s'affine vers sa pointe.
    for (const [color, more] of [[INK, 5], [act.colors[0], 0], [act.colors[1], -width * 0.7]]) {
      ctx.strokeStyle = color;
      for (let i = 0; i < steps; i += 3) { ctx.lineWidth = Math.max(1.4, width * (1 - 0.6 * i / steps) + more); ctx.beginPath(); for (let j = i; j <= Math.min(steps, i + 3); j++) ctx.lineTo(points[j].x, points[j].y); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
  /** Une épine par case, qui surgit quand le front l'atteint puis rentre sous terre. `when(x, y)` : son instant. Une rangée se trace d'un coup. */
  function thicket(ctx, act, t, when, hold, height) {
    const rows = new Map();
    for (const [x, y] of act.cells) for (let i = 0; i < 2; i++) {
      const own = Math.abs(Math.sin(x * 12.99 + y * 78.23 + i * 37.7 + act.seed)) * 1000 % 1, start = when(x, y) + own * 0.09, up = ease(span(t, start, 0.13)) * (1 - ease(span(t, start + hold, 0.26))), high = height * (i ? 0.62 : 1) * (0.8 + own * 0.4) * up;
      if (high < 3) continue;
      if (!rows.has(y)) rows.set(y, { body: new Path2D(), light: new Path2D() });
      const { body, light } = rows.get(y), px = (x + 0.27 + i * 0.44) * CELL, py = (y + 0.72 + own * 0.22) * CELL, wide = 3.5 + high * 0.09, lean = (own < 0.5 ? -1 : 1) * (12 + own * 16) * up;
      body.moveTo(px - wide, py); body.quadraticCurveTo(px - wide * 0.4 + lean * 0.2, py - high * 0.6, px + lean, py - high); body.quadraticCurveTo(px + wide * 0.9 + lean * 0.2, py - high * 0.45, px + wide, py); body.closePath();
      light.moveTo(px - wide * 0.3, py - 3); light.quadraticCurveTo(px + lean * 0.2, py - high * 0.5, px + lean * 0.8, py - high * 0.84);
    }
    ctx.lineJoin = 'round';
    for (const [, { body, light }] of [...rows].sort((a, b) => a[0] - b[0])) {
      ctx.fillStyle = act.colors[0]; ctx.fill(body);
      ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(body);
      ctx.lineWidth = 2; ctx.strokeStyle = act.colors[1]; ctx.stroke(light);
    }
  }
  /** Corolle : cinq pétales autour d'un cœur. `open` : de fermée à grande ouverte. */
  function corolla(ctx, act, { x, y }, size, open, alpha, turn = 0) {
    if (size < 2 || !(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(turn); ctx.globalAlpha = clamp(alpha); ctx.lineJoin = 'round';
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate(i * TAU / 5);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-size * 0.5 * open, -size * 0.55, 0, -size); ctx.quadraticCurveTo(size * 0.5 * open, -size * 0.55, 0, 0);
      ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -size * 0.25); ctx.lineTo(0, -size * 0.72); ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, size * 0.2, 0, TAU); ctx.fillStyle = act.colors[1]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
  }
  /** Aiguille d'horloge, de son pied à sa pointe. */
  function needle(ctx, act, { x, y }, angle, length, width, alpha) {
    if (length < 4 || !(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle); ctx.globalAlpha = clamp(alpha);
    ctx.beginPath(); ctx.moveTo(-width, 0); ctx.lineTo(length * 0.16, -width); ctx.lineTo(length, 0); ctx.lineTo(length * 0.16, width); ctx.closePath();
    ctx.fillStyle = act.colors[1]; ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.restore();
  }
  /** Cadran : deux cercles et douze graduations, dont `ticks` allumées. */
  function dial(ctx, act, { x, y }, radius, ticks, alpha, turn = 0) {
    if (radius < 6 || !(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(turn - Math.PI / 2); ctx.globalAlpha = clamp(alpha); ctx.lineCap = 'round';
    for (const [color, more] of [[INK, 4], [act.colors[1], 0]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 + more; ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.stroke();
      ctx.lineWidth = 1.5 + more * 0.7; ctx.beginPath(); ctx.arc(0, 0, radius * 0.72, 0, TAU); ctx.stroke();
      ctx.lineWidth = 4 + more; ctx.beginPath();
      for (let i = 0; i < Math.min(12, ticks); i++) { const a = i * TAU / 12, inner = radius * (i % 3 ? 0.84 : 0.76); ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner); ctx.lineTo(Math.cos(a) * radius * 0.95, Math.sin(a) * radius * 0.95); }
      ctx.stroke();
    }
    ctx.restore();
  }
  /** Lame courbe : un croissant de `from` à `to`, effilé aux deux bouts. */
  function crescent(ctx, act, { x, y }, radius, from, to, thick, alpha) {
    if (!(alpha > 0) || Math.abs(to - from) < 0.06) return;
    const steps = 16, outer = [], inner = [];
    for (let i = 0; i <= steps; i++) { const u = i / steps, a = from + (to - from) * u, wide = thick * Math.sin(Math.PI * Math.min(1, u * 0.82 + 0.02)); outer.push(spot(x, y, radius, a)); inner.unshift(spot(x, y, radius - wide, a)); }
    ctx.globalAlpha = clamp(alpha);
    ctx.beginPath(); for (const at of [...outer, ...inner]) ctx.lineTo(at.x, at.y); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); for (const at of outer) ctx.lineTo(at.x, at.y); ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  /** Deux mâchoires dentelées autour d'un point. `open` : de 1, grande ouverte, à 0, refermée. */
  function jaws(ctx, act, { x, y }, size, open, turn, alpha) {
    if (!(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(turn); ctx.globalAlpha = clamp(alpha); ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.scale(1, side); ctx.translate(0, -size * (0.06 + 0.75 * open)); ctx.rotate(-0.12 * open);
      ctx.beginPath(); ctx.moveTo(-size, 0); ctx.quadraticCurveTo(-size * 0.75, -size * 0.85, 0, -size * 0.8); ctx.quadraticCurveTo(size * 0.8, -size * 0.72, size, 0); ctx.closePath();
      ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.lineWidth = 4; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-size * 0.92, -size * 0.06);
      for (let i = 0; i < 6; i++) { ctx.lineTo(size * (-0.77 + i * 0.307), size * (i % 2 ? 0.24 : 0.34)); ctx.lineTo(size * (-0.614 + i * 0.307), -size * 0.06); }
      ctx.closePath(); ctx.fillStyle = act.colors[1]; ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  /** Corne recourbée, de son pied vers sa pointe. */
  function horn(ctx, act, { x, y }, angle, length, bend, alpha) {
    if (length < 6 || !(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle); ctx.globalAlpha = clamp(alpha);
    ctx.beginPath(); ctx.moveTo(0, -length * 0.15); ctx.quadraticCurveTo(length * 0.55, bend * length - length * 0.12, length, 0); ctx.quadraticCurveTo(length * 0.5, bend * length + length * 0.16, 0, length * 0.15); ctx.closePath();
    ctx.fillStyle = act.colors[1]; ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
  }
  /** Crête d'eau : un cercle ondulé, son écume du côté où il avance. */
  function crest(ctx, act, { x, y }, radius, high, alpha, turn = 0) {
    if (radius < 6 || !(alpha > 0)) return;
    const waves = Math.max(8, Math.round(radius / 15)), path = new Path2D();
    for (let i = 0; i <= waves * 6; i++) { const a = i * TAU / (waves * 6), r = radius + Math.abs(Math.sin(a * waves / 2 + turn)) * high, at = spot(x, y, r, a); path.lineTo(at.x, at.y); }
    path.closePath();
    ctx.lineJoin = 'round'; ctx.globalAlpha = clamp(alpha);
    for (const [color, width] of [[INK, 10], [act.colors[0], 7], [act.colors[1], 2.8]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(path); }
    ctx.globalAlpha = 1;
  }
  /** Tête et épaules du taureau vues de haut, cornes en avant. */
  function bull(ctx, act, { x, y }, angle, size, alpha) {
    if (!(alpha > 0)) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size / 60, size / 60); ctx.globalAlpha = clamp(alpha);
    ctx.lineJoin = 'round'; ctx.fillStyle = INK; ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(-26, 0, 30, 46, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, -18); ctx.lineTo(26, -12); ctx.quadraticCurveTo(38, 0, 26, 12); ctx.lineTo(-10, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = act.colors[1]; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(4, 13 * side); ctx.quadraticCurveTo(6, 50 * side, 54, 34 * side); ctx.quadraticCurveTo(22, 34 * side, 17, 12 * side); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  /** Nappe unie dans les cases touchées. */
  const wash = (ctx, act, color, alpha) => { if (alpha > 0) { ctx.globalAlpha = clamp(alpha); ctx.fillStyle = color; ctx.fill(act.fill); ctx.globalAlpha = 1; } };
  const rim = (ctx, act, alpha, dash = []) => { if (alpha > 0) { ctx.save(); ctx.globalAlpha = clamp(alpha); for (const [color, width] of [[INK, 7], [act.colors[1], 3]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(act.edge); } ctx.restore(); } };

  // colors, matter, length ; draw(ctx, act, t, secondes, grains permis)
  const ACTS = {
    dragon_claw: { colors: CLAW, matter: 'blood', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { aim, angle } = act, fade = 1 - span(t, 0.5, 0.45);
      for (let i = 0; i < 3; i++) slash(ctx, act, aim, angle + 0.9, 58, (i - 1) * 24, span(t, 0.12 + i * 0.06, 0.16), fade);
      if (t > 0.18 && t < 0.4) seed(act, 60, seconds, room, random => sow(act, aim.x, aim.y, Math.cos(angle) * 90 * random(), Math.sin(angle) * 90 * random(), 0.7));
    } },
    dragon_breath: { colors: FIRE, matter: 'fire', length: 1.7, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, reach = far * ease(span(t, 0.12, 0.6)), fade = 1 - span(t, 1.15, 0.5);
      image(ctx, halo(act.colors[1]), from.x, from.y, from.size * 0.9, span(t, 0, 0.12) * fade * 0.8);
      inCells(ctx, act, () => {
        front(ctx, act, from, reach, reach * 0.8, fade * 0.62);
        // Langues de feu qui filent dans le cône.
        for (let i = 0; i < 11; i++) {
          const go = (t * 1.5 + (i * 0.37) % 1) % 1, head = go * reach * 1.05, wide = 9 + head / 9;
          ctx.save();
          ctx.translate(from.x, from.y);
          ctx.rotate(angle + (i / 10 - 0.5) * 1.45 + Math.sin(t * 7 + i * 2) * 0.04);
          ctx.globalAlpha = clamp(fade * Math.sin(Math.PI * go) * 0.9);
          for (const [color, share] of [[act.colors[0], 1], [act.colors[1], 0.5]]) {
            ctx.fillStyle = color;
            ctx.beginPath(); ctx.moveTo(head * 0.35, 0); ctx.quadraticCurveTo(head * 0.75, -wide * share, head, 0); ctx.quadraticCurveTo(head * 0.75, wide * share, head * 0.35, 0); ctx.fill();
          }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      });
      if (t > 0.1 && t < 1.15) seed(act, 95, seconds, room, random => { const turn = angle + (random() - 0.5) * 1.4, at = spot(from.x, from.y, from.size / 2 + random() * reach * 0.5, turn); sow(act, at.x, at.y, Math.cos(turn) * 330, Math.sin(turn) * 330, 1.5); });
    } },
    dragon_tail: { colors: DUST, matter: 'stone', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, half = 70 * Math.PI / 180, k = Feel.ease.out(span(t, 0.08, 0.3)), head = angle - half + 2 * half * k, fade = 1 - span(t, 0.42, 0.45);
      inCells(ctx, act, () => {
        for (let i = 0; i < 9; i++) {
          const back = head - i * 0.13;
          if (back < angle - half) break;
          ctx.globalAlpha = clamp(fade * (1 - i / 9) * 0.8);
          ctx.fillStyle = i ? act.colors[0] : act.colors[1];
          ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.arc(from.x, from.y, far, back - 0.14, back); ctx.fill();
        }
      });
      ctx.globalAlpha = clamp(fade);
      ctx.lineCap = 'round';
      const tip = spot(from.x, from.y, far * 0.94, head), bend = spot(from.x, from.y, far * 0.55, head - 0.35);
      for (const [color, width] of [[INK, 26], ['#b4532a', 18]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y); ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (t > 0.08 && t < 0.4) seed(act, 90, seconds, room, random => { const at = spot(from.x, from.y, far * (0.6 + random() * 0.35), head); sow(act, at.x, at.y, Math.cos(head + 1.4) * 130, Math.sin(head + 1.4) * 130, 1); });
    } },
    dragon_dive: { colors: WIND, matter: 'wind', length: 1.35, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, k = Feel.ease.in(span(t, 0.05, 0.75)), run = far * k, at = spot(from.x, from.y, run, angle), fade = 1 - span(t, 0.8, 0.5);
      inCells(ctx, act, () => {
        ctx.save();
        ctx.translate(from.x, from.y);
        ctx.rotate(angle);
        const shade = ctx.createLinearGradient(run - far * 0.7, 0, run, 0);
        shade.addColorStop(0, rgba(act.colors[0], 0)); shade.addColorStop(1, rgba(act.colors[0], 0.6));
        ctx.globalAlpha = clamp(fade);
        ctx.fillStyle = shade;
        ctx.fillRect(0, -CELL * 2.2, run, CELL * 4.4);
        ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 4; ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) { const y = (i - 3) * 22, tail = run - 90 - (i * 67) % 150; ctx.beginPath(); ctx.moveTo(Math.max(0, tail - 130), y); ctx.lineTo(Math.max(0, tail), y * 0.85); ctx.stroke(); }
        ctx.restore();
      });
      // L'ombre ailée passe, puis s'éloigne. Le pion, lui, ne bouge pas.
      const beat = 0.75 + 0.25 * Math.sin(t * 16);
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.rotate(angle);
      ctx.globalAlpha = clamp(span(t, 0.05, 0.12) * (1 - span(t, 0.78, 0.2)) * 0.85);
      ctx.fillStyle = INK; ctx.strokeStyle = '#b4532a'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      for (const side of [1, -1]) {
        // Aile : bras tendu, puis membrane en festons.
        const w = side * beat * 1.15;
        ctx.beginPath(); ctx.moveTo(26, 6 * side); ctx.quadraticCurveTo(34, 40 * w, 4, 88 * w); ctx.quadraticCurveTo(-8, 66 * w, -34, 74 * w); ctx.quadraticCurveTo(-22, 48 * w, -50, 44 * w); ctx.quadraticCurveTo(-28, 26 * w, -34, 6 * side); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(92, 0); ctx.lineTo(78, -9); ctx.quadraticCurveTo(56, -5, 40, -11); ctx.quadraticCurveTo(0, -19, -34, -9); ctx.quadraticCurveTo(-74, -4, -116, Math.sin(t * 12) * 9); ctx.quadraticCurveTo(-74, 5, -34, 9); ctx.quadraticCurveTo(0, 19, 40, 11); ctx.quadraticCurveTo(56, 5, 78, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      if (t > 0.1 && t < 0.8) seed(act, 60, seconds, room, random => { const side = random() < 0.5 ? -1 : 1; sow(act, at.x, at.y, -Math.sin(angle) * side * 170, Math.cos(angle) * side * 170, 1.2); });
    } },
    dragon_inferno: { colors: FIRE, matter: 'fire', length: 2.3, draw(ctx, act, t, seconds, room) {
      const { from, far } = act, fade = 1 - span(t, 1.5, 0.75), reach = far * ease(span(t, 0.3, 0.75));
      inCells(ctx, act, () => {
        ctx.globalAlpha = clamp(span(t, 0, 0.3) * fade * 0.34);
        ctx.fillStyle = act.colors[0];
        ctx.fill(act.fill);
        ctx.globalAlpha = 1;
        front(ctx, act, from, reach, far * 0.6, fade * 0.62);
        for (let i = 0; i < 3; i++) Feel.ring(ctx, from.x, from.y, far * ((t * 0.7 + i / 3) % 1), 7, act.colors[1], fade * 0.45 * span(t, 0.3, 0.2));
      });
      // Les refuges tiennent : leur contour reste net tout du long.
      if (act.safe.length) { ctx.globalAlpha = clamp(fade * span(t, 0.1, 0.2)); for (const [color, width] of [['#ffffff', 9], [SAFE, 4.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(act.shelter); } ctx.globalAlpha = 1; }
      if (t > 0.35 && t < 1.6) seed(act, 130, seconds, room, () => { const at = somewhere(act); if (Math.hypot(at.x - from.x, at.y - from.y) < reach) sow(act, at.x, at.y, 0, -40, 1.7); });
    } },
    golem_fist: { colors: STONE, matter: 'stone', length: 1.1, draw(ctx, act, t, seconds, room) {
      const { aim, angle } = act, hit = 0.2, fade = 1 - span(t, 0.6, 0.45), drop = Feel.ease.in(span(t, 0, hit));
      if (t < hit) { image(ctx, halo(INK), aim.x, aim.y, 70 - 25 * drop, 0.3 + drop * 0.6); return; }
      for (let i = 0; i < 6; i++) crack(ctx, act, aim, angle + i * TAU / 6 + 0.3, 62, span(t, hit, 0.12), fade, i);
      for (let i = 0; i < 2; i++) { const k = span(t, hit + i * 0.09, 0.42); Feel.ring(ctx, aim.x, aim.y, 20 + 68 * ease(k), 10 * (1 - k), i ? act.colors[1] : INK, 1 - k); }
      if (t < hit + 0.1) seed(act, 180, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 190, Math.sin(turn) * 190 - 60, 0.9); });
    } },
    golem_slam: { colors: STONE, matter: 'stone', length: 1.5, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, k = ease(span(t, 0.12, 0.45)), fade = 1 - span(t, 0.95, 0.5), reach = far * k;
      inCells(ctx, act, () => {
        front(ctx, act, from, reach, 170, fade * 0.7);
        for (let i = 0; i < 7; i++) crack(ctx, act, from, angle + (i / 6 - 0.5) * 1.4, far, k, fade, i);
      });
      for (let i = 0; i < 2; i++) { const own = span(t, 0.1 + i * 0.1, 0.4); Feel.ring(ctx, from.x, from.y, from.size * (0.5 + 0.35 * own), 9 * (1 - own), INK, 1 - own); }
      if (t > 0.12 && t < 0.6) seed(act, 120, seconds, room, random => { const at = spot(from.x, from.y, reach * (0.6 + random() * 0.4), angle + (random() - 0.5) * 1.4); sow(act, at.x, at.y, Math.cos(angle) * 60, Math.sin(angle) * 60 - 110, 1.3); });
    } },
    golem_rebuttal: { colors: RUNE, matter: 'arcane', length: 1.05, draw(ctx, act, t, seconds, room) {
      const { from, aim } = act, k = span(t, 0.14, 0.18), fade = 1 - span(t, 0.5, 0.5), tip = { x: from.x + (aim.x - from.x) * k, y: from.y + (aim.y - from.y) * k };
      turned(ctx, sigil(act.seed, act.colors), from.x, from.y, from.size * 0.75, t * 2, (1 - span(t, 0.25, 0.3)) * span(t, 0, 0.1));
      if (k) strand(ctx, act, from, tip, 11, t, 1 - span(t, 0.36, 0.25));
      if (k < 1) return;
      turned(ctx, sigil(act.seed + 1, act.colors), aim.x, aim.y, 34 + 26 * ease(span(t, 0.32, 0.3)), -t * 3, fade);
      Feel.ring(ctx, aim.x, aim.y, 16 + 52 * ease(span(t, 0.32, 0.4)), 7 * fade, act.colors[0], fade);
      if (t < 0.45) seed(act, 130, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 120, Math.sin(turn) * 120, 0.9); });
    } },
    golem_cross: { colors: STONE, matter: 'stone', length: 1.5, draw(ctx, act, t, seconds, room) {
      const { aim, far } = act, k = ease(span(t, 0.08, 0.4)), fade = 1 - span(t, 0.95, 0.5);
      inCells(ctx, act, () => {
        front(ctx, act, aim, far * k, far * 0.7, fade * 0.75);
        for (let i = 0; i < 4; i++) crack(ctx, act, aim, i * Math.PI / 2, far, k, fade, i);
        for (let i = 0; i < 4; i++) crack(ctx, act, spot(aim.x, aim.y, CELL * 1.6, i * Math.PI / 2), i * Math.PI / 2 + 0.7, 40, span(t, 0.25, 0.15), fade, i + 9);
      });
      Feel.ring(ctx, aim.x, aim.y, 14 + 40 * span(t, 0.05, 0.3), 9 * (1 - span(t, 0.05, 0.4)), INK, 1 - span(t, 0.05, 0.4));
      if (t > 0.08 && t < 0.55) seed(act, 110, seconds, room, random => { const turn = Math.floor(random() * 4) * Math.PI / 2, at = spot(aim.x, aim.y, far * k * random(), turn); sow(act, at.x, at.y, 0, -120, 1.1); });
    } },
    golem_ring: { colors: STONE, matter: 'stone', length: 1.75, draw(ctx, act, t, seconds, room) {
      const { from, far } = act, fade = 1 - span(t, 1.2, 0.5), reach = far * (0.3 + 0.7 * ease(span(t, 0.15, 0.7)));
      inCells(ctx, act, () => {
        front(ctx, act, from, reach, far * 0.55, fade * 0.8 * span(t, 0.05, 0.15));
        for (let i = 0; i < 12; i++) crack(ctx, act, spot(from.x, from.y, far * 0.34, i * TAU / 12 + 0.2), i * TAU / 12 + 0.2, far * 0.6, span(t, 0.2, 0.5), fade, i);
        for (let i = 0; i < 3; i++) { const own = span(t, 0.15 + i * 0.22, 0.65); Feel.ring(ctx, from.x, from.y, far * (0.3 + 0.7 * ease(own)), 12 * (1 - own) + 2, i % 2 ? act.colors[1] : INK, (1 - own) * (own > 0 ? 1 : 0)); }
      });
      if (t > 0.15 && t < 1) seed(act, 120, seconds, room, () => { const at = somewhere(act); if (Math.hypot(at.x - from.x, at.y - from.y) < reach) sow(act, at.x, at.y, 0, -130, 1.2); });
    } },
    // --- Roncevieille ---
    plant_whip: { colors: VINE, matter: 'brambles', length: 1.05, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.26, out = Feel.ease.in(span(t, 0.08, hit - 0.08)), back = ease(span(t, 0.48, 0.42)), far = Math.hypot(aim.x - from.x, aim.y - from.y);
      const start = spot(from.x, from.y, from.size * 0.4, angle), mid = { x: (from.x + aim.x) / 2, y: (from.y + aim.y) / 2 }, bow = (0.55 - 0.75 * out + 0.4 * back) * Math.min(far, 260), bend = spot(mid.x, mid.y, bow, angle - Math.PI / 2);
      vine(ctx, act, start, bend, spot(aim.x, aim.y, 14, angle), 11, out * (1 - back), 1 - span(t, 0.8, 0.2));
      if (t < hit) return;
      slash(ctx, act, aim, angle - 0.9, 46, 0, span(t, hit, 0.1), 1 - span(t, 0.42, 0.35));
      Feel.ring(ctx, aim.x, aim.y, 14 + 40 * ease(span(t, hit, 0.3)), 7 * (1 - span(t, hit, 0.3)), act.colors[1], 1 - span(t, hit, 0.3));
      if (t < hit + 0.1) seed(act, 170, seconds, room, random => { const turn = angle + (random() - 0.5) * 2.6; sow(act, aim.x, aim.y, Math.cos(turn) * 190, Math.sin(turn) * 190, 1); });
    } },
    plant_seed: { colors: BLOOM, matter: 'brambles', length: 1.35, draw(ctx, act, t) {
      const { from } = act, fade = 1 - span(t, 1.05, 0.3);
      act.cells.forEach((cell, i) => {
        const to = Bosses.centerOf(cell), k = span(t, 0.05 + i * 0.14, 0.34), grow = ease(span(t, 0.4 + i * 0.14, 0.4)), high = Math.min(120, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
        if (k > 0 && k < 1) {
          const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k - Math.sin(Math.PI * k) * high;
          ctx.save(); ctx.translate(x, y); ctx.rotate(t * 13); ctx.beginPath(); ctx.ellipse(0, 0, 12, 7, 0, 0, TAU); ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        }
        if (k < 1) return;
        // La corolle pointillée annonce le cercle, puis le bourgeon reste seul.
        for (let n = 0; n < 5; n++) { const turn = n * TAU / 5 - 0.4; vine(ctx, { ...act, colors: VINE }, to, spot(to.x, to.y, 16, turn + 0.7), spot(to.x, to.y, 34, turn), 4, grow, fade); }
        corolla(ctx, act, to, 27 * grow, 0.45, fade, 0.3);
        ctx.save(); ctx.setLineDash([4, 12]); ctx.lineCap = 'round'; ctx.globalAlpha = clamp(grow * fade);
        for (const [color, width] of [[INK, 8], [act.colors[1], 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(to.x, to.y, CELL * 2.5 * grow, t, t + TAU); ctx.stroke(); }
        ctx.restore();
      });
    } },
    plant_thorns: { colors: VINE, matter: 'brambles', length: 1.5, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, pace = 0.55, along = (x, y) => 0.08 + pace * clamp(Math.hypot((x + 0.5) * CELL - from.x, (y + 0.5) * CELL - from.y) / far);
      inCells(ctx, act, () => {
        front(ctx, act, from, far * ease(span(t, 0.05, pace)), 150, (1 - span(t, 0.75, 0.4)) * 0.45);
        for (let i = 0; i < 3; i++) crack(ctx, act, spot(from.x, from.y, from.size * 0.5, angle + (i - 1) * 0.5), angle + (i - 1) * 0.06, far, span(t, 0.05, pace), 1 - span(t, 1, 0.45), i);
      });
      thicket(ctx, act, t, along, 0.42, 50);
      if (t > 0.1 && t < 0.75) seed(act, 110, seconds, room, () => { const at = somewhere(act); if (Math.hypot(at.x - from.x, at.y - from.y) < far * span(t, 0.05, pace)) sow(act, at.x, at.y, 0, -110, 1.1); });
    } },
    plant_bloom: { colors: BLOOM, matter: 'poison', length: 1.5, draw(ctx, act, t, seconds, room) {
      const spots = act.spots.length ? act.spots : [act.aim], burst = 0.24, open = ease(span(t, burst, 0.3)), fade = 1 - span(t, 0.95, 0.5);
      inCells(ctx, act, () => { for (const at of spots) front(ctx, act, at, CELL * 2.9 * open, CELL * 2.4, fade * 0.6); });
      rim(ctx, act, open * fade * 0.8, [3, 12]);
      for (const at of spots) {
        const swell = t < burst ? 16 + 12 * ease(span(t, 0, burst)) : 28 + 44 * open;
        for (let i = 0; i < 2; i++) { const own = span(t, burst + i * 0.12, 0.45); if (own > 0) Feel.ring(ctx, at.x, at.y, CELL * (0.4 + 2 * ease(own)), 9 * (1 - own), i ? act.colors[1] : INK, 1 - own); }
        corolla(ctx, act, at, swell, t < burst ? 0.4 : 0.5 + 0.7 * open, 1 - span(t, 0.85, 0.4), 0.3 + open * 0.5);
      }
      if (t > burst && t < 1.05) seed(act, 130, seconds, room, random => { const at = spots[Math.floor(random() * spots.length)], turn = random() * TAU; sow(act, at.x + Math.cos(turn) * 24, at.y + Math.sin(turn) * 24, Math.cos(turn) * 95, Math.sin(turn) * 95 - 12, 1.4); });
    } },
    plant_hedge: { colors: VINE, matter: 'brambles', length: 1.7, draw(ctx, act, t, seconds, room) {
      const { from, far } = act, fade = 1 - span(t, 1.2, 0.45), dist = (x, y) => Math.hypot((x + 0.5) * CELL - from.x, (y + 0.5) * CELL - from.y);
      inCells(ctx, act, () => front(ctx, act, from, far * (0.35 + 0.65 * ease(span(t, 0.05, 0.6))), far * 0.6, fade * 0.42));
      // Deux ronces tournent autour d'elle pendant que la couronne surgit.
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + t * 0.35, r = far * 0.62; vine(ctx, act, spot(from.x, from.y, r, a), spot(from.x, from.y, r * 1.22, a + 0.45), spot(from.x, from.y, r, a + 0.9), 9, ease(span(t, 0.12 + i * 0.03, 0.4)), fade); }
      thicket(ctx, act, t, (x, y) => 0.12 + 0.42 * clamp(dist(x, y) / far), 0.5, 54);
      if (t > 0.15 && t < 0.95) seed(act, 100, seconds, room, () => { const at = somewhere(act); sow(act, at.x, at.y, 0, -120, 1.2); });
    } },
    plant_reaction: { colors: VINE, matter: 'brambles', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.24, out = Feel.ease.in(span(t, 0.05, hit - 0.05)), back = ease(span(t, 0.5, 0.35)), start = spot(from.x, from.y, from.size * 0.35, angle);
      crack(ctx, act, start, angle, Math.hypot(aim.x - start.x, aim.y - start.y), out, 1 - span(t, 0.45, 0.3), 3);
      if (t < hit) return;
      // Trois doigts de racine se referment sur le héros.
      for (let i = 0; i < 3; i++) { const a = angle + Math.PI + (i - 1) * 1.15, foot = spot(aim.x, aim.y, 48, a); vine(ctx, act, foot, spot(aim.x, aim.y, 52, a + 0.8), spot(aim.x, aim.y, 6, a), 9, ease(span(t, hit, 0.14)) * (1 - back), 1 - span(t, 0.75, 0.2)); }
      Feel.ring(ctx, aim.x, aim.y, 46 - 26 * ease(span(t, hit, 0.2)), 6 * (1 - span(t, hit, 0.3)), act.colors[1], 1 - span(t, hit, 0.3));
      if (t < hit + 0.12) seed(act, 150, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 150, Math.sin(turn) * 150 - 40, 0.9); });
    } },
    // --- Liche du Sablier ---
    lich_bolt: { colors: NIGHT, matter: 'shadow', length: 1, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.3, far = Math.hypot(aim.x - from.x, aim.y - from.y), k = Feel.ease.in(span(t, 0.12, hit - 0.12)), tip = spot(from.x, from.y, from.size * 0.45 + (far - from.size * 0.45) * k, angle), fade = 1 - span(t, hit, 0.25);
      dial(ctx, act, spot(from.x, from.y, from.size * 0.45, angle), 22, 12, 1 - span(t, 0.2, 0.2), t * 6);
      if (t > 0.1 && fade > 0) { ctx.globalAlpha = fade * 0.55; ctx.lineCap = 'round'; ctx.strokeStyle = act.colors[0]; ctx.lineWidth = 8; ctx.beginPath(); const tail = spot(tip.x, tip.y, -Math.min(120, far * k), angle); ctx.moveTo(tail.x, tail.y); ctx.lineTo(tip.x, tip.y); ctx.stroke(); ctx.globalAlpha = 1; needle(ctx, act, spot(tip.x, tip.y, -52, angle), angle, 62, 7, fade); }
      if (t < hit) return;
      image(ctx, halo(INK), aim.x, aim.y, 58, (1 - span(t, hit + 0.1, 0.4)) * 0.75);
      for (let i = 0; i < 6; i++) needle(ctx, act, spot(aim.x, aim.y, 12 + 30 * ease(span(t, hit, 0.25)), i * TAU / 6 + 0.4), i * TAU / 6 + 0.4, 20 * (1 - span(t, hit + 0.12, 0.3)), 4, 1 - span(t, hit + 0.12, 0.3));
      if (t < hit + 0.12) seed(act, 150, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 90, Math.sin(turn) * 90, 0.9); });
    } },
    lich_clock: { colors: NIGHT, matter: 'shadow', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { aim, far } = act, radius = far * 0.82, hit = 0.72, k = span(t, 0.05, hit - 0.05), after = span(t, hit, 0.45), fade = 1 - span(t, 1.15, 0.42);
      inCells(ctx, act, () => {
        wash(ctx, act, act.colors[0], (t < hit ? 0.2 + 0.4 * k : 0.6 * (1 - after)) * span(t, 0, 0.1));
        // L'explosion part du bord et rentre vers le centre.
        if (t > hit) front(ctx, act, aim, far * 1.15 * (1 - ease(after)) + 12, far * 0.8, (1 - after) * 0.95);
        for (let i = 0; i < 7; i++) crack(ctx, act, aim, i * TAU / 7 + 0.4, radius, span(t, 0.3 + i * 0.05, 0.2), fade, i);
      });
      dial(ctx, act, aim, radius, Math.ceil(12 * k), fade);
      needle(ctx, act, aim, -Math.PI / 2 - TAU * ease(k), radius * 0.86, 8, fade); needle(ctx, act, aim, -Math.PI / 2 - TAU * ease(k) / 12 - 1.1, radius * 0.55, 9, fade);
      if (t > hit) Feel.ring(ctx, aim.x, aim.y, radius * 1.1 * (1 - ease(after)) + 10, 10 * (1 - after) + 2, act.colors[1], 1 - after);
      if (t > 0.2 && t < 1) seed(act, 90, seconds, room, random => { const turn = random() * TAU, at = spot(aim.x, aim.y, radius * 0.95, turn); sow(act, at.x, at.y, -Math.cos(turn) * 110, -Math.sin(turn) * 110, 1.2); });
    } },
    lich_arc: { colors: NIGHT, matter: 'arcane', length: 1.5, draw(ctx, act, t, seconds, room) {
      const { aim, far } = act, hit = 0.42, spin = (1 - ease(span(t, 0, hit))) * -2.4, open = ease(span(t, 0.05, hit - 0.05)), fade = 1 - span(t, 0.95, 0.5), arm = CELL * 5.5;
      inCells(ctx, act, () => { if (t > hit) front(ctx, act, aim, far * ease(span(t, hit, 0.3)), far * 0.8, fade * 0.8); });
      if (t > hit) rim(ctx, act, fade);
      dial(ctx, act, aim, 44, 12, fade, spin);
      for (let i = 0; i < 4; i++) needle(ctx, act, aim, i * Math.PI / 2 + spin, arm * open, i % 2 ? 11 : 15, fade);
      if (t > hit) Feel.ring(ctx, aim.x, aim.y, 20 + 70 * ease(span(t, hit, 0.35)), 10 * (1 - span(t, hit, 0.35)), act.colors[1], 1 - span(t, hit, 0.35));
      if (t > hit && t < 0.95) seed(act, 100, seconds, room, () => { const at = somewhere(act); sow(act, at.x, at.y, 0, -50, 1); });
    } },
    lich_collapse: { colors: NIGHT, matter: 'arcane', length: 1.75, draw(ctx, act, t, seconds, room) {
      const { from, far } = act, k = ease(span(t, 0.3, 0.6)), ring = far * (0.94 - 0.52 * k), fade = 1 - span(t, 1.2, 0.5), seen = span(t, 0, 0.2);
      inCells(ctx, act, () => {
        wash(ctx, act, act.colors[0], 0.34 * seen * fade);
        front(ctx, act, from, ring + far * 0.1, far * 0.5, fade * 0.7 * span(t, 0.25, 0.2));
      });
      // Douze glyphes se replient vers la liche, à rebours.
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12 - t * 0.9, at = spot(from.x, from.y, ring, a); ctx.globalAlpha = seen * fade; ctx.lineCap = 'round'; for (const [color, width] of [[INK, 9], [act.colors[1], 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; glyph(ctx, act.seed + i, at.x, at.y, 17, a + Math.PI / 2); } } ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) { const own = span(t, 0.3 + i * 0.16, 0.55); if (own > 0) Feel.ring(ctx, from.x, from.y, far * (1 - 0.6 * ease(own)), 3 + 9 * own * (1 - own) * 2, i % 2 ? act.colors[1] : INK, (1 - own)); }
      needle(ctx, act, from, -Math.PI / 2 - TAU * ease(span(t, 0.1, 0.8)), far * 0.36, 8, seen * fade);
      if (t > 0.3 && t < 1) seed(act, 100, seconds, room, () => { const at = somewhere(act); sow(act, at.x, at.y, (from.x - at.x) * 0.5, (from.y - at.y) * 0.5, 1.2); });
    } },
    // La même zone, pâle et tremblée : on la reconnaît sans la prendre pour une nouvelle annonce.
    lich_echo: { colors: PALE, matter: 'arcane', length: 1.35, draw(ctx, act, t, seconds, room) {
      const hit = 0.4, fade = 1 - span(t, 0.8, 0.5), { x, y } = act.spots[0] || act.aim;
      for (let i = 2; i >= 0; i--) { const off = (1 - ease(span(t, 0.05, hit))) * 16 * i; ctx.save(); ctx.translate(i % 2 ? off : -off, -off * 0.5); rim(ctx, act, span(t, 0, 0.12) * fade * (i ? 0.35 : 1), i ? [4, 10] : []); ctx.restore(); }
      wash(ctx, act, act.colors[1], t < hit ? 0.2 * span(t, 0, hit) : 0.72 * (1 - span(t, hit, 0.4)));
      dial(ctx, act, { x, y }, 30 + 14 * ease(span(t, hit, 0.3)), 12, fade, -t * 4);
      needle(ctx, act, { x, y }, -Math.PI / 2 - TAU * ease(span(t, 0, hit)), 26, 6, fade);
      if (t > hit && t < 0.85) seed(act, 100, seconds, room, () => { const at = somewhere(act); sow(act, at.x, at.y, 0, -46, 0.95); });
    } },
    lich_reaction: { colors: NIGHT, matter: 'arcane', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.34, pull = ease(span(t, 0, 0.18)), k = Feel.ease.in(span(t, 0.18, hit - 0.18)), start = from.size * 0.75 - from.size * 0.4 * pull, far = Math.hypot(aim.x - from.x, aim.y - from.y), at = spot(from.x, from.y, start + (far - start) * k, angle), fade = 1 - span(t, 0.5, 0.42);
      // Un éclat de cadran recule, puis part.
      if (t < hit) { ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(angle); ctx.beginPath(); ctx.arc(-26, 0, 34, -0.75, 0.75); ctx.arc(-26, 0, 20, 0.6, -0.6, true); ctx.closePath(); ctx.fillStyle = act.colors[1]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore(); return; }
      slash(ctx, act, aim, angle + Math.PI / 2, 44, 0, span(t, hit, 0.08), fade);
      dial(ctx, act, aim, 20 + 34 * ease(span(t, hit, 0.3)), 5, fade, angle);
      if (t < hit + 0.12) seed(act, 150, seconds, room, random => { const turn = angle + (random() - 0.5) * 2; sow(act, aim.x, aim.y, Math.cos(turn) * 170, Math.sin(turn) * 170, 0.9); });
    } },
    roncevieille: { colors: VINE, matter: 'brambles', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from } = act, grow = ease(span(t, 0.05, 0.5)), fade = 1 - span(t, 1, 0.55);
      image(ctx, halo(act.colors[0]), from.x, from.y, from.size * 1.5, fade * grow * 0.55);
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2; vine(ctx, act, spot(from.x, from.y, from.size * 0.4, a), spot(from.x, from.y, from.size * 1.1, a + 0.7), spot(from.x, from.y, from.size * 1.55, a + 0.25), 11, ease(span(t, 0.05 + i * 0.03, 0.45)), fade); }
      for (let i = 0; i < 4; i++) corolla(ctx, { ...act, colors: BLOOM }, spot(from.x, from.y, from.size * 1.05, i * TAU / 4 + 0.7), 24 * ease(span(t, 0.4 + i * 0.06, 0.3)), 1.1, fade, t);
      if (t < 0.9) seed(act, 100, seconds, room, random => { const at = spot(from.x, from.y, from.size * 0.6, random() * TAU); sow(act, at.x, at.y, (at.x - from.x) * 1.3, (at.y - from.y) * 1.3 - 30, 1.5); });
    } },
    liche: { colors: NIGHT, matter: 'arcane', length: 1.7, draw(ctx, act, t, seconds, room) {
      const { from } = act, open = ease(span(t, 0, 0.4)), fade = 1 - span(t, 1.15, 0.5), radius = from.size * (0.6 + 0.85 * open), turn = -TAU * 1.5 * ease(span(t, 0.2, 0.9));
      image(ctx, halo(act.colors[0]), from.x, from.y, radius * 1.3, fade * open * 0.6);
      dial(ctx, act, from, radius, 12, fade, turn / 6);
      needle(ctx, act, from, -Math.PI / 2 + turn, radius * 0.9, 9, fade * 0.9); needle(ctx, act, from, -Math.PI / 2 + turn / 3, radius * 0.6, 11, fade * 0.9);
      for (let i = 0; i < 3; i++) { const own = span(t, 0.35 + i * 0.2, 0.6); if (own > 0) Feel.ring(ctx, from.x, from.y, radius * (1.25 - 0.8 * ease(own)), 8 * (1 - own), i % 2 ? act.colors[1] : INK, 1 - own); }
      if (t < 1) seed(act, 90, seconds, room, random => { const turn = random() * TAU, at = spot(from.x, from.y, radius, turn); sow(act, at.x, at.y, -Math.cos(turn) * 120, -Math.sin(turn) * 120, 1.3); });
    } },
    // --- Brise-Fer ---
    minotaur_axe: { colors: STEEL, matter: 'light', length: 1, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.26, k = Feel.ease.in(span(t, 0.08, hit - 0.08)), fade = 1 - span(t, 0.4, 0.35), far = Math.hypot(aim.x - from.x, aim.y - from.y), head = angle - 1.5 + 1.75 * k;
      crescent(ctx, act, from, far + 26, Math.max(angle - 1.5, head - 1.25), head, 44, fade);
      if (t < hit) return;
      slash(ctx, act, aim, angle + Math.PI / 2 + 0.25, 54, 0, span(t, hit, 0.09), fade);
      Feel.ring(ctx, aim.x, aim.y, 16 + 46 * ease(span(t, hit, 0.35)), 8 * (1 - span(t, hit, 0.35)), HIDE[1], 1 - span(t, hit, 0.35));
      if (t < hit + 0.12) seed(act, 190, seconds, room, random => { const turn = angle + Math.PI / 2 + (random() - 0.5) * 1.5; sow(act, aim.x, aim.y, Math.cos(turn) * 260, Math.sin(turn) * 260, 0.8); });
    } },
    minotaur_charge: { colors: HIDE, matter: 'stone', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, hit = 0.72, start = from.size * 0.3, run = start + (far - start) * Feel.ease.in(span(t, 0.12, hit - 0.12)), at = spot(from.x, from.y, run, angle), fade = 1 - span(t, 1.05, 0.5), side = { x: -Math.sin(angle), y: Math.cos(angle) };
      inCells(ctx, act, () => {
        // Traîne de poussière, puis les sabots qui restent un instant.
        ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(angle);
        const shade = ctx.createLinearGradient(Math.max(0, run - far * 0.8), 0, run, 0);
        shade.addColorStop(0, rgba(act.colors[1], 0.12)); shade.addColorStop(1, rgba(act.colors[0], 0.68));
        ctx.globalAlpha = clamp(fade); ctx.fillStyle = shade; ctx.fillRect(0, -CELL * 1.7, run, CELL * 3.4);
        ctx.fillStyle = INK;
        for (let i = 0, d = from.size * 0.6; d < run - 20; d += 34, i++) for (const own of [-4, 4]) { ctx.beginPath(); ctx.ellipse(d, (i % 2 ? 26 : -26) + own, 10, 3.4, 0, 0, TAU); ctx.fill(); }
        ctx.restore();
        for (const own of [-1, 1]) for (let i = 0; i < 3; i++) { const back = spot(at.x, at.y, -30 - i * 46, angle), wide = 30 + i * 13; ctx.globalAlpha = clamp(fade * (0.5 - i * 0.12)); image(ctx, halo(act.colors[1]), back.x + side.x * own * wide, back.y + side.y * own * wide, 34 + i * 8, clamp(fade * (0.7 - i * 0.15))); }
        ctx.globalAlpha = 1;
        if (t > hit) for (let i = 0; i < 7; i++) crack(ctx, act, spot(from.x, from.y, far - 14, angle), angle + Math.PI + (i / 6 - 0.5) * 2.6, 74, span(t, hit, 0.12), fade, i);
      });
      bull(ctx, act, at, angle, 58, span(t, 0.02, 0.12) * (1 - span(t, hit + 0.06, 0.2)));
      if (t > hit) for (let i = 0; i < 2; i++) { const k = span(t, hit + i * 0.08, 0.4), end = spot(from.x, from.y, far - 14, angle); Feel.ring(ctx, end.x, end.y, 20 + 70 * ease(k), 11 * (1 - k), i ? act.colors[1] : INK, 1 - k); }
      if (t > 0.14 && t < hit + 0.15) seed(act, t > hit ? 220 : 90, seconds, room, random => { const own = (random() - 0.5) * 120, turn = angle + Math.PI + (random() - 0.5) * 1.8; sow(act, at.x + side.x * own, at.y + side.y * own, Math.cos(turn) * 160, Math.sin(turn) * 160 - 40, 1.2); });
    } },
    minotaur_rebuff: { colors: BONE, matter: 'stone', length: 0.85, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.2, far = Math.hypot(aim.x - from.x, aim.y - from.y), k = Feel.ease.in(span(t, 0.05, hit - 0.05)), back = ease(span(t, 0.3, 0.25)), fade = 1 - span(t, 0.45, 0.25), foot = spot(from.x, from.y, from.size * 0.3 + (far - from.size * 0.3 - 44) * k * (1 - back * 0.5), angle);
      for (const side of [-1, 1]) horn(ctx, act, { x: foot.x - Math.sin(angle) * 17 * side, y: foot.y + Math.cos(angle) * 17 * side }, angle - side * 0.16, 62, side * 0.34, fade);
      if (t < hit) return;
      // Le coup est bref, et finit en pointe.
      ctx.save(); ctx.translate(aim.x, aim.y); ctx.rotate(angle); ctx.globalAlpha = clamp(1 - span(t, hit + 0.05, 0.3)); ctx.fillStyle = act.colors[1]; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      const long = 34 + 40 * ease(span(t, hit, 0.18)); ctx.beginPath(); ctx.moveTo(long, 0); ctx.lineTo(4, 13); ctx.lineTo(-14, 28); ctx.lineTo(-6, 0); ctx.lineTo(-14, -28); ctx.lineTo(4, -13); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      Feel.ring(ctx, aim.x, aim.y, 14 + 36 * ease(span(t, hit, 0.3)), 7 * (1 - span(t, hit, 0.3)), INK, 1 - span(t, hit, 0.3));
      if (t < hit + 0.1) seed(act, 170, seconds, room, random => { const turn = angle + (random() - 0.5) * 1.2; sow(act, aim.x, aim.y, Math.cos(turn) * 230, Math.sin(turn) * 230, 0.8); });
    } },
    minotaur_sweep: { colors: STEEL, matter: 'light', length: 1.15, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, half = 75 * Math.PI / 180, k = Feel.ease.out(span(t, 0.12, 0.36)), head = angle - half + 2 * half * k, fade = 1 - span(t, 0.52, 0.45);
      inCells(ctx, act, () => {
        for (let i = 1; i < 10; i++) { const back = head - i * 0.17; if (back < angle - half - 0.1) break; ctx.globalAlpha = clamp(fade * (1 - i / 10) * 0.75); ctx.fillStyle = '#b3282d'; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.arc(from.x, from.y, far, back - 0.18, back); ctx.fill(); }
        ctx.globalAlpha = 1;
        crescent(ctx, act, from, far * 0.86, angle - half, head, far * 0.32, fade);
      });
      // Le manche et le fer, au bout de l'élan.
      const grip = spot(from.x, from.y, from.size * 0.4, head), tip = spot(from.x, from.y, far * 0.8, head);
      ctx.globalAlpha = clamp(1 - span(t, 0.45, 0.25)); ctx.lineCap = 'round';
      for (const [color, width] of [[INK, 15], [HIDE[0], 8]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(grip.x, grip.y); ctx.lineTo(tip.x, tip.y); ctx.stroke(); }
      ctx.save(); ctx.translate(tip.x, tip.y); ctx.rotate(head); ctx.fillStyle = act.colors[1]; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-10, 5 * side); ctx.quadraticCurveTo(-24, 34 * side, -32, 42 * side); ctx.quadraticCurveTo(0, 56 * side, 30, 40 * side); ctx.quadraticCurveTo(18, 30 * side, 10, 5 * side); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore(); ctx.globalAlpha = 1;
      if (t > 0.12 && t < 0.5) seed(act, 130, seconds, room, random => { const at = spot(from.x, from.y, far * (0.55 + random() * 0.4), head); sow(act, at.x, at.y, Math.cos(head + 1.5) * 170, Math.sin(head + 1.5) * 170, 0.9); });
    } },
    minotaur_crack: { colors: ['#8f5a35', '#ffd9a0'], matter: 'stone', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from, angle, far, seed: number } = act, hit = 0.14, k = ease(span(t, hit, 0.42)), close = ease(span(t, 1.05, 0.45)), random = sequence(number), begin = from.size * 0.45, steps = 13, top = [], low = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps, d = begin + (far - begin) * u, off = (random() - 0.5) * 15, wide = (5 + random() * 11) * Math.min(1, (1 - u) * 4 + 0.15) * clamp((k * 1.25 - u) * 5) * (1 - close);
        top.push([d, off - wide]); low.unshift([d, off + wide]);
      }
      if (t < hit) { Feel.ring(ctx, from.x, from.y, from.size * (0.75 - 0.2 * span(t, 0, hit)), 7, act.colors[1], span(t, 0, hit)); return; }
      ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(angle); ctx.globalAlpha = clamp(1 - span(t, 1.35, 0.25)); ctx.lineJoin = 'round';
      ctx.beginPath(); for (const [x, y] of [...top, ...low]) ctx.lineTo(x, y); ctx.closePath();
      ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 11; ctx.stroke(); ctx.strokeStyle = act.colors[0]; ctx.lineWidth = 6; ctx.stroke(); ctx.fillStyle = INK; ctx.fill();
      // Des éclats se soulèvent de chaque côté quand la faille passe.
      for (let i = 1; i < steps; i++) { const u = i / steps, own = span(t, hit + 0.42 * u, 0.5), side = i % 2 ? -1 : 1; if (own <= 0 || own >= 1) continue; ctx.save(); ctx.translate(begin + (far - begin) * u, side * (14 + 20 * Math.sin(Math.PI * own))); ctx.rotate(own * 3 * side); ctx.fillStyle = act.colors[0]; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(-4, -9); ctx.lineTo(9, -4); ctx.lineTo(6, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
      ctx.restore();
      if (t < hit + 0.46) seed(act, 120, seconds, room, random => { const at = spot(from.x, from.y, begin + (far - begin) * k * (0.75 + random() * 0.25), angle); sow(act, at.x, at.y, (random() - 0.5) * 90, -130, 1.1); });
    } },
    // --- Hydre des Eaux mortes ---
    hydra_body: { colors: WATER, matter: 'water', length: 1.15, draw(ctx, act, t, seconds, room) {
      const { aim } = act, hit = 0.24, k = span(t, hit, 0.4), fade = 1 - span(t, 0.65, 0.45), drop = Feel.ease.in(span(t, 0, hit));
      if (t < hit) { image(ctx, halo(INK), aim.x, aim.y, 84 - 30 * drop, 0.25 + drop * 0.6); return; }
      // La boue s'étale, puis la couronne d'eau retombe autour.
      ctx.globalAlpha = clamp(fade); ctx.fillStyle = '#5a4a33'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.beginPath(); for (let i = 0; i <= 14; i++) { const a = i * TAU / 14, r = (i % 2 ? 52 : 36) * ease(span(t, hit, 0.16)), at = spot(aim.x, aim.y, r, a); ctx.lineTo(at.x, at.y); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 1;
      for (let i = 0; i < 9; i++) { const a = i * TAU / 9 + 0.2, foot = spot(aim.x, aim.y, 26 + 34 * ease(k), a), high = 54 * Math.sin(Math.PI * clamp(k * 1.05)); if (high < 4) continue; ctx.save(); ctx.translate(foot.x, foot.y); ctx.rotate(Math.cos(a) * 0.55); ctx.globalAlpha = clamp(fade); ctx.beginPath(); ctx.moveTo(-9, 4); ctx.quadraticCurveTo(-7, -high * 0.6, 0, -high); ctx.quadraticCurveTo(7, -high * 0.6, 9, 4); ctx.closePath(); ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(0, -high * 0.75); ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); }
      crest(ctx, act, aim, 24 + 48 * ease(k), 8, (1 - k) * 0.9, t * 3);
      if (t < hit + 0.14) seed(act, 200, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 170, Math.sin(turn) * 170 - 110, 1); });
    } },
    hydra_bite: { colors: ['#3f7d6e', '#ffffff'], matter: 'blood', length: 1.05, draw(ctx, act, t, seconds, room) {
      const { from, aim, angle } = act, hit = 0.3, far = Math.hypot(aim.x - from.x, aim.y - from.y), k = Feel.ease.in(span(t, 0.05, hit - 0.08)), back = ease(span(t, 0.55, 0.35)), begin = from.size * 0.5, at = spot(from.x, from.y, begin + (far - begin) * k * (1 - 0.6 * back), angle), root = spot(from.x, from.y, from.size * 0.4, angle), fade = 1 - span(t, 0.75, 0.28);
      ctx.globalAlpha = clamp(fade); ctx.lineCap = 'round';
      const bend = spot((root.x + at.x) / 2, (root.y + at.y) / 2, 22 * (1 - k), angle - Math.PI / 2), end = spot(at.x, at.y, -30, angle);
      for (const [color, width] of [[INK, 26], [act.colors[0], 18]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(root.x, root.y); ctx.quadraticCurveTo(bend.x, bend.y, end.x, end.y); ctx.stroke(); }
      ctx.globalAlpha = 1;
      jaws(ctx, act, at, 44, t < hit ? 0.35 + 0.65 * span(t, 0.05, 0.14) - 1 * Feel.ease.in(span(t, hit - 0.07, 0.07)) : 0, angle, fade);
      if (t > hit) Feel.ring(ctx, aim.x, aim.y, 34 + 28 * ease(span(t, hit, 0.3)), 8 * (1 - span(t, hit, 0.3)), INK, 1 - span(t, hit, 0.3));
      if (t > hit && t < hit + 0.12) seed(act, 190, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 150, Math.sin(turn) * 150 - 30, 0.9); });
    } },
    hydra_venom: { colors: VENOM, matter: 'poison', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, k = ease(span(t, 0.14, 0.5)), fade = 1 - span(t, 1.05, 0.5), mouth = spot(from.x, from.y, from.size * 0.5, angle);
      image(ctx, halo(act.colors[0]), mouth.x, mouth.y, 46, span(t, 0, 0.14) * (1 - span(t, 0.6, 0.3)));
      inCells(ctx, act, () => {
        front(ctx, act, from, far * k, far * 0.75, fade * 0.55);
        // Sept jets en éventail ; chacun finit en goutte et laisse une flaque.
        for (let i = 0; i < 7; i++) {
          const own = ease(span(t, 0.12 + (i % 3) * 0.05, 0.42)), turn = angle + (i / 6 - 0.5) * 1.05, long = (far - from.size * 0.5) * (0.56 + (i * 0.37 % 1) * 0.22), tip = spot(mouth.x, mouth.y, long * own, turn), sway = spot(mouth.x, mouth.y, long * own * 0.5, turn + (i % 2 ? 0.14 : -0.14)), thin = 1 - span(t, 0.62, 0.3);
          if (own <= 0) continue;
          ctx.lineCap = 'round'; ctx.globalAlpha = clamp(fade * thin);
          for (const [color, width] of [[INK, 15], [act.colors[0], 10], [act.colors[1], 3.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(mouth.x, mouth.y); ctx.quadraticCurveTo(sway.x, sway.y, tip.x, tip.y); ctx.stroke(); }
          ctx.globalAlpha = clamp(fade); ctx.beginPath(); ctx.arc(tip.x, tip.y, 9 + 15 * ease(span(t, 0.5, 0.3)), 0, TAU); ctx.fillStyle = act.colors[0]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.arc(tip.x - 4, tip.y - 4, 4, 0, TAU); ctx.fillStyle = act.colors[1]; ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
      if (t > 0.14 && t < 1.1) seed(act, 110, seconds, room, random => { const turn = angle + (random() - 0.5) * 1.1, at = spot(from.x, from.y, from.size * 0.5 + random() * far * 0.8 * k, turn); sow(act, at.x, at.y, Math.cos(turn) * 60, Math.sin(turn) * 60, 1.3); });
    } },
    hydra_sweep: { colors: WATER, matter: 'water', length: 1.05, draw(ctx, act, t, seconds, room) {
      const { from, angle, far } = act, half = Math.PI / 3, k = Feel.ease.out(span(t, 0.1, 0.3)), head = angle + half - 2 * half * k, fade = 1 - span(t, 0.5, 0.42), tip = spot(from.x, from.y, far * 0.82, head), bend = spot(from.x, from.y, far * 0.6, head + 0.5);
      inCells(ctx, act, () => {
        for (let i = 1; i < 9; i++) { const back = head + i * 0.17; if (back > angle + half + 0.1) break; ctx.globalAlpha = clamp(fade * (1 - i / 11) * 0.85); ctx.fillStyle = i % 3 ? act.colors[1] : act.colors[0]; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.arc(from.x, from.y, far, back, back + 0.18); ctx.fill(); }
        ctx.globalAlpha = 1;
      });
      ctx.globalAlpha = clamp(fade); ctx.lineCap = 'round';
      for (const [color, width] of [[INK, 28], ['#2f5d57', 19]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y); ctx.stroke(); }
      for (const side of [-1, 1]) horn(ctx, { colors: BONE }, spot(tip.x, tip.y, 10, head + side), head + side * 0.55, 36, side * 0.3, fade);
      ctx.globalAlpha = clamp(fade); ctx.beginPath(); ctx.arc(tip.x, tip.y, 19, 0, TAU); ctx.fillStyle = BONE[1]; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); ctx.globalAlpha = 1;
      if (t > 0.1 && t < 0.46) seed(act, 150, seconds, room, random => { const at = spot(from.x, from.y, far * (0.5 + random() * 0.45), head); sow(act, at.x, at.y, Math.cos(head - 1.5) * 150, Math.sin(head - 1.5) * 150, 1); });
    } },
    hydra_triple: { colors: ['#3f7d6e', '#ffffff'], matter: 'water', length: 1.4, draw(ctx, act, t, seconds, room) {
      const { from } = act, spots = act.spots.length ? act.spots : [act.aim];
      spots.forEach((at, i) => {
        const hit = 0.4 + i * 0.13, turn = from ? Math.atan2(at.y - from.y, at.x - from.x) : 0, seen = span(t, 0.02 + i * 0.08, 0.16), fade = 1 - span(t, hit + 0.3, 0.35), after = span(t, hit, 0.35);
        Feel.ring(ctx, at.x, at.y, CELL * 1.45, 5, act.colors[1], seen * (1 - span(t, hit, 0.2)));
        // La gueule s'ouvre sur le cercle annoncé, puis claque.
        jaws(ctx, act, at, 54, t < hit ? 1 - Feel.ease.in(span(t, hit - 0.09, 0.09)) : 0, turn, seen * fade);
        if (after <= 0) return;
        crest(ctx, { colors: WATER }, at, CELL * (0.7 + 0.75 * ease(after)), 9, 1 - after, t);
        if (after < 0.35) seed(act, 130, seconds, room, random => { const a = random() * TAU; sow(act, at.x, at.y, Math.cos(a) * 150, Math.sin(a) * 150 - 50, 1); });
      });
    } },
    hydra_flood: { colors: WATER, matter: 'water', length: 1.8, draw(ctx, act, t, seconds, room) {
      const { from, far } = act, k = ease(span(t, 0.15, 0.85)), reach = far * (0.25 + 0.72 * k), fade = 1 - span(t, 1.2, 0.55);
      inCells(ctx, act, () => {
        wash(ctx, act, act.colors[0], 0.22 * span(t, 0, 0.2) * fade);
        front(ctx, act, from, reach, far * 0.5, fade * 0.85 * span(t, 0.1, 0.15));
        for (let i = 0; i < 3; i++) { const own = span(t, 0.12 + i * 0.2, 0.8); if (own > 0) crest(ctx, act, from, far * (0.22 + 0.74 * ease(own)), 13 - i * 3, (1 - own * own) * (i ? 0.75 : 1), t * 2 + i); }
        // De petites vagues dans les cases déjà couvertes.
        ctx.lineCap = 'round'; ctx.strokeStyle = act.colors[1]; ctx.lineWidth = 3; ctx.globalAlpha = clamp(fade * 0.8); ctx.beginPath();
        for (const [x, y] of act.cells) { if ((x * 3 + y * 5) % 7) continue; const at = Bosses.centerOf([x, y]); if (Math.hypot(at.x - from.x, at.y - from.y) > reach) continue; const sway = Math.sin(t * 6 + x) * 5; ctx.moveTo(at.x - 18 + sway, at.y); ctx.quadraticCurveTo(at.x - 9 + sway, at.y - 9, at.x + sway, at.y); ctx.quadraticCurveTo(at.x + 9 + sway, at.y + 9, at.x + 18 + sway, at.y); }
        ctx.stroke(); ctx.globalAlpha = 1;
      });
      if (t > 0.15 && t < 1.1) seed(act, 130, seconds, room, random => { const a = random() * TAU, at = spot(from.x, from.y, reach * 0.95, a); sow(act, at.x, at.y, Math.cos(a) * 90, Math.sin(a) * 90 - 60, 1.2); });
    } },
    brisefer: { colors: HIDE, matter: 'stone', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from } = act, fade = 1 - span(t, 1.05, 0.5), open = ease(span(t, 0, 0.35));
      image(ctx, halo('#b3282d'), from.x, from.y, from.size * 1.35, fade * open * 0.7);
      // Il souffle par les naseaux et frappe trois fois du sabot.
      for (let i = 0; i < 3; i++) { const own = span(t, 0.18 + i * 0.22, 0.5); if (own > 0) Feel.ring(ctx, from.x, from.y, from.size * (0.5 + 0.95 * ease(own)), 11 * (1 - own), i % 2 ? act.colors[1] : INK, 1 - own); }
      for (let i = 0; i < 10; i++) crack(ctx, act, spot(from.x, from.y, from.size * 0.55, i * TAU / 10 + 0.2), i * TAU / 10 + 0.2, from.size * 0.5, span(t, 0.2, 0.25), fade, i);
      for (const side of [-1, 1]) horn(ctx, { colors: BONE }, spot(from.x, from.y, from.size * 0.42, -Math.PI / 2 + side * 0.75), -Math.PI / 2 + side * (1.05 - 0.55 * open), from.size * 0.8 * open, side * -0.34, fade);
      if (t < 0.9) seed(act, 110, seconds, room, random => { const side = random() < 0.5 ? -1 : 1, at = spot(from.x, from.y, from.size * 0.5, Math.PI / 2 - side * 0.5); sow(act, at.x, at.y, side * 150, 40, 1.3); });
    } },
    hydre: { colors: WATER, matter: 'water', length: 1.7, draw(ctx, act, t, seconds, room) {
      const { from } = act, fade = 1 - span(t, 1.15, 0.5), up = ease(span(t, 0.1, 0.45));
      image(ctx, halo(act.colors[0]), from.x, from.y, from.size * 1.5, fade * up * 0.6);
      for (let i = 0; i < 3; i++) { const own = span(t, 0.05 + i * 0.22, 0.75); if (own > 0) crest(ctx, act, from, from.size * (0.5 + 0.95 * ease(own)), 10, 1 - own, t * 2 + i); }
      // Trois cous se dressent, gueules ouvertes.
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * 0.95, root = spot(from.x, from.y, from.size * 0.4, a), head = spot(from.x, from.y, from.size * (0.4 + 0.75 * up), a + Math.sin(t * 5 + i * 2) * 0.07), bend = spot(from.x, from.y, from.size * 0.85, a + 0.3); ctx.globalAlpha = clamp(fade); ctx.lineCap = 'round'; for (const [color, width] of [[INK, 23], ['#2f5d57', 15]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(root.x, root.y); ctx.quadraticCurveTo(bend.x, bend.y, head.x, head.y); ctx.stroke(); } ctx.globalAlpha = 1; jaws(ctx, { colors: ['#3f7d6e', '#ffffff'] }, head, 26 * up, 0.35 + 0.35 * Math.sin(t * 9 + i), a, fade); }
      if (t < 0.9) seed(act, 110, seconds, room, random => { const a = random() * TAU, at = spot(from.x, from.y, from.size * 0.6, a); sow(act, at.x, at.y, Math.cos(a) * 120, Math.sin(a) * 120 - 80, 1.3); });
    } },
    // --- Un poteau se brise, une tête tombe, se referme ou repousse ---
    post_broken: { colors: ['#8a5f38', '#f0d5ad'], matter: 'stone', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { aim } = act, hit = 0.72, k = ease(span(t, hit, 0.45)), fade = 1 - span(t, hit + 0.4, 0.45);
      if (t < hit) return;
      for (let i = 0; i < 9; i++) { const a = i * TAU / 9 + 0.3, at = spot(aim.x, aim.y, 14 + (46 + (i * 17) % 30) * k, a); ctx.save(); ctx.translate(at.x, at.y - 26 * Math.sin(Math.PI * k)); ctx.rotate(a + k * (i % 2 ? 5 : -4)); ctx.globalAlpha = clamp(fade); ctx.beginPath(); ctx.moveTo(-15, -4); ctx.lineTo(13, -6); ctx.lineTo(18, 1); ctx.lineTo(9, 5); ctx.lineTo(-15, 4); ctx.closePath(); ctx.fillStyle = act.colors[i % 2]; ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); }
      for (let i = 0; i < 2; i++) { const own = span(t, hit + i * 0.09, 0.4); Feel.ring(ctx, aim.x, aim.y, 16 + 58 * ease(own), 10 * (1 - own), i ? act.colors[1] : INK, 1 - own); }
      if (t < hit + 0.12) seed(act, 200, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 190, Math.sin(turn) * 190 - 60, 1); });
    } },
    head_cut: { colors: ['#3f7d6e', '#ffffff'], matter: 'blood', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { aim, angle } = act, hit = 0.1, k = ease(span(t, hit, 0.5)), fade = 1 - span(t, 0.5, 0.4), at = spot(aim.x, aim.y, 46 * k, angle);
      slash(ctx, { ...act, colors: CLAW }, aim, angle + Math.PI / 2, 46, 0, span(t, 0.01, 0.1), 1 - span(t, 0.22, 0.3));
      jaws(ctx, act, { x: at.x, y: at.y - 34 * Math.sin(Math.PI * k) }, 21, 0.5, angle + k * 2.4, fade);
      if (t > hit && t < 0.28) seed(act, 170, seconds, room, random => { const turn = angle + (random() - 0.5) * 2; sow(act, aim.x, aim.y, Math.cos(turn) * 140, Math.sin(turn) * 140 - 30, 1); });
    } },
    head_sealed: { colors: ['#b0782b', '#fff0c4'], matter: 'light', length: 0.95, draw(ctx, act, t, seconds, room) {
      const { aim } = act, k = ease(span(t, 0, 0.35)), fade = 1 - span(t, 0.5, 0.42);
      Feel.ring(ctx, aim.x, aim.y, 58 - 38 * k, 6 + 4 * k, act.colors[1], fade); Feel.ring(ctx, aim.x, aim.y, 44 - 26 * k, 5, act.colors[0], fade);
      ctx.save(); ctx.translate(aim.x, aim.y); ctx.globalAlpha = clamp(fade * span(t, 0.25, 0.12)); ctx.lineCap = 'round'; for (const [color, width] of [[INK, 12], [act.colors[1], 6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(-15, -15); ctx.lineTo(15, 15); ctx.moveTo(15, -15); ctx.lineTo(-15, 15); ctx.stroke(); } ctx.restore();
      if (t < 0.35) seed(act, 100, seconds, room, random => { const turn = random() * TAU, at = spot(aim.x, aim.y, 44, turn); sow(act, at.x, at.y, -Math.cos(turn) * 100, -Math.sin(turn) * 100, 0.9); });
    } },
    head_grown: { colors: ['#3f7d6e', '#ffffff'], matter: 'poison', length: 1.15, draw(ctx, act, t, seconds, room) {
      const { aim, angle } = act, k = ease(span(t, 0.05, 0.5)), fade = 1 - span(t, 0.75, 0.35);
      image(ctx, halo(VENOM[0]), aim.x, aim.y, 60, fade * k * 0.8);
      jaws(ctx, act, spot(aim.x, aim.y, 8 * k, angle), 25 * k, 0.45 + 0.3 * Math.sin(t * 14), angle, fade);
      for (let i = 0; i < 2; i++) { const own = span(t, 0.2 + i * 0.16, 0.5); if (own > 0) Feel.ring(ctx, aim.x, aim.y, 18 + 40 * ease(own), 7 * (1 - own), i ? VENOM[1] : INK, 1 - own); }
      if (t < 0.6) seed(act, 90, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 80, Math.sin(turn) * 80 - 30, 1); });
    } },
    // --- Un objet détruit ---
    cut_seed: { colors: BLOOM, matter: 'brambles', length: 0.7, draw(ctx, act, t, seconds, room) {
      const { aim } = act, fade = 1 - span(t, 0.3, 0.38), apart = 16 * ease(span(t, 0.12, 0.35));
      for (const side of [-1, 1]) { ctx.save(); ctx.translate(aim.x + side * apart, aim.y + apart * 0.6); ctx.rotate(side * apart * 0.03); ctx.beginPath(); ctx.rect(side < 0 ? -40 : 0, -40, 40, 80); ctx.clip(); corolla(ctx, act, { x: 0, y: 0 }, 26, 0.45, fade); ctx.restore(); }
      slash(ctx, { ...act, colors: CLAW }, aim, -0.8, 42, 0, span(t, 0.02, 0.1), 1 - span(t, 0.18, 0.25));
      if (t > 0.08 && t < 0.2) seed(act, 170, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 120, Math.sin(turn) * 120, 0.9); });
    } },
    cut_echo: { colors: PALE, matter: 'arcane', length: 0.75, draw(ctx, act, t, seconds, room) {
      const { aim } = act, hit = 0.1, k = ease(span(t, hit, 0.4)), fade = 1 - span(t, 0.35, 0.38);
      dial(ctx, act, aim, 24 + 26 * k, Math.round(12 * (1 - k)), fade, -t * 5);
      for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + 0.2, at = spot(aim.x, aim.y, 6 + 42 * k, a); needle(ctx, act, at, a + k * 2, 17 * (1 - k * 0.5), 5, fade); }
      if (t > hit && t < 0.25) seed(act, 150, seconds, room, random => { const turn = random() * TAU; sow(act, aim.x, aim.y, Math.cos(turn) * 110, Math.sin(turn) * 110 + 30, 0.9); });
    } },
    brasecime: { colors: FIRE, matter: 'fire', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from } = act, fade = 1 - span(t, 0.9, 0.6);
      image(ctx, halo(act.colors[0]), from.x, from.y, from.size * (1 + ease(span(t, 0, 0.5))), fade * 0.8);
      for (let i = 0; i < 3; i++) { const own = span(t, 0.1 + i * 0.2, 0.7); Feel.ring(ctx, from.x, from.y, from.size * (0.5 + 1.1 * ease(own)), 11 * (1 - own), i % 2 ? act.colors[1] : act.colors[0], (1 - own) * (own > 0 ? 1 : 0)); }
      if (t < 1) seed(act, 100, seconds, room, random => { const at = spot(from.x, from.y, from.size * 0.55, random() * TAU); sow(act, at.x, at.y, (at.x - from.x) * 0.8, (at.y - from.y) * 0.8 - 40, 1.5); });
    } },
    basalte: { colors: RUNE, matter: 'stone', length: 1.6, draw(ctx, act, t, seconds, room) {
      const { from } = act, open = ease(span(t, 0, 0.45)), fade = 1 - span(t, 1, 0.55);
      image(ctx, halo(act.colors[0]), from.x, from.y, from.size * 1.4, fade * open * 0.6);
      turned(ctx, sigil(act.seed, act.colors), from.x, from.y, from.size * (0.5 + 0.6 * open), t * 1.4, fade);
      for (let i = 0; i < 8; i++) crack(ctx, act, spot(from.x, from.y, from.size * 0.55, i * TAU / 8), i * TAU / 8, from.size * 0.5, span(t, 0.2, 0.2), fade, i);
      if (t < 0.6) seed(act, 110, seconds, room, random => { const at = spot(from.x, from.y, from.size * 0.5, random() * TAU); sow(act, at.x, at.y, (at.x - from.x) * 1.6, (at.y - from.y) * 1.6, 1.1); });
    } }
  };
  /** Boss hors de vue : les cases que l'on voit s'éclairent, sans rien dire de l'attaque. */
  const UNSEEN = { colors: ['#b3282d', '#ffb39c'], matter: 'none', length: 0.9, draw(ctx, act, t) { ctx.globalAlpha = Math.sin(Math.PI * span(t, 0, 0.9)) * 0.6; ctx.fillStyle = act.colors[0]; ctx.fill(act.fill); ctx.globalAlpha = 1; } };

  function outline(cells) {
    const has = new Set(cells.map(Bosses.keyOf)), fill = new Path2D(), edge = new Path2D();
    for (const [x, y] of cells) {
      fill.rect(x * CELL, y * CELL, CELL, CELL);
      for (const [dx, dy, ax, ay, bx, by] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) if (!has.has(`${x + dx},${y + dy}`)) { edge.moveTo((x + ax) * CELL, (y + ay) * CELL); edge.lineTo((x + bx) * CELL, (y + by) * CELL); }
    }
    return { fill, edge };
  }
  /** Animations coupées : contour, symbole et nom, deux secondes. */
  function still(act, title) {
    return (ctx, zoom) => {
      const { from } = act, { x, y } = act.aim && !act.wide ? act.aim : from || Bosses.centerOf(act.cells[Math.floor(act.cells.length / 2)]);
      for (const [color, width] of [[INK, 9], [act.colors[1], 4]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(act.edge); }
      ctx.translate(x, y - (from ? from.size / 2 : 0));
      ctx.scale(1 / zoom, 1 / zoom);
      ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(16, -34); ctx.lineTo(-16, -34); ctx.closePath();
      ctx.fillStyle = INK; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -53); ctx.lineTo(0, -43); ctx.moveTo(0, -39); ctx.lineTo(0, -38.5); ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.stroke();
      if (!title) return;
      ctx.font = MAP_THEME.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const width = ctx.measureText(title).width + 20;
      ctx.fillStyle = INK; ctx.fillRect(-width / 2, -30, width, 26);
      ctx.fillStyle = '#ffffff'; ctx.fillText(title, 0, -16);
    };
  }
  /** Événement confirmé par le serveur, déjà réduit à ce que cet appareil a le droit de voir. */
  function play(note, { show = null, zoom = null } = {}) {
    const { type, key, attack: id0, look: own, tokenId, cells = [], safe = [], id, phase = 2, targets = [], spots = [], kind, cell } = note;
    let { from, aim, angle } = note;
    // Une tête se voit à sa place autour du pion, dans le sens de son cou.
    if (type === 'head') {
      const owner = (tacticalMapState.tokens || []).find(item => item.id === tokenId);
      if (!owner) return;
      aim = Bosses.headAt(owner, note.head); angle = Bosses.angleTo(owner, aim);
    }
    // Un boss composé par le MJ : une grande animation, à la couleur de ses dégâts, ou un geste de monstre.
    const attack = type === 'cut' ? `cut_${kind}` : type === 'post' ? 'post_broken' : type === 'head' ? `head_${note.state}` : own?.act || Bosses.attackOf(key, id0)?.act || id0;
    if (type === 'strike' && own && !ACTS[own.act]) { window.monsterFx.play({ ...note, act: own.act, matter: own.type, shape: { cross: 'disc', arena: 'ring' }[own.shape] || own.shape }, { show, zoom }); return; }
    if (!['strike', 'phase', 'cut', 'post', 'head'].includes(type) || (type === 'cut' && !cell)) return;
    const look = type === 'phase' ? ACTS[key] || ACTS.basalte : attack ? ACTS[attack] : UNSEEN, token = type === 'phase' && (tacticalMapState.tokens || []).find(item => item.id === tokenId);
    if (!look || (type === 'phase' && !token) || (type === 'strike' && !cells.length && !from)) return;
    const matter = own ? window.monsterFx.matterOf(own.type) : look.matter, colors = own ? SpellParts.colorsOf({ matter }) : key === Bosses.OWN && token ? [token.color || '#66737d', '#ffffff'] : look.colors, { length } = look, origin = token ? { x: token.x, y: token.y, size: token.size } : from, centred = ['golem_cross', 'lich_arc', 'lich_clock'].includes(attack) || (own && attack === 'hydra_triple'), focus = cell ? Bosses.centerOf(cell) : centred && aim ? Bosses.centerOf(Bosses.cellAt(aim)) : aim || (spots[0] && Bosses.centerOf(spots[0]));
    const number = [...`${id}${attack}`].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7), { fill, edge } = outline(cells), start = centred ? focus : origin;
    const act = {
      name: attack || key || '', cells, safe, from: origin, aim: focus || origin, angle: angle ?? 0, colors, matter, stuff: STUFF[matter], seed: number % 9973, random: sequence(number), grains: [], owed: 0, share: Feel.prefs().intensity,
      fill, edge, shelter: outline(safe).edge, length, spots: spots.map(Bosses.centerOf), wide: ['cone', 'line', 'ring', 'arena', 'bloom', 'echo', 'discs'].includes(own?.shape || Bosses.attackOf(key, id0)?.shape),
      far: start ? Math.max(CELL, ...cells.flatMap(([x, y]) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([cx, cy]) => Math.hypot(cx * CELL - start.x, cy * CELL - start.y)))) : 0
    };
    const frozen = still(act, type === 'phase' ? tr`Phase ${phase}` : ['cut', 'post', 'head'].includes(type) || !attack ? '' : own ? own.name : tr.given(Bosses.attackOf(key, id0).name));
    const dice = window.monsterFx.verdicts(targets, number, zoom);
    (show || window.showAct)({ ...act, length: Math.max(length, dice.length),
      // Les grains restent dans les cases touchées, sauf pour un coup sur un seul héros.
      draw(ctx, t, seconds, room) {
        if (t < length) {
          ctx.save();
          look.draw(ctx, this, t, seconds, room);
          if (this.wide || centred) ctx.clip(this.fill);
          ctx.globalAlpha = 1;
          drawGrains(ctx, this, seconds);
          ctx.restore();
          ctx.globalAlpha = 1;
        } else this.grains = [];
        dice.draw(ctx, t);
      },
      still(ctx, seen) { ctx.save(); frozen(ctx, seen); ctx.restore(); dice.still(ctx, seen); }
    });
    if (note.post && !show) play({ type: 'post', cell: note.post, id });
    if ((key || ['post', 'head'].includes(type)) && !show) window.soundBoss?.(attack || (key === Bosses.OWN ? 'basalte' : key));
  }
  return { play, tools: { front, crack, slash, seed, somewhere, inCells, outline, spot, span, INK } };
})();
