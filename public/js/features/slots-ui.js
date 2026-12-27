'use strict';

// Machine à sous : le MJ montre le résultat d'une table aléatoire, les rouleaux l'annoncent chez tout le monde.
(() => {
  const { el } = window.VttUI;
  const TURN = Math.PI * 2, WIDTH = 11.6, HEIGHT = 11.4; // unités du meuble
  const COLORS = { ink: '#14242e', deep: '#0d181f', plan: '#1f5f8b', planDeep: '#17496c', planDark: '#0f3550', pale: '#dce9ef', paper: '#ffffff', blood: '#b3282d', bloodDeep: '#7f1a1e' };
  const stage = el('dialog', null, 'slot-stage'), canvas = el('canvas'), title = el('p', null, 'slot-title');
  const shown = el('div', null, 'slot-ticket'), text = el('p');
  stage.setAttribute('aria-label', tr('Machine à sous'));
  canvas.setAttribute('aria-hidden', 'true'); // le résultat est écrit, annoncé et inscrit au journal
  shown.append(text);
  stage.append(canvas, title, shown);
  document.body.append(stage);
  const ctx = canvas.getContext('2d');

  let scene = null, loop = 0;
  const waiting = new Map(); // tirage → ce qui attend l'arrêt des rouleaux
  /** Exécute `action` quand ce tirage est révélé sur cet appareil ; tout de suite s'il l'est déjà. */
  window.afterSpin = (id, action) => { if (waiting.has(id)) waiting.get(id).push(action); else action(); };
  function reveal(id) {
    const actions = waiting.get(id) || [];
    waiting.delete(id);
    for (const action of actions) action();
  }

  const smooth = (from, to, x) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
  const shape = (points, color) => { ctx.beginPath(); for (const [x, y] of points) ctx.lineTo(x, y); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); };
  const box = (x, y, w, h, color, radius = 0) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = color; ctx.fill(); };
  const dot = (x, y, r, color) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TURN); ctx.fillStyle = color; ctx.fill(); };
  /** Texte centré, réduit s'il dépasse. La police se fixe en grand puis se réduit : un corps de 1 px n'existe pas. */
  function write(text, x, y, size, color, max, family = 'Federo') {
    ctx.save();
    ctx.translate(x, y);
    ctx.font = `100px "${family}", serif`;
    const scale = Math.min(size / 100, max / ctx.measureText(text).width);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 6);
    ctx.restore();
  }
  // Rouleaux : trois cylindres vus de face.
  const REEL = { x: 1.15, y: 3.05, w: 2.3, h: 4.3, gap: 0.2 }, CELL = 0.66, ROUND = 2.45; // CELL : angle d'une case
  const TINT = { sword: COLORS.ink, skull: COLORS.ink, crown: COLORS.plan, potion: COLORS.blood, dragon: COLORS.blood, key: COLORS.plan, shield: COLORS.plan, moon: COLORS.ink };
  function reelAt(i, time, won) {
    const reel = scene.machine.reels[i], x = REEL.x + i * (REEL.w + REEL.gap), middle = REEL.y + REEL.h / 2, at = reel.position(time);
    const speed = Math.abs(at - reel.position(time - 1 / 60)), smears = speed > 0.12 ? 4 : 1; // flou de vitesse
    ctx.save();
    ctx.beginPath(); ctx.rect(x, REEL.y, REEL.w, REEL.h); ctx.clip();
    ctx.fillStyle = COLORS.paper; ctx.fillRect(x, REEL.y, REEL.w, REEL.h);
    if (won > 0) { ctx.globalAlpha = won; ctx.fillStyle = COLORS.pale; ctx.fillRect(x, middle - 0.85, REEL.w, 1.7); ctx.globalAlpha = 1; }
    for (let s = 0; s < smears; s++) {
      const shown = at - s * speed / smears;
      ctx.globalAlpha = smears > 1 ? 0.34 : 1;
      for (let index = Math.floor(shown) - 2; index <= Math.ceil(shown) + 2; index++) {
        const angle = (shown - index) * CELL;
        if (Math.abs(angle) > 1.35) continue;
        const cell = reel.cell(index), beat = won && index === reel.final ? 1 + 0.08 * won * Math.sin(Math.max(0, time - scene.machine.duration) * 7) : 1;
        ctx.save();
        ctx.translate(x + REEL.w / 2, middle + Math.sin(angle) * ROUND);
        ctx.scale(beat, Math.cos(angle) * beat);
        if (cell.symbol) Icons.draw(ctx, cell.symbol, 0, 0, 1.15, TINT[cell.symbol]);
        else write(String(cell.number), 0, 0, 1.75, index === reel.final ? COLORS.blood : COLORS.ink, REEL.w - 0.35);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    // Le cylindre fuit vers le haut et le bas.
    const shade = ctx.createLinearGradient(0, REEL.y, 0, REEL.y + REEL.h);
    for (const [stop, alpha] of [[0, 0.85], [0.24, 0.2], [0.42, 0], [0.58, 0], [0.76, 0.2], [1, 0.85]]) shade.addColorStop(stop, `rgb(13 24 31 / ${alpha})`);
    ctx.fillStyle = shade; ctx.fillRect(x, REEL.y, REEL.w, REEL.h);
    ctx.restore();
  }
  function paint(time, still) {
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    const { machine } = scene, rest = time - machine.duration, pull = still ? 0 : SlotMachine.lever(time);
    const unit = Math.min(width * 0.94 / WIDTH, height * (scene.spin.text.length > 160 ? 0.5 : 0.64) / HEIGHT), top = Math.max(height * 0.07, title.offsetTop + title.offsetHeight + unit * 0.3);
    // Le meuble arrive du bas, puis tremble à chaque arrêt de rouleau.
    const rise = still ? 0 : (1 - smooth(-0.35, 0.12, time)) * height, hit = still ? 0 : Math.max(0, ...machine.reels.map(({ stop }) => time > stop - 0.3 ? Math.exp(-(time - stop + 0.3) * 11) : 0));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate((width - (WIDTH - 1) * unit) / 2 - 0.25 * unit, top + rise + hit * unit * 0.09);
    ctx.scale(unit, unit);
    slot(top + 10.45 * unit, unit);
    const won = still ? 1 : smooth(0, 0.3, rest), glow = still || rest > 0;

    // Flanc droit et levier.
    shape([[9.6, 1.4], [10.2, 1.05], [10.2, 10.9], [9.6, 11.3]], COLORS.planDark);
    box(9.95, 5.7, 0.62, 1.5, COLORS.ink, 0.16);
    const angle = -Math.PI / 2 + 0.12 + pull * 1.9, px = 10.32, py = 6.45, reach = 3.1 * (1 - 0.25 * Math.sin(Math.max(0, Math.min(1, pull)) * Math.PI)), kx = px + Math.cos(angle) * reach * 0.3, ky = py + Math.sin(angle) * reach;
    ctx.lineCap = 'round';
    for (const [w, color] of [[0.42, COLORS.ink], [0.24, COLORS.pale]]) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(kx, ky); ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke(); }
    dot(px, py, 0.34, COLORS.ink); dot(px, py, 0.2, COLORS.pale);
    dot(kx, ky, 0.56, COLORS.ink); dot(kx, ky, 0.46, COLORS.blood); dot(kx - 0.14, ky - 0.15, 0.13, COLORS.paper);

    // Meuble.
    box(0, 1.4, 9.6, 9.9, COLORS.ink, 0.25);
    box(0.12, 1.52, 9.36, 9.66, COLORS.plan, 0.18);
    // Fronton en arche, avec ses ampoules.
    const arch = grow => { ctx.beginPath(); ctx.moveTo(-0.25 - grow, 2.45 + grow); ctx.lineTo(-0.25 - grow, 1.2); ctx.quadraticCurveTo(4.8, -1.15 - grow * 2, 9.85 + grow, 1.2); ctx.lineTo(9.85 + grow, 2.45 + grow); ctx.closePath(); };
    arch(0.12); ctx.fillStyle = COLORS.ink; ctx.fill();
    arch(0); ctx.fillStyle = COLORS.blood; ctx.fill();
    write('Bleu Donjon', 4.8, 1.45, 1.25, COLORS.paper, 6.6);
    const bulb = (x, y, i) => {
      const wave = still ? 1 : glow ? 0.35 + 0.65 * ((Math.floor(rest * 6) + i) % 2) : 0.15 + 0.85 * Math.max(0, Math.cos(i * 0.9 - time * 9)) ** 2;
      ctx.globalAlpha = wave * 0.35; dot(x, y, 0.26, COLORS.paper);
      ctx.globalAlpha = 1; dot(x, y, 0.13, COLORS.ink); ctx.globalAlpha = 0.3 + wave * 0.7; dot(x, y, 0.1, COLORS.paper); ctx.globalAlpha = 1;
    };
    for (let i = 0; i <= 16; i++) { const t = i / 16, x = -0.02 + 9.64 * t; bulb(x, (1 - t) ** 2 * 1.35 + 2 * t * (1 - t) * -0.92 + t ** 2 * 1.35, i); }
    for (let i = 0; i < 7; i++) { bulb(0.47, 3.15 + i * 0.68, 17 + i); bulb(9.13, 3.15 + i * 0.68, 40 - i); }

    // Fenêtre des rouleaux.
    box(0.85, 2.75, 7.9, 4.9, COLORS.paper, 0.1); box(0.95, 2.85, 7.7, 4.7, COLORS.ink, 0.06);
    for (let i = 0; i < SlotMachine.REELS; i++) reelAt(i, time, won);
    const line = REEL.y + REEL.h / 2;
    if (won) { ctx.globalAlpha = won; ctx.lineWidth = 0.12; ctx.strokeStyle = COLORS.blood; ctx.strokeRect(REEL.x - 0.06, line - 0.9, 7.42, 1.8); ctx.globalAlpha = 1; }
    for (const [x, way] of [[0.86, 1], [8.74, -1]]) { shape([[x, line - 0.38], [x + way * 0.5, line], [x, line + 0.38]], COLORS.ink); shape([[x, line - 0.27], [x + way * 0.36, line], [x, line + 0.27]], COLORS.blood); }

    // Pupitre : trois touches qui s'allument à l'arrêt de leur rouleau, et la fente du ticket.
    shape([[0.12, 7.95], [9.48, 7.95], [9.85, 9.2], [-0.25, 9.2]], COLORS.ink); shape([[0.3, 8.07], [9.3, 8.07], [9.6, 9.08], [0, 9.08]], COLORS.planDeep);
    machine.reels.forEach(({ stop }, i) => { const x = REEL.x + i * (REEL.w + REEL.gap) + 0.3, lit = still || time >= stop - 0.3; box(x, 8.26, 1.7, 0.62, COLORS.ink, 0.12); box(x + 0.07, lit ? 8.35 : 8.27, 1.56, 0.46, lit ? COLORS.paper : COLORS.blood, 0.09); });
    box(-0.12, 9.2, 9.84, 0.2, COLORS.ink);
    box(1, 10, 7.6, 0.78, COLORS.ink, 0.12); box(1.2, 10.3, 7.2, 0.2, COLORS.deep, 0.08);
    for (const x of [0.55, 9.05]) { dot(x, 10.4, 0.2, COLORS.ink); dot(x, 10.4, 0.13, COLORS.pale); }

    if (!still && rest > 0) coins(rest);
  }
  /** Gerbe de pièces au moment où tout s'aligne. */
  function coins(rest) {
    for (const { x, vx, vy, size, spin, wait } of scene.coins) {
      const t = rest - wait;
      if (t < 0 || t > 2.6) continue;
      const cx = x + vx * t, cy = 2.4 - vy * t + 9 * t * t, flat = Math.abs(Math.cos(spin * t));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(Math.max(0.12, flat), 1);
      dot(0, 0, size, COLORS.ink); dot(0, 0, size * 0.86, COLORS.pale); dot(0, 0, size * 0.62, COLORS.plan); dot(0, 0, size * 0.42, COLORS.pale);
      ctx.restore();
    }
  }
  /** Le ticket sort de la fente du meuble. */
  function slot(y, unit) {
    shown.style.top = `${Math.round(y)}px`;
    // À la largeur de la fente ; plus large seulement si le résultat est long.
    shown.style.width = `${Math.round(Math.min(canvas.clientWidth * 0.94, Math.max(unit * 7, scene.spin.text.length > 160 ? 620 : 0)))}px`;
  }

  function land() {
    scene.landed = true;
    text.textContent = scene.spin.text;
    stage.classList.add('is-landed');
    reveal(scene.spin.id);
  }
  function finish() {
    if (!scene) return;
    const { spin } = scene;
    cancelAnimationFrame(loop);
    clearTimeout(scene.timer);
    scene = null; loop = 0;
    if (stage.hasAttribute('popover')) { if (stage.matches(':popover-open')) stage.hidePopover(); } else if (stage.open) stage.close();
    reveal(spin.id);
  }
  function frame(now) {
    if (!scene) return;
    const time = (now - scene.started) / 1000, rest = time - scene.machine.duration;
    if (rest >= 0 && !scene.landed) land();
    if (rest > scene.hold) return finish();
    stage.style.opacity = 1 - smooth(scene.hold - 0.3, scene.hold, rest);
    paint(time, false);
    loop = requestAnimationFrame(frame);
  }
  function play(spin) {
    finish();
    const moving = window.motionAllowed(), some = (from, to) => from + Math.random() * (to - from);
    // Le temps de lire, plus long pour un long résultat.
    scene = { spin, machine: SlotMachine.machine(spin), started: performance.now() + 350, landed: false,
      coins: Array.from({ length: 26 }, () => ({ x: some(2, 7.6), vx: some(-4, 4), vy: some(7, 12), size: some(0.28, 0.42), spin: some(5, 11), wait: some(0, 0.35) })), hold: Math.min(16, 4.5 + spin.text.length * 0.05) };
    title.textContent = spin.title;
    text.textContent = '';
    stage.className = `slot-stage${spin.text.length > 160 ? ' is-long' : ''}`;
    stage.style.opacity = 1;
    // Au-dessus des fenêtres ouvertes, sans jamais prendre un appui.
    if (stage.showPopover) { stage.setAttribute('popover', 'manual'); stage.showPopover(); } else stage.show();
    if (!moving) {
      paint(scene.machine.duration + 20, true);
      land();
      scene.timer = setTimeout(finish, scene.hold * 1000);
      return;
    }
    window.soundSlots(scene.machine);
    loop = requestAnimationFrame(frame);
  }

  socket.on('table:spin', spin => {
    if (!CURRENT_ROOM) return;
    waiting.set(spin.id, []);
    // Page en arrière-plan : le résultat est au journal, sans animation à rattraper. Le message suit cet événement.
    if (document.hidden) return setTimeout(() => reveal(spin.id));
    document.fonts.load('100px Federo').catch(() => {}).then(() => waiting.has(spin.id) && play(spin));
  });
  document.addEventListener('pointerdown', () => { if (scene?.landed) finish(); }, true);
  document.addEventListener('keydown', event => { if (scene?.landed && event.key === 'Escape') { finish(); event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
  window.addEventListener('motion-changed', () => { if (scene && !scene.landed && !window.motionAllowed()) play(scene.spin); });
  window.addEventListener('resize', () => { if (scene && !loop) paint(scene.machine.duration + 20, true); });

  /** Pour les tests et le diagnostic. */
  window.slotStatus = () => scene && { landed: scene.landed, moving: Boolean(loop), line: scene.machine.reels.map(reel => reel.cell(Math.round(reel.position((performance.now() - scene.started) / 1000)))), title: scene.spin.title };
})();
