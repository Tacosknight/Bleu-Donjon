'use strict';

// Plateau de dés, chuchotements, réglages de campagne et éditeurs du MJ.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run } = window.VttUI;
  const smallClass = 'px-2 py-1 border border-stone-700 bg-stone-900 text-stone-200 hover:text-amber-200 cursor-pointer text-xs';
  const small = (text, action, label) => {
    const node = el('button', text, smallClass);
    node.type = 'button';
    if (label) { node.title = label; node.setAttribute('aria-label', label); }
    node.addEventListener('click', action);
    return node;
  };
  const checkbox = (text, checked) => {
    const label = el('label', null, 'flex items-start gap-2 text-stone-100 text-sm');
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.checked = checked;
    label.append(control, el('span', text));
    return { label, control };
  };
  const textArea = (label, value, max) => {
    const wrapper = el('label', null, 'block space-y-1 text-amber-200');
    const control = el('textarea', null, 'w-full px-3 py-2 bg-stone-950 border border-amber-900 text-stone-100');
    control.rows = 5;
    control.maxLength = max;
    control.value = value || '';
    wrapper.append(el('span', label, 'block text-sm'), control);
    return { wrapper, control };
  };

  // --- Plateau de dés -------------------------------------------------------
  const dock = el('div', null, 'hidden fixed bottom-3 right-3 z-30 flex-col items-end gap-2');
  dock.id = 'dice-dock';
  const tray = el('section', null, 'hidden w-[min(94vw,21rem)] max-h-[75dvh] overflow-y-auto bg-stone-950 border-2 border-amber-800 p-3 space-y-3 shadow-2xl');
  tray.id = 'dice-tray';
  tray.setAttribute('aria-label', 'Plateau de dés');
  const toggle = button('🎲 Dés', () => {
    const open = tray.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) refreshSaved();
  });
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', tray.id);
  const status = el('p', '', 'text-amber-300 text-xs');
  status.setAttribute('role', 'status');

  const formula = field('Formule');
  formula.control.maxLength = 120;
  formula.control.placeholder = '1d20+1d4+2';
  const compose = change => { formula.control.value = change(formula.control.value.replace(/\s+/g, '').toLowerCase()); };
  /** Ajoute un dé, en cumulant avec le dernier terme identique : d6, d6 → 2d6. */
  const addDie = sides => compose(text => {
    const last = text.match(/^(.*?)(\d*)d(\d+)$/);
    if (last && Number(last[3]) === sides) return `${last[1]}${(Number(last[2]) || 1) + 1}d${sides}`;
    return `${text}${text ? '+' : ''}1d${sides}`;
  });
  const addModifier = delta => compose(text => {
    const last = text.match(/^(.*[^+-])([+-]\d+)$/);
    const value = (last ? Number(last[2]) : 0) + delta;
    const base = last ? last[1] : text || '1d20';
    return value ? `${base}${value > 0 ? '+' : ''}${value}` : base;
  });
  /** Transforme le premier d20 (ou en crée un) en jet avec avantage ou désavantage. */
  const twist = keep => compose(text => {
    const source = text || '1d20';
    const d20 = /(^|[+-])\d*d20(?:k[hl]1)?(?=$|[+-])/;
    return d20.test(source) ? source.replace(d20, (_, before) => `${before}2d20${keep}1`) : `2d20${keep}1+${source}`;
  });

  const dice = el('div', null, 'flex flex-wrap gap-1');
  for (const sides of [4, 6, 8, 10, 12, 20, 100]) dice.append(small(`d${sides}`, () => addDie(sides), `Ajouter un d${sides}`));
  const modifiers = el('div', null, 'flex flex-wrap gap-1');
  modifiers.append(small('−1', () => addModifier(-1), 'Modificateur moins 1'), small('+1', () => addModifier(1), 'Modificateur plus 1'),
    small('Avantage', () => twist('kh')), small('Désavantage', () => twist('kl')), small('Effacer', () => { formula.control.value = ''; }));

  const visibility = selectField('Qui voit le résultat ?', [['public', 'Toute la table'], ['private', 'Moi et le MJ'], ['blind', 'Le MJ seulement (caché)']]);
  // La barre rapide de la taverne et la commande /r suivent le même choix.
  window.diceVisibility = () => visibility.control.value;
  visibility.control.addEventListener('change', () => { toggle.textContent = visibility.control.value === 'public' ? '🎲 Dés' : '🎲 Dés 🔒'; });

  const name = field('Nom (pour l’enregistrer)');
  name.control.maxLength = 60;
  const saved = el('ul', null, 'space-y-1');
  const drawSaved = rolls => {
    saved.replaceChildren(...rolls.map(item => {
      const row = el('li', null, 'flex gap-1');
      const roll = small(`${item.name} · ${item.formula}${item.visibility === 'public' ? '' : ' 🔒'}`, () => emitDiceRoll(item.formula, { visibility: item.visibility, label: item.name }), `Lancer ${item.name}`);
      roll.classList.add('flex-1', 'text-left');
      row.append(roll, small('✕', run(status, async () => {
        if (confirm(`Supprimer le jet « ${item.name} » ?`)) drawSaved((await ask('dice:delete', { rollId: item.id })).rolls);
      }), `Supprimer ${item.name}`));
      return row;
    }));
    if (!rolls.length) saved.append(el('li', 'Aucun jet enregistré.', 'text-stone-400 text-xs'));
  };
  const refreshSaved = run(status, async () => drawSaved((await ask('dice:saved_list')).rolls));
  const roll = () => {
    if (!formula.control.value.trim()) formula.control.value = '1d20';
    emitDiceRoll(formula.control.value);
  };
  formula.control.addEventListener('keydown', event => { if (event.key === 'Enter') roll(); });
  const actions = el('div', null, 'flex flex-wrap gap-2');
  actions.append(button('Lancer', roll), button('Enregistrer ce jet', run(status, async () => {
    const { rolls } = await ask('dice:save', { roll: { name: name.control.value, formula: formula.control.value, visibility: visibility.control.value } });
    name.control.value = '';
    drawSaved(rolls);
  })));
  const sounds = checkbox('Sons (tour, signal)', soundsEnabled());
  sounds.control.addEventListener('change', () => localStorage.setItem('vtt-sounds', sounds.control.checked ? 'on' : 'off'));
  tray.append(dice, modifiers, formula.wrapper, visibility.wrapper, name.wrapper, actions, status, saved, sounds.label);

  const toast = el('p', '', 'hidden bg-stone-950 border border-amber-600 text-amber-200 px-3 py-2 text-sm shadow-2xl max-w-[min(94vw,21rem)]');
  toast.setAttribute('role', 'status');
  let toastTimer;
  window.showDiceToast = result => {
    // Dans la taverne, la chronique suffit.
    if (!document.getElementById('view-tavern')?.classList.contains('hidden')) return;
    toast.textContent = `${result.sender}${result.label ? ` · ${result.label}` : ''} · ${result.formula} = ${result.blind ? 'résultat caché' : result.total}`;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 6000);
  };
  dock.append(toast, tray, toggle);
  document.body.append(dock);

  // --- Chuchotements --------------------------------------------------------
  const whisper = el('select', null, 'bg-[#0c0a09] border border-[#573c24] text-xs text-stone-100 px-2 max-w-[9rem]');
  whisper.id = 'chat-whisper';
  whisper.setAttribute('aria-label', 'Destinataire du message');
  whisper.title = 'Un message chuchoté n’est lu que par son destinataire. Le MJ ne voit pas les chuchotements entre joueurs.';
  document.getElementById('chat-form').prepend(whisper);
  const recipients = () => {
    const list = CURRENT_ROLE === 'mj' ? [] : [['mj', 'Maître du Jeu']];
    const seen = new Set([myMemberId]);
    for (const user of tableMembers) if (user.role !== 'mj' && !seen.has(user.memberId)) { seen.add(user.memberId); list.push([user.memberId, user.username]); }
    return list;
  };
  /** Destinataire du menu, ou de la commande « /w nom message ». */
  window.resolveWhisper = text => {
    if (!/^\/w(\s|$)/i.test(text)) return { text, to: whisper.value || undefined };
    const rest = text.slice(2).trim(), lower = rest.toLowerCase();
    const names = recipients().flatMap(([id, label]) => id === 'mj' ? [[id, 'mj'], [id, label]] : [[id, label]]).sort((a, b) => b[1].length - a[1].length);
    const match = names.find(([, label]) => lower.startsWith(`${label.toLowerCase()} `));
    if (!match) return { error: 'Usage : /w nom message. Destinataire introuvable à la table.' };
    return { to: match[0], text: rest.slice(match[1].length).trim() };
  };

  // --- Réglages de campagne -------------------------------------------------
  const OPTIONS = [
    ['speedLimit', 'Limiter la vitesse des héros'],
    ['traps', 'Déclencher et détecter les pièges automatiquement'],
    ['damage', 'Appliquer automatiquement les dégâts et états des pièges et zones'],
    ['vision', 'Limiter la vue des joueurs (murs, lumière, brouillard)'],
    ['hpBars', 'Afficher les barres de PV'],
    ['monsterHp', 'Montrer aux joueurs les PV des créatures'],
    ['movementPaused', 'Suspendre les déplacements des joueurs']
  ];
  const settingsUI = () => {
    const d = dialog('Réglages de campagne');
    d.body.append(el('p', 'Appliqués aussitôt à toute la table et conservés avec la campagne. Vision coupée : les joueurs voient la carte entière, sauf les éléments cachés ou invisibles.', 'text-stone-300 text-sm'));
    const inputs = new Map();
    const change = values => run(d.status, async () => {
      try { await emit('campaign:update_settings', { settings: values() }); }
      finally { for (const [key, input] of inputs) input.checked = campaignSettings[key]; }
    });
    for (const [key, text] of OPTIONS) {
      const { label, control } = checkbox(text, campaignSettings[key]);
      inputs.set(key, control);
      control.addEventListener('change', change(() => ({ [key]: control.checked })));
      d.body.append(label);
    }
    d.body.append(button('Couper les 4 automatisations', change(() => ({ speedLimit: false, traps: false, damage: false, vision: false }))));
  };
  document.getElementById('campaign-tools')?.append(button('Réglages', settingsUI));

  const banner = el('p', 'Déplacements des joueurs suspendus par le MJ.', 'hidden bg-amber-950 border border-amber-600 text-amber-100 text-sm text-center py-1');
  banner.id = 'movement-paused';
  banner.setAttribute('role', 'status');
  document.getElementById('tactical-map-toolbar').insertAdjacentElement('afterend', banner);
  const pause = el('button', '', 'hidden px-2 py-0.5 text-[10px] font-cinzel font-bold cursor-pointer bg-stone-900 border border-amber-600/70 text-amber-300 hover:bg-amber-950/60');
  pause.type = 'button';
  pause.id = 'btn-pause-movement';
  pause.addEventListener('click', () => emit('campaign:update_settings', { settings: { movementPaused: !campaignSettings.movementPaused } }).catch(error => alert(error.message)));
  document.getElementById('btn-roll-initiative').insertAdjacentElement('afterend', pause);

  // --- États personnalisés --------------------------------------------------
  const conditionsUI = () => {
    const d = dialog('États personnalisés');
    const label = field('Nom');
    label.control.maxLength = 40;
    const icon = field('Icône (1 à 8 caractères)');
    icon.control.maxLength = 8;
    icon.control.value = '✦';
    const color = field('Couleur', 'color');
    color.control.value = '#f59e0b';
    const desc = field('Description (facultative)');
    desc.control.maxLength = 200;
    const list = el('ul', null, 'space-y-1');
    const draw = () => {
      list.replaceChildren(...customConditions.map(item => {
        const row = el('li', null, 'flex items-center gap-2 border border-stone-700 p-2');
        const title = el('span', `${item.icon} ${item.name}`, 'flex-1');
        title.style.color = item.color;
        row.append(title, button('Supprimer', run(d.status, async () => {
          await emit('condition:delete', { conditionId: item.id });
          customConditions = customConditions.filter(c => c.id !== item.id);
          draw();
          refreshConditionsModalUI();
        })));
        return row;
      }));
      if (!customConditions.length) list.append(el('li', 'Aucun état personnalisé.', 'text-stone-400'));
    };
    d.body.append(label.wrapper, icon.wrapper, color.wrapper, desc.wrapper, button('Créer l’état', run(d.status, async () => {
      const { condition } = await emit('condition:create', { condition: { name: label.control.value, icon: icon.control.value, color: color.control.value, desc: desc.control.value } });
      if (!customConditions.some(c => c.id === condition.id)) customConditions = [...customConditions, condition];
      label.control.value = desc.control.value = '';
      draw();
      refreshConditionsModalUI();
    })), list);
    draw();
  };
  const conditionsButton = small('+ États personnalisés', conditionsUI);
  document.getElementById('modal-conditions-catalogue-grid').insertAdjacentElement('beforebegin', conditionsButton);

  // --- Notes, pièges et zones ----------------------------------------------
  window.openNoteEditor = note => {
    if (CURRENT_ROLE !== 'mj') return;
    const d = dialog(note.id ? 'Note du MJ' : 'Nouvelle note du MJ');
    const text = textArea('Texte (visible par le MJ seulement)', note.text, 2000);
    const row = el('div', null, 'flex gap-2');
    row.append(button('Enregistrer', run(d.status, async () => {
      if (note.id) await emit('note:update', { noteId: note.id, fields: { text: text.control.value } });
      else await emit('note:add', { note: { x: note.x, y: note.y, text: text.control.value } });
      d.box.close();
    })));
    if (note.id) row.append(button('Supprimer', run(d.status, async () => {
      if (!confirm('Supprimer cette note ?')) return;
      await emit('note:remove', { noteId: note.id });
      d.box.close();
    })));
    d.body.append(text.wrapper, row);
    text.control.focus();
  };

  window.openMapElementEditor = item => {
    if (CURRENT_ROLE !== 'mj') return;
    const { traps = [], zones = [], notes = [] } = tacticalMapState;
    if (notes.some(n => n.id === item.id)) return window.openNoteEditor(item);
    const isTrap = traps.some(t => t.id === item.id);
    if (!isTrap && !zones.some(z => z.id === item.id)) return;
    const effect = isTrap ? item : item.effect || {};
    const harmful = isTrap ? item.subType !== 'secret_passage' : item.type === 'hazard';
    const d = dialog(isTrap ? 'Régler le piège' : 'Régler la zone');
    const label = field('Nom');
    label.control.maxLength = 80;
    label.control.value = item.name || item.label || '';
    d.body.append(label.wrapper);
    let dc, damage, condition;
    if (isTrap) {
      dc = field('Difficulté de détection (DD)', 'number');
      dc.control.min = 1;
      dc.control.max = 99;
      dc.control.value = item.dc ?? 12;
      d.body.append(dc.wrapper);
    }
    if (harmful) {
      damage = field('Dégâts (nombre ou formule, ex. 2d6+1)');
      damage.control.maxLength = 40;
      damage.control.value = effect.damage || 0;
      condition = selectField('État infligé', [['', 'Aucun'], ...[...RPG_CONDITIONS_CATALOGUE, ...customConditions].map(c => [c.id, c.name])]);
      condition.control.value = effect.condition || '';
      d.body.append(damage.wrapper, condition.wrapper);
    }
    d.body.append(button('Enregistrer', run(d.status, async () => {
      const fields = { name: label.control.value };
      if (dc) fields.dc = Number(dc.control.value);
      if (harmful) Object.assign(fields, { damage: damage.control.value, condition: condition.control.value || null });
      if (isTrap) await emit('map:update_trap', { trapId: item.id, fields });
      else await emit('map:update_zone', { zoneId: item.id, fields });
      d.box.close();
    })));
  };

  // --- Synchronisation ------------------------------------------------------
  const refresh = () => {
    const isGM = CURRENT_ROLE === 'mj', joined = Boolean(CURRENT_ROOM);
    dock.classList.toggle('hidden', !joined);
    dock.classList.toggle('flex', joined);
    banner.classList.toggle('hidden', !campaignSettings.movementPaused);
    pause.classList.toggle('hidden', !isGM);
    pause.textContent = campaignSettings.movementPaused ? '▶ Reprendre' : '⏸ Pause';
    pause.title = campaignSettings.movementPaused ? 'Rendre les déplacements aux joueurs' : 'Suspendre les déplacements des joueurs';
    conditionsButton.classList.toggle('hidden', !isGM);
    const chosen = whisper.value;
    const choices = [['', '💬 À tous'], ...recipients().map(([id, label]) => [id, `🤫 ${label}`])];
    // Destinataire parti : ne jamais rebasculer un chuchotement vers toute la table.
    if (!choices.some(([id]) => id === chosen)) choices.push([chosen, '🤫 Parti']);
    whisper.replaceChildren(...choices.map(([value, text]) => {
      const option = el('option', text);
      option.value = value;
      return option;
    }));
    whisper.value = chosen;
    window.renderInitiativePanel();
  };
  window.addEventListener('campaign-options', refresh);
  refresh();
})();
