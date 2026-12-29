'use strict';

// Attaques composées par le MJ : les mots communs aux monstres et aux boss, le formulaire avec son aperçu,
// et la fenêtre ouverte depuis la fiche d'attaque d'un monstre. Le serveur contrôle ce qui est enregistré.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run } = window.VttUI;

  // --- Mots ------------------------------------------------------------------------------------------
  const TYPES = { acid: tr('d’acide'), bludgeoning: tr('contondants'), cold: tr('de froid'), fire: tr('de feu'), force: tr('de force'), lightning: tr('de foudre'), necrotic: tr('nécrotiques'), piercing: tr('perforants'),
    poison: tr('de poison'), psychic: tr('psychiques'), radiant: tr('radiants'), slashing: tr('tranchants'), thunder: tr('de tonnerre') };
  const DICE = { dodge: tr('Esquive'), perception: tr('Perception'), strength: tr('Force'), endurance: tr('Résistance'), will: tr('Volonté') };
  const SAVES = { DEX: DICE.dodge, PER: DICE.perception, STR: DICE.strength, CON: DICE.endurance, WIS: DICE.will, INT: DICE.will, CHA: DICE.will };
  const stateName = id => RPG_CONDITIONS_CATALOGUE.find(condition => condition.id === id)?.name || '';
  const cellsText = count => (count > 1 ? tr`${count} cases` : tr('1 case'));
  /** Ce que fait une attaque, en une ligne. */
  function facts(attack) {
    const { kind, shape, range, far, radius, width, arm, arc, inner, save, damage, type, effect, recharge, uses } = attack;
    const place = { single: () => (range > 1 ? tr`Un héros à ${cellsText(range)}` : tr('Un héros au contact')) + (far ? tr`, ${far} au plus` : ''), cone: () => (arc > 60 ? tr`Cône de ${range} cases, ${arc}°` : tr`Cône de ${range} cases`), line: () => (attack.charge ? tr`Couloir de ${range} × ${width} cases, jusqu’au premier obstacle` : tr`Couloir de ${range} × ${width} cases`),
      ring: () => (inner ? tr`Anneau, de ${inner} à ${range} cases` : range > 15 ? tr('Tous ceux qui l’entendent') : tr`Autour de lui, ${cellsText(range)}`), disc: () => tr`Cercle de ${cellsText(radius)}, visé à ${cellsText(range)}`,
      cross: () => tr`Croix, bras de ${arm} cases, à ${range} cases`, arena: () => tr('Toute l’arène, sauf les refuges'),
      discs: () => tr`Un à trois cercles de ${cellsText(radius)}, à ${range} cases, un par tête vivante`,
      seeds: () => (attack.count > 1 ? tr`${attack.count} bourgeons au plus, à ${range} cases, cercle de ${cellsText(radius)}` : tr`Un bourgeon, à ${range} cases, cercle de ${cellsText(radius)}`) }[shape]();
    return [place, kind === 'hit' ? `${DICE.dodge} ${tr`contre ${attack.bonus + 12}`}` : `${SAVES[save]} ${tr`contre ${attack.dc}`}`, damage && `${damage}${type ? ` ${TYPES[type]}` : ''}`, effect && stateName(effect), attack.echo && tr`puis un écho, ${attack.echo.damage}`,
      recharge && (recharge < 6 ? tr`recharge ${recharge} à 6` : tr('recharge 6')), uses && tr`${uses} par jour`].filter(Boolean).join(', ');
  }
  window.StrikeWords = { TYPES, DICE, SAVES, stateName, cellsText, facts };

  const SHAPES = { single: tr('Un héros'), cone: tr('Cône devant lui'), line: tr('Couloir devant lui'), ring: tr('Autour de lui'), disc: tr('Cercle visé'), cross: tr('Croix visée'), arena: tr('Toute l’arène, sauf les refuges'), seeds: tr('Bourgeons à couper') };
  const GESTURES = { bite: tr('Morsure'), claw: tr('Griffes'), slam: tr('Coup lourd'), tail: tr('Coup de queue'), charge: tr('Charge'), gore: tr('Cornes'), stomp: tr('Piétinement'), sting: tr('Dard'), tentacle: tr('Tentacule'), grip: tr('Étreinte'), swallow: tr('Engloutissement'),
    blade: tr('Lame'), thrust: tr('Pointe'), shoot: tr('Tir'), throw: tr('Jet d’un objet'), web: tr.given('Toile'), ray: tr.given('Rayon'), bolt: tr('Trait magique'), gaze: tr('Regard'), touch: tr('Contact magique'), swarm: tr('Nuée'), breath: tr('Souffle'), burst: tr.given('Onde'), roar: tr('Cri'),
    dragon_claw: tr('Grandes griffes'), golem_fist: tr.given('Poing de pierre'), golem_rebuttal: tr.given('Rebond runique'), dragon_breath: tr('Grand souffle'), dragon_tail: tr('Grand balayage'), golem_slam: tr('Fracas au sol'), dragon_dive: tr.given('Passage rasant'), golem_ring: tr('Séisme'), golem_cross: tr.given('Croix de fractures'), dragon_inferno: tr('Fournaise'),
    ...Object.fromEntries(['roncevieille', 'liche'].flatMap(key => Bosses.BOSSES[key].attacks.map(({ id, name }) => [id, tr.given(name)]))) };
  const DAMAGE = { slashing: tr('Tranchant'), piercing: tr('Perforant'), bludgeoning: tr('Contondant'), fire: tr.given('Feu'), cold: tr('Froid'), lightning: tr('Foudre'), acid: tr('Acide'), poison: tr('Poison'), thunder: tr.given('Tonnerre'), necrotic: tr('Nécrotique'), radiant: tr('Radiant'), psychic: tr('Psychique'), force: tr('Force magique') };
  const ROLLS = [['', tr('Esquive, contre un coup')], ['DEX', tr('Esquive, contre une zone (Dextérité)')], ['STR', tr('Force')], ['CON', tr('Résistance (Constitution)')], ['WIS', tr('Volonté (Sagesse)')], ['INT', tr('Volonté (Intelligence)')], ['CHA', tr('Volonté (Charisme)')], ['PER', tr('Perception')]];
  const KINDS = [['strike', tr('Immédiate, à son tour')], ['major', tr('Annoncée un tour avant')], ['legendary', tr('Légendaire, après le tour d’un héros')]];
  const MEASURES = { single: { range: tr('Portée, en cases') }, cone: { range: tr('Longueur, en cases'), arc: tr('Ouverture, en degrés') }, line: { range: tr('Longueur, en cases'), width: tr('Largeur, en cases') }, ring: { range: tr('Étendue, en cases') },
    disc: { radius: tr('Rayon, en cases'), range: tr('Portée, en cases') }, cross: { arm: tr('Bras, en cases'), range: tr('Portée, en cases') }, arena: {}, seeds: { count: tr('Bourgeons par lancer'), radius: tr('Rayon de l’éclosion, en cases'), range: tr('Portée, en cases') } };

  const checkbox = (text, on = false) => { const wrapper = el('label', null, 'check'), control = el('input'); control.type = 'checkbox'; control.checked = on; wrapper.append(control, el('span', text)); return { wrapper, control }; };
  const fold = (text, ...nodes) => { const box = el('details', null, 'attack-more'); box.append(el('summary', text), ...nodes); return box; };
  window.VttUI.checkbox = checkbox;

  // --- Aperçu ----------------------------------------------------------------------------------------
  const { CELL } = Grid, HOME = { x: 40 * CELL, y: 40 * CELL };
  /** Le terrain d'essai : le monstre, un héros et la zone, puis l'animation par-dessus. Rien ne part au serveur. */
  function previewer() {
    const node = el('div', null, 'attack-preview'), ground = el('canvas'), above = el('canvas');
    node.setAttribute('role', 'img');
    node.append(ground, above);
    let scene = { left: 0, right: 100, top: 0, bottom: 100 };
    const view = () => { const zoom = Math.min(above.clientWidth / (scene.right - scene.left), above.clientHeight / (scene.bottom - scene.top), 1.4) || 1; return { zoom, x: above.clientWidth / 2 - (scene.left + scene.right) / 2 * zoom, y: above.clientHeight / 2 - (scene.top + scene.bottom) / 2 * zoom }; };
    const stage = window.SpellFx.stage(above, view);
    function show(attack, { size, color }) {
      const from = { ...HOME, size }, edge = size / 2, reach = attack.shape === 'single' ? Math.min(attack.range, 6) : { cone: attack.range / 2, line: attack.range / 2, ring: ((attack.inner || 0) + attack.range + 1) / 2, disc: Math.min(attack.range, 5), cross: Math.min(attack.range, 5), arena: 4, seeds: Math.min(attack.range, 4) }[attack.shape];
      const hero = { x: HOME.x + edge + Math.max(0.6, reach) * CELL, y: HOME.y, size: 40 }, aim = ['cross', 'disc'].includes(attack.shape) ? Bosses.centerOf(Bosses.cellAt(hero)) : hero;
      const sown = attack.shape === 'seeds', [column, row] = Bosses.cellAt(hero), buds = sown ? [[column, row], [column + 2, row + 2], [column + 1, row - 3]].slice(0, attack.count) : [], circles = buds.map(cell => ({ cell, cells: Bosses.seedCells(attack, cell, { boss: from, walls: [] }) }));
      const cells = attack.shape === 'single' ? [] : sown ? Bosses.union(circles) : Bosses.zone(attack, { boss: from, aim, arena: Bosses.arenaAround(from) }).cells;
      const xs = [from.x - edge, hero.x + 20, ...cells.flatMap(([x]) => [x * CELL, (x + 1) * CELL])], ys = [from.y - edge - 60, from.y + edge, hero.y - 90, ...cells.flatMap(([, y]) => [y * CELL, (y + 1) * CELL])];
      scene = { left: Math.min(...xs) - 30, right: Math.max(...xs) + 30, top: Math.min(...ys) - 10, bottom: Math.max(...ys) + 20 };
      const ratio = Math.min(devicePixelRatio || 1, 2), ctx = ground.getContext('2d'), { zoom, x, y } = view();
      ground.width = ground.clientWidth * ratio;
      ground.height = ground.clientHeight * ratio;
      ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * x, ratio * y);
      if (sown) for (const item of circles) window.drawSeedPreview(ctx, item.cells, item.cell);
      else window.drawDanger(ctx, cells, false);
      for (const [spot, fill] of [[from, color], [hero, '#ffffff']]) { ctx.beginPath(); ctx.arc(spot.x, spot.y, spot.size / 2, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = MAP_THEME.ink; ctx.stroke(); }
      clear();
      const note = { type: 'strike', id: 'apercu', key: Bosses.OWN, attack: Bosses.OWN, look: { name: attack.name, act: attack.act, shape: attack.shape, type: attack.type }, cells: sown ? buds : cells, safe: [], from, aim, angle: 0, targets: sown ? [] : [{ tokenId: null, ...hero, die: attack.save ? { DEX: 'dodge', STR: 'strength', CON: 'endurance', PER: 'perception' }[attack.save] || 'will' : 'dodge', natural: 8, total: 8, out: 'hit' }] };
      const play = more => window.bossFx.play({ ...note, ...more }, { show: act => stage.act(act), zoom });
      play();
      // Ce qui vient au tour suivant : l'éclosion, ou l'écho.
      const next = Bosses.laterOf(attack);
      if (next) later = setTimeout(() => play({ look: { name: next.name, act: next.act, shape: next.shape, type: next.type }, attack: next.id, cells, spots: sown ? buds : [cells[0]], aim: null }), 2100);
    }
    let later = null;
    function clear() { clearTimeout(later); stage.clear(); }
    return { node, show, clear };
  }

  // --- Formulaire ------------------------------------------------------------------------------------
  /**
   * Réglages d'une attaque : { node, read, stop }. `boss` : celle d'un boss, avec ses phases ; `force` : { damage, flat, bonus, dc },
   * d'où viennent les chiffres proposés ; `look` : taille et couleur du monstre dans l'aperçu.
   */
  window.attackForm = ({ attack, boss = null, force, look }) => {
    const fresh = !attack, draft = structuredClone(attack || { name: '', shape: 'single', act: 'claw', type: 'slashing', ...(boss && { kind: 'strike', phases: Array.from({ length: boss.phases }, (_, i) => i + 1) }) });
    const stage = previewer(), node = el('div', null, 'stack attack-form'), name = field(tr('Nom')), text = field(tr('Description (facultatif)'));
    Object.assign(name.control, { maxLength: 60, value: draft.name });
    Object.assign(text.control, { maxLength: 300, value: draft.text || '' });
    const shapes = boss ? OwnAttacks.SHAPES : OwnAttacks.MONSTER_SHAPES, shape = selectField(tr('Cible'), shapes.map(key => [key, SHAPES[key]])), measures = el('div', null, 'boss-numbers');
    if (!shapes.includes(draft.shape)) draft.shape = 'single';
    const act = selectField(tr('Animation'), []), again = button(tr('Voir l’animation'), () => replay());
    const roll = selectField(tr('Dé du héros'), ROLLS), level = field('', 'number'), reach = el('p', null, 'hint');
    const damage = field(tr('Dégâts')), mean = el('p', null, 'hint'), type = selectField(tr('Type'), OwnAttacks.TYPES.map(key => [key, DAMAGE[key]])), half = checkbox(tr('Dé réussi : moitié des dégâts'), draft.half !== false);
    const effect = selectField(tr('État donné'), [['', tr('Aucun')], ...OwnAttacks.EFFECTS.map(id => [id, stateName(id)])]), charged = checkbox(tr('Se charge un tour, avec un « ! » au-dessus du monstre'), draft.charged === true);
    const recharge = selectField(tr('Recharge, au début de son tour'), [['', tr('Aucune')], ...[6, 5, 4, 3, 2].map(from => [from, from === 6 ? tr('Sur un 6') : tr`De ${from} à 6`])]);
    const uses = field(tr('Usages par jour (vide : sans limite)'), 'number');
    Object.assign(uses.control, { min: 1, max: 9, value: draft.uses || '', inputMode: 'numeric' });
    damage.control.placeholder = '2d6+3';
    shape.control.value = draft.shape;
    roll.control.value = draft.save || '';
    type.control.value = OwnAttacks.TYPES.includes(draft.type) ? draft.type : 'slashing';
    effect.control.value = OwnAttacks.EFFECTS.includes(draft.effect) ? draft.effect : '';
    recharge.control.value = draft.recharge || '';
    // Un boss décide aussi quand son attaque sert.
    const kind = selectField(tr('Quand'), KINDS), phases = el('fieldset', null, 'attack-phases'), after = selectField(tr('Elle suit'), [['near', tr('un héros proche')], ...(boss?.guard ? [['guarded', tr('un coup sur sa garde')]] : []), ...(boss && OwnAttacks.leavesMarks(boss) ? [['cut', tr('un bourgeon ou un sablier détruit')]] : [])]), near = field(tr('Distance du héros, en cases'), 'number');
    const cover = checkbox(tr('Les murs et les refuges protègent'), draft.cover !== false), inner = field(tr('Centre sûr, en cases'), 'number'), rest = selectField(tr('Repos avant de resservir'), [['', tr('Aucun')], ...[1, 2, 3, 4, 5, 6].map(turns => [turns, turns > 1 ? tr`${turns} tours` : tr('1 tour')])]);
    const echo = checkbox(tr('Laisse un écho : ses cases frappent encore au tour suivant'), Boolean(draft.echo)), echoHurt = field(tr('Dégâts de l’écho')), echoType = selectField(tr('Nature de l’écho'), OwnAttacks.TYPES.map(key => [key, DAMAGE[key]])), later = field(tr('Nom de ce qui suit'));
    echoHurt.control.value = draft.echo?.damage || '2d6';
    echoHurt.control.placeholder = '2d6';
    echoType.control.value = draft.echo?.type || 'force';
    Object.assign(later.control, { maxLength: 60, value: draft.later || '' });
    let titled = Boolean(draft.later);
    const boxes = boss ? Array.from({ length: boss.phases }, (_, i) => checkbox(tr`Phase ${i + 1}`, draft.phases?.includes(i + 1))) : [];
    kind.control.value = draft.kind || 'strike';
    after.control.value = draft.after || 'near';
    if (!after.control.value) after.control.value = 'near';
    Object.assign(near.control, { min: 1, max: 30, value: draft.reach || 2, inputMode: 'numeric' });
    Object.assign(inner.control, { min: 0, max: 14, value: draft.inner || 0, inputMode: 'numeric' });
    rest.control.value = draft.rest || '';
    phases.append(el('legend', tr('Phases où elle sert'), 'label'), ...boxes.map(({ wrapper }) => wrapper));

    let typed = Boolean(draft.damage) || !fresh, tuned = !fresh, waiting = null, rulers = {};
    damage.control.value = draft.damage || '';
    if (!boss) level.control.value = draft.save ? draft.dc : draft.bonus ?? force.bonus;
    const integer = ({ control }) => (control.value.trim() === '' ? NaN : Number(control.value));
    function drawMeasures() {
      const now = shape.control.value;
      rulers = Object.fromEntries(OwnAttacks.RULERS[now].map(([key, min, max, start]) => {
        const view = field(MEASURES[now][key], 'number'), known = attack && draft.shape === now ? draft[key] : undefined;
        Object.assign(view.control, { min, max, step: key === 'arc' ? 5 : 1, value: Math.max(min, Math.min(max, known ?? start)), inputMode: 'numeric' });
        return [key, view];
      }));
      measures.replaceChildren(...Object.values(rulers).map(({ wrapper }) => wrapper));
      const kept = act.control.value || draft.act, acts = OwnAttacks.actsFor(now, Boolean(boss));
      act.control.replaceChildren(...acts.map(id => { const option = el('option', GESTURES[id]); option.value = id; return option; }));
      act.control.value = acts.includes(kept) ? kept : acts[0];
    }
    /** Ce qui est écrit, tel quel : le serveur et `readAttack` disent ce qui ne va pas. */
    function raw() {
      const save = roll.control.value, attackNow = {
        ...(attack?.id && { id: attack.id }), name: name.control.value, text: text.control.value, shape: shape.control.value, act: act.control.value, ...Object.fromEntries(Object.entries(rulers).map(([key, view]) => [key, integer(view)])),
        damage: damage.control.value, type: type.control.value, effect: effect.control.value, half: half.control.checked, ...(save && { save })
      };
      return boss ? { ...attackNow, kind: kind.control.value, phases: boxes.flatMap(({ control }, i) => (control.checked ? [i + 1] : [])), cover: cover.control.checked, inner: integer(inner), rest: Number(rest.control.value), later: later.control.value, ...(echo.control.checked && { echo: { damage: echoHurt.control.value, type: echoType.control.value, save: draft.echo?.save } }), after: after.control.value, reach: integer(near) }
        : { ...attackNow, [save ? 'dc' : 'bonus']: integer(level), charged: charged.control.checked, recharge: Number(recharge.control.value), uses: uses.control.value.trim() === '' ? 0 : integer(uses) || -1 };
    }
    const read = () => OwnAttacks.readAttack(raw(), { boss });
    function replay() {
      clearTimeout(waiting);
      if (!node.isConnected) return;
      let ready;
      try { ready = OwnAttacks.readAttack({ ...raw(), name: name.control.value || '…', damage: '1', phases: [1], ...(echo.control.checked && { echo: { damage: '1', type: 'force' } }) }, { boss }); } catch { return; } // mesure en cours de frappe
      stage.node.setAttribute('aria-label', tr`Aperçu : ${GESTURES[ready.act]}, ${facts({ ...ready, damage: '', kind: 'hit', bonus: 0 }).split(', ')[0]}`);
      stage.show(ready, look);
    }
    function sync() {
      const now = shape.control.value, saved = roll.control.value !== '', legendary = kind.control.value === 'legendary', hide = (view, gone) => (view.wrapper || view).classList.toggle('hidden', gone), sown = now === 'seeds', echoes = Boolean(boss) && kind.control.value === 'major' && OwnAttacks.ECHOES.includes(now);
      if (!typed) damage.control.value = OwnAttacks.suggest(force, { effect: effect.control.value, range: integer(rulers.range || level), shape: now, charged: charged.control.checked || (boss && kind.control.value === 'major') });
      let average = null;
      try { average = OwnAttacks.average(OwnAttacks.readDamage(damage.control.value)); } catch { /* en cours de frappe */ }
      mean.textContent = average === null ? tr('Écrivez les dégâts comme « 2d6+3 ».') : average ? tr`En moyenne, ${Math.round(average)} PV.` : tr('Sans dégâts : l’état seul.');
      hide(half, !saved);
      if (!boss) {
        level.wrapper.querySelector('.label').textContent = saved ? tr('Difficulté') : tr('Bonus d’attaque');
        if (!tuned) level.control.value = saved ? force.dc : force.bonus;
      }
      const goal = boss ? (saved ? boss.dc : boss.bonus + 12) : integer(level) + (saved ? 0 : 12);
      reach.textContent = Number.isFinite(goal) ? tr`Le héros s’en sort à partir de ${goal}.` : '';
      hide(cover, !['cone', 'line', 'disc'].includes(now));
      hide(inner, now !== 'ring');
      hide(rest, kind.control.value !== 'major');
      hide(after, !legendary || after.control.options.length < 2);
      hide(echo, !echoes);
      hide(echoRow, !echoes || !echo.control.checked);
      hide(later, !sown && !(echoes && echo.control.checked));
      if (!titled) later.control.value = sown ? tr('Éclosion') : tr('Écho');
      damage.wrapper.querySelector('.label').textContent = sown ? tr('Dégâts de l’éclosion') : tr('Dégâts');
      hide(near, !legendary);
    }
    const changed = (view, more) => view.control.addEventListener('input', () => { more?.(); sync(); clearTimeout(waiting); waiting = setTimeout(replay, 250); });
    const echoRow = el('div', null, 'cols');
    echoRow.append(echoHurt.wrapper, echoType.wrapper);
    // Des bourgeons se sèment à son tour, et demandent toujours un dé.
    const fitSeeds = () => { const sown = shape.control.value === 'seeds'; for (const option of kind.control.options) option.disabled = sown && option.value !== 'strike'; roll.control.options[0].disabled = sown; if (sown) { kind.control.value = 'strike'; roll.control.value ||= 'CON'; } };
    shape.control.addEventListener('input', () => { drawMeasures(); fitSeeds(); if (!tuned && !boss) roll.control.value = shape.control.value === 'single' ? '' : 'DEX'; if (!attack && boss) roll.control.value = { single: '', seeds: 'CON' }[shape.control.value] ?? 'DEX'; });
    drawMeasures();
    fitSeeds();
    changed(shape);
    for (const view of [act, type, effect, charged, half, kind, after, near, cover, inner, rest, recharge, echo, echoHurt, echoType]) changed(view);
    later.control.addEventListener('input', () => { titled = true; });
    changed(roll, () => { tuned = false; });
    changed(level, () => { tuned = true; });
    changed(damage, () => { typed = damage.control.value.trim() !== ''; });
    measures.addEventListener('input', () => { sync(); clearTimeout(waiting); waiting = setTimeout(replay, 250); });

    const cols = (...views) => { const box = el('div', null, 'cols'); box.append(...views.map(view => view.wrapper || view)); return box; };
    node.append(stage.node, name.wrapper, ...(boss ? [cols(kind, rest), phases, cols(after, near)] : []), cols(shape, act), measures, ...(boss ? [cover.wrapper, inner.wrapper] : []), again,
      boss ? roll.wrapper : cols(roll, level), reach, cols(damage, type), mean, half.wrapper, effect.wrapper, ...(boss ? [echo.wrapper, echoRow, later.wrapper] : [charged.wrapper, cols(recharge, uses)]), text.wrapper);
    sync();
    requestAnimationFrame(replay);
    return { node, read, name: name.control, stop: () => { clearTimeout(waiting); stage.clear(); } };
  };
  const tokenOf = id => (tacticalMapState.tokens || []).find(token => token.id === id) || null;

  // --- Attaque d'un monstre --------------------------------------------------------------------------
  /** `attack` : à modifier (avec son identifiant) ou à copier (sans). `done` : après l'enregistrement. */
  window.editAttack = async ({ tokenId, attack = null, force, done }) => {
    const token = tokenOf(tokenId);
    if (CURRENT_ROLE !== 'mj' || !token) return;
    const known = Boolean(attack?.id), d = dialog(known ? tr`Modifier : ${attack.name}` : tr`Une attaque pour ${token.name}`), holder = el('div'), start = el('div');
    d.box.classList.add('dialog-wide');
    let form = null;
    const fill = source => { form?.stop(); form = window.attackForm({ attack: source, force, look: { size: Number(token.size) || 40, color: token.color || '#b4532a' } }); holder.replaceChildren(form.node); };
    const save = button(tr('Enregistrer'), run(d.status, async () => { await ask('monster:own', { tokenId, attack: form.read() && { ...form.read(), id: attack?.id } }); d.box.close(); done?.(); })), actions = el('div', null, 'actions');
    save.classList.add('btn-primary');
    actions.append(save);
    if (known) actions.append(button(tr('Supprimer'), run(d.status, async () => { if (!confirm(tr`Supprimer « ${attack.name} » ?`)) return; await ask('monster:own:remove', { tokenId, attackId: attack.id }); d.box.close(); done?.(); })));
    const share = el('div', null, 'actions'), receive = window.importButton(tr('Importer un fichier'), d.status, text => { fill(ShareFiles.readAttack(text)); d.status.textContent = tr('Attaque importée : vérifiez, puis enregistrez.'); });
    share.append(button(tr('Ranger dans la bibliothèque'), run(d.status, async () => { const ready = form.read(); await emit('library:create', { type: 'attack', name: ready.name, data: ready }); d.status.textContent = tr`« ${ready.name} » est dans votre bibliothèque.`; await shelves(); })),
      button(tr('Enregistrer dans un fichier'), run(d.status, () => { const ready = form.read(); window.saveFile('attaque', ready.name, ShareFiles.packAttack(ready)); })), receive.node);
    /** Attaques déjà rangées : un point de départ. */
    async function shelves() {
      const { result } = await emit('library:list'), mine = result.entries.filter(entry => entry.type === 'attack').sort((a, b) => a.name.localeCompare(b.name));
      if (!mine.length || known) return start.replaceChildren();
      const from = selectField(tr('Partir d’une attaque de la bibliothèque'), [['', tr('Choisir')], ...mine.map(({ id, name }) => [id, name])]);
      from.control.addEventListener('change', () => { const found = mine.find(({ id }) => id === from.control.value); if (found) fill(found.attack); });
      start.replaceChildren(from.wrapper);
    }
    fill(attack);
    d.body.append(start, holder, actions, fold(tr('Garder et partager'), share));
    // Le refus affiché s'efface dès qu'on corrige.
    holder.addEventListener('input', () => { d.status.textContent = ''; });
    d.box.addEventListener('close', () => form.stop());
    form.name.focus();
    await run(d.status, shelves)();
  };
})();
