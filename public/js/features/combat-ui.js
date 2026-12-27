'use strict';

// Bandeau d'initiative et éditeur de pion. S'appuie sur VttUI (campaign-ui.js)
// et sur l'état global de la carte (app.js).
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const SIZES = [[25, 'Petite'], [40, 'Moyenne'], [90, 'Grande (2 cases)'], [140, 'Énorme (3 cases)'], [190, 'Gigantesque (4 cases)']];

  const panel = el('div', null, 'hidden flex-wrap items-center gap-2 bg-[#0c0a09] border border-[#78350f] p-2 text-xs');
  panel.id = 'initiative-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Ordre d’initiative');
  document.getElementById('tactical-map-toolbar').insertAdjacentElement('afterend', panel);

  const send = (event, data) => emit(event, data).catch(error => alert(error.message));
  const small = (text, label, action) => {
    const node = el('button', text, 'px-1.5 py-0.5 border border-stone-700 bg-stone-900 text-stone-300 hover:text-amber-200 cursor-pointer');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label', label);
    node.addEventListener('click', action);
    return node;
  };

  const tokenOf = entry => (tacticalMapState.tokens || []).find(t => entry.tokenId ? t.id === entry.tokenId : t.type === 'player' && t.slot === entry.slot);

  function combatantChip(entry, isGM, turn) {
    const id = entry.id ?? `player:${entry.slot}`;
    const active = turn && (turn.id ?? `player:${turn.slot}`) === id;
    const chip = el('div', null, `initiative-entry flex items-center gap-1 border px-1.5 py-1 ${active ? 'border-[#d4af37] bg-amber-950' : 'border-stone-700 bg-stone-950'}`);
    chip.dataset.id = id;
    if (active) chip.setAttribute('aria-current', 'true');
    const name = `${entry.icon || ''} ${entry.name}`.trim();
    const token = tokenOf(entry);
    const extras = [];
    if (token) extras.push(small('◎', `Centrer la vue sur ${entry.name}`, () => {
      const rect = mapCanvas.getBoundingClientRect();
      mapCamera.x = rect.width / 2 - token.x * mapCamera.zoom;
      mapCamera.y = rect.height / 2 - token.y * mapCamera.zoom;
      requestMapRender();
    }));
    if (token?.maxHp > 0 && campaignSettings.hpBars) {
      const hp = document.createElement('meter');
      hp.max = token.maxHp;
      hp.low = token.maxHp * 0.25;
      hp.high = token.maxHp * 0.5;
      hp.optimum = token.maxHp;
      hp.value = token.hp;
      hp.className = 'w-12 h-3';
      hp.title = `${token.hp} / ${token.maxHp} PV`;
      hp.setAttribute('aria-label', `PV de ${entry.name}`);
      extras.push(hp);
    }
    if (!isGM) {
      chip.append(el('span', name, 'font-bold text-amber-100'), el('span', String(entry.roll), 'font-mono text-amber-400'), ...extras);
      return chip;
    }
    const give = el('button', name, 'font-bold text-amber-100 hover:underline cursor-pointer');
    give.type = 'button';
    give.title = `Donner le tour à ${entry.name}`;
    give.addEventListener('click', () => send('turn:set', { id }));
    const roll = document.createElement('input');
    roll.type = 'number';
    roll.value = entry.roll;
    roll.className = 'w-14 px-1 bg-stone-900 border border-stone-700 font-mono text-amber-300';
    roll.setAttribute('aria-label', `Initiative de ${entry.name}`);
    roll.addEventListener('change', () => { if (roll.value !== '') send('turn:edit', { id, roll: Number(roll.value) }); });
    chip.append(give, roll, ...extras,
      small('◀', `Avancer ${entry.name} dans l’ordre`, () => send('turn:edit', { id, move: -1 })),
      small('▶', `Reculer ${entry.name} dans l’ordre`, () => send('turn:edit', { id, move: 1 })),
      small('✕', `Retirer ${entry.name} de l’initiative`, () => send('turn:edit', { id, remove: true })));
    return chip;
  }

  let drawn = '';
  window.renderInitiativePanel = () => {
    const turn = tacticalMapState.currentTurn;
    const order = tacticalMapState.turnSystem?.turnOrder || [];
    const isGM = CURRENT_ROLE === 'mj';
    // Évite de recréer le bandeau (et de perdre la saisie) quand rien n'a changé.
    const signature = JSON.stringify([isGM, turn?.id, turn?.slot, turn?.timestamp, order, campaignSettings.hpBars,
      order.map(entry => { const t = tokenOf(entry); return t && [t.id, t.hp, t.maxHp]; })]);
    if (signature === drawn) return;
    drawn = signature;
    const visible = Boolean(turn);
    panel.classList.toggle('hidden', !visible);
    panel.classList.toggle('flex', visible);
    panel.replaceChildren();
    if (!visible) return;
    panel.append(el('span', `Manche ${tacticalMapState.turnSystem?.round || turn.round || 1}`, 'font-cinzel font-bold text-amber-400'));
    if (isGM) panel.append(small('⏮ Tour préc.', 'Revenir au combattant précédent', () => send('turn:previous')));
    order.forEach(entry => panel.append(combatantChip(entry, isGM, turn)));
    if (isGM) panel.append(small('Fin du combat', 'Terminer le combat et rendre l’exploration libre', () => {
      if (confirm('Terminer le combat ? L’ordre d’initiative sera effacé.')) send('turn:end_combat');
    }));
  };
  window.renderInitiativePanel();

  window.openTokenEditor = (tokenId) => {
    const token = (tacticalMapState.tokens || []).find(t => t.id === tokenId);
    if (!token || CURRENT_ROLE !== 'mj') return;
    hideMapTooltip();
    const isPlayer = token.type === 'player';
    const d = dialog(`Modifier ${token.name || 'le pion'}`);
    const inputs = {};
    const number = (key, label, value) => {
      inputs[key] = field(label, 'number');
      inputs[key].control.value = value;
      d.body.append(inputs[key].wrapper);
    };
    if (isPlayer) d.body.append(el('p', 'Le nom et les PV de ce héros se modifient depuis sa fiche.', 'text-stone-400'));
    else {
      inputs.name = field('Nom');
      inputs.name.control.maxLength = 80;
      inputs.name.control.value = token.name || '';
      d.body.append(inputs.name.wrapper);
      number('hp', 'PV actuels', token.hp ?? 0);
      const quick = el('div', null, 'flex gap-2');
      for (const delta of [-10, -5, -1, 1, 5, 10]) quick.append(button(delta > 0 ? `+${delta}` : String(delta), () => {
        const max = Number(inputs.maxHp.control.value) || 0;
        inputs.hp.control.value = Math.max(0, Math.min(max, (Number(inputs.hp.control.value) || 0) + delta));
      }));
      d.body.append(quick);
      number('maxHp', 'PV maximum', token.maxHp ?? 0);
      number('initiativeMod', 'Modificateur d’initiative', token.initiativeMod || 0);
    }
    const size = token.size || 40;
    const choices = SIZES.some(([value]) => value === size) ? SIZES : [...SIZES, [size, `Actuelle (${size} px)`]];
    const sizeField = selectField('Taille', choices);
    sizeField.control.value = size;
    const image = field('Nouvelle illustration', 'file');
    image.control.accept = 'image/png,image/jpeg,image/webp';
    d.body.append(sizeField.wrapper, image.wrapper);
    let clearImage;
    if (token.imageUrl) {
      const label = el('label', null, 'flex items-center gap-2 text-amber-200 text-sm');
      clearImage = document.createElement('input');
      clearImage.type = 'checkbox';
      label.append(clearImage, document.createTextNode('Retirer l’illustration actuelle'));
      d.body.append(label);
    }
    const lockLabel = el('label', null, 'flex items-center gap-2 text-amber-200 text-sm');
    const lock = document.createElement('input');
    lock.type = 'checkbox';
    lock.checked = Boolean(token.locked);
    lockLabel.append(lock, document.createTextNode('Verrouiller la position'));
    d.body.append(lockLabel);
    const actions = el('div', null, 'flex flex-wrap items-end gap-2');
    actions.append(button('Enregistrer', run(d.status, async () => {
      const fields = { size: Number(sizeField.control.value), locked: lock.checked };
      if (!isPlayer) {
        fields.name = inputs.name.control.value;
        for (const key of ['hp', 'maxHp', 'initiativeMod']) fields[key] = inputs[key].control.value === '' ? null : Number(inputs[key].control.value);
      }
      if (image.control.files[0]) fields.imageUrl = await compressAndUploadImage(image.control.files[0]);
      else if (clearImage?.checked) fields.imageUrl = null;
      await emit('map:update_token', { tokenId, fields });
      d.box.close();
    })), button('Retirer de la carte', run(d.status, async () => {
      if (!confirm(`Retirer « ${token.name} » de la carte ?`)) return;
      await emit('map:remove_token', { tokenId });
      d.box.close();
    })));
    if (!isPlayer) {
      const count = field('Copies', 'number');
      count.control.min = 1;
      count.control.max = 20;
      count.control.value = 1;
      count.wrapper.classList.add('w-24');
      actions.append(count.wrapper, button('Dupliquer', run(d.status, async () => {
        const { tokens } = await emit('map:duplicate_token', { tokenId, count: Number(count.control.value) });
        d.status.textContent = `${tokens.length} copie(s) ajoutée(s), PV au maximum.`;
      })));
    }
    d.body.append(actions);
  };
})();
