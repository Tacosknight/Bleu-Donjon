'use strict';

// Ordre d'initiative et éditeur de pion. S'appuie sur VttUI (campaign-ui.js)
// et sur l'état global de la carte (app.js).
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const SIZES = window.VttUI.TOKEN_SIZES = [[25, tr('Petite')], [40, tr('Moyenne')], [90, tr('Grande (2 cases)')], [140, tr('Énorme (3 cases)')], [190, tr('Gigantesque (4 cases)')]];

  const panel = document.getElementById('initiative-panel');
  const send = (event, data) => emit(event, data).catch(error => notify(error.message));
  const small = (icon, label, action) => {
    const node = el('button', null, 'btn-icon btn-icon-s');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label', label);
    node.innerHTML = Icons.html(icon);
    node.addEventListener('click', action);
    return node;
  };
  const link = (text, action) => {
    const node = el('button', text, 'link');
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };

  const tokenOf = entry => (tacticalMapState.tokens || []).find(t => entry.tokenId ? t.id === entry.tokenId : t.type === 'player' && t.slot === entry.slot);
  const heroOf = entry => Number.isInteger(entry.slot) ? [...charactersCache.values()].find(c => Number(c.slot) === entry.slot) : null;

  function combatantRow(entry, isGM, turn) {
    const id = entry.id ?? `player:${entry.slot}`;
    const active = turn && (turn.id ?? `player:${turn.slot}`) === id;
    const token = tokenOf(entry), hero = heroOf(entry);
    const row = el('div', null, `initiative-entry${active ? ' is-turn' : ''}`);
    row.dataset.id = id;
    row.style.setProperty('--hero', hero?.color || token?.color || '#14242e');
    if (active) row.setAttribute('aria-current', 'true');
    row.innerHTML = Icons.html(hero?.classIcon || entry.icon || token?.icon || 'pawn');

    if (isGM) {
      // Ouvre sa fiche rapide : un appui par mégarde ne change plus le tour.
      const give = el('button', entry.name, 'initiative-name');
      give.type = 'button';
      give.title = tr`PV, états et tour de ${entry.name}`;
      give.addEventListener('click', () => window.openCombatant(id));
      const roll = document.createElement('input');
      roll.type = 'number';
      roll.value = entry.roll;
      roll.className = 'input input-s';
      roll.setAttribute('aria-label', tr`Initiative de ${entry.name}`);
      roll.addEventListener('change', () => { if (roll.value !== '') send('turn:edit', { id, roll: Number(roll.value) }); });
      row.append(give, roll);
    } else row.append(el('strong', entry.name, 'initiative-name'), el('b', String(entry.roll), 'initiative-roll'));

    const line = el('div', null, 'initiative-line');
    // Les PV des héros sont toujours affichés, comme dans la liste d'équipe.
    const own = hero || (campaignSettings.hpBars ? token : null), vitals = own && vitalsOf(token, own);
    if (vitals?.maxHp > 0 && typeof vitals.hp === 'number') {
      const gauge = el('div', null, 'gauge');
      gauge.setAttribute('role', 'img');
      gauge.setAttribute('aria-label', tr`PV de ${entry.name} : ${vitals.hp} sur ${vitals.maxHp}`);
      const bar = el('div');
      bar.style.width = `${Math.max(0, Math.min(100, vitals.hp / vitals.maxHp * 100))}%`;
      gauge.append(bar);
      line.append(gauge, el('span', `${vitals.hp} / ${vitals.maxHp}`));
    } else line.append(el('span', null, 'push'));
    if (token) line.append(small('locate', tr`Centrer la vue sur ${entry.name}`, () => {
      switchView('map');
      const rect = mapCanvas.getBoundingClientRect();
      mapCamera.x = rect.width / 2 - token.x * mapCamera.zoom;
      mapCamera.y = rect.height / 2 - token.y * mapCamera.zoom;
      requestMapRender();
    }));
    if (isGM) line.append(
      small('up', tr`Avancer ${entry.name} dans l’ordre`, () => send('turn:edit', { id, move: -1 })),
      small('down', tr`Reculer ${entry.name} dans l’ordre`, () => send('turn:edit', { id, move: 1 })),
      small('close', tr`Retirer ${entry.name} de l’initiative`, () => send('turn:edit', { id, remove: true })));
    row.append(line);
    return row;
  }

  let drawn = '';
  window.renderInitiativePanel = () => {
    window.renderLead?.();
    const turn = tacticalMapState.currentTurn;
    const order = tacticalMapState.turnSystem?.turnOrder || [];
    const isGM = CURRENT_ROLE === 'mj';
    // Évite de recréer la liste (et de perdre la saisie) quand rien n'a changé.
    const signature = JSON.stringify([isGM, turn?.id, turn?.slot, turn?.timestamp, order, campaignSettings.hpBars,
      order.map(entry => { const t = tokenOf(entry), h = heroOf(entry); return [t && [t.id, t.hp, t.maxHp, t.form], h && [h.hp, h.maxHp, h.color]]; })]);
    if (signature === drawn) return;
    drawn = signature;
    document.body.classList.toggle('is-in-combat', Boolean(turn));
    panel.classList.toggle('hidden', !turn);
    panel.replaceChildren();
    if (!turn) return;
    const list = el('div', null, 'initiative-list');
    order.forEach(entry => list.append(combatantRow(entry, isGM, turn)));
    panel.append(list);
    if (isGM) {
      const foot = el('div', null, 'initiative-foot');
      foot.append(link(tr('Relancer l’initiative'), () => document.getElementById('btn-roll-initiative').click()),
        link(tr('Terminer le combat'), () => {
          if (confirm(tr('Terminer le combat ? L’ordre d’initiative sera effacé.'))) send('turn:end_combat');
        }));
      panel.append(foot);
    }
    list.querySelector('.is-turn')?.scrollIntoView({ block: 'nearest' });
  };
  document.getElementById('btn-previous-turn').addEventListener('click', () => send('turn:previous'));
  window.renderInitiativePanel();

  window.openTokenEditor = (tokenId) => {
    const token = (tacticalMapState.tokens || []).find(t => t.id === tokenId);
    if (!token || CURRENT_ROLE !== 'mj') return;
    hideMapTooltip();
    const isPlayer = token.type === 'player';
    const d = dialog(tr`Modifier ${token.name || tr('le pion')}`);
    const inputs = {};
    const number = (key, label, value, parent = d.body) => {
      inputs[key] = field(label, 'number');
      inputs[key].control.value = value;
      parent.append(inputs[key].wrapper);
    };
    const forms = window.formSection(isPlayer ? { slot: token.slot } : { tokenId }, d.status, () => { d.box.close(); window.openTokenEditor(tokenId); }), shaped = Boolean(token.form);
    const strikes = !isPlayer && !window.secretsAway() && !(tacticalMapState.bosses || []).some(boss => boss.tokenId === tokenId);
    if (strikes) d.body.append(button(tr('Attaques'), () => { d.box.close(); window.openMonster(tokenId); }));
    const squad = !isPlayer && window.dwellersUI.squadTools(tokenId, d.status, () => d.box.close());
    if (squad) d.body.append(squad);
    const spoils = window.spoilsButton(token, () => d.box.close());
    if (spoils) d.body.append(spoils);
    const shop = window.shopButton(token, () => d.box.close());
    if (shop) d.body.append(shop);
    if (isPlayer) d.body.append(el('p', tr('Le nom et les PV de ce héros se modifient depuis sa fiche.'), 'hint'));
    else {
      inputs.name = field(tr('Nom'));
      inputs.name.control.maxLength = 80;
      inputs.name.control.value = token.name || '';
      d.body.append(inputs.name.wrapper);
      const vitals = el('div', null, 'cols');
      d.body.append(vitals);
      number('hp', shaped ? tr('Vrais PV') : tr('PV actuels'), token.hp ?? 0, vitals);
      number('maxHp', tr('PV maximum'), token.maxHp ?? 0, vitals);
      // Déguisé, sur l'ordinateur d'un MJ qui garde ses secrets au téléphone : ses vrais PV n'y sont pas.
      inputs.unknown = shaped && token.maxHp === undefined;
      const quick = el('div', null, 'segments');
      quick.setAttribute('role', 'group');
      quick.setAttribute('aria-label', tr('Ajuster les PV'));
      for (const delta of [-10, -5, -1, 1, 5, 10]) quick.append(button(delta > 0 ? `+${delta}` : String(delta), () => {
        const max = Number(inputs.maxHp.control.value) || 0;
        inputs.hp.control.value = Math.max(0, Math.min(max, (Number(inputs.hp.control.value) || 0) + delta));
      }));
      d.body.append(quick);
      if (inputs.unknown) for (const part of [vitals, quick]) part.classList.add('hidden');
      number('initiativeMod', tr('Modificateur d’initiative'), token.initiativeMod || 0);
    }
    // Ce que cette fenêtre affiche : le serveur refuse d'écraser un changement survenu depuis.
    const expect = Object.fromEntries((isPlayer ? ['size', 'locked'] : ['name', 'hp', 'maxHp', 'size', 'locked'])
      .filter(key => token[key] !== undefined).map(key => [key, token[key]]));
    const size = token.size || 40;
    const choices = SIZES.some(([value]) => value === size) ? SIZES : [...SIZES, [size, tr`Actuelle (${size} px)`]];
    const sizeField = selectField(tr('Taille'), choices);
    sizeField.control.value = size;
    const image = field(tr('Nouvelle illustration'), 'file');
    image.control.accept = 'image/png,image/jpeg,image/webp';
    // Transformé, le pion montre sa forme : son nom, sa taille et son image l'attendent.
    for (const item of [inputs.name, sizeField]) if (item) item.control.disabled = shaped;
    if (shaped) d.body.append(el('p', tr('En métamorphose : reprenez sa forme pour changer son nom, sa taille ou son illustration.'), 'hint'));
    else d.body.append(sizeField.wrapper, image.wrapper, button(tr('Recadrer une image pour ce pion'), () => { d.box.close(); window.tokenMakerUI({ tokenId }); }));
    let clearImage;
    if (token.imageUrl && !shaped) {
      const label = el('label', null, 'check');
      clearImage = document.createElement('input');
      clearImage.type = 'checkbox';
      label.append(clearImage, el('span', tr('Retirer l’illustration actuelle')));
      d.body.append(label);
    }
    const lockLabel = el('label', null, 'check');
    const lock = document.createElement('input');
    lock.type = 'checkbox';
    lock.checked = Boolean(token.locked);
    lockLabel.append(lock, el('span', tr('Verrouiller la position')));
    d.body.append(lockLabel, forms.node);
    // Qui voit ce pion, en plus du MJ
    const audience = selectField(tr('Visible par'), [['all', tr('Tous ceux qui voient cet endroit')], ['some', tr('Certains joueurs seulement')], ['gm', tr('Vous seul')]]);
    const chosen = el('fieldset', null, 'dialog-set hidden');
    chosen.append(el('legend', tr('Joueurs')));
    if (!isPlayer) {
      const picked = new Set(token.visibleTo || []);
      audience.control.value = !token.visibleTo ? 'all' : picked.size ? 'some' : 'gm';
      const sync = () => chosen.classList.toggle('hidden', audience.control.value !== 'some');
      audience.control.addEventListener('change', sync);
      sync();
      d.body.append(audience.wrapper, chosen);
      window.VttUI.participants(['player']).then(players => {
        for (const player of players) {
          const label = el('label', null, 'check'), box = document.createElement('input');
          box.type = 'checkbox';
          box.value = player.memberId;
          box.checked = picked.has(player.memberId);
          label.append(box, el('span', player.name));
          chosen.append(label);
        }
        if (!players.length) chosen.append(el('p', tr('Aucun joueur n’a encore rejoint la table.'), 'hint'));
      }).catch(error => { d.status.textContent = error.message; });
    }
    const visibleTo = () => ({ all: null, gm: [], some: [...chosen.querySelectorAll('input:checked')].map(box => box.value) })[audience.control.value];
    const npc = token.npcId && window.sheetState().npcs.some(item => item.id === token.npcId);
    if (isPlayer || npc) d.body.append(button(tr('Ouvrir la fiche'), () => { d.box.close(); window.openSheet(isPlayer ? { slot: token.slot } : { npcId: token.npcId }); }));
    if (window.hasPages(tokenId)) d.body.append(button(tr('Ouvrir ses pages du journal'), () => { d.box.close(); window.openTokenPages(tokenId); }));
    const actions = el('div', null, 'actions');
    actions.append(button(tr('Enregistrer'), run(d.status, async () => {
      const fields = { locked: lock.checked, ...(!shaped && { size: Number(sizeField.control.value) }) };
      if (!isPlayer) {
        if (!shaped) fields.name = inputs.name.control.value;
        fields.visibleTo = visibleTo();
        if (audience.control.value === 'some' && !fields.visibleTo.length) throw new Error(tr('Cochez au moins un joueur.'));
        for (const key of inputs.unknown ? ['initiativeMod'] : ['hp', 'maxHp', 'initiativeMod']) fields[key] = inputs[key].control.value === '' ? null : Number(inputs[key].control.value);
      }
      if (image.control.files[0]) fields.imageUrl = await uploadImage(image.control.files[0]);
      else if (clearImage?.checked) fields.imageUrl = null;
      try { await emit('map:update_token', { tokenId, fields, expect }); }
      catch (error) { Object.assign(expect, error.response?.current); throw error; }
      d.box.close();
    })), button(tr('Retirer de la carte'), run(d.status, async () => {
      if (!confirm(tr`Retirer « ${token.name} » de la carte ?`)) return;
      await emit('map:remove_token', { tokenId });
      d.box.close();
    })));
    actions.firstChild.classList.add('btn-primary');
    actions.lastChild.classList.add('btn-danger');
    if (!isPlayer) {
      const copies = el('div', null, 'dialog-copies');
      const count = field(tr('Copies'), 'number');
      count.control.min = 1;
      count.control.max = 20;
      count.control.value = 1;
      copies.append(count.wrapper, button(tr('Dupliquer'), run(d.status, async () => {
        const { tokens } = await emit('map:duplicate_token', { tokenId, count: Number(count.control.value) });
        d.status.textContent = tr`${tokens.length} copie(s) ajoutée(s), PV au maximum.`;
      })));
      d.body.append(copies);
    }
    d.body.append(actions);
  };
})();
