'use strict';

// Bac à sable de l'accueil : composer des sorts et les lancer sur un ennemi immobile, sans table ni serveur.
// Les sorts restent dans ce navigateur ; un fichier exporté s'importe dans une vraie fiche.
(() => {
  const { el, button, selectField, dialog } = window.VttUI;
  const KEY = 'vtt-sandbox', CELL = Grid.CELL, RADIUS = 20, REACH = 30, MOST_PLACED = 12;
  // Boule de feu, Éclair, Esprits gardiens : famille et rang, car leurs noms changent avec la langue.
  const STARTERS = [[0, 0], [0, 3], [3, 0]];
  const opener = document.getElementById('btn-sandbox');
  // Un écran de table n'a personne devant lui pour composer.
  if (SCREEN_VIEW) document.getElementById('sandbox-offer').classList.add('hidden');

  // --- Sorts gardés dans ce navigateur ------------------------------------------------------------
  const nextId = () => `essai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const clean = (raw, base) => ({ id: typeof raw?.id === 'string' && raw.id ? raw.id : nextId(), name: String(raw?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, SpellParts.MAX_NAME) || tr('Sort sans nom'), ...SpellParts.readParts(raw, base), imageUrl: null });
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(saved)) return saved.filter(item => item && typeof item === 'object').slice(0, SpellParts.MAX_SPELLS).map(item => clean(item));
    } catch { /* sorts illisibles : on repart des modèles */ }
    return STARTERS.map(([family, rank]) => clean(SpellParts.PRESETS[family][1][rank]));
  }

  function openSandbox() {
    const d = dialog(tr('Bac à sable des sorts'));
    d.box.classList.add('sandbox');
    let spells = load(), chosen = spells[0]?.id || null, placed = [], hits = [], drag = null, loop = 0;
    const hero = { x: -3.5 * CELL, y: CELL / 2 }, enemy = { x: 3.5 * CELL, y: CELL / 2 };

    // --- Terrain ------------------------------------------------------------------------------------
    const ground = el('div', null, 'sandbox-ground'), canvas = el('canvas'), above = el('canvas', null, 'spells'), ctx = canvas.getContext('2d');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', tr('Terrain d’essai. Les flèches déplacent votre pion d’une case, Entrée lance le sort choisi sur l’ennemi.'));
    above.setAttribute('aria-hidden', 'true');
    ground.append(canvas, above);
    const view = () => {
      const zoom = Math.max(0.45, Math.min(canvas.clientWidth / (12 * CELL), canvas.clientHeight / (7 * CELL), 1.7)), shake = GameFeel.shakeOffset(performance.now());
      return { zoom, x: canvas.clientWidth / 2 + shake.x, y: canvas.clientHeight / 2 + shake.y };
    };
    const redraw = () => { if (!loop) loop = requestAnimationFrame(draw); };
    const stage = window.SpellFx.stage(above, view, {
      follow: () => hero,
      onStrong: () => { GameFeel.shake(performance.now()); redraw(); }
    });
    function draw(now) {
      loop = 0;
      const ratio = Math.min(window.devicePixelRatio || 1, 2), width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio), { x, y, zoom } = view();
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = MAP_THEME.ground;
      ctx.fillRect(0, 0, width, height);
      ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * x, ratio * y);
      const wide = Math.ceil(x / zoom / CELL) + 1, tall = Math.ceil(y / zoom / CELL) + 1;
      ctx.strokeStyle = MAP_THEME.grid;
      ctx.lineWidth = 1 / zoom;
      ctx.beginPath();
      for (let i = -wide; i <= wide; i++) { ctx.moveTo(i * CELL, -tall * CELL); ctx.lineTo(i * CELL, tall * CELL); }
      for (let i = -tall; i <= tall; i++) { ctx.moveTo(-wide * CELL, i * CELL); ctx.lineTo(wide * CELL, i * CELL); }
      ctx.stroke();
      hits = hits.filter(hit => now - hit.at < 400);
      // Le dessin de l'ennemi recule un instant ; lui ne bouge pas.
      const push = window.motionAllowed() && hits.filter(hit => now >= hit.at).map(hit => GameFeel.recoil((now - hit.at) / 1000 + GameFeel.CONTACT, hit.angle, false, GameFeel.prefs().intensity)).find(Boolean);
      piece(enemy, { color: MAP_THEME.danger, icon: 'person', rim: MAP_THEME.ink, name: tr('Ennemi'), push });
      piece(hero, { color: '#2e6b3f', icon: 'person', rim: MAP_THEME.line, name: tr('Vous') });
      if (hits.length || GameFeel.shakeOffset(now).x || GameFeel.shakeOffset(now).y) redraw();
    }
    function piece({ x, y }, { color, icon, rim, name, push }) {
      ctx.save();
      if (push) ctx.translate(push.x, push.y);
      ctx.beginPath();
      ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      for (const [tone, width] of [[MAP_THEME.ink, 5], [rim, 2.5]]) { ctx.strokeStyle = tone; ctx.lineWidth = width; ctx.stroke(); }
      Icons.draw(ctx, icon, x, y, RADIUS * 1.35, MAP_THEME.line);
      ctx.restore();
      const scale = 1 / Math.max(0.8, view().zoom);
      ctx.save();
      ctx.translate(x, y + RADIUS + 7);
      ctx.scale(scale, scale);
      ctx.font = MAP_THEME.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const width = ctx.measureText(name).width + 12;
      ctx.fillStyle = MAP_THEME.ink;
      ctx.fillRect(-width / 2, 0, width, 20);
      ctx.fillStyle = MAP_THEME.line;
      ctx.fillText(name, 0, 10);
      ctx.restore();
    }

    // --- Lancer ---------------------------------------------------------------------------------------
    const say = text => { d.status.textContent = text; };
    const spellNow = () => spells.find(spell => spell.id === chosen);
    function cast(spell, target = enemy) {
      if (!spell) return say(tr('Composez d’abord un sort.'));
      choose(spell.id);
      const { id: spellId, rounds, ...look } = spell, own = !SpellParts.needsAim(spell.form), from = { ...hero }, to = own ? from : { x: target.x, y: target.y };
      const shown = { ...look, id: nextId(), seed: Math.floor(Math.random() * 2 ** 32), tokenId: 'hero', from, to, ...(spell.form === 'chain' && { more: [] }), ...(rounds > 0 && { stays: true }) };
      stage.cast(shown);
      window.soundSpell(shown);
      if (rounds > 0) {
        const far = Math.hypot(to.x - from.x, to.y - from.y) > 1;
        placed = [...placed.slice(1 - MOST_PLACED), { ...shown, rounds, x: to.x, y: to.y, angle: far ? Math.atan2(to.y - from.y, to.x - from.x) : -Math.PI / 2 }];
        syncPlaced();
      }
      // Touché ? Le sort s'arrête sur l'ennemi, ou sa zone le couvre.
      const touched = Math.hypot(enemy.x - to.x, enemy.y - to.y) < Math.max(REACH, spell.size * CELL / 2);
      if (touched && !['heal', 'bless', 'sleep'].includes(spell.ending)) {
        const wait = window.SpellFx.rhythm(shown).contact * 1000, angle = Math.atan2(enemy.y - from.y, enemy.x - from.x);
        hits.push({ at: performance.now() + wait, angle });
        redraw();
      }
      say(tr`${spell.name} : ${SpellParts.describe(spell)}.`);
    }
    const turns = el('div', null, 'sandbox-turns hidden');
    function syncPlaced() {
      stage.keep(placed);
      turns.classList.toggle('hidden', !placed.length);
    }
    turns.append(button(tr('Manche suivante'), () => {
      const ended = placed.filter(spell => spell.rounds <= 1);
      for (const spell of ended) { stage.finish(spell.id); window.soundSpellEnd(spell); }
      placed = placed.filter(spell => spell.rounds > 1).map(spell => ({ ...spell, rounds: spell.rounds - 1 }));
      syncPlaced();
      say(ended.length ? tr`Le sort se termine : ${ended.map(spell => spell.name).join(', ')}.` : placed.map(spell => tr`${spell.name} : encore ${spell.rounds}`).join(', '));
      if (!placed.length) canvas.focus({ preventScroll: true });
    }), button(tr('Effacer les sorts'), () => { placed = []; stage.clear(); syncPlaced(); say(tr('Le terrain est vide.')); canvas.focus({ preventScroll: true }); }));

    // --- Gestes ---------------------------------------------------------------------------------------
    const pointAt = event => { const box = canvas.getBoundingClientRect(), { x, y, zoom } = view(); return { x: (event.clientX - box.left - x) / zoom, y: (event.clientY - box.top - y) / zoom }; };
    const near = (a, b, reach) => Math.hypot(a.x - b.x, a.y - b.y) <= reach;
    /** Case la plus proche, sur le terrain visible. */
    const inside = point => {
      const { zoom } = view(), limit = size => Math.max(0, Math.floor(size / 2 / zoom / CELL) - 1) * CELL + CELL / 2, w = limit(canvas.clientWidth), h = limit(canvas.clientHeight), { x, y } = Grid.snapToken(point);
      return { x: Math.max(-w, Math.min(w, x)), y: Math.max(-h, Math.min(h, y)) };
    };
    function moveHero(point) {
      const goal = inside(point);
      if (near(goal, enemy, 1)) { say(tr('L’ennemi occupe cette case.')); return false; }
      Object.assign(hero, goal);
      return true;
    }
    const settle = start => { if (!moveHero(hero)) Object.assign(hero, start); stage.redraw(); redraw(); };
    canvas.addEventListener('pointerdown', event => {
      if (event.button || drag) return;
      const point = pointAt(event), held = near(point, hero, Math.max(REACH, 26 / view().zoom));
      drag = { id: event.pointerId, held, start: { ...hero }, dx: hero.x - point.x, dy: hero.y - point.y, fromX: event.clientX, fromY: event.clientY, moved: false };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.toggle('is-dragging', held);
    });
    canvas.addEventListener('pointermove', event => {
      const point = pointAt(event);
      if (!drag) { canvas.classList.toggle('is-hero', near(point, hero, REACH)); return; }
      if (event.pointerId !== drag.id) return;
      if (Math.hypot(event.clientX - drag.fromX, event.clientY - drag.fromY) > 6) drag.moved = true;
      if (!drag.held || !drag.moved) return;
      Object.assign(hero, { x: point.x + drag.dx, y: point.y + drag.dy });
      stage.redraw();
      redraw();
    });
    const release = (event, cancelled) => {
      if (event.pointerId !== drag?.id) return;
      const { held, moved, start } = drag;
      drag = null;
      canvas.classList.remove('is-dragging');
      if (held) { if (cancelled) Object.assign(hero, start); if (moved) settle(start); }
      else if (!moved && !cancelled) { const point = pointAt(event); cast(spellNow(), near(point, enemy, REACH) ? enemy : point); }
    };
    canvas.addEventListener('pointerup', event => release(event, false));
    canvas.addEventListener('pointercancel', event => release(event, true));
    canvas.addEventListener('keydown', event => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (step) { if (moveHero({ x: hero.x + step[0] * CELL, y: hero.y + step[1] * CELL })) { stage.redraw(); redraw(); } }
      else if (event.key === 'Enter' || event.key === ' ') { if (!event.repeat) cast(spellNow()); }
      else return;
      event.preventDefault();
    });

    // --- Sorts ----------------------------------------------------------------------------------------
    const store = () => { try { localStorage.setItem(KEY, JSON.stringify(spells)); } catch { say(tr('Ce navigateur refuse d’enregistrer : vos sorts seront perdus en fermant la page.')); } };
    const target = { local: {
      spells: () => spells,
      save(raw) {
        const at = spells.findIndex(spell => spell.id === raw.id);
        if (at < 0 && spells.length >= SpellParts.MAX_SPELLS) throw new Error(tr`${SpellParts.MAX_SPELLS} sorts au plus.`);
        const spell = at < 0 ? clean({ ...raw, id: null }) : clean({ ...spells[at], ...raw }, spells[at]);
        spells = at < 0 ? [...spells, spell] : spells.map(item => (item.id === spell.id ? spell : item));
        chosen = spell.id;
        say(tr`${spell.name} est prêt : touchez l’ennemi pour le lancer.`);
        store();
        sync();
      },
      remove(id) {
        spells = spells.filter(spell => spell.id !== id);
        if (chosen === id) chosen = spells[0]?.id || null;
        store();
        sync();
      },
      cast: spell => cast(spell)
    } };
    const list = window.spellList(target, d.status), ready = selectField(tr('Sort à lancer'), []);
    const go = button(tr('Lancer sur l’ennemi'), () => cast(spellNow()));
    go.classList.add('btn-primary');
    ready.control.addEventListener('change', () => { chosen = ready.control.value; });
    function choose(id) { chosen = id; ready.control.value = id; }
    function sync() {
      list.sync();
      ready.control.replaceChildren(...spells.map(spell => { const option = el('option', spell.name); option.value = spell.id; return option; }));
      ready.control.disabled = go.disabled = !spells.length;
      if (chosen) ready.control.value = chosen;
    }
    const sound = el('label', null, 'check'), box = el('input');
    box.type = 'checkbox';
    box.checked = window.trySounds(true);
    box.addEventListener('change', () => window.trySounds(true, !box.checked));
    sound.append(box, el('span', tr('Sons')));

    const side = el('div', null, 'sandbox-side'), aim = el('div', null, 'sandbox-cast');
    aim.append(ready.wrapper, go);
    side.append(d.status, aim, turns, el('p', tr('Glissez votre pion pour le déplacer. Touchez l’ennemi, ou un autre endroit, pour y lancer le sort choisi.'), 'hint'), list.node, sound, el('p', tr('Vos sorts restent dans ce navigateur. Exportez-les pour les importer dans la fiche d’un héros.'), 'hint'));
    d.body.append(ground, side);
    sync();
    const watch = new ResizeObserver(() => { Object.assign(hero, inside(hero)); stage.redraw(); redraw(); });
    watch.observe(ground);
    window.addEventListener('motion-changed', redraw);
    window.sandboxStatus = () => ({ hero: { ...hero }, enemy: { ...enemy }, chosen, spells: spells.length, lasting: placed.map(({ name, rounds }) => ({ name, rounds })), hits: hits.length, ...stage.status() });
    window.sandboxPoint = ({ x, y }) => { const r = canvas.getBoundingClientRect(), v = view(); return { x: r.left + v.x + x * v.zoom, y: r.top + v.y + y * v.zoom }; };
    d.box.addEventListener('close', () => {
      watch.disconnect();
      window.removeEventListener('motion-changed', redraw);
      cancelAnimationFrame(loop);
      stage.clear();
      window.trySounds(false);
      delete window.sandboxStatus;
      delete window.sandboxPoint;
      opener.focus();
    });
    redraw();
    canvas.focus({ preventScroll: true });
  }
  opener.addEventListener('click', openSandbox);
})();
