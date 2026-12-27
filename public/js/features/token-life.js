'use strict';

// Pions vivants : un coup, un soin, un état ou une chute se voit sur le pion.
// Tout se lit dans l'état déjà reçu par cet appareil : il n'apprend rien de plus.
(() => {
  const LASTS = { hit: 650, heal: 900, condition: 1100, fall: 700 };
  const TILT = { fallen: Math.PI / 2, prone: Math.PI / 3 };
  let known = new Map(), table = null, reactions = [], loop = 0;

  const isFallen = token => token.maxHp > 0 && typeof token.hp === 'number' && token.hp <= 0;
  const read = token => ({ hp: token.maxHp > 0 && typeof token.hp === 'number' ? token.hp : null, conditions: getTokenConditions(token).map(condition => condition?.id) });
  function run() {
    loop = 0;
    const now = performance.now();
    reactions = reactions.filter(item => now - item.at < LASTS[item.kind]);
    requestMapRender();
    if (reactions.length) loop = requestAnimationFrame(run);
  }
  window.followTokens = () => {
    const now = `${CURRENT_ROOM}|${CURRENT_EPOCH}|${tacticalMapState.activeSceneId}`, same = now === table, next = new Map(), at = performance.now();
    for (const token of tacticalMapState.tokens || []) {
      const current = read(token), before = same && known.get(token.id);
      next.set(token.id, current);
      if (!before) continue;
      const add = (kind, more) => reactions.push({ id: token.id, kind, at, ...more });
      if (before.hp !== null && current.hp !== null && before.hp !== current.hp) {
        const delta = current.hp - before.hp;
        add(delta < 0 ? 'hit' : 'heal', { delta });
        if (before.hp > 0 && current.hp <= 0) add('fall');
      }
      const gained = getTokenConditions(token).filter(condition => condition && !before.conditions.includes(condition.id));
      if (gained.length) add('condition', { condition: gained[0] });
    }
    known = next;
    table = now;
    // Animations coupées : la pose suffit, aucun mouvement.
    if (!window.motionAllowed()) reactions = [];
    if (reactions.length > 40) reactions = reactions.slice(-40);
    if (reactions.length && !loop) loop = requestAnimationFrame(run);
  };
  const share = (id, kind) => { const item = reactions.find(one => one.id === id && one.kind === kind); return item && { ...item, k: Math.min(1, Math.max(0, (performance.now() - item.at) / LASTS[kind])) }; };

  /** Pose du corps : penché à terre, couché à 0 PV, secoué par un coup. À entourer de save et restore. */
  window.poseToken = (ctx, token) => {
    const hit = share(token.id, 'hit'), fall = share(token.id, 'fall');
    let angle = isFallen(token) ? TILT.fallen : hasTokenCondition(token, 'prone') ? TILT.prone : 0;
    // Il bascule, dépasse un peu, puis se pose.
    if (fall) angle *= fall.k < 0.7 ? (fall.k / 0.7) ** 2 * 1.12 : 1.12 - (fall.k - 0.7) / 0.3 * 0.12;
    const shake = hit ? Math.sin(hit.k * 38) * 6 * (1 - hit.k) : 0;
    if (!angle && !shake) return;
    ctx.translate(token.x + shake, token.y);
    ctx.rotate(angle);
    ctx.translate(-token.x, -token.y);
  };
  /** Voile du corps, dans la même pose. */
  window.shadeToken = (ctx, token, radius) => {
    const veil = (color, alpha) => { if (alpha <= 0) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(token.x, token.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore(); };
    if (isFallen(token)) veil(MAP_THEME.ink, 0.62);
    const hit = share(token.id, 'hit'), heal = share(token.id, 'heal');
    if (hit) veil(MAP_THEME.danger, 0.75 * (1 - hit.k));
    if (heal) veil('#ffffff', 0.55 * Math.sin(heal.k * Math.PI));
  };
  /** Par-dessus le pion : anneau de soin, état gagné, points gagnés ou perdus. */
  window.drawTokenLife = (ctx, token, radius) => {
    const ring = (size, color, alpha, width) => { ctx.save(); ctx.globalAlpha *= Math.max(0, alpha); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(token.x, token.y, size, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); };
    const heal = share(token.id, 'heal'), gained = share(token.id, 'condition'), change = share(token.id, 'hit') || heal;
    if (heal) { ring(radius + 4 + heal.k * 22, '#3f8a4a', 1 - heal.k, 5); ring(radius + heal.k * 12, '#ffffff', 1 - heal.k, 2.5); }
    if (gained) {
      const { condition, k } = gained, up = radius + 14 + k * 20, alpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      ring(radius + 3 + k * 16, MAP_THEME.ink, (1 - k) * 0.9, 4);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.beginPath();
      ctx.arc(token.x, token.y - up, 15, 0, Math.PI * 2);
      ctx.fillStyle = MAP_THEME.ink;
      ctx.fill();
      Icons.draw(ctx, conditionIcon(condition), token.x, token.y - up, 21, MAP_THEME.line);
      ctx.restore();
    }
    // Un nombre ne s'affiche que là où les barres de PV sont déjà montrées.
    if (change && campaignSettings.hpBars) {
      const { k, delta } = change, scale = Math.min(2, Math.max(0.8, 1 / mapCamera.zoom));
      ctx.save();
      ctx.globalAlpha *= k < 0.6 ? 1 : (1 - k) / 0.4;
      ctx.translate(token.x + radius * 0.7, token.y - radius * 0.5 - k * 26);
      ctx.scale(scale, scale);
      ctx.font = '700 22px "Hanken Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = MAP_THEME.ink;
      const text = delta < 0 ? `−${-delta}` : `+${delta}`;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = delta < 0 ? '#ff9a92' : '#b8f0b4';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  };
  window.addEventListener('motion-changed', () => { reactions = []; requestMapRender(); });
  /** Pour les tests et le diagnostic. */
  window.tokenLife = () => ({ reactions: reactions.map(({ id, kind, delta }) => ({ id, kind, delta })), moving: Boolean(loop) });
})();
