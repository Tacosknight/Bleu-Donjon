'use strict';

// Météo de la scène. Elle a son propre canevas, au-dessus de la carte : l'animer ne redessine jamais la carte.
(() => {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.className = 'weather';
  canvas.setAttribute('aria-hidden', 'true');
  const mapCanvas = document.getElementById('tactical-map-canvas');
  mapCanvas.after(canvas);
  const FRAME = 32; // 30 images par seconde suffisent, et ménagent la batterie
  const LIMIT = { rain: 420, snow: 300, mist: 16 };

  let kind = 'none', strength = 2, drops = [], loop = 0, before = 0, density = 1, late = 0, frames = 0;
  const random = (from, to) => from + Math.random() * (to - from);
  const shown = () => Boolean(CURRENT_ROOM && CURRENT_ROLE) && kind !== 'none' && canvas.clientWidth > 0;

  /** Un nuage flou, dessiné une seule fois. */
  const puff = document.createElement('canvas');
  puff.width = puff.height = 128;
  {
    const paint = puff.getContext('2d'), shade = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, alpha] of [[0, 1], [0.4, 0.62], [0.75, 0.16], [1, 0]]) shade.addColorStop(at, `rgba(226,234,238,${alpha})`);
    paint.fillStyle = shade;
    paint.fillRect(0, 0, 128, 128);
  }

  // Positions entre 0 et 1 : elles survivent à un changement de taille.
  function sow() {
    const area = canvas.clientWidth * canvas.clientHeight;
    const wanted = kind === 'mist' ? 5 + strength * 3 : area / (kind === 'rain' ? 4200 : 6500) * strength;
    const count = Math.round(Math.min(LIMIT[kind], wanted) * density);
    drops = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), depth: random(0.45, 1), sway: random(0, 6.3), size: random(0.7, 1.3) }));
  }
  function resize() {
    // La brume est floue par nature : un quart de la définition suffit.
    const scale = kind === 'mist' ? 0.25 : 1;
    const width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    return scale;
  }
  function draw(seconds) {
    const scale = resize(), w = canvas.width / scale, h = canvas.height / scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    // Il ne pleut que sur la carte, pas autour.
    const world = getMapWorldDimensions(), { x, y, zoom } = mapCamera;
    ctx.beginPath();
    ctx.rect(x, y, world.w * zoom, world.h * zoom);
    ctx.clip();
    if (kind !== 'mist') { ctx.fillStyle = `rgba(20,36,46,${0.05 + strength * 0.04})`; ctx.fillRect(0, 0, w, h); }
    if (kind === 'rain') {
      ctx.strokeStyle = 'rgba(214,230,240,0.6)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (const drop of drops) {
        drop.y += seconds * 900 * drop.depth / h;
        drop.x -= seconds * 160 * drop.depth / w;
        if (drop.y > 1) { drop.y -= 1.05; drop.x = Math.random() * 1.15; }
        const length = 20 * drop.depth, px = drop.x * w, py = drop.y * h;
        ctx.moveTo(px, py);
        ctx.lineTo(px + length * 0.18, py - length);
      }
      ctx.stroke();
    } else if (kind === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      for (const flake of drops) {
        flake.sway += seconds * 1.4;
        flake.y += seconds * 70 * flake.depth / h;
        flake.x += Math.sin(flake.sway) * seconds * 22 / w;
        if (flake.y > 1.02) { flake.y = -0.02; flake.x = Math.random(); }
        const px = flake.x * w, py = flake.y * h, r = 2.4 * flake.depth * flake.size;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, 6.3);
      }
      ctx.fill();
    } else {
      const size = Math.max(w, h) * 0.75;
      for (const cloud of drops) {
        cloud.x += seconds * 0.014 * cloud.depth;
        if (cloud.x > 1.35) cloud.x = -0.35;
        ctx.globalAlpha = (0.1 + strength * 0.07) * cloud.depth;
        ctx.drawImage(puff, cloud.x * w - size / 2, cloud.y * h - size * 0.3, size * cloud.size, size * 0.6);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  function tick(now) {
    loop = 0;
    if (!shown() || !window.motionAllowed() || document.hidden) return;
    loop = requestAnimationFrame(tick);
    const since = now - before;
    if (since < FRAME - 4) return;
    before = now;
    // Appareil à la peine : moins de gouttes plutôt qu'une carte saccadée.
    if (since < 1000) {
      frames++;
      if (since > 55) late++;
      if (frames >= 45) { if (late > 15 && density > 0.25) { density *= 0.6; sow(); } frames = late = 0; }
    }
    draw(Math.min(since, 80) / 1000);
  }
  /** Lance, arrête ou fige la météo selon la scène, la vue et les réglages de cet appareil. */
  function refresh() {
    const visible = kind !== 'none' && Boolean(CURRENT_ROOM);
    canvas.classList.toggle('hidden', !visible);
    if (!visible || !canvas.clientWidth) return;
    if (!drops.length) sow();
    if (window.motionAllowed()) { if (!loop && !document.hidden) loop = requestAnimationFrame(tick); }
    else draw(0);
  }
  window.renderWeather = () => {
    const next = tacticalMapState.weather || { kind: 'none', strength: 2 };
    if (next.kind === kind && next.strength === strength) return;
    ({ kind, strength } = next);
    drops = [];
    refresh();
  };
  // Immobile, elle suit quand même la carte quand on la déplace.
  window.onMapDrawn = () => { if (shown() && !window.motionAllowed()) draw(0); };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('motion-changed', refresh);
  new ResizeObserver(() => { if (kind !== 'none') { drops = []; refresh(); } }).observe(mapCanvas);
  /** Pour les tests et le diagnostic. */
  window.weatherStatus = () => ({ kind, strength, moving: Boolean(loop), drops: drops.length, density });
})();
