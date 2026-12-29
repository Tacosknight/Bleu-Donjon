'use strict';

// Attaques des monstres : la fiche du MJ, la visée d'un seul geste, et les PV à régler après chaque coup,
// d'un monstre sur un héros comme d'un héros sur un ennemi. Le serveur lance les dés.
(() => {
  const { el, button, field, selectField, ask, run } = window.VttUI;
  const { DICE, stateName, cellsText, facts } = window.StrikeWords;
  const MIGHT = [['weak', tr('Faible')], ['medium', tr('Moyenne')], ['strong', tr('Élevée')], ['dread', tr('Redoutable')]];
  const tokenOf = id => (tacticalMapState.tokens || []).find(token => token.id === id) || null;
  const heroes = () => (tacticalMapState.tokens || []).filter(token => token.type === 'player');
  const standing = token => { const { hp, maxHp } = vitalsOf(token); return !(maxHp > 0 && typeof hp === 'number' && hp <= 0); };
  const chargeOf = id => (tacticalMapState.charges || []).find(charge => charge.tokenId === id) || null;
  const isBoss = id => (tacticalMapState.bosses || []).some(boss => boss.tokenId === id);
  const leads = () => CURRENT_ROLE === 'mj' && !window.secretsAway();
  /** Nom sans sa parenthèse : la recharge se lit à côté. */
  const short = name => name.replace(/ \([^)]*\)$/, '');

  // --- Fiche d'attaque -------------------------------------------------------------------------------
  const panel = document.getElementById('monster-panel'), title = el('strong'), info = el('span'), close = button('', () => shut()), body = el('div', null, 'boss-body'), status = el('p', null, 'form-status');
  const head = el('div', null, 'monster-head'), notes = el('div', null, 'stack'), list = el('ul', null, 'boss-attacks'), hurt = el('form', null, 'monster-hurt'), made = el('div', null, 'cols'), multi = el('div', null, 'monster-multi stack'), foot = el('div', null, 'actions');
  close.innerHTML = Icons.html('close');
  close.className = 'btn btn-s btn-square';
  close.setAttribute('aria-label', tr('Fermer la fiche d’attaque'));
  status.setAttribute('role', 'status');
  head.append(title, info, close);
  const lost = field(tr('PV perdus'), 'number'), take = button(tr('Retirer'), null);
  Object.assign(lost.control, { min: 1, max: 9999, inputMode: 'numeric' });
  take.type = 'submit';
  hurt.noValidate = true;
  hurt.append(lost.wrapper, take);
  const compose = attack => { const { tokenId, force } = sheet; window.editAttack({ tokenId, attack, force, done: async () => { await window.openMonster(tokenId); panel.scrollTop = 0; } }); }, create = button(tr('Créer une attaque'), () => compose(null));
  const morning = button(tr('Nouveau jour'), () => {
    if (!confirm(tr('Commencer un nouveau jour ? Tous les monstres, sur toutes les scènes, retrouvent leurs attaques limitées par jour et leurs recharges.'))) return;
    act(async () => { const { count } = await ask('monster:day'); status.textContent = count ? tr('Nouveau jour : les monstres ont retrouvé leurs attaques.') : tr('Nouveau jour : aucune attaque n’était à rendre.'); window.announce(status.textContent); })();
  });
  foot.append(create, morning);
  body.append(notes, status, multi, list, foot, made, hurt);
  panel.append(head, body);
  // Sur téléphone, elle se range dans l'onglet « Diriger ».
  const phone = matchMedia('(max-width: 700px)');
  const settle = () => { if (phone.matches) document.querySelector('.lead-scroll').prepend(panel); else document.getElementById('initiative-panel').before(panel); };
  phone.addEventListener('change', settle);
  settle();
  let sheet = null, drawn = '', asked = 0; // { tokenId, attacks, multi, hand, body, might, bodies }
  const act = action => run(status, async () => { status.textContent = ''; await action(); });
  function shut() { sheet = null; drawn = ''; panel.classList.add('hidden'); if (aim) setMapTool('select'); mapCanvas.focus({ preventScroll: true }); }
  /** Ouvre la fiche d'attaque d'un monstre. */
  window.openMonster = async (tokenId, { quiet = false } = {}) => {
    if (!leads()) return;
    const mine = ++asked;
    try {
      const next = await ask('monster:sheet', { tokenId, language: LANGUAGE });
      if (mine !== asked) return;
      if (sheet?.tokenId !== tokenId) { composing = false; status.textContent = ''; lost.control.value = ''; }
      sheet = next;
      sheet.sign = signOf(tokenOf(tokenId));
      drawn = '';
      drawSheet();
      if (quiet) return;
      if (phone.matches) document.getElementById('nav-tab-lead').click();
      panel.scrollIntoView({ block: 'nearest' });
      window.announce(tr`Attaques de ${tokenOf(tokenId)?.name || ''} : ${next.attacks.length}.`);
    } catch (error) { notify(error.message); }
  };
  /** Ce qui change la liste des attaques : sa forme, son nom, son corps. */
  const signOf = token => JSON.stringify([token?.name, token?.form?.name, token?.npcId, token?.fight, keeperOf(token)?.own, keeperOf(token)?.series]);
  /** Ses attaques à lui, sur sa fiche ou sur son pion. */
  const keeperOf = token => (token?.npcId && window.sheetState().npcs.find(npc => npc.id === token.npcId)) || token;

  // --- Attaques multiples ------------------------------------------------------------------------------
  const nameOf = id => short(sheet.attacks.find(attack => attack.id === id)?.name || '');
  const planText = plan => plan.map(({ id, count }) => (count > 1 ? `${nameOf(id)} × ${count}` : nameOf(id))).join(', ');
  /** Suite d'identifiants, regroupée. */
  const asPlan = ids => [...new Set(ids)].map(id => ({ id, count: ids.filter(item => item === id).length }));
  const usesText = (attack, token) => tr`Reste ${OwnAttacks.usesLeft(attack, token.used)} sur ${attack.uses}`;
  let composing = false; // « Changer la suite » est ouvert
  function drawMulti(token) {
    const { plan, attacks, groups, custom, tokenId } = sheet, chained = attacks.filter(OwnAttacks.chains), focused = multi.contains(document.activeElement) && document.activeElement.dataset.key;
    multi.replaceChildren();
    if (!chained.length) return;
    if (plan.length) {
      const { go } = OwnAttacks.resolvePlan(plan, attacks, groups, token.used, () => true), why = !standing(token) ? tr('À 0 PV, il n’attaque plus.') : go.length ? '' : tr('Plus d’usage aujourd’hui.');
      const start = button('', () => (why ? (status.textContent = why) : beginSeries()));
      start.className = 'boss-attack is-ready';
      start.dataset.key = 'multi';
      start.append(el('strong', tr('Attaques multiples')), el('small', why || planText(plan)));
      if (why) start.setAttribute('aria-disabled', 'true');
      multi.append(start);
    }
    if (token.form) return; // sa suite est celle de sa forme
    const box = el('details'), top = el('summary', plan.length ? tr('Changer la suite') : tr('Composer des attaques multiples')), rows = el('div', null, 'stack');
    box.open = composing;
    box.addEventListener('toggle', () => { composing = box.open; });
    top.dataset.key = 'compose';
    for (const attack of chained) {
      const row = el('label', null, 'monster-count'), input = el('input', null, 'input');
      Object.assign(input, { type: 'number', min: 0, max: OwnAttacks.MAX_CHAIN, inputMode: 'numeric', value: plan.find(({ id }) => id === attack.id)?.count || 0 });
      input.dataset.key = `count-${attack.id}`;
      input.dataset.id = attack.id;
      input.addEventListener('change', act(async () => {
        const inputs = [...rows.querySelectorAll('input')], counts = inputs.map(({ value }) => Number(value || 0)), wrong = inputs[counts.findIndex(count => !Number.isInteger(count) || count < 0)];
        if (wrong || counts.reduce((sum, count) => sum + count, 0) > OwnAttacks.MAX_CHAIN) { (wrong || input).focus(); throw new Error(tr('Dix attaques au plus dans une suite.')); }
        await ask('monster:plan', { tokenId, language: LANGUAGE, plan: inputs.map((item, i) => ({ id: item.dataset.id, count: counts[i] })).filter(({ count }) => count) });
      }));
      row.append(el('span', short(attack.name)), input);
      rows.append(row);
    }
    if (custom && groups.length) rows.append(button(tr('Reprendre la suite officielle'), act(() => ask('monster:plan', { tokenId, language: LANGUAGE, plan: [] }))));
    box.append(top, rows);
    multi.append(box);
    if (focused) multi.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }
  function drawSheet() {
    const token = sheet && tokenOf(sheet.tokenId);
    if (!token) { if (sheet) shut(); return; }
    const { hp, maxHp } = vitalsOf(token), charge = chargeOf(token.id), sign = JSON.stringify([token.name, hp, maxHp, token.spent, token.used, sheet.plan, sheet.custom, charge?.id, Boolean(token.form?.secret), Boolean(tacticalMapState.currentTurn), sheet.attacks.map(({ id }) => id), sheet.body, sheet.might]);
    panel.classList.remove('hidden');
    if (sign === drawn) return;
    drawn = sign;
    const focused = panel.contains(document.activeElement) && document.activeElement.dataset.attack;
    title.textContent = token.name;
    info.textContent = maxHp > 0 ? tr`${hp ?? 0} / ${maxHp} PV` : '';
    notes.replaceChildren();
    if (token.form?.secret) notes.append(el('p', tr('Monstre déguisé : son attaque peut le trahir.'), 'boss-warning'));
    if (sheet.multi) notes.append(el('p', sheet.multi, 'hint'));
    if (charge?.attack) {
      const box = el('div', null, 'boss-pending'), actions = el('div', null, 'actions'), go = button(tr('Lâcher maintenant'), act(() => ask('monster:release', { chargeId: charge.id })));
      go.classList.add('btn-primary');
      actions.append(go, button(tr('Annuler la charge'), act(() => ask('monster:cancel', { chargeId: charge.id }))));
      box.append(el('strong', tr`Il charge : ${short(charge.attack.name)}`), el('p', tacticalMapState.currentTurn ? tr('Elle part seule au début de son prochain tour.') : tr('Hors combat, vous la lâchez quand vous voulez.')), actions);
      notes.append(box);
    }
    drawMulti(token);
    list.replaceChildren(...sheet.attacks.map(attack => {
      const why = !standing(token) ? tr('À 0 PV, il n’attaque plus.') : token.spent?.[attack.id] ? tr('Se recharge.') : !OwnAttacks.usesLeft(attack, token.used) ? tr('Plus d’usage aujourd’hui.') : charge && attack.charged ? tr('Il charge déjà une attaque.') : '';
      const item = el('li'), go = button('', () => (why ? (status.textContent = why) : begin(attack))), name = el('strong', short(attack.name));
      if (attack.charged) name.append(el('span', tr('chargée'), 'monster-tag'));
      if (attack.own) name.append(el('span', tr('à vous'), 'monster-tag is-own'));
      if (attack.added) name.append(el('span', tr('ajoutée'), 'monster-tag is-added'));
      go.append(name, el('small', why || `${facts(attack)}.`));
      if ((attack.added || attack.own) && attack.text && !why) go.append(el('small', attack.text));
      else go.title = attack.text || '';
      go.dataset.attack = attack.id;
      go.classList.add('boss-attack');
      if (why) go.setAttribute('aria-disabled', 'true');
      // Sous une autre forme, ses attaques sont celles de cette forme : rien à composer.
      const edit = token.form ? null : el('button', attack.own ? tr('Modifier') : tr('Copier'), 'link');
      if (edit) {
        edit.type = 'button';
        edit.setAttribute('aria-label', `${edit.textContent} ${short(attack.name)}`);
        edit.addEventListener('click', () => compose(attack.own ? attack : { ...attack, id: undefined, name: short(attack.name).slice(0, 60) }));
      }
      item.append(go);
      if (attack.uses || edit) {
        const side = el('div', null, 'monster-side'), full = OwnAttacks.usesLeft(attack, token.used) === attack.uses;
        if (attack.uses) {
          const count = full ? el('span', usesText(attack, token)) : button(usesText(attack, token), act(() => ask('monster:use', { tokenId: token.id, attackId: attack.id })));
          count.className = `monster-uses${full ? '' : ' link'}`;
          if (!full) { count.title = tr('Rendre un usage'); count.setAttribute('aria-label', `${count.textContent}. ${tr('Rendre un usage')} : ${short(attack.name)}`); }
          side.append(count);
        }
        if (edit) side.append(edit);
        item.append(side);
      }
      return item;
    }));
    create.classList.toggle('hidden', Boolean(token.form));
    made.replaceChildren();
    if (sheet.hand) {
      const shape = selectField(tr('Corps'), sheet.bodies), might = selectField(tr('Force du monstre'), MIGHT), { tokenId } = sheet;
      shape.control.value = sheet.body;
      might.control.value = sheet.might;
      const change = act(async () => { await ask('monster:body', { tokenId, body: shape.control.value, might: might.control.value }); await window.openMonster(tokenId); });
      for (const { control, wrapper } of [shape, might]) { control.addEventListener('change', change); made.append(wrapper); }
    }
    if (focused) list.querySelector(`[data-attack="${CSS.escape(focused)}"]`)?.focus();
  }
  hurt.addEventListener('submit', event => {
    event.preventDefault();
    const value = Number(lost.control.value);
    if (!Number.isInteger(value) || value < 1 || value > 9999) { status.textContent = tr('Indiquez un nombre de PV.'); return lost.control.focus(); }
    act(async () => { await window.VttUI.emit('map:adjust_hp', { tokenId: sheet.tokenId, change: -value }); lost.control.value = ''; })();
  });

  // --- Viser : un geste, et l'attaque part ------------------------------------------------------------
  const container = document.getElementById('map-canvas-container');
  let aim = null; // { tokenId, attack, to, targetId, force, sending, dragging }
  const bar = el('div', null, 'monster-aim hidden'), ask1 = el('p'), effect = el('p', null, 'hint'), target = selectField(tr('Cible'), []), fire = button(tr('Attaquer'), () => launch()), stop = button(tr('Annuler'), () => { setMapTool('select'); });
  bar.setAttribute('role', 'group');
  fire.classList.add('btn-primary');
  bar.append(ask1, effect, target.wrapper, fire, stop);
  container.append(bar);
  const directed = attack => ['cone', 'line', 'disc'].includes(attack.shape);
  const alone = attack => attack.shape === 'single';
  const steps = hero => Bosses.reachTo(tokenOf(aim.tokenId), hero);
  const byDistance = () => { const from = tokenOf(aim.tokenId); return heroes().sort((a, b) => standing(b) - standing(a) || steps(a) - steps(b) || Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)); };
  /** Suite d'attaques : un héros visé, tout part dessus. */
  const beginSeries = () => {
    const { plan, attacks, groups } = sheet, known = plan.flatMap(({ id }) => attacks.find(attack => attack.id === id) || []);
    begin({ id: '', name: tr('Attaques multiples'), shape: 'single', range: Math.max(...known.map(({ far, range }) => far || range)) }, { plan, attacks, groups, blowId: null });
  };
  /** Ce qui part et ce qui n'atteint pas ce héros. Les murs, eux, sont vus par le serveur. */
  const seriesOn = hero => { const { plan, attacks, groups } = aim.chain; return OwnAttacks.resolvePlan(plan, attacks, groups, tokenOf(aim.tokenId).used, attack => steps(hero) <= (attack.far || attack.range)); };
  const seriesText = ids => asPlan(ids).map(({ id, count }) => { const name = short(aim.chain.attacks.find(attack => attack.id === id)?.name || ''); return count > 1 ? `${name} × ${count}` : name; }).join(', ');
  function begin(attack, chain = null) {
    const token = tokenOf(sheet.tokenId);
    if (!heroes().length) { status.textContent = tr('Aucun héros sur cette scène.'); return; }
    document.querySelectorAll('dialog[open]').forEach(box => box.close());
    switchView('map');
    window.showTable(false);
    setMapTool('select');
    aim = { tokenId: token.id, attack, to: null, targetId: null, force: false, chain };
    stop.textContent = tr('Annuler');
    const [near] = byDistance();
    aim.targetId = near.id;
    aimAt(near);
    setMapTool('monster');
    bar.classList.remove('hidden');
    draw();
    keepInView(aim.to);
    mapCanvas.focus({ preventScroll: true });
    window.announce(`${ask1.textContent} ${effect.textContent}`);
  }
  /** Un cercle visé reste à portée ; une direction, elle, va où l'on veut. */
  function aimAt({ x, y }) {
    const token = tokenOf(aim.tokenId), { attack } = aim, { w, h } = getMapWorldDimensions();
    aim.to = { x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)) };
    if (attack.shape !== 'disc' || Bosses.reachTo(token, { ...aim.to, size: 1 }) <= attack.range) return;
    const dx = aim.to.x - token.x, dy = aim.to.y - token.y, most = attack.range * Grid.CELL + (Number(token.size) || 40) / 2 - 1, k = most / Math.max(Math.abs(dx), Math.abs(dy));
    aim.to = { x: token.x + dx * k, y: token.y + dy * k };
  }
  function preview() {
    const { attack, to } = aim, token = tokenOf(aim.tokenId);
    if (alone(attack)) return { cells: [], caught: heroes().filter(hero => hero.id === aim.targetId) };
    if (attack.shape === 'ring' && attack.range > 15) return { cells: [], caught: heroes().filter(hero => Bosses.reachTo(token, hero) <= attack.range) };
    const key = JSON.stringify([to, token.x, token.y, token.size]);
    if (aim.key !== key) Object.assign(aim, { key, cells: Bosses.zone({ ...attack, cover: true }, { boss: token, aim: to, walls: tacticalMapState.walls || [] }).cells });
    return { cells: aim.cells, caught: Bosses.caught(aim.cells, heroes()) };
  }
  const names = tokens => new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(tokens.map(({ name }) => name));
  function draw() {
    if (!aim) return;
    const { attack } = aim, touch = matchMedia('(pointer: coarse)').matches, { caught } = preview(), name = short(attack.name);
    bar.setAttribute('aria-label', name);
    ask1.textContent = `${name}. ${alone(attack) ? (touch ? tr('Touchez le héros visé.') : tr('Cliquez sur le héros visé.')) : directed(attack) ? (touch ? tr('Glissez pour viser, levez le doigt : elle part.') : tr('Cliquez pour viser : elle part.')) : touch ? tr('Touchez la carte : elle part.') : tr('Cliquez sur la carte : elle part.')}`;
    if (!aim.warning) effect.textContent = alone(attack) ? '' : caught.length ? tr`Dans la zone : ${names(caught)}.` : tr('Aucun héros dans la zone pour l’instant.');
    else effect.textContent = aim.warning;
    if (aim.chain) {
      const hero = heroes().find(({ id }) => id === aim.targetId), { go, out } = hero ? seriesOn(hero) : { go: [], out: [] };
      effect.textContent = [aim.warning, go.length ? tr`Sur ${hero.name} : ${seriesText(go)}.` : '', out.length ? tr`Ne part pas, hors de portée ou sans usage : ${seriesText(out)}.` : ''].filter(Boolean).join(' ');
    }
    effect.classList.toggle('hidden', !effect.textContent);
    target.wrapper.classList.toggle('hidden', !alone(attack));
    if (alone(attack)) {
      const near = byDistance(), sign = JSON.stringify(near.map(hero => [hero.id, hero.name, steps(hero)]));
      if (target.control.dataset.items !== sign) { target.control.dataset.items = sign; target.control.replaceChildren(...near.map(hero => { const option = el('option', `${hero.name}, ${cellsText(steps(hero))}`); option.value = hero.id; return option; })); }
      target.control.value = aim.targetId;
    }
    fire.textContent = aim.force && !aim.chain ? tr('Attaquer quand même') : tr('Attaquer');
    requestMapRender();
  }
  function choose(hero) {
    if (aim.targetId !== hero.id) Object.assign(aim, { targetId: hero.id, force: false, warning: '' });
    aimAt(hero);
    draw();
  }
  target.control.addEventListener('change', () => { const hero = heroes().find(item => item.id === target.control.value); if (hero) { choose(hero); keepInView(hero); } });
  async function launch() {
    const now = aim, { attack, tokenId } = aim, token = tokenOf(tokenId);
    if (now.sending) return;
    now.sending = true;
    if (now.chain) return launchSeries(now);
    try {
      const { charging } = await ask('monster:attack', { tokenId, attackId: attack.id, language: LANGUAGE, ...(alone(attack) ? { targetId: now.targetId, force: now.force } : directed(attack) ? { aim: now.to } : {}) });
      if (aim === now) setMapTool('select');
      if (charging) notify(tr`${token.name} charge : ${short(attack.name)}. ${tacticalMapState.currentTurn ? tr('Elle part à son prochain tour.') : tr('Lâchez-la depuis sa fiche.')}`);
    } catch (error) {
      now.sending = false;
      if (aim !== now) return notify(error.message);
      // Hors de portée ou derrière un mur : le MJ peut passer outre.
      now.warning = error.message;
      now.force = Boolean(error.response?.why) && alone(attack);
      draw();
      window.announce(error.message);
    }
  }
  async function launchSeries(now) {
    const { chain, tokenId, targetId } = now, struck = tokenOf(targetId);
    try {
      const { left, out, blowId } = await ask('monster:multi', { tokenId, targetId, language: LANGUAGE, plan: chain.plan, blowId: chain.blowId });
      if (aim !== now) return;
      if (out.length) notify(tr`Hors d’atteinte ou sans usage : ${seriesText(out)}.`);
      const [next] = byDistance().filter(hero => hero.id !== targetId && standing(hero));
      if (!left.length || !next) {
        if (left.length) notify(tr`${struck?.name || tr('Ce héros')} tombe si vous appliquez ces dégâts : le reste de la suite s’arrête là.`);
        return setMapTool('select');
      }
      // Le reste attend une autre cible, ou s'arrête là.
      Object.assign(now, { sending: false, targetId: next.id, warning: tr`${struck?.name || tr('Ce héros')} tombe si vous appliquez ces dégâts. Touchez un autre héros pour la suite.`, chain: { ...chain, plan: asPlan(left), blowId } });
      stop.textContent = tr('Arrêter là');
      aimAt(next);
      draw();
      keepInView(next);
      window.announce(effect.textContent);
    } catch (error) {
      now.sending = false;
      if (aim !== now) return notify(error.message);
      now.warning = error.message;
      draw();
      window.announce(error.message);
    }
  }
  const heroAt = (x, y, slack = 0) => heroes().map(hero => ({ hero, away: Math.hypot(hero.x - x, hero.y - y) - Math.max((Number(hero.size) || 40) / 2, 25) - slack })).filter(({ away }) => away <= 0).sort((a, b) => a.away - b.away)[0]?.hero;
  /** Gestes sur la carte, appelés par map-input.js. */
  window.monsterAim = {
    active: () => mapActiveTool === 'monster' && Boolean(aim) && Boolean(tokenOf(aim.tokenId)),
    press(x, y, touch) {
      if (aim.sending) return;
      if (alone(aim.attack)) {
        const hero = heroAt(x, y, touch ? 20 : 4);
        if (!hero) return void window.announce(ask1.textContent);
        choose(hero);
        return launch();
      }
      if (!directed(aim.attack)) return launch();
      aimAt({ x, y });
      draw();
      if (touch) aim.dragging = true; else launch();
    },
    move(x, y) { if (!aim.sending && directed(aim.attack) && (!touchReach || aim.dragging)) { aimAt({ x, y }); draw(); } },
    /** Le doigt se lève : l'attaque part. `cancelled` : un second doigt s'est posé. */
    release(cancelled) { if (!aim?.dragging) return; aim.dragging = false; if (!cancelled) launch(); },
    step([dx, dy]) {
      if (alone(aim.attack)) {
        const near = byDistance(), at = near.findIndex(({ id }) => id === aim.targetId), next = near[(at + (dx + dy > 0 ? 1 : near.length - 1)) % near.length];
        choose(next);
        keepInView(next);
        window.announce(tr`Vise ${next.name}.`);
      } else if (directed(aim.attack)) { aimAt({ x: aim.to.x + dx * Grid.CELL, y: aim.to.y + dy * Grid.CELL }); draw(); keepInView(aim.to); window.announce(effect.textContent); }
    },
    toolChanged(tool) { if (tool !== 'monster' && aim) { aim = null; bar.classList.add('hidden'); requestMapRender(); drawCard(); } }
  };
  window.addEventListener('keydown', event => {
    if (!window.monsterAim.active() || isAnyModalOpen() || event.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setMapTool('select'); mapCanvas.focus({ preventScroll: true }); }
    else if ([document.body, mapCanvas].includes(document.activeElement) && ['Enter', ' '].includes(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); if (!event.repeat) launch(); }
  }, true);

  // --- PV à régler ------------------------------------------------------------------------------------
  const card = el('form', null, 'strike-card hidden'), cardStatus = el('p', null, 'form-status');
  card.noValidate = true;
  card.setAttribute('aria-label', tr('PV à régler'));
  cardStatus.setAttribute('role', 'status');
  document.body.append(card);
  let shown = null, cardSign = '', picks = null, partPick = null; const part = window.bossPartField(); part.control.addEventListener('change', () => { partPick = part.control.value; }); // `picks` : ennemis choisis à la main, pour une attaque de héros
  // Une suite se règle quand tout est joué : ni pendant ses animations, ni tant qu'elle attend une autre cible.
  const GAP = 950; // ms entre deux attaques d'une suite
  let settledAt = 0, settling = 0;
  const blows = () => (leads() ? (tacticalMapState.blows || []).filter(blow => !blow.series || (blow.id !== aim?.chain?.blowId && performance.now() >= settledAt)) : []);
  const foes = () => (tacticalMapState.tokens || []).filter(token => token.type !== 'player');
  function amountRow(id, name, detail, value, more) {
    const row = el('div', null, 'strike-row'), label = el('label', name), input = el('input', null, 'input');
    Object.assign(input, { type: 'number', min: 0, max: 9999, value, inputMode: 'numeric', id: `strike-${id}` });
    input.dataset.token = id;
    label.htmlFor = input.id;
    if (detail) label.append(el('small', detail));
    row.append(label);
    if (more) row.append(more);
    row.append(input, el('span', tr('PV')));
    return row;
  }
  function drawCard() {
    const waiting = blows(), blow = waiting.at(-1), fight = (tacticalMapState.bosses || [])[0], sign = blow ? JSON.stringify([blow, waiting.length, picks, fight?.heads, fight?.aims, foes().map(({ id, name }) => [id, name]), heroes().map(({ id, name }) => [id, name])]) : '';
    card.classList.toggle('hidden', !blow);
    document.body.classList.toggle('has-strike', Boolean(blow));
    if (sign === cardSign) return;
    const fresh = blow?.id !== shown?.id;
    cardSign = sign;
    shown = blow || null;
    if (!blow) { picks = null; return card.replaceChildren(); }
    if (fresh) { cardStatus.textContent = ''; picks = partPick = null; }
    const typed = fresh ? {} : Object.fromEntries([...card.querySelectorAll('[data-token]')].filter(input => input.dataset.typed).map(input => [input.dataset.token, input.value])), focus = card.contains(document.activeElement) ? document.activeElement.id : null;
    const attacker = blow.spellId ? tr('Sort posé') : tokenOf(blow.tokenId)?.name || tr('Le monstre'), top = el('p', null, 'strike-title'), rows = [], actions = el('div', null, 'actions');
    top.append(el('strong', blow.series ? tr`${attacker} : ${tr('Attaques multiples')}` : blow.name ? tr`${attacker} : ${short(isBoss(blow.tokenId) && (tacticalMapState.bosses || [])[0]?.key !== Bosses.OWN ? tr.given(blow.name) : blow.name)}` : attacker));
    if (waiting.length > 1) top.append(el('small', tr`${waiting.length} à régler`));
    let said = '', limb = null;
    if (blow.slot === undefined) for (const row of blow.rows) {
      const hero = tokenOf(row.tokenId);
      if (hero) rows.push(amountRow(row.tokenId, hero.name, `${row.steps ? row.steps.map(step => `${short(step.name)} ${step.out === 'safe' ? tr('manqué') : step.lost}`).join(', ') : row.critical ? tr('Coup critique') : row.out === 'half' ? tr('À moitié') : tr('Touché')}${row.die ? `, ${DICE[row.die]} ${row.total}` : ''}`, typed[row.tokenId] ?? row.lost));
    } else {
      const chosen = (picks || blow.rows.map(({ tokenId }) => tokenId)).filter(tokenOf), { total, natural } = blow, value = blow.rows[0]?.lost || 0;
      if (total !== undefined) {
        const { ac } = blow.rows.find(row => row.tokenId === chosen[0]) || {};
        said = natural === 20 ? tr`${total} au total : coup critique.` : natural === 1 ? tr`${total} au total : raté.` : chosen.length === 1 && ac !== undefined ? (total >= ac ? tr`${total} contre CA ${ac} : touché.` : tr`${total} contre CA ${ac} : raté.`) : tr`${total} au total.`;
      }
      if (blow.byHand) said = `${said} ${tr('Jet libre : ces dés ne viennent pas de la fiche.')}`.trim();
      if (!blow.formula) said = `${said} ${tr('Écrivez les dégâts, ou attendez son jet.')}`.trim();
      for (const id of chosen) {
        // Un seul ennemi : il se change ici, ou d'un clic sur la carte. Plusieurs : un clic en ajoute ou en retire un.
        const token = tokenOf(id), { hp, maxHp } = vitalsOf(token);
        rows.push(amountRow(id, token.name, maxHp > 0 ? tr`${hp ?? 0} / ${maxHp} PV` : '', typed[id] ?? (blow.rows.find(row => row.tokenId === id)?.lost ?? value)));
      }
      if (fight?.heads && chosen.includes(fight.tokenId)) {
        // Le joueur a dit ce que vise son héros ; le MJ peut changer.
        const aimed = chosen.length === 1 ? fight.aims?.[blow.slot] || '' : '';
        part.sync(fight.heads, partPick ?? aimed);
        rows.push(limb = part.wrapper);
      }
      rows.push(el('p', chosen.length > 1 ? tr('Cliquez sur un ennemi pour l’ajouter ou le retirer.') : tr('Mauvais ennemi ? Cliquez sur le bon.'), 'hint'));
    }
    const apply = button(tr('Appliquer'), null), none = button(blow.slot === undefined ? tr('Aucun PV perdu') : tr('Manqué'), () => settleBlow(false));
    apply.type = 'submit';
    apply.classList.add('btn-primary');
    actions.append(apply, none);
    card.replaceChildren(top, ...(said ? [el('p', said, 'strike-said')] : []), ...rows);
    const given = blow.series ? [...new Set(blow.rows.flatMap(({ steps }) => steps.map(step => step.effect).filter(Boolean)))] : blow.effect ? [blow.effect] : [];
    for (const id of given) {
      const label = el('label', null, 'check'), box = el('input');
      box.type = 'checkbox';
      box.name = 'effect';
      box.value = id;
      box.checked = blow.rows.some(row => row.out === 'hit');
      label.append(box, el('span', tr`Appliquer l’état : ${stateName(id)}`));
      card.append(label);
    }
    card.append(actions, cardStatus);
    card.dataset.part = limb ? '1' : '';
    if (focus) document.getElementById(focus)?.focus();
    if (fresh) window.announce(`${top.textContent}. ${said} ${tr('PV à régler.')}`);
  }
  card.addEventListener('input', ({ target: input }) => { if (input.dataset.token) input.dataset.typed = '1'; });
  function settleBlow(apply) {
    const blow = shown, inputs = [...card.querySelectorAll('[data-token]')], wrong = apply && inputs.find(({ value }) => value === '' || !Number.isInteger(Number(value)) || value < 0 || value > 9999);
    if (wrong) { cardStatus.textContent = tr('Indiquez un nombre de PV.'); return wrong.focus(); }
    const hits = blow.rows.filter(row => row.out === 'hit').map(({ tokenId }) => tokenId), checked = apply ? [...card.querySelectorAll('[name="effect"]')].filter(box => box.checked).map(({ value }) => value) : [], on = !blow.series && checked.length > 0;
    const effects = blow.series && Object.fromEntries(checked.map(id => [id, blow.rows.filter(({ steps }) => steps.some(step => step.effect === id)).map(({ tokenId }) => tokenId)]));
    run(cardStatus, () => ask('monster:resolve', { blowId: blow.id, lost: Object.fromEntries(inputs.map(input => [input.dataset.token, apply ? Number(input.value) : 0])), ...(on && { effect: hits }), ...(effects && { effects }), ...(apply && card.dataset.part && { part: part.read() }) }))();
  }
  card.addEventListener('submit', event => { event.preventDefault(); settleBlow(true); });
  /** Tête touchée par le MJ pendant qu'un coup attend. Rend vrai si le clic a servi. */
  window.pickBlowPart = id => { if (!shown || !card.dataset.part) return false; part.control.value = partPick = id; return true; };
  /** Clic du MJ sur un monstre, sans le déplacer. Rend vrai si le clic a servi. */
  window.monsterClick = token => {
    if (!leads() || !token || token.type === 'player') return false;
    if (shown?.slot !== undefined) {
      const chosen = (picks || shown.rows.map(({ tokenId }) => tokenId)).filter(tokenOf);
      picks = !shown.cast ? [token.id] : chosen.includes(token.id) ? (chosen.length > 1 ? chosen.filter(id => id !== token.id) : chosen) : [...chosen, token.id];
      drawCard();
      window.announce(tr`Ennemis visés : ${names(picks.map(tokenOf))}.`);
      requestMapRender();
      return true;
    }
    if (isBoss(token.id) || (!tacticalMapState.currentTurn && !chargeOf(token.id))) return false;
    window.openMonster(token.id);
    return true;
  };

  // --- Sur la carte -----------------------------------------------------------------------------------
  /** Zones annoncées, sous les pions. */
  window.drawCharges = ctx => {
    for (const { cells } of tacticalMapState.charges || []) window.drawDanger(ctx, cells, false);
    if (window.monsterAim.active()) window.drawDanger(ctx, preview().cells, false);
  };
  /** Cercle autour de la cible proposée, et trait depuis le monstre. */
  window.drawMonsterAim = ctx => {
    const ring = window.monsterAim.active() ? preview().caught : shown?.slot !== undefined ? (picks || shown.rows.map(({ tokenId }) => tokenId)).map(tokenOf).filter(Boolean) : [];
    if (!ring.length) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2), { zoom } = mapCamera, from = window.monsterAim.active() ? tokenOf(aim.tokenId) : tokenOf(shown.tokenId);
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    for (const token of ring) {
      const r = (Number(token.size) || 40) / 2 + 9, angle = from ? Bosses.angleTo(from, token) : 0, start = from ? (Number(from.size) || 40) / 2 + 6 : 0;
      for (const [color, width] of [[MAP_THEME.ink, 7], ['#ffb39c', 3]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(token.x, token.y, r, 0, Math.PI * 2); ctx.stroke();
        if (!from || (aim && !alone(aim.attack))) continue;
        ctx.setLineDash([12, 9]);
        ctx.beginPath(); ctx.moveTo(from.x + Math.cos(angle) * start, from.y + Math.sin(angle) * start); ctx.lineTo(token.x - Math.cos(angle) * r, token.y - Math.sin(angle) * r); ctx.stroke();
      }
    }
    ctx.restore();
  };
  window.isCharging = id => Boolean(chargeOf(id));

  // --- Suivre la partie -------------------------------------------------------------------------------
  window.followMonsters = () => {
    if (sheet) {
      const token = leads() && tokenOf(sheet.tokenId);
      if (!token) shut();
      else if (sheet.sign !== signOf(token)) { sheet.sign = signOf(token); window.openMonster(token.id, { quiet: true }); }
      else drawSheet();
    }
    if (aim && (!leads() || !tokenOf(aim.tokenId) || !standing(tokenOf(aim.tokenId)) || !heroes().length)) setMapTool('select');
    else if (aim) { if (!heroes().some(({ id }) => id === aim.targetId)) aim.targetId = byDistance()[0].id; draw(); }
    drawCard();
    window.markCharges((tacticalMapState.charges || []).filter(({ tokenId }) => tokenId && isTokenVisibleToCurrentClient(tokenOf(tokenId) || {})).map(({ tokenId }) => tokenId));
  };
  const LOST = { down: tr('Il est vaincu.'), asleep: tr('Il ne peut plus agir.'), combat: tr('Le combat est fini.'), gone: tr('Il a quitté la carte.') };
  const OUT = { safe: { dodge: tr('esquive'), perception: tr('voit le coup venir') }, half: tr('n’en subit que la moitié'), hit: tr('est touché') };
  socket.on('monster:event', note => {
    if (!CURRENT_ROOM) return;
    if (note.type !== 'series') return tell(note);
    // Les attaques d'une suite partent l'une après l'autre.
    const place = `${CURRENT_ROOM}|${tacticalMapState.activeSceneId}`, wait = (note.notes.length - 1) * GAP + 900;
    settledAt = performance.now() + wait;
    clearTimeout(settling);
    settling = setTimeout(drawCard, wait + 20);
    note.notes.forEach((item, i) => setTimeout(() => { if (place === `${CURRENT_ROOM}|${tacticalMapState.activeSceneId}`) tell({ ...item, targets: item.targets.map(target => ({ ...target, brief: i < note.notes.length - 1 ? GAP / 1000 : 2.2 })) }); }, i * GAP));
  });
  function tell(note) {
    const name = tokenOf(note.tokenId)?.name;
    if (note.type === 'recharged') { if (sheet?.tokenId === note.tokenId) status.textContent = tr('Une attaque est rechargée.'); return; }
    if (note.type === 'cancelled') { const text = `${tr('L’attaque en charge est annulée.')} ${LOST[note.why] || ''}`.trim(); if (CURRENT_ROLE === 'mj' && note.why !== 'gm') notify(text); window.announce(text); return; }
    if (note.type === 'charge') { window.announce(tr`${name || tr('Un monstre')} charge une attaque.`); window.soundBoss?.('charging'); return; }
    if (note.type === 'spell') window.monsterFx?.scorch(note);
    if (note.name) {
      const said = tr.given(note.name), matter = window.monsterFx.matterOf(note.matter);
      window.nameAttack({ tokenId: note.tokenId, name: said, by: name, tint: matter === 'stone' ? tokenOf(note.tokenId)?.color : SpellParts.colorsOf({ matter })[0], big: note.charged });
      window.announce(`${name || tr('Un monstre')} : ${said}.`);
    }
    if (note.missed && CURRENT_ROLE === 'mj') notify(tr`${name} : sa cible est hors d’atteinte, l’attaque part dans le vide.`);
    for (const { tokenId, out, die } of note.targets) { const hero = tokenOf(tokenId)?.name; if (hero) window.announce(`${hero} ${out === 'safe' ? OUT.safe[die] || tr('résiste') : OUT[out]}.`); }
    window.monsterFx?.play(note);
  }
  /** Pour les tests et le diagnostic. */
  window.monsterStatus = () => ({ sheet: sheet && { tokenId: sheet.tokenId, attacks: sheet.attacks.map(({ id }) => id) }, aim: aim && { attack: aim.attack.id, targetId: aim.targetId, to: { ...aim.to }, cells: preview().cells.length }, card: shown && shown.id });
})();
