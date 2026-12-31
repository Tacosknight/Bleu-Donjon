'use strict';

// Second écran du MJ : l'onglet « Diriger » du téléphone (tours, PV, états, notes, écran de table),
// et le choix de garder les secrets sur ce téléphone plutôt que sur l'ordinateur.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const panel = document.getElementById('gm-lead');
  const list = el('div', null, 'lead-list'), secret = el('div', null, 'lead-secret hidden');
  const title = el('div', null, 'lead-head'), round = el('small'), current = el('h2');
  title.append(round, current);
  const big = (text, action, cls = '') => { const node = button(text, action); node.className = `btn ${cls}`; return node; };
  const press = id => () => document.getElementById(id).click();
  const say = promise => promise.catch(error => notify(error.message));

  // --- Combattants ---------------------------------------------------------------------
  const keyOf = entry => entry.id ?? `player:${entry.slot}`;
  /** Tout ce que l'on sait d'un combattant, par son entrée d'initiative ou son pion. */
  function find(key) {
    const order = tacticalMapState.turnSystem?.turnOrder || [], turn = tacticalMapState.currentTurn;
    const entry = order.find(item => keyOf(item) === key);
    const token = (tacticalMapState.tokens || []).find(t => entry?.tokenId ? t.id === entry.tokenId : t.type === 'player' ? `player:${t.slot}` === key : t.id === key);
    const slot = entry?.slot ?? (token?.type === 'player' ? token.slot : null);
    const hero = Number.isInteger(slot) ? [...charactersCache.values()].find(c => Number(c.slot) === slot) : null;
    if (!token && !hero) return null;
    return { key, entry: turn && entry, token, hero, name: (token?.form ? token.name : hero?.name) || token?.name || entry.name, vitals: vitalsOf(token, hero), active: Boolean(turn && keyOf(turn) === key), conditions: token ? getTokenConditions(token) : [] };
  }
  /** En combat, l'ordre d'initiative ; sinon les héros, puis les créatures de la scène. */
  function everyone() {
    const order = tacticalMapState.currentTurn ? (tacticalMapState.turnSystem?.turnOrder || []).map(keyOf) : [];
    const heroes = [...charactersCache.values()].filter(c => c.created).map(c => `player:${c.slot}`);
    const creatures = (tacticalMapState.tokens || []).filter(t => t.type !== 'player').map(t => t.id);
    const entries = new Set((tacticalMapState.turnSystem?.turnOrder || []).filter(e => e.tokenId).map(e => e.tokenId));
    const rest = [...heroes, ...creatures.filter(id => !order.length || !entries.has(id))].filter(key => !order.includes(key));
    return { order: order.map(find).filter(Boolean), rest: rest.map(find).filter(Boolean) };
  }
  const hpText = ({ vitals }) => vitals?.maxHp > 0 ? tr`${vitals.hp ?? 0} / ${vitals.maxHp} PV` : typeof vitals?.hp === 'number' ? tr`${vitals.hp} PV` : '';
  const gauge = ({ vitals }) => {
    const box = el('div', null, 'gauge'), fill = el('div');
    fill.style.width = `${percentOf(vitals.hp || 0, vitals.maxHp)}%`;
    box.append(fill);
    return box;
  };
  const lasting = condition => typeof condition.duration === 'number' ? `${condition.name} (${condition.duration})` : condition.name;

  function row(who) {
    const node = el('button', null, `lead-row${who.active ? ' is-turn' : ''}`);
    node.type = 'button';
    node.dataset.key = who.key;
    node.style.setProperty('--hero', who.hero?.color || who.token?.color || '#14242e');
    if (who.active) node.setAttribute('aria-current', 'true');
    node.innerHTML = Icons.html(who.hero?.classIcon || who.token?.icon || 'pawn');
    node.append(el('strong', who.name), el('span', hpText(who), 'lead-hp'));
    if (who.vitals?.maxHp > 0) node.append(gauge(who));
    if (who.conditions.length) node.append(el('small', who.conditions.map(lasting).join(', ')));
    node.addEventListener('click', () => window.openCombatant(who.key));
    return node;
  }

  let drawn = '', refreshSheet = null;
  window.renderLead = () => {
    refreshSheet?.();
    if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
    const { order, rest } = everyone(), turn = tacticalMapState.currentTurn, paused = campaignSettings.movementPaused;
    const signature = JSON.stringify([turn && [keyOf(turn), tacticalMapState.turnRound], paused, tacticalMapState.sceneName, [...order, ...rest].map(w => [w.key, w.name, w.hero?.color, hpText(w), w.active, w.conditions.map(lasting)])]);
    if (signature === drawn) return;
    drawn = signature;
    round.textContent = turn ? tr`Manche ${tacticalMapState.turnRound || turn.round || 1}` : tr('Exploration libre');
    current.textContent = turn ? turn.name : tr.given(tacticalMapState.sceneName) || tr('Scène');
    const focused = document.activeElement?.dataset?.key;
    list.replaceChildren(...order.map(row));
    if (rest.length) {
      if (order.length) list.append(el('h3', tr('Hors du combat')));
      list.append(...rest.map(row));
    }
    if (!order.length && !rest.length) list.append(el('p', tr('Aucun héros ni créature sur cette scène.'), 'hint'));
    if (focused) [...list.children].find(node => node.dataset.key === focused)?.focus({ preventScroll: true });
    list.querySelector('.is-turn')?.scrollIntoView({ block: 'nearest' });
    pause.textContent = paused ? tr('Reprendre') : tr('Pause');
    pause.setAttribute('aria-pressed', String(Boolean(paused)));
    pause.setAttribute('aria-label', paused ? tr('Rendre les déplacements aux joueurs') : tr('Suspendre les déplacements des joueurs'));
  };

  /** Fiche rapide d'un combattant : PV, états, tour. Elle suit la partie tant qu'elle est ouverte. */
  window.openCombatant = key => {
    const first = find(key);
    if (!first || CURRENT_ROLE !== 'mj') return;
    const d = dialog(first.name);
    d.box.classList.add('is-sheet');
    const vitals = el('div', null, 'sheet-vitals'), states = el('ul', null, 'dialog-list');
    vitals.setAttribute('role', 'status');
    const adjust = change => run(d.status, async () => {
      const who = find(key);
      if (who.hero) await emit('char:update_vitals', { slot: who.hero.slot, hpChange: change });
      else await emit('map:adjust_hp', { tokenId: who.token.id, change });
    })();
    const steps = el('div', null, 'segments sheet-steps');
    steps.setAttribute('role', 'group');
    steps.setAttribute('aria-label', tr('Ajuster les PV'));
    for (const change of [-10, -5, -1, 1, 5, 10]) steps.append(button(change > 0 ? `+${change}` : `−${-change}`, () => adjust(change)));
    const amount = field(tr('Autre montant'), 'number');
    Object.assign(amount.control, { min: 1, max: 9999, inputMode: 'numeric' });
    const apply = sign => () => {
      const value = Math.floor(Number(amount.control.value));
      if (!(value > 0)) { d.status.textContent = tr('Indiquez un nombre de PV.'); return amount.control.focus(); }
      amount.control.value = '';
      adjust(sign * value);
    };
    const custom = el('div', null, 'sheet-amount');
    custom.append(amount.wrapper, button(tr('Dégâts'), apply(-1)), button(tr('Soins'), apply(1)));

    const state = selectField(tr('Ajouter un état'), [...RPG_CONDITIONS_CATALOGUE, ...customConditions].map(c => [c.id, c.name]));
    const lasts = selectField(tr('Durée'), [['1', tr('1 tour')], ['3', tr('3 tours')], ['5', tr('5 tours')], ['10', tr('10 tours')], ['', tr('Sans limite')]]);
    lasts.control.value = '3';
    const add = el('div', null, 'sheet-amount');
    add.append(state.wrapper, lasts.wrapper, button(tr('Ajouter'), run(d.status, () => emit('token:set_condition', { tokenId: find(key).token.id, conditionId: state.control.value, duration: lasts.control.value ? Number(lasts.control.value) : null }))));

    const give = big(tr('Donner le tour'), run(d.status, async () => { await emit('turn:set', { id: key }); d.box.close(); }));
    const actions = el('div', null, 'actions');
    actions.append(give);
    if (first.token) {
      const { token } = first;
      actions.append(button(tr('Suivre sur l’écran de table'), run(d.status, async () => { d.status.textContent = await window.frameTable({ follow: token.id }); })),
        button(tr('Voir sur la carte'), () => { d.box.close(); switchView('map'); window.showTable(false); centerCameraOnToken(find(key)?.token || token); }));
      if (window.hasPages(token.id)) actions.append(button(tr('Pages du journal'), () => { d.box.close(); window.showTable(false); window.openTokenPages(token.id); }));
      const sheet = first.hero ? { slot: first.hero.slot } : window.sheetState().npcs.some(npc => npc.id === token.npcId) && { npcId: token.npcId };
      if (sheet) actions.append(button(tr('Fiche'), () => { d.box.close(); window.openSheet(sheet); }));
      if (!first.hero && !window.secretsAway() && !(tacticalMapState.bosses || []).some(boss => boss.tokenId === token.id)) { const strikes = button(tr('Attaques'), () => { d.box.close(); window.openMonster(token.id); }); strikes.classList.add('btn-primary'); actions.prepend(strikes); }
      const spoils = !first.hero && window.spoilsButton(token, () => d.box.close());
      const shop = !first.hero && window.shopButton(token, () => d.box.close());
      if (spoils) actions.append(spoils);
      if (shop) actions.append(shop);
      if (!first.hero) actions.append(button(tr('Modifier le pion'), () => { d.box.close(); window.openTokenEditor(token.id); }));
    }
    const forms = first.token && window.formSection(first.hero ? { slot: first.hero.slot } : { tokenId: first.token.id }, d.status);
    d.body.append(vitals, steps, custom);
    if (first.token) d.body.append(el('h3', tr('États')), states, add, forms.node);
    const squad = el('div');
    d.body.append(squad);
    d.body.append(actions);

    let shown = '';
    const follow = () => {
      const who = CURRENT_ROLE === 'mj' && find(key);
      if (!who) return d.box.close(); // retiré de la carte, ou autre scène
      // Les gestes sur sa salle suivent l'initiative et ce qui est encore caché.
      const tools = who.token && !who.hero ? window.dwellersUI.squadTools(who.token.id, d.status, () => d.box.close()) : null;
      if ((tools?.textContent || '') !== squad.textContent) squad.replaceChildren(...(tools ? [tools] : []));
      squad.classList.toggle('hidden', !tools);
      const signature = JSON.stringify([hpText(who), who.name, who.active, Boolean(who.entry), who.conditions]);
      if (signature === shown) return;
      shown = signature;
      vitals.replaceChildren(el('b', hpText(who) || tr('PV non indiqués')));
      if (who.vitals?.maxHp > 0) vitals.append(gauge(who));
      give.classList.toggle('hidden', !who.entry || who.active);
      states.replaceChildren(...who.conditions.map(condition => {
        const item = el('li', null, 'dialog-row');
        const remove = button(tr('Retirer'), run(d.status, () => emit('token:remove_condition', { tokenId: who.token.id, conditionId: condition.id })));
        remove.setAttribute('aria-label', tr`Retirer ${condition.name}`);
        item.append(el('span', lasting(condition)), remove);
        return item;
      }));
      if (!who.conditions.length) states.append(el('li', tr('Aucun état.'), 'hint'));
    };
    // `close` arrive après coup : une autre fiche a pu s'ouvrir entre-temps.
    d.box.addEventListener('close', () => { if (refreshSheet === follow) refreshSheet = null; });
    refreshSheet = follow;
    follow();
  };

  // --- Notes et secrets de la scène ------------------------------------------------------
  function notesUI() {
    const d = dialog(tr('Notes de la scène'));
    const { notes = [], props = [] } = tacticalMapState, entries = el('ul', null, 'dialog-list lead-notes');
    for (const note of notes) {
      const item = el('li', null, 'dialog-row');
      item.append(el('span', note.text), button(tr('Modifier'), () => { d.box.close(); window.openNoteEditor(note); }));
      entries.append(item);
    }
    for (const prop of props.filter(p => p.secretNotes?.trim())) {
      const item = el('li', null, 'dialog-row'), text = el('span', prop.name);
      text.append(el('small', prop.secretNotes));
      item.append(text);
      entries.append(item);
    }
    if (!entries.children.length) entries.append(el('li', tr('Aucune note sur cette scène.'), 'hint'));
    d.body.append(entries, button(tr('Nouvelle note'), () => { d.box.close(); window.openNoteEditor({ ...window.VttUI.viewCenter(), text: '' }); }));
  }

  // --- Dernier secret reçu, avec réponse ----------------------------------------------------
  function showSecret(text, sender) {
    if (CURRENT_ROLE !== 'mj') return;
    const from = tableMembers.find(user => user.username === sender && user.memberId !== myMemberId && ['player', 'observer'].includes(user.role));
    const actions = el('div', null, 'actions');
    if (from) actions.append(button(tr('Répondre'), () => {
      window.showTable(true);
      document.getElementById('chat-whisper').value = from.memberId;
      document.getElementById('chat-input').focus();
    }));
    actions.append(button(tr('Vu'), () => secret.classList.add('hidden')));
    secret.replaceChildren(el('p', text), actions);
    secret.classList.remove('hidden');
  }
  secret.setAttribute('role', 'status');
  socket.on('chat:broadcast', message => {
    if (message.whisper && tableMembers.find(user => user.memberId === myMemberId)?.username !== message.sender) showSecret(tr`${tr.message(message).sender}, en privé : ${tr.message(message).text}`, message.sender);
  });
  socket.on('dice:result', result => {
    if (!result.isMJ && !result.blind && result.visibility && result.visibility !== 'public') showSecret(tr`${result.sender}, jet privé${result.label ? ` (${tr.server(result.label, 10)})` : ''} : ${result.formula} = ${result.total}`, result.sender);
  });

  // --- Secrets gardés sur le téléphone ----------------------------------------------------------
  let secrets = { onPhone: false, linked: false };
  const keep = el('label', null, 'check'), box = el('input');
  box.type = 'checkbox';
  keep.append(box, el('span', tr('Garder messages privés, jets cachés et notes sur ce téléphone, et les masquer sur l’ordinateur')));
  const setSecrets = onPhone => emit('device:secrets', { onPhone });
  box.addEventListener('change', () => setSecrets(box.checked).catch(error => { box.checked = secrets.onPhone; notify(error.message); }));
  const away = el('div', null, 'secrets-away hidden');
  const where = el('span');
  away.append(where, button(tr('Réafficher ici'), () => {
    if (confirm(tr('Réafficher vos messages privés, jets cachés et notes sur cet ordinateur ? Vérifiez que personne ne regarde l’écran.'))) say(setSecrets(false));
  }));
  away.lastChild.classList.add('btn-s');
  document.getElementById('map-turn-banner').after(away);
  window.secretsAway = () => CURRENT_ROLE === 'mj' && secrets.onPhone && !secrets.linked;
  window.onSecrets = next => {
    const before = window.secretsAway();
    secrets = next;
    box.checked = next.onPhone;
    keep.classList.toggle('hidden', !next.linked || list.classList.contains('hidden'));
    const now = window.secretsAway();
    away.classList.toggle('hidden', !now);
    // Téléphone retiré : rien ne se réaffiche seul, quelqu'un regarde peut-être l'écran.
    where.textContent = next.phone === false ? tr('Secrets masqués : aucun téléphone lié ne les montre.') : tr('Messages privés, jets cachés et notes : sur votre téléphone.');
    document.body.classList.toggle('has-secrets-away', now);
    if (now === before) return;
    // Rien de ce qui était déjà à l'écran ne doit y rester.
    secret.classList.add('hidden');
    secret.replaceChildren();
    document.getElementById('toasts')?.replaceChildren();
    document.getElementById('announcer').replaceChildren();
    if (now) {
      document.querySelectorAll('dialog.dialog').forEach(node => node.close());
      document.querySelectorAll('.modal:not(.hidden)').forEach(node => node.querySelector('[data-close]')?.click());
      window.closeJournalPage?.();
    }
    window.loadChatHistory();
  };

  // --- Panneau --------------------------------------------------------------------------------------
  const pause = big(tr('Pause'), press('btn-pause-movement'));
  const previous = big(tr('Précédent'), press('btn-previous-turn'), 'in-combat');
  const next = big(tr('Tour suivant'), press('btn-next-turn'), 'btn-gm in-combat lead-next');
  const start = big(tr('Lancer l’initiative'), press('btn-roll-initiative'), 'out-of-combat lead-next');
  previous.setAttribute('aria-label', tr('Revenir au combattant précédent'));
  const scroll = el('div', null, 'lead-scroll');
  const more = el('div', null, 'lead-more'), thumb = el('div', null, 'lead-thumb');
  // Les scènes et les sons remplacent la liste des combattants ; « Tour suivant » reste sous le pouce.
  const boards = [[tr('Scènes'), window.sceneBoard()], [tr('Sons'), window.soundBoard()]].map(([name, board]) => {
    board.classList.add('hidden');
    const tab = big(name, () => show(board));
    tab.setAttribute('aria-pressed', 'false');
    return { board, tab };
  });
  function show(asked) {
    const open = asked.classList.contains('hidden');
    for (const { board, tab } of boards) {
      const on = open && board === asked;
      board.classList.toggle('hidden', !on);
      tab.setAttribute('aria-pressed', String(on));
      if (on) board.refresh();
    }
    list.classList.toggle('hidden', open);
    keep.classList.toggle('hidden', open || !secrets.linked);
    scroll.scrollTop = 0;
  }
  more.append(...boards.map(({ tab }) => tab), big(tr('Tables'), () => window.tablesUI()), big(tr('Contenu 5E'), () => window.srdUI()), big(tr('Rencontre'), () => window.encounterUI()), big(tr('Repos'), () => window.restUI()), big(tr('Marchands'), () => window.shopsUI()), big(tr('Boss'), () => window.bossUI()), big(tr('Notes'), notesUI), big(tr('Écran'), () => window.screenUI()), big(tr('Journal'), () => switchView('journal')));
  more.lastChild.addEventListener('click', () => window.showTable(false));
  thumb.append(previous, pause, next, start);
  const foot = el('div', null, 'lead-foot');
  foot.append(more, thumb);
  scroll.append(list, ...boards.map(({ board }) => board), keep);
  panel.append(title, secret, scroll, foot);
  window.renderLead();
})();
