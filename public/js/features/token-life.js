'use strict';

// Pions vivants : coup, soin, état, chute, déplacement ou apparition se voient sur le pion.
// Tout se lit dans l'état déjà reçu par cet appareil : il n'apprend rien de plus.
(() => {
  const Feel = window.GameFeel;
  const LASTS = { hit: 850, heal: 900, condition: 1100, lost: 450, fall: 700, appear: 300, turn: 480, choice: 160, shape: 600, lunge: 520 };
  const TILT = { fallen: Math.PI / 2, prone: Math.PI / 3 };
  const HEAVY = 0.4; // part des PV perdue d'un coup
  const DOOR = 280, STILL = 1600; // ms
  let known = new Map(), table = null, reactions = [], loop = 0, until = 0;
  const share = () => Feel.prefs().intensity;

  const isFallen = token => { const { hp, maxHp } = vitalsOf(token); return maxHp > 0 && typeof hp === 'number' && hp <= 0; };
  const lifeOf = token => { const { hp, maxHp } = vitalsOf(token); return maxHp > 0 && typeof hp === 'number' ? hp : null; };
  const lookOf = ({ name, icon, color, imageUrl, size }) => ({ name, icon, color, imageUrl, size });
  /** Autre nom et autre allure d'un coup : une métamorphose, ou sa fin. Une forme secrète ne se dit pas autrement. */
  const reshaped = (from, to) => from.name !== to.name && ['icon', 'color', 'imageUrl', 'size'].some(key => (from[key] ?? null) !== (to[key] ?? null));
  const read = token => ({ hp: lifeOf(token), look: lookOf(token), conditions: getTokenConditions(token).filter(Boolean) });
  function run() {
    loop = 0;
    const now = performance.now();
    reactions = reactions.filter(item => now - item.at < LASTS[item.kind]);
    requestMapRender();
    if (reactions.length || now < until) loop = requestAnimationFrame(run);
  }
  /** Garde la carte en mouvement pendant ce temps. */
  const stir = ms => { until = Math.max(until, performance.now() + ms); if (!loop) loop = requestAnimationFrame(run); };
  /** Direction du coup : depuis le pion dont c'est le tour, s'il est sur cette carte. Sinon, inconnue. */
  function angleTo(token) {
    const turn = tacticalMapState.currentTurn, from = turn && (tacticalMapState.tokens || []).find(item => isTurnOfToken(turn, item));
    if (!from || from.id === token.id || !isTokenVisibleToCurrentClient(from)) return null;
    return Math.atan2(token.y - from.y, token.x - from.x);
  }
  const radiusOf = token => (token.size || 40) / 2;
  let stills = []; // animations coupées : seulement le chiffre, sans bouger

  window.followTokens = () => {
    const now = `${CURRENT_ROOM}|${CURRENT_EPOCH}|${tacticalMapState.activeSceneId}`, same = now === table, next = new Map(), at = performance.now(), moving = window.motionAllowed();
    if (!same) { reactions = []; stills = []; places.clear(); doors.clear(); }
    for (const token of tacticalMapState.tokens || []) {
      const current = read(token), before = same && known.get(token.id);
      next.set(token.id, current);
      const add = (kind, more) => reactions.push({ id: token.id, kind, at, ...more });
      if (!before) { if (same) add('appear'); continue; }
      const seen = isTokenVisibleToCurrentClient(token), seed = Math.abs(Math.round(token.x * 7 + token.y * 13 + (current.hp || 0) * 31)) + 1;
      const strike = (kind, more) => seen && window.showBlow({ kind, x: token.x, y: token.y, radius: radiusOf(token), seed, where: () => tokenPlace(token.id), ...more });
      if (reshaped(before.look, current.look)) {
        // Les PV changent avec la forme : ce n'est ni un coup, ni un soin.
        add('shape', { from: before.look });
        strike('pulse', { radius: radiusOf(token) * 1.5 });
        if (seen) window.soundStrike('shape');
        if (before.hp > 0 && current.hp !== null && current.hp <= 0) add('fall');
      } else if (before.hp !== null && current.hp !== null && before.hp !== current.hp) {
        const delta = current.hp - before.hp;
        if (!moving) { stills.push({ id: token.id, delta, at }); setTimeout(requestMapRender, STILL + 30); }
        if (delta < 0) {
          // Un sort vient de toucher ce pion : son contact suffit, il reste le chiffre et le voile.
          const twice = window.spellReached(token.x, token.y), angle = twice ? null : angleTo(token), heavy = !twice && campaignSettings.hpBars && -delta >= vitalsOf(token).maxHp * HEAVY;
          add('hit', { delta, angle, heavy, twice });
          if (!twice) { strike('hit', { angle, heavy }); if (seen) window.soundStrike('hit', heavy); }
          if (!twice && seen && heavy && moving && onScreen(token)) { Feel.shake(at + Feel.CONTACT * 1000); stir(350); }
        } else {
          const twice = window.spellReached(token.x, token.y);
          add('heal', { delta, twice });
          if (!twice) { strike('heal'); if (seen) window.soundStrike('heal'); }
        }
        if (before.hp > 0 && current.hp <= 0) { add('fall'); strike('fall'); }
      }
      const gained = current.conditions.find(condition => !before.conditions.some(one => one.id === condition.id)), lost = before.conditions.find(condition => !current.conditions.some(one => one.id === condition.id));
      if (gained) add('condition', { condition: gained });
      if (lost) add('lost', { condition: lost });
    }
    for (const id of places.keys()) if (!next.has(id)) places.delete(id);
    followTurn(same, at);
    followThings(same, at);
    known = next;
    table = now;
    // Animations coupées : la pose suffit, aucun mouvement.
    if (!moving) reactions = [];
    if (reactions.length > 40) reactions = reactions.slice(-40);
    if (reactions.length && !loop) loop = requestAnimationFrame(run);
    window.dispatchEvent(new Event('tokens'));
  };
  const onScreen = ({ x, y }) => { const px = x * mapCamera.zoom + mapCamera.x, py = y * mapCamera.zoom + mapCamera.y; return px > 0 && py > 0 && px < mapCanvas.clientWidth && py < mapCanvas.clientHeight; };

  // --- Tour, objets, pièges et portes ----------------------------------------------------------------
  let turnId = null, things = new Map(), openDoors = new Map();
  const doors = new Map(); // mur → instant où il a commencé à s'ouvrir ou se fermer
  function followTurn(same, at) {
    const turn = tacticalMapState.currentTurn, token = turn && (tacticalMapState.tokens || []).find(item => isTurnOfToken(turn, item)), id = turn ? `${token?.id ?? turn.id ?? turn.slot}|${turn.round}` : null;
    if (same && id !== turnId && token) reactions.push({ id: token.id, kind: 'turn', at });
    turnId = id;
  }
  function followThings(same, at) {
    const next = new Map(), nextDoors = new Map();
    for (const [list, kind] of [[tacticalMapState.props, 'prop'], [tacticalMapState.traps, 'trap']]) for (const item of list || []) {
      const key = `${kind}:${item.id}`, before = things.get(key), shown = kind === 'prop' || CURRENT_ROLE === 'mj' || item.revealed || item.triggered;
      next.set(key, { shown, triggered: Boolean(item.triggered), on: Boolean(item.device?.on), piece: window.puzzles.mark(item) });
      if (!same || !shown) continue;
      if (!before?.shown) reactions.push({ id: key, kind: 'appear', at });
      if (before && item.device && Boolean(item.device.on) !== before.on) { window.soundStrike('device', item.device.on); window.showBlow({ kind: 'pulse', x: item.x, y: item.y, radius: 34 }); }
      const piece = before?.piece && next.get(key).piece;
      if (piece && piece.state !== before.piece.state) window.soundStrike('piece');
      if (piece?.solved && !before.piece.solved) { window.soundStrike('solved'); window.showBlow({ kind: 'pulse', x: item.x, y: item.y, radius: 40 }); }
      if (item.triggered && !before?.triggered) window.showBlow({ kind: 'pulse', x: item.x, y: item.y, radius: (item.r || 25) * 1.4 });
    }
    for (const wall of tacticalMapState.walls || []) if (wall.wallType === 'door') {
      const open = Boolean(wall.isOpen), before = openDoors.get(wall.id);
      nextDoors.set(wall.id, open);
      if (!same || before === undefined || before === open || !window.motionAllowed()) continue;
      doors.set(wall.id, at);
      stir(DOOR + 40);
      const x = (wall.x1 + wall.x2) / 2, y = (wall.y1 + wall.y2) / 2, away = [[14, 0], [-14, 0], [0, 14], [0, -14]];
      // Une porte ferme la vue : la regarder des deux côtés.
      if (CURRENT_ROLE === 'mj' || away.some(([dx, dy]) => isPointInMyLiveVision(x + dx, y + dy))) window.soundStrike('door', open);
    }
    things = next;
    openDoors = nextDoors;
  }
  /** Présence d'un élément qui vient d'apparaître, de 0 à 1. */
  window.revealOf = key => { const item = shareOf(key, 'appear'); return item ? 0.15 + 0.85 * Feel.ease.out(item.k) : 1; };
  /** Ouverture dessinée d'une porte, de 0 (fermée) à 1 (ouverte). */
  window.doorSwing = wall => {
    const at = doors.get(wall.id), goal = wall.isOpen ? 1 : 0, k = at === undefined ? 1 : (performance.now() - at) / DOOR;
    if (k >= 1) { doors.delete(wall.id); return goal; }
    const own = Feel.ease.out(k);
    return goal ? own : 1 - own;
  };

  // --- Glissement --------------------------------------------------------------------------------------
  const places = new Map(); // pion → { x, y } dessinés, et le trajet en cours
  const LONG = 600; // au-delà, un saut : le pion arrive directement
  /** Pion tel qu'il se dessine : il glisse vers la place confirmée. L'original, lui, y est déjà. */
  window.glideToken = (token, dragged) => {
    let item = places.get(token.id);
    const now = performance.now();
    if (!item || dragged || !window.motionAllowed()) { places.set(token.id, { x: token.x, y: token.y, toX: token.x, toY: token.y, at: 0 }); return token; }
    const ghost = liveDrags.get(token.id);
    if (ghost) item.ghost = { x: ghost.x, y: ghost.y, until: now + 800 };
    if (item.toX !== token.x || item.toY !== token.y) {
      // Son aperçu était déjà arrivé là-bas : repartir du départ le ferait bouger deux fois.
      if (item.ghost?.until > now) Object.assign(item, { x: item.ghost.x, y: item.ghost.y, ghost: null });
      const far = Math.hypot(token.x - item.x, token.y - item.y);
      Object.assign(item, { toX: token.x, toY: token.y, fromX: item.x, fromY: item.y, at: far < 3 || far > LONG ? 0 : now, ms: Feel.clamp(120 + far * 0.35, 120, 250) });
      if (item.at) stir(item.ms + 40);
    }
    const k = item.at ? Feel.clamp((now - item.at) / item.ms) : 1;
    if (k >= 1) { Object.assign(item, { x: item.toX, y: item.toY, at: 0 }); return token; }
    const own = Feel.ease.out(k);
    item.x = item.fromX + (item.toX - item.fromX) * own;
    item.y = item.fromY + (item.toY - item.fromY) * own;
    return { ...token, x: item.x, y: item.y };
  };
  /** Où se trouve ce pion à l'écran. Animations coupées, il n'y a pas de trajet : sa place change dès la réception. */
  const tokenPlace = id => (window.motionAllowed() ? places.get(id) : liveDrags.get(id) || (tacticalMapState.tokens || []).find(token => token.id === id)) || null;
  window.tokenPlace = tokenPlace;
  /** Pion choisi : son contour se resserre. */
  window.feelChoice = id => { if (window.motionAllowed()) { reactions = reactions.filter(item => item.kind !== 'choice'); reactions.push({ id, kind: 'choice', at: performance.now() }); if (!loop) loop = requestAnimationFrame(run); } };

  /** Un monstre s'élance pour frapper. */
  window.lungeToken = (id, angle) => { if (window.motionAllowed()) { reactions.push({ id, kind: 'lunge', at: performance.now(), angle }); if (!loop) loop = requestAnimationFrame(run); } };

  const shareOf = (id, kind) => { const item = reactions.findLast(one => one.id === id && one.kind === kind); return item && { ...item, k: Math.min(1, Math.max(0, (performance.now() - item.at) / LASTS[kind])) }; };

  const TURN = 0.4; // part du temps où l'ancienne allure se dissout
  /** Pion à dessiner : pendant une métamorphose, d'abord son ancienne allure, puis la nouvelle. */
  window.shapedToken = token => { const shape = shareOf(token.id, 'shape'); return shape && shape.k < TURN ? { ...token, ...shape.from } : token; };
  /** Pose du corps : penché à terre, couché à 0 PV, repoussé par un coup. À entourer de save et restore. */
  window.poseToken = (ctx, token) => {
    const hit = shareOf(token.id, 'hit'), fall = shareOf(token.id, 'fall');
    const shape = shareOf(token.id, 'shape');
    if (shape) {
      // Il se resserre et pâlit, puis la forme suivante s'ouvre et se pose.
      const k = shape.k < TURN ? 1 - (shape.k / TURN) ** 2 : Feel.ease.settle((shape.k - TURN) / (1 - TURN)), size = Math.max(0.05, 0.25 + 0.75 * k);
      ctx.globalAlpha *= Math.min(1, 0.2 + 0.8 * Math.max(0, k));
      ctx.translate(token.x, token.y);
      ctx.scale(size, size);
      ctx.translate(-token.x, -token.y);
    }
    let angle = isFallen(token) ? TILT.fallen : hasTokenCondition(token, 'prone') ? TILT.prone : 0;
    // Il bascule, dépasse un peu, puis se pose.
    if (fall) angle *= fall.k < 0.7 ? (fall.k / 0.7) ** 2 * 1.12 : 1.12 - (fall.k - 0.7) / 0.3 * 0.12;
    const push = hit && Feel.recoil(hit.k * LASTS.hit / 1000, hit.angle, hit.heavy, share());
    // Il s'élance vers sa cible, puis revient.
    const leap = shareOf(token.id, 'lunge'), far = leap ? Math.sin(Math.PI * Math.min(1, leap.k * leap.k + leap.k * 0.2)) * Math.min(22, radiusOf(token) * 0.7) * share() : 0;
    if (!angle && !push && !far) return;
    ctx.translate(token.x + (push?.x || 0) + (far && Math.cos(leap.angle) * far), token.y + (push?.y || 0) + (far && Math.sin(leap.angle) * far));
    ctx.rotate(angle);
    ctx.translate(-token.x, -token.y);
  };
  /** Voile du corps, dans la même pose. */
  window.shadeToken = (ctx, token, radius) => {
    const veil = (color, alpha) => { if (!(alpha > 0)) return; ctx.save(); ctx.globalAlpha *= Math.min(1, alpha); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(token.x, token.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore(); };
    if (isFallen(token)) veil(MAP_THEME.ink, 0.62);
    const hit = shareOf(token.id, 'hit'), heal = shareOf(token.id, 'heal'), soft = Feel.prefs().flash ? 1 : 0.4;
    // Une seule montée, au moment du contact, puis un fondu.
    if (hit) { const since = hit.k * LASTS.hit / 1000 - Feel.CONTACT; if (since >= 0) veil(MAP_THEME.danger, 0.62 * share() * (1 - since / 0.4)); }
    if (heal) veil('#ffffff', 0.45 * share() * soft * Math.sin(heal.k * Math.PI));
  };
  /** Chiffre des PV gagnés ou perdus. `grow` : échelle ; `up` : montée ; `alpha` : présence. */
  function drawChange(ctx, token, radius, delta, { grow = 1, up = 0, alpha = 1, heavy = false } = {}) {
    const scale = Math.min(2, Math.max(0.8, 1 / mapCamera.zoom)) * grow * (heavy ? 1.2 : 1);
    ctx.save();
    ctx.globalAlpha *= Math.max(0, alpha);
    ctx.translate(token.x + radius * 1.1, token.y - radius * 1.5 - up); // hors de l'éclat du coup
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
  /** Pastille au bord du pion : il y a quelque chose à prendre. */
  function badge(ctx, x, y, icon) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.gm;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    Icons.draw(ctx, icon, x, y, 17, MAP_THEME.ink);
    ctx.restore();
  }
  /** Par-dessus le pion : tour, choix, soin, état gagné ou perdu, points gagnés ou perdus. */
  window.drawTokenLife = (ctx, token, radius) => {
    const ring = (size, color, alpha, width) => { ctx.save(); ctx.globalAlpha *= Math.max(0, alpha); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(token.x, token.y, size, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); };
    const heal = shareOf(token.id, 'heal'), gained = shareOf(token.id, 'condition'), lost = shareOf(token.id, 'lost'), hit = shareOf(token.id, 'hit'), turn = shareOf(token.id, 'turn'), choice = shareOf(token.id, 'choice');
    if (window.canSearch(token)) badge(ctx, token.x + radius * 0.85, token.y + radius * 0.85, 'bag');
    else if (window.hasShop(token)) badge(ctx, token.x + radius * 0.85, token.y + radius * 0.85, 'coin');
    if (turn) { const own = Feel.ease.out(turn.k), size = radius + 9 + 26 * (1 - own); ring(size, MAP_THEME.ink, turn.k < 0.8 ? 1 : (1 - turn.k) * 5, 7); ring(size, MAP_THEME.gm, turn.k < 0.8 ? 1 : (1 - turn.k) * 5, 4); }
    if (choice) { const size = radius + 7 + 16 * (1 - Feel.ease.out(choice.k)); ring(size, MAP_THEME.ink, 0.9, 6); ring(size, MAP_THEME.line, 1, 3); }
    if (heal && !heal.twice) { ring(radius + 4 + heal.k * 22, '#3f8a4a', (1 - heal.k) * share(), 5); ring(radius + heal.k * 12, '#ffffff', (1 - heal.k) * share(), 2.5); }
    if (gained || lost) {
      // Gagné : il grossit, puis se pose. Perdu : il s'élève et s'efface.
      const { condition, k } = gained || lost, up = radius + 14 + (gained ? 6 : k * 22), alpha = gained ? (k < 0.7 ? 1 : (1 - k) / 0.3) : 1 - k, size = gained ? Math.max(0.2, Feel.ease.settle(k / 0.25)) : 1 - k * 0.3;
      if (gained) ring(radius + 3 + k * 16, MAP_THEME.ink, (1 - k) * 0.9, 4);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(token.x, token.y - up);
      ctx.scale(size, size);
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = MAP_THEME.ink;
      ctx.fill();
      Icons.draw(ctx, conditionIcon(condition), 0, 0, 21, MAP_THEME.line);
      ctx.restore();
    }
    // Un nombre ne s'affiche que là où les barres de PV sont déjà montrées.
    if (!campaignSettings.hpBars) return;
    const change = [hit, heal].filter(Boolean).sort((a, b) => b.at - a.at)[0], still = stills.findLast(item => item.id === token.id && performance.now() - item.at < STILL);
    if (change) {
      // Le chiffre d'un coup sort au contact, un peu grand, puis se pose et s'efface.
      const seconds = change.k * LASTS[change.kind] / 1000 - (change.kind === 'hit' ? Feel.CONTACT : 0), whole = LASTS[change.kind] / 1000 - (change.kind === 'hit' ? Feel.CONTACT : 0), k = seconds / whole;
      if (k >= 0) drawChange(ctx, token, radius, change.delta, { grow: 1 + 0.35 * share() * Math.max(0, 1 - seconds / 0.14), up: Feel.ease.out(k) * 24, alpha: k < 0.6 ? 1 : (1 - k) / 0.4, heavy: change.heavy });
    } else if (still) drawChange(ctx, token, radius, still.delta);
  };
  window.addEventListener('motion-changed', () => { reactions = []; stills = []; doors.clear(); requestMapRender(); });
  /** Pour les tests et le diagnostic. */
  window.tokenLife = () => ({ reactions: reactions.map(({ id, kind, delta, heavy, twice }) => ({ id, kind, delta, ...(heavy && { heavy }), ...(twice && { twice }) })), moving: Boolean(loop) });
})();
