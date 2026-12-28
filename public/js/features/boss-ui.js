'use strict';

// Combat de boss : le catalogue, le panneau du MJ, la visée, la barre de toute la table et les zones au sol.
// Le serveur fixe chaque zone et lance les dés ; ici, on prévisualise. Les PV perdus se règlent sur la carte de monster-ui.js.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run, viewCenter } = window.VttUI;
  const nameOf = key => tr.given(Bosses.BOSSES[key].name);
  const current = () => (tacticalMapState.bosses || [])[0] || null;
  /** Le boss tel que le MJ le dirige : un joueur, ou un ordinateur sans secrets, n'a pas ces champs. */
  const led = () => { const boss = current(); return CURRENT_ROLE === 'mj' && boss?.cool && Bosses.tokenOf(tacticalMapState, boss) ? boss : null; };
  const tokenOf = boss => Bosses.tokenOf(tacticalMapState, boss);
  const heroes = () => (tacticalMapState.tokens || []).filter(token => token.type === 'player');
  const titleOf = boss => tokenOf(boss)?.name || (boss.key === Bosses.OWN ? boss.own?.name || tr('Le boss') : nameOf(boss.key));
  const attackOf = (boss, id) => Bosses.attackOf(boss, id);
  /** Nom d'une attaque : celles des boss fournis se traduisent, celles du MJ restent telles quelles. */
  const said = attack => (/^own/.test(attack.id) ? attack.name : tr.given(attack.name));
  /** Nom de l'attaque annoncée. Un joueur ne reçoit d'un boss composé par le MJ que ce nom, dans `look`. */
  const pendingName = ({ pending, ...boss }) => pending.look?.name || said(attackOf(boss, pending.attack));
  const list = names => new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(names);
  /** Ce que fait une attaque, en une ligne. `stats` : le bonus et le DD de ce boss. */
  const facts = (attack, { bonus, dc }) => window.StrikeWords.facts({ ...attack, kind: attack.save ? 'save' : 'hit', bonus, dc });
  const kinds = { strike: tr('Attaque'), major: tr('Annoncée un tour avant'), legendary: tr('Légendaire') };

  // --- Catalogue -----------------------------------------------------------------------------------
  const levels = Object.entries(Bosses.LEVELS).map(([key, { name }]) => [key, tr.given(name)]);
  const provided = Object.keys(Bosses.BOSSES);
  /** `chosen` : boss de la bibliothèque à montrer d'abord, après l'avoir enregistré. */
  window.bossUI = (chosen = null) => {
    if (CURRENT_ROLE !== 'mj') return;
    const d = dialog(tr('Combat de boss'));
    d.box.classList.add('dialog-wide');
    let mine = [], tab = chosen ? 'mine' : 'given';
    const tabs = el('div', null, 'segments'), panel = el('div', null, 'stack boss-shelf'), who = selectField(tr('Boss'), []), level = selectField(tr('Difficulté'), levels), page = el('div', null, 'stack boss-page');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', tr('Contenu'));
    level.control.value = 'standard';
    const cells = el('div', null, 'boss-numbers'), numbers = Object.fromEntries([['hp', tr('PV'), 2, 9999], ['ac', tr('CA'), 0, 99], ['bonus', tr('Bonus d’attaque'), -20, 40], ['dc', tr('DD des sauvegardes'), 0, 60]].map(([key, label, min, max]) => {
      const view = field(label, 'number');
      Object.assign(view.control, { min, max, required: true });
      return [key, view];
    }));
    const place = selectField(tr('Arène'), provided.map(key => [key, tr.given(Bosses.BOSSES[key].map.name)])), hint = el('p', null, 'hint'), manage = el('div', null, 'actions'), empty = el('p', tr('Aucun boss à vous pour l’instant. Partez de zéro, ou d’une copie d’un boss fourni.'), 'hint');
    const entryOf = () => mine.find(({ id }) => id === who.control.value) || null;
    /** Le boss choisi, tel que les règles le lisent, et son nom dans la langue de l'écran. */
    const picked = () => (tab === 'mine' ? entryOf()?.boss : Bosses.BOSSES[who.control.value]);
    const show = () => {
      const boss = picked(), own = tab === 'mine';
      for (const node of [who.wrapper, level.wrapper, cells, page, actions]) node.classList.toggle('hidden', !boss);
      empty.classList.toggle('hidden', !own || Boolean(boss));
      place.wrapper.classList.toggle('hidden', !own || !boss);
      hint.textContent = '';
      manage.replaceChildren(...(own ? shelf(boss) : [button(tr('Copier et modifier'), () => { d.box.close(); window.editBoss({ boss: OwnAttacks.copyOf(who.control.value, tr.given), note: who.control.value === 'brisefer' ? tr('Une copie garde les attaques, sans les poteaux : la charge devient un couloir simple.') : who.control.value === 'hydre' ? tr('Une copie garde les attaques, sans les têtes : l’assaut devient un seul cercle.') : '' }); })]));
      if (!boss) return;
      numbers.hp.control.value = Bosses.hpFor(own ? { own: boss } : who.control.value, level.control.value);
      for (const name of ['ac', 'bonus', 'dc']) numbers[name].control.value = boss[name];
      const say = own ? text => text : tr.given, phases = boss.phases || 2;
      if (!Bosses.LEVELS[level.control.value].legendary) hint.textContent = tr('Sans action légendaire.');
      page.replaceChildren(...(boss.title ? [el('p', say(boss.title), 'boss-title')] : []), ...(own ? (boss.guard ? [el('p', tr('Sa garde réduit de moitié les coups de face, puis aussi de dos dès la phase 2.'))] : []) : [el('p', say(boss.rule)), el('p', tr`Son arène : ${say(boss.map.about)}`, 'hint')]), ...Array.from({ length: phases }, (_, i) => i + 1).map(phase => {
        const box = el('section', null, 'stack'), rows = el('ul', null, 'boss-attacks'), begins = boss.attacks.filter(attack => attack.phases[0] === phase);
        for (const attack of begins) {
          const item = el('li');
          item.append(el('strong', say(attack.name)), el('small', `${kinds[attack.kind]}. ${facts(attack, boss)}.`));
          rows.append(item);
        }
        box.append(el('h3', phase === 1 ? tr('Dès la phase 1') : phases === 2 ? tr('En phase 2, à la moitié des PV') : phase === 2 ? tr('En phase 2, au premier tiers des PV perdu') : tr('En phase 3, au dernier tiers des PV')), begins.length ? rows : el('p', tr('Aucune nouvelle attaque.'), 'hint'));
        return box;
      }));
    };
    /** Commandes d'un boss du MJ. */
    const shelf = boss => {
      const entry = entryOf(), receive = window.importButton(tr('Importer un boss'), d.status, async text => {
        const { boss: found, image } = ShareFiles.readBoss(text), imageUrl = image ? await window.uploadImage(window.textToImage(image)) : null;
        const { result } = await emit('library:create', { type: 'boss', name: found.name, data: { ...found, ...(imageUrl && { imageUrl }) } });
        await refresh(result.id);
        d.status.textContent = tr`Ajout : ${found.name}.`;
      }), fresh = button(tr('Créer un boss'), () => { d.box.close(); window.editBoss({}); });
      if (!boss) fresh.classList.add('btn-primary');
      return [fresh, ...(boss ? [button(tr('Modifier'), () => { d.box.close(); window.editBoss({ id: entry.id, boss }); }),
        button(tr('Enregistrer dans un fichier'), run(d.status, async () => { window.saveFile('boss', boss.name, ShareFiles.packBoss(boss, boss.imageUrl ? await window.imageToText(boss.imageUrl) : null)); })),
        button(tr('Supprimer'), run(d.status, async () => { if (!confirm(tr`Supprimer « ${boss.name} » de la bibliothèque ? Un combat en cours continue.`)) return; await emit('library:delete', { id: entry.id }); await refresh(); }))] : []), receive.node];
    };
    const refresh = async (id = null) => {
      mine = (await emit('library:list')).result.entries.filter(entry => entry.type === 'boss').sort((a, b) => a.name.localeCompare(b.name));
      open(tab, id);
    };
    function open(key, id = null) {
      tab = key;
      for (const node of tabs.children) { const active = node.dataset.key === key; node.classList.toggle('is-active', active); node.setAttribute('aria-pressed', String(active)); }
      const choices = key === 'mine' ? mine.map(entry => [entry.id, entry.name]) : provided.map(name => [name, nameOf(name)]);
      who.control.replaceChildren(...choices.map(([value, text]) => { const option = el('option', text); option.value = value; return option; }));
      if (id && choices.some(([value]) => value === id)) who.control.value = id;
      show();
    }
    for (const [key, text] of [['given', tr('Boss fournis')], ['mine', tr('Mes boss')]]) { const node = button(text, () => open(key)); node.dataset.key = key; tabs.append(node); }
    who.control.addEventListener('change', show);
    level.control.addEventListener('change', show);
    const read = () => {
      const stats = {};
      for (const [key, { control }] of Object.entries(numbers)) { if (!control.reportValidity()) throw new Error(tr('Corrigez le nombre indiqué.')); stats[key] = Number(control.value); }
      return { ...(tab === 'mine' ? { key: Bosses.OWN, modelId: who.control.value, arena: place.control.value, name: picked().name } : { key: who.control.value, name: nameOf(who.control.value) }), level: level.control.value, ...stats };
    };
    const placed = async (event, more) => {
      const { tokenId } = await ask(event, { ...read(), ...more });
      d.box.close();
      switchView('map');
      window.showTable(false);
      const token = (tacticalMapState.tokens || []).find(item => item.id === tokenId);
      if (token) centerCameraOnToken(token);
    };
    const go = button(tr('Poser sur la carte'), run(d.status, () => placed('boss:place', viewCenter()))), cols = el('div', null, 'cols'), actions = el('div', null, 'actions');
    go.classList.add('btn-primary');
    cols.append(who.wrapper, level.wrapper);
    cells.append(...Object.values(numbers).map(({ wrapper }) => wrapper));
    // L'arène se prépare à part : personne ne quitte la scène en cours.
    const stage = button(tr('Créer son arène'), run(d.status, async () => {
      stage.disabled = true;
      try {
        const sent = read(), { sceneId, name } = await ask('boss:scene', sent);
        const enter = button(tr('Ouvrir la scène'), run(d.status, async () => { await ask('scene:switch', { sceneId }); d.box.close(); switchView('map'); window.showTable(false); }));
        enter.classList.add('btn-primary');
        d.status.textContent = '';
        d.body.replaceChildren(el('p', tr`« ${tr.given(name)} » est prête, avec ${sent.name} et ses murs.`), el('p', tr('L’ouvrir y emmène toute la table, à l’entrée. Vous pouvez aussi l’ouvrir plus tard, depuis les scènes.'), 'hint'), enter);
        enter.focus();
      } finally { stage.disabled = false; }
    }));
    actions.append(go, stage);
    panel.append(cols, cells, hint, page, empty, place.wrapper, actions, manage);
    d.body.append(tabs, panel);
    open(tab);
    run(d.status, () => refresh(chosen))();
  };
  const menu = [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Préparer une rencontre')), entry = button(tr('Combat de boss'), () => window.bossUI());
  entry.className = menu.className;
  menu.after(entry);

  // --- Barre de toute la table ---------------------------------------------------------------------
  const container = document.getElementById('map-canvas-container');
  const bar = el('section', null, 'boss-bar hidden'), barName = el('strong'), barPhase = el('span'), segments = el('div', null, 'boss-segments'), warning = el('p', null, 'boss-bar-note'), ground = el('p', null, 'boss-bar-note');
  bar.setAttribute('aria-label', tr('Boss'));
  segments.setAttribute('aria-hidden', 'true');
  let fills = [];
  /** Une jauge par phase ; la première à se vider est à droite. */
  const gauges = count => { if (fills.length === count) return; fills = Array.from({ length: count }, () => el('div')); segments.replaceChildren(...fills.toReversed().map(fill => { const part = el('div', null, 'gauge'); part.append(fill); return part; })); };
  const head = el('p', null, 'boss-bar-head');
  head.append(barName, barPhase);
  bar.append(head, segments, warning, ground);
  container.append(bar);
  const mine = () => (CURRENT_ROLE === 'mj' ? [] : heroes().filter(({ slot }) => mySlots.includes(slot)));
  const inDanger = pending => Bosses.caught(pending.cells, mine()).map(token => token.name);
  function syncBar(boss) {
    const known = boss?.key && tokenOf(boss), pending = boss?.pending, left = [window.bossPartsLine(), window.bossMarksLine(mine())].filter(Boolean).join(' ');
    bar.classList.toggle('hidden', !known && !pending && !left);
    container.classList.toggle('has-boss', Boolean(known || pending || left));
    ground.textContent = left;
    ground.classList.toggle('hidden', !left);
    if (!known && !pending && !left) return;
    const token = known && tokenOf(boss);
    barName.textContent = known ? titleOf(boss) : tr('Danger');
    barPhase.textContent = known ? `${tr`Phase ${boss.phase}`}${token.maxHp > 0 ? `, ${tr`${token.hp ?? 0} / ${token.maxHp} PV`}` : ''}` : '';
    segments.classList.toggle('hidden', !known);
    const shares = known ? boss.bars || Bosses.bars(boss, token) : [];
    if (known) gauges(shares.length);
    if (known) shares.forEach((share, i) => { fills[i].style.width = `${Math.round(share * 100)}%`; });
    if (pending) {
      const names = inDanger(pending);
      warning.textContent = `${pending.attack ? `${pendingName(boss)}. ` : ''}${pending.ready ? tr('Maintenant.') : tr('Au prochain tour.')}${names.length ? ` ${names.length > 1 ? tr`${list(names)} sont dans la zone.` : tr`${names[0]} est dans la zone.`}` : ''}`;
    }
    warning.classList.toggle('hidden', !pending);
  }

  // --- Panneau du MJ -------------------------------------------------------------------------------
  const panel = document.getElementById('boss-panel'), fold = el('details'), summary = el('summary'), sumName = el('strong'), sumInfo = el('span'), body = el('div', null, 'boss-body'), status = el('p', null, 'form-status');
  fold.open = true;
  status.setAttribute('role', 'status');
  summary.append(sumName, sumInfo);
  const state = el('div', null, 'stack'), attacks = el('ul', null, 'boss-attacks'), hurt = el('form', null, 'boss-hurt'), tools = el('div', null, 'actions');
  body.append(state, status, attacks, hurt, tools);
  fold.append(summary, body);
  panel.append(fold);
  // Sur téléphone, il se range dans l'onglet « Diriger ».
  const phone = matchMedia('(max-width: 700px)');
  const settle = () => { if (phone.matches) document.querySelector('.lead-scroll').prepend(panel); else document.getElementById('initiative-panel').before(panel); };
  phone.addEventListener('change', settle);
  settle();
  const act = action => run(status, async () => { status.textContent = ''; await action(led()); });
  const send = (event, more) => ask(event, { bossId: led()?.id, ...more });

  // Dégâts reçus : l'attaquant proposé est le héros dont c'est le tour.
  const amount = field(tr('Dégâts au boss'), 'number'), from = selectField(tr('De'), []), part = window.bossPartField(), hit = button(tr('Appliquer'), null);
  Object.assign(amount.control, { min: 1, max: 9999, inputMode: 'numeric' });
  hit.type = 'submit';
  hurt.append(amount.wrapper, from.wrapper, part.wrapper, hit);
  hurt.noValidate = true;
  let picked = null; // attaquant choisi à la main, pour ce tour
  from.control.addEventListener('change', () => { picked = { turn: turnKey(), id: from.control.value }; });
  const turnKey = () => { const turn = tacticalMapState.currentTurn; return turn ? `${turn.id ?? turn.slot}|${turn.round}` : ''; };
  hurt.addEventListener('submit', event => {
    event.preventDefault();
    const value = Number(amount.control.value);
    if (!Number.isInteger(value) || value < 1 || value > 9999) { status.textContent = tr('Indiquez un nombre de PV.'); return amount.control.focus(); }
    act(async () => {
      const { dealt, guarded, shaken, part: head, cut } = await send('boss:hurt', { amount: value, from: from.control.value || null, part: part.read() });
      amount.control.value = '';
      if (head) part.control.value = '';
      status.textContent = head ? (cut ? tr`${window.headName(head)} : tête coupée.` : tr`${window.headName(head)} : ${dealt} dégâts.`) : shaken && !guarded ? tr`Boss déstabilisé : ${value} portés à ${dealt}.` : guarded ? tr`Coup sur la garde : ${value} réduits à ${dealt}.` : tr`${dealt} dégâts appliqués.`;
    })();
  });
  const undoHint = tr('Ctrl + Z revient en arrière.');
  const drawn = { state: '', attacks: '', from: '', tools: '', part: '' };
  const once = (key, value, draw) => { const sign = JSON.stringify(value); if (drawn[key] !== sign) { drawn[key] = sign; draw(); } };

  function drawPending(boss) {
    const { pending } = boss, attack = attackOf(boss, pending.attack), box = el('div', null, 'boss-pending'), order = tacticalMapState.turnSystem?.turnOrder || [], actions = el('div', null, 'actions');
    const waiting = order.filter(entry => entry.type === 'player' && !pending.played.includes(entry.slot)).map(entry => entry.name);
    box.append(el('strong', said(attack)), el('p', pending.ready ? tr('Annoncée au tour d’avant : elle tombe maintenant.') : tr('Annoncée. Elle tombera au prochain tour du boss.')));
    if (pending.ready && waiting.length) box.append(el('p', tr`N’ont pas joué depuis l’annonce : ${list(waiting)}.`, 'boss-warning'));
    if (pending.ready) { const go = button(tr('Résoudre'), act(async () => { const { post } = await send('boss:strike'); if (post) status.textContent = `${tr('Poteau brisé : il est déstabilisé.')} ${undoHint}`; })); go.classList.add('btn-primary'); actions.append(go); }
    actions.append(button(tr('Annuler l’attaque'), act(() => send('boss:cancel'))));
    box.append(actions);
    return box;
  }
  function syncPanel(boss) {
    panel.classList.toggle('hidden', !boss);
    if (!boss) { for (const key of Object.keys(drawn)) drawn[key] = ''; status.textContent = ''; return; }
    const token = tokenOf(boss), scene = tacticalMapState;
    sumName.textContent = titleOf(boss);
    sumInfo.textContent = `${tr`Phase ${boss.phase}`}, ${tr`${token.hp ?? 0} / ${token.maxHp} PV`}, ${tr`CA ${boss.ac}`}`;
    once('state', [boss.id, boss.marks, boss.posts, boss.shaken, boss.stop, boss.heads, boss.echoed, scene.currentTurn?.tokenId === boss.tokenId, boss.pending, (boss.pending || boss.marks.length > 0) && scene.turnSystem?.turnOrder?.map(({ slot, name }) => [slot, name])], () => {
      const focused = state.contains(document.activeElement);
      state.replaceChildren(...(boss.pending ? [drawPending(boss)] : []), ...window.bossMarkBoxes({ act, send, move: moveAnchor }), ...window.bossPartBoxes({ act, send }));
      if (focused) (state.querySelector('button, input') || summary).focus();
    });
    const usable = Bosses.baseOf(boss).attacks.filter(attack => attack.phases.includes(boss.phase) && (attack.kind === 'legendary' || !boss.pending) && (attack.kind !== 'legendary' || Bosses.LEVELS[boss.level].legendary)).map(attack => ({ attack, why: Bosses.barred(scene, boss, attack) }));
    once('attacks', [boss.id, usable.map(({ attack, why }) => [attack.id, why])], () => {
      const focused = document.activeElement?.dataset?.attack;
      attacks.replaceChildren(...usable.map(({ attack, why }) => {
        const item = el('li'), go = button('', () => (why ? (status.textContent = tr.server(why)) : begin(attack)));
        go.append(el('strong', said(attack)), el('small', why ? tr.server(why) : `${kinds[attack.kind]}. ${facts(attack, boss)}.`));
        go.dataset.attack = attack.id;
        go.classList.add('boss-attack');
        go.classList.toggle('is-ready', attack.kind === 'legendary' && !why);
        if (why) go.setAttribute('aria-disabled', 'true');
        item.append(go);
        return item;
      }));
      if (focused) (attacks.querySelector(`[data-attack="${focused}"]`) || summary).focus();
    });
    const sources = (scene.tokens || []).filter(item => item.id !== token.id).sort((a, b) => (b.type === 'player') - (a.type === 'player')), turn = scene.currentTurn;
    const own = turn && sources.find(item => item.type === 'player' && item.slot === turn.slot);
    once('from', [boss.id, sources.map(({ id, name }) => [id, name])], () => from.control.replaceChildren(...[['', tr('Sans direction')], ...sources.map(({ id, name }) => [id, name || tr('Pion')])].map(([value, text]) => { const option = el('option', text); option.value = value; return option; })));
    from.control.value = picked?.turn === turnKey() && sources.some(({ id }) => id === picked.id) ? picked.id : picked?.turn === turnKey() && picked.id === '' ? '' : own?.id || '';
    const aims = boss.heads && own && !(tacticalMapState.blows || []).length ? boss.aims[own.slot] : null, wanted = JSON.stringify([boss.id, turnKey(), aims, boss.heads]);
    if (drawn.part !== wanted) { drawn.part = wanted; part.sync(boss.heads, aims || part.control.value); }
    once('tools', boss.id, () => {
      tools.replaceChildren();
      if (boss.posts) tools.append(button(tr('Placer les poteaux'), () => begin(null, true)));
      if (Bosses.baseOf(boss).attacks.some(({ cover, refuge }) => cover || refuge)) tools.append(button(tr('Refuges et arène'), () => begin(null)));
      tools.append(button(tr('Terminer le combat de boss'), act(async () => {
        if (!confirm(tr('Terminer ce combat de boss ? Le pion et sa fiche restent.'))) return;
        await send('boss:end');
      })));
    });
  }

  // --- Viser ---------------------------------------------------------------------------------------
  // { boss, attack, to, targetId, zone, key, sending }. `picks` : cases des bourgeons choisies. Sans `attack`, on place les refuges, ou le sablier `anchor`.
  let aim = null;
  const aiming = el('div', null, 'boss-aim hidden'), title = el('p'), effect = el('p', null, 'hint'), target = selectField(tr('Cible'), []), go = button('', () => confirmAim()), around = button(tr('Arène autour du boss'), null), here = button(tr('Arène autour de la vue'), null), none = button(tr('Tout retirer'), null), stop = button('', () => setMapTool('select'));
  aiming.setAttribute('role', 'group');
  go.classList.add('btn-primary');
  aiming.append(title, effect, target.wrapper, go, around, here, none, stop);
  container.append(aiming);
  const tell = promise => promise.catch(error => notify(error.message));
  around.addEventListener('click', () => tell(send('boss:arena')));
  here.addEventListener('click', () => tell(send('boss:arena', { at: viewCenter() })));
  none.addEventListener('click', () => tell(send(aim?.posts ? 'boss:post' : 'boss:refuge', { clear: true })));
  /** Plusieurs cases à choisir : des bourgeons, ou les cercles de l'Assaut des têtes. */
  const sowing = () => ['seeds', 'discs'].includes(aim?.attack?.shape);
  const seedsLeft = boss => aim.attack.shape === 'discs' ? Bosses.headsUp(boss) : Math.min(aim.attack.count, Bosses.markCap(boss, 'seed') - Bosses.marksOf(boss, 'seed').length);
  const aimed = attack => ['cone', 'line', 'cross', 'disc'].includes(attack?.shape);
  const reachable = () => { const boss = led(), token = tokenOf(boss); return heroes().filter(hero => Bosses.within(token, hero, aim.attack.range)); };
  /** Pourquoi cette case ne convient pas, ou null. */
  const noSpot = (boss, attack, cell, picks) => (attack.shape === 'seeds' ? Bosses.noSeed(tacticalMapState, boss, attack, cell, picks) : Bosses.gap(tokenOf(boss), { ...Bosses.centerOf(cell), size: 1 }) > attack.range ? 'Le centre est hors de portée.' : null);
  function begin(attack, posts = false) {
    const boss = led();
    if (!boss) return;
    // Le rebond vise le héros qui vient de frapper : rien à choisir.
    if (attack?.kind === 'legendary' && attack.shape === 'single') return act(() => send('boss:strike', { attackId: attack.id }))();
    document.querySelectorAll('dialog[open]').forEach(box => box.close());
    switchView('map');
    window.showTable(false);
    setMapTool('select');
    const token = tokenOf(boss), near = heroes().sort((a, b) => Bosses.gap(token, a) - Bosses.gap(token, b))[0];
    aim = { boss: boss.id, attack, to: near ? { x: near.x, y: near.y } : { x: token.x, y: token.y + 200 }, targetId: null, picks: [], posts };
    if (attack?.shape === 'seeds') aim.to = seedSpot(boss, near || token);
    if (attack?.shape === 'single') {
      const [first] = reachable().sort((a, b) => Bosses.gap(token, a) - Bosses.gap(token, b));
      if (!first) { aim = null; status.textContent = tr('Aucun héros à portée.'); return notify(status.textContent); }
      Object.assign(aim, { targetId: first.id, to: { x: first.x, y: first.y } });
    }
    if (['cross', 'disc', 'discs'].includes(attack?.shape)) clampCross();
    setMapTool('boss');
    aiming.classList.remove('hidden');
    requestAim();
    keepInView(aim.to);
    mapCanvas.focus({ preventScroll: true });
    window.announce(title.textContent);
  }
  /** Première case où semer, au plus près du héros le plus proche. */
  function seedSpot(boss, by) {
    const [cx, cy] = Bosses.cellAt(by), cells = [];
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) cells.push([cx + i, cy + j]);
    const found = cells.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy)).find(cell => !Bosses.noSeed(tacticalMapState, boss, Bosses.attackOf(boss, aim.attack.id), cell));
    return found ? Bosses.centerOf(found) : { x: by.x, y: by.y };
  }
  /** Déplacer le petit sablier d'un écho, au bord de son empreinte. */
  function moveAnchor(mark) {
    begin(null);
    if (!aim) return;
    Object.assign(aim, { anchor: mark.id, to: Bosses.centerOf(mark.cell) });
    requestAim();
    keepInView(aim.to);
    window.announce(title.textContent);
  }
  window.moveAnchor = moveAnchor;
  /** Le centre d'une croix ou d'un cercle reste à portée. */
  function clampCross() {
    const token = tokenOf(led()), far = Bosses.gap(token, { ...aim.to, size: 1 }), range = aim.attack.range;
    if (far <= range) return;
    const angle = Bosses.angleTo(token, aim.to), reach = token.size / 2 + (range - 0.75) * Grid.CELL;
    aim.to = { x: token.x + Math.cos(angle) * reach, y: token.y + Math.sin(angle) * reach };
  }
  function preview() {
    const boss = led(), { attack, to, targetId } = aim, token = tokenOf(boss);
    if (!attack) return { cells: [], safe: [], caught: [] };
    if (attack.shape === 'single') { const hero = heroes().find(item => item.id === targetId); return { cells: hero ? Bosses.cellsOf(hero) : [], safe: [], caught: hero ? [hero] : [] }; }
    if (attack.shape === 'discs') {
      const spot = Bosses.cellAt(to), shown = [...aim.picks, ...(aim.picks.length < seedsLeft(boss) && !aim.picks.some(cell => Bosses.keyOf(cell) === Bosses.keyOf(spot)) && !noSpot(boss, attack, spot) ? [spot] : [])];
      const { cells } = Bosses.zone(attack, { boss: token, aims: shown.map(Bosses.centerOf), walls: tacticalMapState.walls });
      return { cells, safe: [], caught: Bosses.caught(cells, heroes()) };
    }
    if (attack.shape === 'seeds') {
      const spot = Bosses.cellAt(to), shown = [...aim.picks, ...(aim.picks.length < seedsLeft(boss) && !Bosses.noSeed(tacticalMapState, boss, attack, spot, aim.picks) ? [spot] : [])];
      const seeds = shown.map(cell => ({ cell, cells: Bosses.seedCells(attack, cell, { boss: token, walls: tacticalMapState.walls }) })), cells = Bosses.union(seeds);
      return { seeds, cells, safe: [], caught: Bosses.caught(cells, heroes()) };
    }
    const key = JSON.stringify([to.x, to.y, token.x, token.y, token.size, boss.arena, boss.refuges, attack.charge && boss.posts]);
    if (aim.key !== key) Object.assign(aim, { key, zone: Bosses.zone(attack, { boss: token, aim: to, arena: boss.arena, refuges: boss.refuges, walls: tacticalMapState.walls, posts: boss.posts }), lane: attack.charge ? laneNow(boss, token) : null });
    return { ...aim.zone, caught: Bosses.caught(aim.zone.cells, heroes()) };
  }
  /** Fin de la charge, comme le serveur la calculera : ce qui l'arrête, et où ira le pion. */
  function laneNow(boss, token) {
    const angle = Bosses.angleTo(token, aim.to), { walls = [], tokens = [] } = tacticalMapState, { limit, post } = Bosses.laneOf(aim.attack, { boss: token, angle, walls, posts: boss.posts });
    return { post, wall: !post && limit < aim.attack.range, stop: Bosses.stopOf(token, { angle, limit, walls, posts: boss.posts, tokens: tokens.filter(item => item.id !== token.id) }) };
  }
  /** Héros qu'un déplacement ne suffit pas à mettre à l'abri de la fournaise. */
  function tooFar(boss, caught) {
    const refuges = Bosses.openRefuges(boss, tokenOf(boss)).map(Bosses.centerOf);
    return caught.filter(hero => { const reach = getTokenSpeed(hero, [{ x: hero.x, y: hero.y }]).standardPx; return Math.min(...refuges.map(at => Math.hypot(at.x - hero.x, at.y - hero.y))) > reach; });
  }
  function requestAim() {
    if (!aim) return;
    const boss = led(), { attack } = aim, touch = matchMedia('(pointer: coarse)').matches;
    if (!boss) return;
    const { caught } = preview();
    aiming.setAttribute('aria-label', attack ? said(attack) : aim.anchor ? tr('Déplacer le sablier') : aim.posts ? tr('Poteaux') : tr('Refuges et arène'));
    title.textContent = aim.anchor ? tr('Choisissez une case libre au bord de l’empreinte.') : attack?.shape === 'discs' ? tr`${said(attack)}. Choisissez les centres : ${aim.picks.length} sur ${seedsLeft(boss)}, un par tête vivante.` : attack?.shape === 'seeds' ? tr`${said(attack)}. Choisissez des cases libres : ${aim.picks.length} sur ${seedsLeft(boss)}.` : !attack ? `${aim.posts ? tr`Poteaux : ${boss.posts.length}.` : tr`Refuges : ${boss.refuges.length}.`} ${touch ? tr('Touchez une case pour l’ajouter ou la retirer.') : tr('Cliquez sur une case pour l’ajouter ou la retirer, ou flèches puis Espace.')}`
      : `${said(attack)}. ${attack.shape === 'single' ? (touch ? tr('Touchez un héros à portée.') : tr('Cliquez sur un héros à portée, ou choisissez-le ici.')) : aimed(attack) ? (touch ? tr('Touchez la carte ou glissez le doigt.') : tr('Cliquez dans la direction voulue, ou flèches puis Entrée.')) : tr('Vérifiez la zone.')}`;
    const far = attack?.refuge ? tooFar(boss, caught) : [];
    effect.textContent = !attack ? '' : `${caught.length ? tr`Touche pour l’instant : ${list(caught.map(({ name }) => name))}.` : tr('Aucun héros dans la zone pour l’instant.')}${aim.lane?.post ? ` ${tr('Un poteau arrête la charge.')}` : aim.lane?.wall ? ` ${tr('Un mur arrête la charge.')}` : ''}${far.length ? ` ${tr`Refuge à plus d’un déplacement : ${list(far.map(({ name }) => name))}.`}` : ''}`;
    effect.classList.toggle('hidden', !attack);
    go.classList.toggle('hidden', !attack);
    go.textContent = attack?.shape === 'seeds' ? tr('Semer') : attack?.kind === 'major' ? tr('Annoncer') : tr('Attaquer');
    go.disabled = sowing() && !aim.picks.length;
    stop.textContent = attack || aim.anchor ? tr('Annuler') : tr('Terminé');
    for (const node of [around, here, none]) node.classList.toggle('hidden', Boolean(attack || aim.anchor || (aim.posts && node !== none)));
    none.disabled = !(aim.posts ? boss.posts : boss.refuges).length;
    target.wrapper.classList.toggle('hidden', attack?.shape !== 'single');
    if (attack?.shape === 'single') {
      const near = reachable(), sign = JSON.stringify(near.map(({ id, name }) => [id, name]));
      if (target.control.dataset.items !== sign) { target.control.dataset.items = sign; target.control.replaceChildren(...near.map(({ id, name }) => { const option = el('option', name); option.value = id; return option; })); }
      target.control.value = aim.targetId;
    }
    requestMapRender();
  }
  target.control.addEventListener('change', () => { aim.targetId = target.control.value; const hero = heroes().find(item => item.id === aim.targetId); if (hero) keepInView(aim.to = { x: hero.x, y: hero.y }); requestAim(); });
  function setAim(x, y) {
    const { w, h } = getMapWorldDimensions(), { attack } = aim;
    aim.to = { x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)) };
    if (attack?.shape === 'single') {
      const hero = reachable().sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
      if (hero && Math.hypot(hero.x - x, hero.y - y) < Math.max(hero.size / 2, 30)) aim.targetId = hero.id;
    } else if (['cross', 'disc', 'discs'].includes(attack?.shape)) clampCross();
    requestAim();
  }
  /** Une case de plus pour un bourgeon, ou de moins si elle est déjà choisie. */
  function pickSeed() {
    const boss = led(), cell = Bosses.cellAt(aim.to), key = Bosses.keyOf(cell), had = aim.picks.some(item => Bosses.keyOf(item) === key), left = seedsLeft(boss);
    if (had) aim.picks = aim.picks.filter(item => Bosses.keyOf(item) !== key);
    else {
      const why = aim.picks.length >= left ? (aim.attack.shape === 'discs' ? (left > 1 ? `${left} cercles au plus : un par tête vivante.` : 'Un seul cercle : une seule tête est vivante.') : left > 1 ? `${left} bourgeons au plus cette fois.` : 'Un seul bourgeon cette fois.') : noSpot(boss, aim.attack, cell, aim.picks);
      if (why) return notify(tr.server(why));
      aim.picks = [...aim.picks, cell];
    }
    requestAim();
    window.announce(title.textContent);
  }
  async function placeAnchor() {
    const now = aim;
    if (now.sending) return;
    now.sending = true;
    try { await send('boss:anchor', { markId: now.anchor, cell: Bosses.cellAt(now.to) }); if (aim === now) setMapTool('select'); window.announce(tr('Sablier déplacé.')); }
    catch (error) { notify(error.message); now.sending = false; }
  }
  /** Sans attaque choisie : un refuge, ou le sablier. */
  const mark = () => (aim.anchor ? placeAnchor() : toggleRefuge());
  // Chaque case attend sa propre réponse : poser vite plusieurs refuges n'en perd aucun.
  const refugesSent = new Set();
  async function toggleRefuge() {
    const cell = Bosses.cellAt(aim.to), key = Bosses.keyOf(cell), had = !aim.posts && led().refuges.some(item => Bosses.keyOf(item) === key), known = aim.posts && led().posts.find(post => Bosses.keyOf(post.cell) === key);
    if (refugesSent.has(key)) return;
    refugesSent.add(key);
    try { if (aim.posts) { await send('boss:post', { cell }); window.announce(!known ? tr('Poteau ajouté.') : known.used ? tr('Poteau relevé.') : tr('Poteau retiré.')); } else { await send('boss:refuge', { cell }); window.announce(had ? tr('Refuge retiré.') : tr('Refuge ajouté.')); } }
    catch (error) { notify(error.message); }
    refugesSent.delete(key);
  }
  async function confirmAim() {
    const now = aim, { attack, to, targetId, picks } = aim;
    if (now.sending || (sowing() && !picks.length)) return;
    now.sending = true;
    try {
      if (attack.shape === 'seeds') {
        await send('boss:sow', { attackId: attack.id, cells: picks });
        status.textContent = `${picks.length > 1 ? tr`${picks.length} bourgeons semés.` : tr('1 bourgeon semé.')} ${undoHint}`;
        if (aim === now) setMapTool('select');
        return;
      }
      const { touched, post } = await send(attack.kind === 'major' ? 'boss:announce' : 'boss:strike', { attackId: attack.id, ...(aimed(attack) && { aim: { x: to.x, y: to.y } }), ...(attack.shape === 'discs' && { aims: picks.map(Bosses.centerOf) }), ...(targetId && { targetId }) });
      status.textContent = attack.kind === 'major' ? tr`${said(attack)} : annoncée. ${undoHint}` : touched ? '' : tr`${said(attack)} : aucun héros touché.`;
      if (aim === now) setMapTool('select');
    } catch (error) { notify(error.message); now.sending = false; }
  }
  const onHero = () => { const hero = heroes().find(item => item.id === aim.targetId); return hero && Math.hypot(hero.x - aim.to.x, hero.y - aim.to.y) < Math.max(hero.size / 2, 30); };
  /** Gestes sur la carte, appelés par map-input.js. À la souris, un clic confirme ; au doigt, c'est le bouton. */
  window.bossAim = {
    active: () => mapActiveTool === 'boss' && Boolean(aim) && Boolean(led()),
    press(x, y, touch) {
      if (aim.sending) return;
      setAim(x, y);
      if (!aim.attack) mark();
      else if (sowing()) pickSeed();
      else if (touch) aim.dragging = true;
      else if (aimed(aim.attack) || (aim.attack.shape === 'single' && onHero())) confirmAim();
    },
    move(x, y) { if (!aim.sending && (!touchReach || aim.dragging) && (!aim.attack || sowing() || aimed(aim.attack))) setAim(x, y); },
    release() { if (aim) aim.dragging = false; },
    step([dx, dy]) {
      if (aim.attack?.shape === 'single') {
        const near = reachable(), at = near.findIndex(({ id }) => id === aim.targetId), next = near[(at + (dx + dy > 0 ? 1 : near.length - 1)) % near.length];
        if (next) { aim.targetId = next.id; keepInView(aim.to = { x: next.x, y: next.y }); requestAim(); window.announce(tr`Vise ${next.name}.`); }
        return;
      }
      const at = Grid.snapToken(aim.to, Grid.CELL);
      setAim(at.x + dx * Grid.CELL, at.y + dy * Grid.CELL);
      keepInView(aim.to);
      const [column, row] = Bosses.cellAt(aim.to);
      window.announce(aim.attack ? effect.textContent : `${tr`Colonne ${column + 1}, ligne ${row + 1}`}${!aim.posts && led().refuges.some(([x, y]) => x === column && y === row) ? `, ${tr('refuge')}` : ''}${aim.posts && led().posts.some(({ cell: [x, y] }) => x === column && y === row) ? `, ${tr('poteau')}` : ''}`);
    },
    toolChanged(tool) { if (tool !== 'boss' && aim) { aim = null; aiming.classList.add('hidden'); } }
  };
  window.addEventListener('keydown', event => {
    if (!window.bossAim.active() || isAnyModalOpen() || event.isComposing) return;
    const onMap = [document.body, mapCanvas].includes(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setMapTool('select'); mapCanvas.focus({ preventScroll: true }); }
    else if (onMap && [' ', 'Enter'].includes(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); if (event.repeat || aim.sending) return; if (!aim.attack) mark(); else if (sowing() && (event.key === ' ' || !aim.picks.length)) pickSeed(); else if (event.key === 'Enter') confirmAim(); }
  }, true);

  // --- Au sol --------------------------------------------------------------------------------------
  let shapes = new Map();
  /** Tracés d'un ensemble de cases, gardés tant qu'il ne change pas : contour, et cases remplies. */
  function pathsOf(cells) {
    const key = cells.map(Bosses.keyOf).join(' ');
    let paths = shapes.get(key);
    if (paths) return paths;
    const has = new Set(cells.map(Bosses.keyOf)), fill = new Path2D(), edge = new Path2D(), { CELL } = Grid;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [x, y] of cells) {
      fill.rect(x * CELL, y * CELL, CELL, CELL);
      for (const [dx, dy, ax, ay, bx, by] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) if (!has.has(`${x + dx},${y + dy}`)) { edge.moveTo((x + ax) * CELL, (y + ay) * CELL); edge.lineTo((x + bx) * CELL, (y + by) * CELL); }
      left = Math.min(left, x * CELL); top = Math.min(top, y * CELL); right = Math.max(right, (x + 1) * CELL); bottom = Math.max(bottom, (y + 1) * CELL);
    }
    const hatch = new Path2D();
    for (let at = left - (bottom - top); at < right; at += 18) { hatch.moveTo(at, bottom); hatch.lineTo(at + bottom - top, top); }
    if (shapes.size > 24) shapes = new Map();
    shapes.set(key, paths = { fill, edge, hatch });
    return paths;
  }
  window.cellPaths = pathsOf;
  const DANGER = '#ffb39c', SAFE = '#bff0cf';
  /** Danger : cases hachurées et contour plein. Jamais la couleur seule. */
  function drawDanger(ctx, cells, ready) {
    if (!cells.length) return;
    const { fill, edge, hatch } = pathsOf(cells);
    ctx.save();
    ctx.fillStyle = ready ? 'rgba(179, 40, 45, 0.42)' : 'rgba(179, 40, 45, 0.26)';
    ctx.fill(fill);
    ctx.save();
    ctx.clip(fill);
    for (const [color, width] of [['rgba(20, 36, 46, 0.55)', 4], [DANGER, 1.6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(hatch); }
    ctx.restore();
    ctx.lineCap = 'square';
    for (const [color, width] of [[MAP_THEME.ink, 7], [DANGER, 3.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(edge); }
    ctx.restore();
  }
  window.drawDanger = drawDanger;
  /** Abri : contour pointillé et un toit au milieu de chaque case. */
  function drawSafe(ctx, cells) {
    if (!cells.length) return;
    const { edge } = pathsOf(cells), roofs = new Path2D();
    for (const cell of cells) { const { x, y } = Bosses.centerOf(cell); roofs.moveTo(x - 11, y + 2); roofs.lineTo(x, y - 9); roofs.lineTo(x + 11, y + 2); roofs.moveTo(x - 7, y); roofs.lineTo(x - 7, y + 10); roofs.lineTo(x + 7, y + 10); roofs.lineTo(x + 7, y); }
    ctx.save();
    ctx.lineJoin = 'round';
    for (const [color, width] of [[MAP_THEME.ink, 6], [SAFE, 2.5]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash([]);
      ctx.stroke(roofs);
      ctx.setLineDash([10, 8]);
      ctx.stroke(edge);
    }
    ctx.restore();
  }
  /** Garde : deux traits et un bouclier par secteur protégé, autour du pion. */
  function drawGuard(ctx, boss, token) {
    const place = window.tokenPlace?.(token.id) || token, r = token.size / 2 + 16;
    ctx.save();
    ctx.translate(place.x, place.y);
    ctx.lineCap = 'round';
    for (const turn of boss.phase >= 2 ? [0, Math.PI] : [0]) {
      const middle = boss.facing + turn, quarter = Math.PI / 4;
      for (const [color, width] of [[MAP_THEME.ink, 11], [MAP_THEME.line, 6]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath(); ctx.arc(0, 0, r, middle - quarter, middle + quarter); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r + 11, middle - quarter / 2, middle + quarter / 2); ctx.stroke();
      }
    }
    ctx.restore();
  }
  /** Haie de la phase 2, au bord de l'arène : un décor, sans dégâts. Tracée une fois par place. */
  let hedge = null;
  function drawHedge(ctx, [ax, ay]) {
    if (hedge?.at !== `${ax},${ay}`) {
      const vine = new Path2D(), thorns = new Path2D(), from = [(ax + 1) * Grid.CELL, (ay + 1) * Grid.CELL], side = (Bosses.ARENA - 2) * Grid.CELL, step = 25;
      const walk = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      let [x, y] = from, n = 0;
      vine.moveTo(x, y);
      for (const [dx, dy] of walk) for (let k = 0; k < side / step; k++, n++) {
        const out = n % 2 ? 9 : -9, mx = x + dx * step / 2 - dy * out, my = y + dy * step / 2 + dx * out;
        vine.quadraticCurveTo(mx, my, x += dx * step, y += dy * step);
        thorns.moveTo(mx, my); thorns.lineTo(mx - dy * out * 1.1 + dx * 5, my + dx * out * 1.1 + dy * 5);
      }
      hedge = { at: `${ax},${ay}`, vine, thorns };
    }
    ctx.save();
    ctx.lineCap = 'round';
    for (const [path, color, width] of [[hedge.vine, MAP_THEME.ink, 11], [hedge.thorns, MAP_THEME.ink, 5], [hedge.vine, '#5f7a35', 6]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(path); }
    ctx.restore();
  }
  window.drawBoss = ctx => {
    const boss = current();
    if (!boss) return;
    const token = boss.tokenId && tokenOf(boss), shown = token && isTokenVisibleToCurrentClient(token);
    if (!boss.pending && boss.refuges && !aim) drawSafe(ctx, boss.refuges);
    if (boss.pending) { drawDanger(ctx, boss.pending.cells, boss.pending.ready); drawSafe(ctx, boss.pending.safe); }
    window.drawBossMarks(ctx);
    window.drawBossParts(ctx);
    if (shown && boss.arena && boss.phase >= 2 && Bosses.baseOf(boss)?.hedge) drawHedge(ctx, boss.arena);
    if (window.bossAim.active()) drawPreview(ctx, boss);
    if (shown && Number.isFinite(boss.facing)) drawGuard(ctx, boss, token);
  };
  /** Aperçu privé, sous les pions : personne d'autre ne le reçoit. */
  function drawPreview(ctx, boss) {
    const { attack } = aim, { zoom } = mapCamera, { cells, safe, seeds } = preview();
    if (seeds) return seeds.forEach(({ cell, cells: around }) => window.drawSeedPreview(ctx, around, cell));
    if (aim.anchor || aim.posts) return;
    ctx.save();
    if (!attack || attack.refuge) {
      const [x, y] = boss.arena, side = Bosses.ARENA * Grid.CELL;
      for (const [color, width] of [[MAP_THEME.ink, 6], [MAP_THEME.line, 2.5]]) { ctx.strokeStyle = color; ctx.lineWidth = width / zoom; ctx.setLineDash([24 / zoom, 10 / zoom]); ctx.strokeRect(x * Grid.CELL, y * Grid.CELL, side, side); }
      ctx.setLineDash([]);
    }
    drawDanger(ctx, cells, false);
    drawSafe(ctx, attack ? safe : boss.refuges);
    if (aim.lane?.stop) window.drawChargeStop(ctx, aim.lane.stop, tokenOf(boss).size);
    ctx.restore();
  }
  /** Repère de visée, au-dessus de tout. */
  window.drawBossAim = ctx => {
    if (!window.bossAim.active()) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2), { attack, to } = aim, { zoom } = mapCamera;
    ctx.save();
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * mapCamera.x, ratio * mapCamera.y);
    const [column, row] = Bosses.cellAt(to);
    for (const [color, width] of [[MAP_THEME.ink, 5], [MAP_THEME.line, 2]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width / zoom;
      ctx.beginPath();
      if (!attack || sowing()) ctx.rect(column * Grid.CELL + 3, row * Grid.CELL + 3, Grid.CELL - 6, Grid.CELL - 6);
      else if (aimed(attack)) for (const [x, y] of [[1, 0], [0, 1]]) { ctx.moveTo(to.x - x * 14 / zoom, to.y - y * 14 / zoom); ctx.lineTo(to.x + x * 14 / zoom, to.y + y * 14 / zoom); }
      ctx.stroke();
    }
    ctx.restore();
  };

  // --- Suivre la partie ----------------------------------------------------------------------------
  let told = '';
  window.followBoss = () => {
    const boss = current(), mine = led();
    syncBar(boss);
    syncPanel(mine);
    window.followMarks();
    window.followParts();
    if (aim) {
      const why = !mine || mine.id !== aim.boss ? tr('Le combat de boss est terminé.') : aim.attack && !aim.sending && Bosses.barred(tacticalMapState, mine, aim.attack);
      if (why) { setMapTool('select'); if (!mine || aim?.attack) notify(tr.server(why)); } else requestAim();
    }
    const { pending } = boss || {}, sign = pending ? `${boss.id} ${pending.attack} ${pending.cells.length} ${pending.ready}` : '';
    if (sign && sign !== told) window.announce(`${boss.key ? `${titleOf(boss)}. ` : ''}${warning.textContent}`);
    told = sign;
  };
  window.pickBossPart = id => { if (window.pickBlowPart?.(id)) return; part.control.value = id; fold.open = true; amount.control.focus(); };
  /** Zone annoncée en mots, pour la liste des pions : son nom, ses bornes, et les héros de cet écran qui s'y tiennent. */
  window.bossDanger = () => {
    const pending = current()?.pending, onGround = [...window.bossMarksText(), ...window.bossPartsText()];
    if (!pending?.cells.length) return onGround;
    const spread = at => { const all = pending.cells.map(cell => cell[at] + 1); return [Math.min(...all), Math.max(...all)]; }, [left, right] = spread(0), [top, bottom] = spread(1);
    const inside = Bosses.caught(pending.cells, (tacticalMapState.tokens || []).filter(token => token.type === 'player' && isTokenVisibleToCurrentClient(token))).map(token => token.name);
    return [{ name: pending.attack ? pendingName(current()) : tr('Une attaque'),
      text: [pending.ready ? tr('Maintenant.') : tr('Au prochain tour.'), tr`Colonnes ${left} à ${right}, lignes ${top} à ${bottom}.`, inside.length ? tr`Dans la zone : ${inside.join(', ')}.` : tr('Aucun héros dans la zone pour l’instant.')].join(' ') }, ...onGround];
  };
  /** Pour les tests et le diagnostic. */
  window.bossStatus = () => ({ boss: current(), aim: aim && { attack: aim.attack?.id || null, to: { ...aim.to }, cells: preview().cells.length } });
  const CANCELLED = { phase: tr('Il change de phase.'), down: tr('Il est vaincu.'), asleep: tr('Il s’endort.'), moved: tr('Il a été déplacé.'), combat: tr('Le combat est fini.'), head: tr('Il lui manque une tête.'), gone: '', gm: '', lost: '' };
  socket.on('boss:event', note => {
    if (!CURRENT_ROOM) return;
    const named = note.look?.name || (note.key && note.key !== Bosses.OWN ? tr.given(Bosses.attackOf(note.key, note.attack)?.name || '') : ''), who = note.key ? titleOf({ key: note.key, tokenId: note.tokenId }) : '';
    if (note.type === 'cancelled') {
      const text = `${named ? tr`${named} : attaque annulée.` : tr('Le danger est écarté.')} ${CANCELLED[note.why] || ''}`.trim();
      notify(text);
      window.announce(text);
    }
    if (note.type === 'phase') {
      window.announce(tr`${who} passe en phase ${note.phase || 2}.`);
      if (note.excess > 0) { status.textContent = tr`Phase ${note.phase || 2}. Surplus perdu : ${note.excess} dégâts.`; notify(status.textContent); }
    }
    if (note.type === 'cut') window.announce(note.name ? (note.kind === 'seed' ? tr`${note.name} coupe un bourgeon.` : tr`${note.name} brise un sablier.`) : note.kind === 'seed' ? tr('Un bourgeon disparaît.') : tr('Un sablier disparaît.'));
    if (note.type === 'strike' && named) {
      window.nameAttack({ tokenId: note.tokenId, name: named, by: who, tint: (tacticalMapState.tokens || []).find(token => token.id === note.tokenId)?.color, big: true });
      window.announce(tr`${who} : ${named}.`);
    }
    window.bossPartsNote(note);
    window.bossFx?.play(note);
  });
})();
