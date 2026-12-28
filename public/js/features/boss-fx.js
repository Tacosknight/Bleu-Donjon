'use strict';

// Attaques de boss : dix animations et deux changements de phase, tracés par le code sur le canevas des sorts.
// L'image remplit exactement les cases touchées : ce que l'on voit est ce que le serveur a compté.
window.bossFx = (() => {
  const { TAU, CELL, clamp, ease, rgba, sequence, halo, image, strand, sigil, turned, sow, drawGrains, STUFF } = window.SpellFx.tools, Feel = window.GameFeel;
  const FIRE = ['#d9480f', '#ffd166'], CLAW = ['#b4532a', '#fff1c9'], DUST = ['#8a6f55', '#e8d9c0'], WIND = ['#5b7f95', '#ffffff'], STONE = ['#66737d', '#9ff0e2'], RUNE = ['#0f8f83', '#b8fff2'];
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
    const { type, key, attack: id0, look: own, tokenId, cells = [], safe = [], from, aim, angle, id, phase = 2, targets = [] } = note;
    // Un boss composé par le MJ : une grande animation, à la couleur de ses dégâts, ou un geste de monstre.
    const attack = own?.act || id0;
    if (type === 'strike' && own && !ACTS[own.act]) { window.monsterFx.play({ ...note, act: own.act, matter: own.type, shape: { cross: 'disc', arena: 'ring' }[own.shape] || own.shape }, { show, zoom }); return; }
    if (type !== 'strike' && type !== 'phase') return;
    const look = type === 'phase' ? ACTS[key] || ACTS.basalte : attack ? ACTS[attack] : UNSEEN, token = type === 'phase' && (tacticalMapState.tokens || []).find(item => item.id === tokenId);
    if (!look || (type === 'phase' && !token) || (type === 'strike' && !cells.length && !from)) return;
    const matter = own ? window.monsterFx.matterOf(own.type) : look.matter, colors = own ? SpellParts.colorsOf({ matter }) : key === Bosses.OWN && token ? [token.color || '#66737d', '#ffffff'] : look.colors, { length } = look, origin = token ? { x: token.x, y: token.y, size: token.size } : from, focus = attack === 'golem_cross' && aim ? Bosses.centerOf(Bosses.cellAt(aim)) : aim;
    const number = [...`${id}${attack}`].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7), { fill, edge } = outline(cells), start = attack === 'golem_cross' ? focus : origin;
    const act = {
      name: attack || key || '', cells, safe, from: origin, aim: focus || origin, angle: angle ?? 0, colors, matter, stuff: STUFF[matter], seed: number % 9973, random: sequence(number), grains: [], owed: 0, share: Feel.prefs().intensity,
      fill, edge, shelter: outline(safe).edge, length, wide: ['cone', 'line', 'ring', 'arena'].includes(own?.shape || Bosses.attackOf(key, attack)?.shape),
      far: start ? Math.max(CELL, ...cells.flatMap(([x, y]) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([cx, cy]) => Math.hypot(cx * CELL - start.x, cy * CELL - start.y)))) : 0
    };
    const frozen = still(act, type === 'phase' ? tr`Phase ${phase}` : own ? own.name : attack ? tr.given(Bosses.attackOf(key, attack).name) : '');
    const dice = window.monsterFx.verdicts(targets, number, zoom);
    (show || window.showAct)({ ...act, length: Math.max(length, dice.length),
      // Les grains restent dans les cases touchées, sauf pour un coup sur un seul héros.
      draw(ctx, t, seconds, room) {
        if (t < length) {
          ctx.save();
          look.draw(ctx, this, t, seconds, room);
          if (this.wide || attack === 'golem_cross') ctx.clip(this.fill);
          ctx.globalAlpha = 1;
          drawGrains(ctx, this, seconds);
          ctx.restore();
          ctx.globalAlpha = 1;
        } else this.grains = [];
        dice.draw(ctx, t);
      },
      still(ctx, seen) { ctx.save(); frozen(ctx, seen); ctx.restore(); dice.still(ctx, seen); }
    });
    if (key && !show) window.soundBoss?.(attack || (key === Bosses.OWN ? 'basalte' : key));
  }
  return { play, tools: { front, crack, slash, seed, somewhere, inCells, outline, spot, span, INK } };
})();
