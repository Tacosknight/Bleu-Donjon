'use strict';

// Dés 3D : scène du lancer, charge en secouant le téléphone, réglages « Mes dés ».
// Le résultat vient toujours du serveur ; ici, on ne fait que le montrer.
(() => {
  const { el, button, selectField, dialog } = window.VttUI;
  const NAMES = { stone: tr('Pierre'), ember: tr('Braise'), frost: tr('Glace'), storm: tr('Foudre'), thorn: tr('Ronces'), bone: tr('Os gravé'), glass: tr('Verre étoilé'), forge: tr('Métal de forge'), wood: tr('Bois et mousse'), pearl: tr('Nacre') };
  const TRAYS = { none: tr('Aucun'), felt: tr('Feutre de taverne'), slab: tr('Dalle de runes'), chart: tr('Carte ancienne'), deck: tr('Pont de bateau'), altar: tr('Autel nocturne') };
  const trayOf = value => (Object.hasOwn(TRAYS, value ?? '') ? value : 'none');
  const KEY = 'vtt-dice';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* Stockage indisponible : réglages d'origine. */ }
  const prefs = () => ({
    element: Object.hasOwn(NAMES, saved.element) ? saved.element : 'stone',
    tray: trayOf(saved.tray),
    // Le MJ garde la carte dégagée : seuls ses propres jets s'affichent, sauf avis contraire.
    show: ['all', 'mine', 'off'].includes(saved.show) ? saved.show : CURRENT_ROLE === 'mj' ? 'mine' : 'all',
    charge: saved.charge === true
  });
  const save = changes => {
    saved = { ...saved, ...changes };
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) { /* Valable jusqu'au rechargement. */ }
  };

  // --- Scène -------------------------------------------------------------------------------------
  const stage = el('dialog', null, 'dice-stage'), canvas = el('canvas');
  const who = el('p', null, 'dice-who'), shown = el('div', null, 'dice-shown');
  const total = el('strong'), verdict = el('span', null, 'dice-verdict'), detail = el('span');
  const hand = el('div', null, 'dice-hand'), advice = el('p'), meter = el('progress');
  meter.max = 100;
  meter.setAttribute('aria-label', tr('Charge du lancer'));
  const letGo = button(tr('Lancer'), () => release()), giveUp = button(tr('Annuler'), () => stage.close());
  letGo.classList.add('btn-primary');
  const choices = el('div', null, 'actions');
  choices.append(letGo, giveUp);
  hand.append(advice, meter, choices);
  shown.append(total, verdict, detail);
  canvas.setAttribute('aria-hidden', 'true'); // le résultat est annoncé et inscrit au journal
  stage.setAttribute('aria-label', tr('Lancer de dés'));
  stage.append(canvas, who, shown, hand);
  document.body.append(stage);

  let view = null, broken = false;
  function ready() {
    if (view?.lost()) view = null;
    if (!view && !broken) {
      try { view = window.createDiceView(canvas); } catch (error) { console.error(error); }
      broken = !view;
    }
    return Boolean(view);
  }
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); view = null; broken = true; finish(); });
  const wanted = () => prefs().show !== 'off' && window.motionAllowed() && !document.hidden;

  let scene = null;        // { mode: 'hand' | 'waiting' | 'roll', … }
  let loop = 0, ratio = Math.min(2, window.devicePixelRatio || 1), slow = 0, before = 0, lean = false;
  const dust = createDust();
  const queue = [];

  const smooth = (from, to, x) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  function openStage(modal) {
    if (stage.open || stage.matches(':popover-open')) hideStage();
    stage.classList.toggle('is-hand', modal);
    if (modal) { stage.removeAttribute('popover'); stage.showModal(); }
    // Au-dessus des fenêtres ouvertes (fiche), sans jamais prendre un appui.
    else if (stage.showPopover) { stage.setAttribute('popover', 'manual'); stage.showPopover(); }
    else stage.show();
  }
  let hiding = false;
  function hideStage() {
    hiding = true;
    if (stage.hasAttribute('popover') && stage.matches(':popover-open')) stage.hidePopover();
    else if (stage.open) stage.close();
    // « close » arrive après coup : il ne doit pas passer pour une annulation.
    setTimeout(() => { hiding = false; });
  }
  /** Fond sombre derrière les textes, qui se lisent alors sur tous les plateaux. */
  const dress = tray => stage.classList.toggle('has-tray', tray !== 'none');
  function start() { if (!loop) { before = performance.now(); loop = requestAnimationFrame(frame); } }
  function finish() {
    const ended = scene;
    cancelAnimationFrame(loop);
    loop = 0; scene = null; dust.clear();
    document.body.classList.remove('dice-rolling');
    if (ended) hideStage();
    if (ended?.mode === 'roll') settle(ended);
    if (ended?.mode === 'hand') { sensor?.(); ended.resolve({ element: ended.element, tray: ended.tray }); }
    const next = queue.shift();
    if (next) play(next);
  }

  /** Poussières d'un lancer : étincelles, brume, étoiles, bulles et feuilles. */
  function createDust() {
    const PULL = { stone: 14, ember: -4, frost: 5, storm: 2, thorn: 6, bone: -0.6, glass: 1.2, forge: 26, wood: 5, pearl: -2.6 };
    const LEAVES = [[0.45, 0.6, 0.2], [0.62, 0.55, 0.16], [0.68, 0.38, 0.14], [0.33, 0.5, 0.18]];
    const STARS = [[0.75, 0.87, 1], [1, 0.88, 0.6], [0.85, 0.74, 1]];
    const one = list => list[Math.floor(Math.random() * list.length)], around = wide => (Math.random() - 0.5) * wide;
    const MOST = 220;
    const dust = {
      list: [],
      clear() { dust.list = []; },
      add(spark) { if (dust.list.length < (lean ? 80 : MOST)) dust.list.push({ life: 1, ...spark }); },
      burst(element, at, count, speed, hot) {
        for (let i = 0; i < count * (lean ? 0.4 : 1); i++) {
          const a = Math.random() * Math.PI * 2, out = speed * (0.3 + Math.random() * 0.7);
          dust.add({ element, hot, p: [...at], v: [Math.cos(a) * out, Math.sin(a) * out, speed * Math.random() * 0.9], size: 0.09 + Math.random() * 0.17, fade: 1.1 + Math.random() * 1.6, ...figure(element) });
        }
      },
      /** Choc d'un dé contre le plateau ou un autre dé. */
      hit(element, at, speed) {
        if (element === 'forge') dust.burst(element, at, Math.min(16, speed * 0.7), speed * 0.55, true);
        else if (element === 'wood') dust.burst(element, at, Math.min(5, speed * 0.2), speed * 0.28, false);
        else dust.burst(element, at, Math.min(10, speed * 0.45), speed * 0.35, false);
      },
      /** Sillage d'un dé en mouvement. */
      trail(element, at, seconds) {
        const rate = { bone: 26, glass: 60, pearl: 14 }[element];
        if (!rate || Math.random() > rate * seconds * (lean ? 0.4 : 1)) return;
        const p = [at[0] + around(0.9), at[1] + around(0.9), Math.max(0.1, at[2] + around(0.9))];
        if (element === 'bone') dust.add({ element, p, v: [around(0.8), around(0.8), 0.3], size: 0.9 + Math.random() * 0.8, grow: 1.3, fade: 0.85, shape: 1, alpha: 0.24, color: [0.3, 0.85, 0.46] });
        else if (element === 'glass') dust.add({ element, p, v: [around(0.7), around(0.7), around(0.5)], size: 0.12 + Math.random() ** 2 * 0.42, fade: 0.9 + Math.random(), shape: 2, color: one(STARS) });
        else dust.add({ element, p, v: [around(1.2), around(1.2), 0.9], size: 0.14 + Math.random() * 0.3, fade: 0.8, shape: 3 });
      },
      move(seconds) {
        for (const s of dust.list) {
          s.life -= seconds * s.fade;
          s.v[2] -= PULL[s.element] * seconds;
          s.size += (s.grow || 0) * seconds;
          s.turn = (s.turn || 0) + (s.spin || 0) * seconds;
          for (let i = 0; i < 3; i++) { s.v[i] *= 1 - 1.5 * seconds; s.p[i] += s.v[i] * seconds; }
          if (s.p[2] < 0.03) { s.p[2] = 0.03; s.v[2] *= -0.4; if (s.shape === 4) s.spin = 0; }
        }
        dust.list = dust.list.filter(s => s.life > 0);
      }
    };
    /** Allure d'une poussière selon la matière. */
    function figure(element) {
      if (element === 'glass') return { shape: 2, size: 0.16 + Math.random() * 0.3, color: one(STARS) };
      if (element === 'pearl') return { shape: 3, size: 0.12 + Math.random() * 0.26 };
      if (element === 'wood') return { shape: 4, size: 0.34 + Math.random() * 0.22, fade: 0.55 + Math.random() * 0.4, turn: Math.random() * 6.3, spin: around(9), color: one(LEAVES) };
      if (element === 'forge') return { size: 0.06 + Math.random() * 0.12, fade: 1.6 + Math.random() * 1.8 };
      return {};
    }
    return dust;
  }

  function frame(now) {
    loop = requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - before) / 1000);
    before = now;
    // Appareil à la peine : moins de pixels, même mouvement.
    slow = seconds > 0.028 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 12) { if (ratio > 0.7) ratio *= 0.75; else lean = true; slow = 0; }
    if (!view || !scene) return finish();
    view.resize(ratio);
    dust.move(seconds);
    (scene.mode === 'roll' ? drawRoll : drawHand)(now, seconds);
  }

  // --- Lancer montré ----------------------------------------------------------------------------------
  let lastThrow = null;
  function settle(roll) {
    if (roll.settled) return;
    roll.settled = true;
    for (const action of roll.waiting) action();
    document.body.classList.remove('dice-rolling');
  }
  /** Exécute `action` quand le dernier jet reçu s'est posé ici ; sinon après `delay`. */
  window.afterDice = (action, delay = 0) => {
    if (!lastThrow) setTimeout(action, delay);
    else if (lastThrow.settled) action();
    else lastThrow.waiting.push(action);
  };

  window.inThrow = () => Boolean(lastThrow);

  /** Montre un résultat en 3D. Renvoie faux si l'ancienne animation doit servir. */
  window.showThrow = result => {
    lastThrow = null;
    const mine = result.by !== undefined && result.by === myMemberId, { show } = prefs();
    if (scene?.mode === 'waiting' && mine) finishHand();
    if (result.blind || !result.cast || !wanted() || (show === 'mine' && !mine)) return show === 'mine' && !mine;
    const dice = DicePhysics.diceOf(result.terms);
    if (!dice || !ready()) return false;
    const roll = lastThrow = { mode: 'roll', result, dice, mine, waiting: [], settled: false, step: 0 };
    if (!scene || (scene.mode === 'roll' && scene.settled)) { queue.length = 0; play(roll); }
    else {
      queue.push(roll);
      // Personne n'attend une file : au-delà de deux jets, le journal suffit.
      if (queue.length > 2) settle(queue.splice(Math.max(0, queue.findIndex(item => !item.mine)), 1)[0]);
    }
    return true;
  };

  function play(roll) {
    const { result, dice } = roll;
    try { roll.sim = DicePhysics.simulate(dice, result.cast); } catch (error) { console.error(error); settle(roll); return; }
    // Un jet secret ne laisse rien paraître : pierre, aucun plateau, ni effet, ni son.
    roll.secret = result.visibility !== 'public';
    roll.element = !roll.secret && Object.hasOwn(NAMES, result.cast.element) ? result.cast.element : 'stone';
    roll.tray = roll.secret ? 'none' : trayOf(result.cast.tray);
    who.textContent = tr`${result.isMJ ? tr('Le MJ') : result.sender} lance ${result.formula}${result.label ? tr` : ${tr.server(result.label, 10)}` : ''}${result.target ? tr`, pour ${result.target.name}` : ''}`;
    total.textContent = verdict.textContent = detail.textContent = '';
    stage.className = 'dice-stage';
    document.body.classList.add('dice-rolling');
    cancelAnimationFrame(loop);
    loop = 0;
    scene = roll;
    dust.clear();
    openStage(false);
    dress(roll.tray);
    view.resize(ratio);
    view.prepare(roll);
    roll.started = performance.now();
    start();
  }

  const isNatural = (roll, die) => die.kept && die.kind === 'd20' && Number.isInteger(roll.result.natural);
  function land(roll, dice) {
    const { result } = roll;
    settle(roll);
    total.textContent = result.total;
    verdict.textContent = result.isCriticalSuccess ? tr('Réussite critique') : result.isCriticalFailure ? tr('Échec critique') : '';
    const plain = result.terms.length === 1 && result.terms[0].dice?.length === 1;
    const words = el('span');
    words.innerHTML = diceDetailHTML(result.terms); // nombres seulement
    if (!plain) detail.replaceChildren(...words.childNodes);
    stage.classList.add('is-landed');
    stage.classList.toggle('is-crit', Boolean(result.isCriticalSuccess));
    stage.classList.toggle('is-fumble', Boolean(result.isCriticalFailure));
    dice.forEach(die => {
      if (!die.kept || roll.secret) return;
      if (result.isCriticalSuccess && die.natural) { dust.burst(roll.element, die.p, 110, 11, true); dust.burst(roll.element, die.p, 50, 6, false); }
      else if (!result.isCriticalFailure) dust.burst(roll.element, [die.p[0], die.p[1], 0.1], 9, 3, false);
    });
    if (roll.mine && !roll.secret && prefs().charge) navigator.vibrate?.(result.isCriticalSuccess ? [40, 40, 90] : 25);
  }

  function drawRoll(now, seconds) {
    const roll = scene, { sim, result } = roll;
    const time = Math.max(0, now - roll.started) / 1000, at = Math.min(sim.frames - 1, time * 60), rest = time - sim.duration - 0.12;
    const glow = smooth(0, 0.4, rest);
    const dice = sim.dice.map(({ form, kind, skin, kept, frames }, i) => {
      const a = frames[Math.min(frames.length - 1, Math.floor(at))], b = frames[Math.min(frames.length - 1, Math.floor(at) + 1)], t = at % 1;
      const near = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
      const natural = isNatural(roll, dice0(i));
      const fumble = natural && result.isCriticalFailure, crit = natural && result.isCriticalSuccess;
      return {
        form, kind, skin, kept, natural, element: roll.element,
        p: [0, 1, 2].map(k => mix(a[k], b[k], t)), q: DicePhysics.normalized([3, 4, 5, 6].map(k => mix(a[k], b[k] * near, t))),
        size: smooth(-0.05, 0.12, time),
        glow: fumble ? mix(0.45, 0.05, glow) : crit ? mix(0.45, 2 + 0.35 * Math.sin(time * 9), glow) : mix(0.45, 1.05, glow),
        crack: fumble ? glow : 0, dim: kept ? 0 : glow * 0.8
      };
    });
    function dice0(i) { return sim.dice[i]; }
    for (; roll.step < sim.impacts.length && sim.impacts[roll.step].time <= time; roll.step++) {
      const { speed, at: point, dice: together } = sim.impacts[roll.step];
      if (roll.secret) continue;
      window.soundImpact?.(roll.element, speed, together, roll.tray);
      if (speed > 6) dust.hit(roll.element, point, speed);
    }
    if (!roll.secret && rest < 0) for (const die of dice) dust.trail(roll.element, die.p, seconds);
    if (rest >= 0 && !roll.settled) land(roll, dice);
    // Une fois les dés posés, l'œil s'approche d'eux.
    const near = smooth(0, 0.55, rest), xs = dice.map(d => d.p[0]), ys = dice.map(d => d.p[1]);
    const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const span = Math.min(sim.radius * 1.36, Math.max(2.5, Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 1.7));
    // Sur un plateau, le total a un cadre plein : les dés se rangent au-dessus de lui.
    const wide = canvas.width >= canvas.height, seat = roll.tray === 'none' ? { zoom: 1, drop: 0 } : canvas.clientHeight < 420 ? { zoom: 1.9, drop: 0.2 } : wide ? { zoom: 1.45, drop: 0.3 } : { zoom: 1.05, drop: 0.12 * canvas.height / canvas.width };
    const hold = queue.length ? 1 : result.isCriticalSuccess || result.isCriticalFailure ? 3 : 2.3;
    const leaving = smooth(hold, hold + 0.25, rest);
    stage.style.opacity = 1 - leaving;
    view.draw({ dice, sparks: dust.list, time, tray: roll.tray, camera: { x: middle[0] * near, y: (middle[1] - span * seat.zoom * seat.drop) * near, span: mix(sim.radius * 1.36, span * seat.zoom, near) }, ring: { radius: sim.radius, progress: result.cast.force, element: roll.element, quiet: near } });
    if (rest > hold + 0.25) finish();
  }
  // Un appui n'importe où range les dés posés, sans bloquer ce qu'il touche.
  document.addEventListener('pointerdown', () => { if (scene?.mode === 'roll' && scene.settled) finish(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { queue.splice(0).forEach(settle); if (scene?.mode === 'roll') finish(); } });
  window.addEventListener('motion-changed', () => { if (scene && !window.motionAllowed()) { queue.splice(0).forEach(settle); if (scene.mode === 'hand') stage.close(); else finish(); } });

  // --- Charge du lancer ------------------------------------------------------------------------------------
  const canShake = () => window.isSecureContext && 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;
  /** iPhone : l'accès au mouvement se demande pendant un appui, à chaque ouverture de la page. */
  const askMotion = async () => {
    if (typeof DeviceMotionEvent === 'undefined' || !DeviceMotionEvent.requestPermission) return true;
    try { return await DeviceMotionEvent.requestPermission() === 'granted'; } catch { return false; }
  };
  /** Dés d'une formule avant son tirage : seulement leur forme. */
  function diceFor(formula) {
    const terms = [...String(formula).toLowerCase().matchAll(/(\d*)d(\d+|%)/g)].filter((match, i, all) => match[0] && all)
      .map(([, count, sides]) => ({ sides: sides === '%' ? 100 : Number(sides), dice: Array.from({ length: Math.min(99, Number(count) || 1) }, () => ({ value: 1, kept: true })) }));
    return DicePhysics.diceOf(terms);
  }

  let sensor = null;
  function listen(charge) {
    const settleGravity = DiceCharge.gravityFilter();
    const onMotion = event => {
      const free = event.acceleration, full = event.accelerationIncludingGravity;
      const values = free && free.x !== null ? [free.x, free.y, free.z] : full && full.x !== null ? settleGravity([full.x, full.y, full.z]) : null;
      if (!values || scene?.mode !== 'hand') return;
      if (!scene.felt) { scene.felt = true; advice.textContent = tr('Secouez, puis arrêtez-vous pour lancer.'); }
      scene.jolt = [values[0], values[1]].map(v => Math.max(-25, Math.min(25, v)));
      charge.motion(values, performance.now());
    };
    window.addEventListener('devicemotion', onMotion);
    sensor = () => { window.removeEventListener('devicemotion', onMotion); sensor = null; };
  }

  /**
   * À appeler juste avant d'envoyer un jet. Renvoie la mise en scène choisie, ou une promesse si le
   * joueur charge son lancer ; elle vaut null s'il renonce.
   */
  window.prepareThrow = (formula, { secret = false } = {}) => {
    const { charge, ...mine } = prefs(), element = secret ? 'stone' : mine.element, tray = secret ? 'none' : mine.tray;
    if (scene?.mode === 'hand' || scene?.mode === 'waiting') return Promise.resolve(null);
    const dice = charge && wanted() && diceFor(formula);
    if (!dice || !ready()) return { element, tray };
    return new Promise(resolve => {
      const shake = canShake(), gauge = DiceCharge.createCharge();
      document.activeElement?.matches('input, textarea') && document.activeElement.blur(); // le clavier du téléphone cacherait les dés
      queue.splice(0).forEach(settle);
      if (scene) { const old = scene; scene = null; settle(old); }
      dust.clear();
      scene = { mode: 'hand', secret, tray, dice: dice.map((die, i) => ({ ...die, form: DicePhysics.shape(die.kind), p: [0, 0, 3], q: DicePhysics.normalized([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, 0.4]), axis: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], turn: i * 2.4 })), element, gauge, resolve, started: performance.now(), jolt: [0, 0], sway: [0, 0], swing: [0, 0], step: 0, radius: DicePhysics.arena(dice.length) };
      who.textContent = tr`Vous lancez ${String(formula).trim()}`;
      total.textContent = verdict.textContent = detail.textContent = '';
      advice.textContent = shake ? tr('Secouez le téléphone, ou frottez les dés du doigt.') : tr('Frottez les dés, puis relâchez pour lancer.');
      stage.className = 'dice-stage';
      stage.style.opacity = 1;
      meter.value = 0;
      openStage(true);
      dress(tray);
      view.resize(ratio);
      view.prepare({ element, tray });
      letGo.focus({ preventScroll: true });
      if (shake) { const mine = scene; askMotion().then(ok => { if (scene === mine && !ok) advice.textContent = tr('Mouvement refusé par le téléphone : frottez les dés du doigt.'); }); listen(gauge); }
      start();
    });
  };
  function release() {
    if (scene?.mode !== 'hand') return;
    const { gauge, resolve, element, tray } = scene;
    sensor?.();
    scene.mode = 'waiting';
    scene.until = performance.now() + 5000; // sans réponse du serveur, la main se rouvre
    resolve({ element, tray, force: Math.max(0.15, gauge.level), angle: gauge.angle });
  }
  function finishHand() {
    if (scene?.mode !== 'waiting') return;
    cancelAnimationFrame(loop);
    loop = 0; scene = null; dust.clear();
    hideStage();
  }
  /** Le serveur a répondu : si aucun dé n'est venu (jet caché, erreur, résultat sur un autre appareil), on referme. */
  window.throwDone = finishHand;
  stage.addEventListener('close', () => {
    if (hiding || scene?.mode !== 'hand') return;
    const { resolve } = scene;
    sensor?.();
    cancelAnimationFrame(loop);
    loop = 0; scene = null; dust.clear();
    resolve(null);
  });

  let finger = null;
  canvas.addEventListener('pointerdown', event => { if (scene?.mode !== 'hand') return; finger = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', event => {
    if (!finger || scene?.mode !== 'hand') return;
    const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
    finger = { x: event.clientX, y: event.clientY };
    scene.gauge.rub(dx, dy);
    scene.jolt = [dx, -dy].map(v => Math.max(-25, Math.min(25, v)));
  });
  const lift = () => { if (finger && scene?.mode === 'hand' && scene.gauge.level >= DiceCharge.ENOUGH) release(); finger = null; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', () => { finger = null; });

  function drawHand(now, seconds) {
    const { dice, gauge, element, secret } = scene, { level } = gauge, time = Math.max(0, now - scene.started) / 1000;
    if (scene.mode === 'waiting' && now > scene.until) return finishHand();
    // Les dés sont portés par la main : ils suivent les secousses avec un ressort.
    for (const i of [0, 1]) {
      scene.swing[i] += (scene.jolt[i] * 5 - scene.sway[i] * 90 - scene.swing[i] * 7) * seconds;
      scene.sway[i] = Math.max(-1.6, Math.min(1.6, scene.sway[i] + scene.swing[i] * seconds));
      scene.jolt[i] *= Math.exp(-8 * seconds);
    }
    const agitation = Math.hypot(...scene.swing), wide = dice.length > 1 ? 0.85 + 0.52 * Math.sqrt(dice.length) : 0;
    dice.forEach((die, i) => {
      const ring = dice.length > 6 && i % 2 ? 0.45 : 1, a = i / dice.length * Math.PI * 2 + time * (0.35 + level * 0.8);
      die.p = [Math.cos(a) * wide * ring + scene.sway[0] * (0.8 + (i % 3) * 0.2), Math.sin(a) * wide * ring + scene.sway[1] * (0.8 + (i % 2) * 0.3), 2.4 + (ring < 1 ? 1.6 : 0) + Math.sin(time * 2 + i * 1.7) * 0.15];
      const spin = (0.5 + level * 2 + agitation * 0.5) * seconds, size = Math.hypot(...die.axis) || 1;
      const half = Math.sin(spin / 2) / size;
      die.q = DicePhysics.normalized(DicePhysics.multiply([die.axis[0] * half, die.axis[1] * half, die.axis[2] * half, Math.cos(spin / 2)], die.q));
      die.element = element; die.size = smooth(-0.1, 0.2, time); die.glow = 0.3 + level * 1.5; die.crack = 0; die.dim = 0;
    });
    if (!secret && Math.random() < level * seconds * 60 * 0.6) dust.burst(element, dice[Math.floor(Math.random() * dice.length)].p, 2, 3 + level * 4, level > 0.7);
    // Un entrechoc et une petite vibration à chaque dixième gagné.
    const step = Math.floor(level * 10);
    if (step > scene.step && secret) scene.step = step;
    if (step > scene.step) { scene.step = step; window.soundImpact?.(element, 5 + step, true); navigator.vibrate?.(12 + step * 2); }
    meter.value = Math.round(level * 100);
    view.draw({ dice, sparks: dust.list, time, tray: scene.tray, camera: { x: 0, y: 0, span: scene.radius * 1.36 }, ring: { radius: scene.radius, progress: level, element } });
    if (scene.mode === 'hand' && gauge.released(performance.now())) release();
  }

  // --- Réglages « Mes dés » ----------------------------------------------------------------------------------
  window.diceSettings = () => {
    const d = dialog(tr('Mes dés')), current = prefs();
    const sample = el('canvas', null, 'dice-sample');
    sample.setAttribute('aria-hidden', 'true');
    /** Grille de choix : un seul bouton enfoncé, le choix s'enregistre aussitôt. */
    const choice = (title, names, key) => {
      const block = el('section', null, 'dice-choice'), head = el('h3', title), grid = el('div', null, 'dice-picks');
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', title);
      const picks = Object.entries(names).map(([value, name]) => {
        const pick = button(name, () => { save({ [key]: value }); mark(); again(); });
        pick.dataset.value = value;
        return pick;
      });
      const mark = () => picks.forEach(pick => { const on = pick.dataset.value === prefs()[key]; pick.classList.toggle('is-active', on); pick.setAttribute('aria-pressed', on); });
      mark();
      grid.append(...picks);
      block.append(head, grid);
      return block;
    };
    const group = choice(tr('Matière des dés'), NAMES, 'element'), ground = choice(tr('Plateau de lancer'), TRAYS, 'tray');
    const show = selectField(tr('Dés 3D sur cet appareil'), [['all', tr('Tous les jets')], ['mine', tr('Mes jets seulement')], ['off', tr('Coupés')]]);
    show.control.value = current.show;
    show.control.addEventListener('change', () => save({ show: show.control.value }));
    const charge = el('label', null, 'check'), box = el('input');
    box.type = 'checkbox';
    box.checked = current.charge;
    const phone = matchMedia('(pointer: coarse)').matches;
    charge.append(box, el('span', phone ? tr('Charger le lancer en secouant le téléphone') : tr('Charger le lancer en frottant les dés')));
    const hint = el('p', null, 'hint');
    const explain = () => {
      hint.textContent = !box.checked ? tr('Un appui lance aussitôt.')
        : !phone ? tr('Frottez les dés à la souris, puis relâchez.')
          : canShake() ? tr('Secouez, puis arrêtez-vous : les dés partent. Le doigt fonctionne aussi.')
            : tr('Cette adresse n’est pas en https:// : le téléphone refuse d’y lire ses mouvements. Frottez les dés du doigt, puis relâchez.');
      hint.textContent += tr(' La force change l’élan des dés, jamais le résultat.');
    };
    box.addEventListener('change', async () => {
      save({ charge: box.checked });
      explain();
      if (box.checked && canShake() && !await askMotion()) hint.textContent = tr('Le téléphone a refusé l’accès au mouvement. Autorisez-le dans les réglages du navigateur, ou frottez les dés du doigt.');
    });
    explain();
    d.body.append(sample, group, ground, el('p', tr('Toute la table voit vos dés et votre plateau. Un jet privé ou caché reste neutre : pierre, sans plateau ni son.'), 'hint'), show.wrapper, charge, hint);
    if (!window.motionAllowed()) d.body.append(el('p', tr('Les animations sont coupées sur cet appareil : les dés 3D ne s’affichent pas.'), 'hint'));

    // Aperçu : le même d20 se lance en boucle, sans bruit. Animations coupées : il est déjà posé.
    let preview = null, ticking = 0, last = performance.now(), started = last;
    const crumbs = createDust(), LOOP = 3.4;
    const sim = DicePhysics.simulate([{ kind: 'd20', value: 20 }], { seed: 11, force: 0.5, angle: [0.35, 1] });
    try { preview = window.createDiceView(sample); } catch (_) { /* Sans aperçu. */ }
    let step = 0;
    const again = () => { started = performance.now(); step = 0; crumbs.clear(); if (!window.motionAllowed()) paint(started); };
    function paint(now) {
      if (!sample.isConnected || !preview || preview.lost()) return;
      const moving = window.motionAllowed(), { element, tray } = prefs(), seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (moving && (now - started) / 1000 > sim.duration + LOOP) again();
      const time = moving ? Math.max(0, now - started) / 1000 : sim.duration + LOOP, rest = time - sim.duration, near = smooth(0, 0.6, rest);
      const [die] = sim.dice, f = die.frames[Math.min(die.frames.length - 1, Math.floor(time * 60))], p = f.slice(0, 3);
      if (moving) {
        crumbs.move(seconds);
        if (rest < 0) crumbs.trail(element, p, seconds);
        for (; step < sim.impacts.length && sim.impacts[step].time <= time; step++) if (sim.impacts[step].speed > 6) crumbs.hit(element, sim.impacts[step].at, sim.impacts[step].speed);
      }
      const low = Math.min(2, window.devicePixelRatio || 1);
      preview.resize(low);
      preview.draw({ time: time + 1, sparks: crumbs.list, tray, camera: { x: p[0] * near, y: p[1] * near, span: mix(sim.radius * 1.32, 2.1, near) }, ring: { radius: sim.radius, progress: 0.6, element, quiet: near },
        dice: [{ form: die.form, kind: die.kind, skin: die.skin, element, p, q: DicePhysics.normalized(f.slice(3, 7)), size: 1, glow: mix(0.45, 1.05, near), crack: 0, dim: 0 }] });
      if (moving) ticking = requestAnimationFrame(paint);
    }
    if (preview) requestAnimationFrame(paint); else sample.remove();
    d.box.addEventListener('close', () => { cancelAnimationFrame(ticking); preview?.dispose(); });
  };
  document.getElementById('btn-my-dice').addEventListener('click', window.diceSettings);

  /** Pour les tests et le diagnostic. */
  window.diceStatus = () => ({ mode: scene?.mode ?? null, settled: scene?.settled ?? null, element: scene?.element ?? null, tray: scene?.tray ?? null, sparks: dust.list.length, dice: scene?.sim ? scene.sim.dice.map(DicePhysics.read) : null, values: scene?.sim?.dice.map(d => d.value) ?? null, level: scene?.gauge?.level ?? null, queue: queue.length, ratio, frames: scene?.sim?.frames ?? null, supported: !broken, position: scene?.mode === 'roll' ? scene.sim.dice.map(d => d.frames.at(-1).slice(0, 3)) : null });
})();
