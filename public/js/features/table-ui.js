'use strict';

// Plateau de dés, chuchotements, réglages de campagne et éditeurs du MJ.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run } = window.VttUI;
  const small = (text, action, label) => {
    const node = el('button', text, 'btn btn-s');
    node.type = 'button';
    if (label) { node.title = label; node.setAttribute('aria-label', label); }
    node.addEventListener('click', action);
    return node;
  };
  const checkbox = (text, checked) => {
    const label = el('label', null, 'check');
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.checked = checked;
    label.append(control, el('span', text));
    return { label, control };
  };
  const textArea = (label, value, max) => {
    const wrapper = el('label', null, 'field');
    const control = el('textarea', null, 'input');
    control.rows = 5;
    control.maxLength = max;
    control.value = value || '';
    wrapper.append(el('span', label, 'label'), control);
    return { wrapper, control };
  };

  // --- Plateau de dés -------------------------------------------------------
  const tray = document.getElementById('dice-tray');
  const toggle = document.getElementById('btn-dice-tray');
  toggle.addEventListener('click', () => {
    const open = tray.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    // Téléphone couché : le composeur s'ouvre dans le panneau, qui défile jusqu'à lui.
    if (open && getComputedStyle(tray).position === 'static') tray.scrollIntoView({ block: 'start' });
    if (open) refreshSaved();
  });
  const status = el('p', '', 'tray-status');
  status.setAttribute('role', 'status');

  const formula = field(tr('Formule'));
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

  const dice = el('div', null, 'segments');
  for (const sides of [4, 6, 8, 10, 12, 20, 100]) dice.append(small(`d${sides}`, () => addDie(sides), tr`Ajouter un d${sides}`));
  const modifiers = el('div', null, 'segments');
  modifiers.append(small('−1', () => addModifier(-1), tr('Modificateur moins 1')), small('+1', () => addModifier(1), tr('Modificateur plus 1')),
    small(tr('Avantage'), () => twist('kh')), small(tr('Désavantage'), () => twist('kl')), small(tr('Effacer'), () => { formula.control.value = ''; }));

  const visibility = selectField(tr('Qui voit le résultat ?'), [['public', tr('Toute la table')], ['private', tr('Moi et le MJ')], ['blind', tr('Le MJ seulement')]]);
  // Les dés du panneau et la commande /r suivent le même choix.
  window.diceVisibility = () => visibility.control.value;
  visibility.control.addEventListener('change', () => {
    toggle.textContent = { public: tr('Composer un jet'), private: tr('Jets : moi et le MJ'), blind: tr('Jets : MJ seulement') }[visibility.control.value];
  });

  const name = field(tr('Nom, pour l’enregistrer'));
  name.control.maxLength = 60;
  const saved = el('ul', null, 'dialog-list');
  const drawSaved = rolls => {
    saved.replaceChildren(...rolls.map(item => {
      const row = el('li', null, 'dialog-row');
      const roll = small(tr('Lancer'), () => emitDiceRoll(item.formula, { visibility: item.visibility, label: item.name }), tr`Lancer ${item.name}`);
      const text = el('span', item.name);
      text.append(el('small', `${item.formula}${{ private: tr(', moi et le MJ'), blind: tr(', MJ seulement') }[item.visibility] || ''}`));
      const remove = small('', run(status, async () => {
        if (confirm(tr`Supprimer le jet « ${item.name} » ?`)) drawSaved((await ask('dice:delete', { rollId: item.id })).rolls);
      }), tr`Supprimer ${item.name}`);
      remove.className = 'btn-icon btn-icon-s';
      remove.innerHTML = Icons.html('trash');
      row.append(text, roll, remove);
      return row;
    }));
    if (!rolls.length) saved.append(el('li', tr('Aucun jet enregistré.'), 'hint'));
  };
  const refreshSaved = run(status, async () => drawSaved((await ask('dice:saved_list')).rolls));
  const roll = () => {
    if (!formula.control.value.trim()) formula.control.value = '1d20';
    emitDiceRoll(formula.control.value);
  };
  formula.control.addEventListener('keydown', event => { if (event.key === 'Enter') roll(); });
  const actions = el('div', null, 'actions');
  actions.append(button(tr('Lancer'), roll), button(tr('Enregistrer ce jet'), run(status, async () => {
    const { rolls } = await ask('dice:save', { roll: { name: name.control.value, formula: formula.control.value, visibility: visibility.control.value } });
    name.control.value = '';
    drawSaved(rolls);
  })));
  actions.firstChild.classList.add('btn-primary');
  tray.append(dice, modifiers, formula.wrapper, visibility.wrapper, name.wrapper, actions, status, el('h3', tr('Jets enregistrés')), saved);

  window.showDiceToast = result => {
    const text = tr`${result.sender}${result.label ? `, ${tr.server(result.label, 10)}` : ''} : ${result.formula} = ${result.blind ? tr('résultat caché') : result.total}`;
    // Le journal suffit quand il est visible ; le composeur le recouvre en partie.
    if (!tray.classList.contains('hidden')) status.textContent = text;
    else if (document.body.classList.contains('dock-closed')) notify(text);
  };

  // --- Chuchotements --------------------------------------------------------
  const whisper = document.getElementById('chat-whisper');
  const recipients = () => {
    const others = tableMembers.filter(user => user.role === 'mj' && user.memberId !== myMemberId);
    const list = CURRENT_ROLE === 'mj' && !others.length ? [] : [['mj', CURRENT_ROLE === 'mj' || others.length > 1 ? tr('MJ') : tr('Maître du Jeu')]];
    const seen = new Set([myMemberId]);
    for (const user of tableMembers) if (['player', 'observer'].includes(user.role) && !seen.has(user.memberId)) { seen.add(user.memberId); list.push([user.memberId, user.username]); }
    return list;
  };
  /** Destinataire du menu, ou de la commande « /w nom message ». */
  window.resolveWhisper = text => {
    if (!/^\/w(\s|$)/i.test(text)) return { text, to: whisper.value || undefined };
    const rest = text.slice(2).trim(), lower = rest.toLowerCase();
    const names = recipients().flatMap(([id, label]) => id === 'mj' ? [[id, 'mj'], [id, label]] : [[id, label]]).sort((a, b) => b[1].length - a[1].length);
    const match = names.find(([, label]) => lower.startsWith(`${label.toLowerCase()} `));
    if (!match) return { error: tr('Usage : /w nom message. Destinataire introuvable à la table.') };
    return { to: match[0], text: rest.slice(match[1].length).trim() };
  };

  // --- Réglages de campagne -------------------------------------------------
  const OPTIONS = [
    ['speedLimit', tr('Limiter la vitesse des héros')],
    ['traps', tr('Déclencher et détecter les pièges automatiquement')],
    ['damage', tr('Appliquer automatiquement les dégâts et états des pièges et zones')],
    ['vision', tr('Limiter la vue des joueurs (murs, lumière, brouillard)')],
    ['hpBars', tr('Afficher les barres de PV')],
    ['monsterHp', tr('Montrer aux joueurs les PV des créatures')],
    ['severalHeroes', tr('Autoriser chaque joueur à créer plusieurs héros')],
    ['sceneAmbience', tr('Lancer la musique et la lumière prévues en changeant de scène')],
    ['moments', tr('Souligner les réussites critiques et la chute d’un héros')],
    ['spells', tr('Laisser les joueurs lancer des sorts animés')],
    ['approvals', tr('Les joueurs demandent avant de gagner quelque chose')],
    ['turnActions', tr('Compter les actions en combat, réactions à demander')],
    ['spoils', tr('Proposer un butin quand un monstre est vaincu')],
    ['experience', tr('Compter les PX des monstres vaincus')],
    ['movementPaused', tr('Suspendre les déplacements des joueurs')]
  ];
  const settingsUI = () => {
    const d = dialog(tr('Réglages de campagne'));
    d.body.append(el('p', tr('Appliqués aussitôt à toute la table et conservés avec la campagne. Vision coupée : les joueurs voient la carte entière, sauf les éléments cachés ou invisibles.'), 'hint'));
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
    d.body.append(button(tr('Couper les 4 automatisations'), change(() => ({ speedLimit: false, traps: false, damage: false, vision: false }))));
  };
  const settingsEntry = button(tr('Réglages'), settingsUI);
  settingsEntry.className = 'menu-item';
  document.getElementById('campaign-menu-items').prepend(settingsEntry);

  const banner = document.getElementById('movement-paused');
  const pause = document.getElementById('btn-pause-movement');
  pause.addEventListener('click', () => emit('campaign:update_settings', { settings: { movementPaused: !campaignSettings.movementPaused } }).catch(error => notify(error.message)));

  // --- États personnalisés --------------------------------------------------
  const conditionsUI = () => {
    const d = dialog(tr('États personnalisés'));
    const label = field(tr('Nom'));
    label.control.maxLength = 40;
    const icon = field(tr('Symbole (une lettre, un chiffre ou un émoji)'));
    icon.control.maxLength = 8;
    icon.control.value = '!';
    const color = field(tr('Couleur'), 'color');
    color.control.value = '#f59e0b';
    const desc = field(tr('Description (facultative)'));
    desc.control.maxLength = 200;
    const list = el('ul', null, 'dialog-list');
    const draw = () => {
      list.replaceChildren(...customConditions.map(item => {
        const row = el('li', null, 'dialog-row');
        const swatch = el('i', null, 'swatch');
        swatch.style.setProperty('--hero', item.color);
        const title = el('span', item.name);
        row.append(swatch);
        row.append(title, button(tr('Supprimer'), run(d.status, async () => {
          await emit('condition:delete', { conditionId: item.id });
          customConditions = customConditions.filter(c => c.id !== item.id);
          draw();
          refreshConditionsModalUI();
        })));
        return row;
      }));
      if (!customConditions.length) list.append(el('li', tr('Aucun état personnalisé.'), 'hint'));
    };
    d.body.append(label.wrapper, icon.wrapper, color.wrapper, desc.wrapper, button(tr('Créer l’état'), run(d.status, async () => {
      const { condition } = await emit('condition:create', { condition: { name: label.control.value, icon: icon.control.value, color: color.control.value, desc: desc.control.value } });
      if (!customConditions.some(c => c.id === condition.id)) customConditions = [...customConditions, condition];
      label.control.value = desc.control.value = '';
      draw();
      refreshConditionsModalUI();
    })), list);
    draw();
  };
  const conditionsButton = small(tr('Créer un état'), conditionsUI);
  document.getElementById('modal-conditions-catalogue-grid').insertAdjacentElement('afterend', conditionsButton);

  // --- Notes, pièges et zones ----------------------------------------------
  window.openNoteEditor = note => {
    if (CURRENT_ROLE !== 'mj') return;
    const d = dialog(note.id ? tr('Note du MJ') : tr('Nouvelle note du MJ'));
    const text = textArea(tr('Texte (visible par le MJ seulement)'), note.text, 2000);
    const row = el('div', null, 'actions');
    row.append(button(tr('Enregistrer'), run(d.status, async () => {
      if (note.id) await emit('note:update', { noteId: note.id, fields: { text: text.control.value } });
      else await emit('note:add', { note: { x: note.x, y: note.y, text: text.control.value } });
      d.box.close();
    })));
    if (note.id) row.append(button(tr('Supprimer'), run(d.status, async () => {
      if (!confirm(tr('Supprimer cette note ?'))) return;
      await emit('note:remove', { noteId: note.id });
      d.box.close();
    })));
    d.body.append(text.wrapper, row);
    text.control.focus();
  };

  /** Fait choisir un point de la carte, qui reste déplaçable. Rend { x, y }, ou null si le MJ renonce (Échap). */
  const pickOnMap = message => new Promise(resolve => {
    const notice = el('p', message, 'map-notice map-pick'), cancel = button(tr('Annuler'), () => finish(null));
    notice.append(' ', cancel);
    notice.setAttribute('role', 'status');
    let start = null;
    const down = event => { start = { x: event.clientX, y: event.clientY }; };
    const click = event => {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return; // la carte vient d'être déplacée
      finish(screenToWorld(event.clientX, event.clientY));
    };
    const key = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); finish(null); } };
    const finish = point => {
      mapCanvas.removeEventListener('pointerdown', down, true);
      mapCanvas.removeEventListener('click', click);
      window.removeEventListener('keydown', key, true);
      notice.remove();
      setMapTool('select');
      setTimeout(resolve, 0, point); // la touche Échap ne doit pas fermer la fenêtre qui se rouvre
    };
    setMapTool('pan');
    mapCanvas.addEventListener('pointerdown', down, true);
    mapCanvas.addEventListener('click', click);
    window.addEventListener('keydown', key, true);
    document.getElementById('view-map').append(notice);
    cancel.focus();
  });

  const TYPES = () => [['message', tr('Envoyer un message')], ['door', tr('Agir sur une porte')], ['teleport', tr('Téléporter le pion')], ['reveal', tr('Révéler')]];
  /** Liste d'actions d'un déclencheur ou d'un mécanisme, modifiée sur place dans `draft.actions`. `leave(suite)` ferme la fenêtre le temps d'un choix sur la carte. */
  function actionList(draft, leave, { types = ['message', 'door', 'teleport', 'reveal'], max = 5 } = {}) {
    const list = el('ol', null, 'trigger-actions');
    const scene = tacticalMapState, named = items => items.map(item => [item.id, tr.given(item.name) || item.label || tr('Sans nom')]);
    const targets = {
      token: () => named((scene.tokens || []).filter(t => t.type !== 'player')), trap: () => named(scene.traps || []),
      area: () => named(scene.zones || []), page: () => journalPages().map(p => [p.id, p.title])
    };
    const kinds = { token: tr('Un pion réservé'), trap: tr('Un piège ou passage caché'), area: tr('Le brouillard d’une zone'), page: tr('Une page du journal') };
    const row = (action, index) => {
      const item = el('li', null, 'stack');
      const type = selectField(tr('Action'), TYPES().filter(([key]) => types.includes(key) || key === action.type));
      type.control.value = action.type;
      type.control.addEventListener('change', () => { draft.actions[index] = fresh(type.control.value); draw(); });
      item.append(type.wrapper);
      const choose = (label, options, key) => {
        const choice = selectField(label, options);
        choice.control.value = action[key] ?? '';
        choice.control.addEventListener('change', () => { action[key] = choice.control.value; if (key === 'kind') { action.id = ''; draw(); } });
        item.append(choice.wrapper);
      };
      const place = (text, message, apply) => {
        const line = el('div', null, 'actions');
        line.append(el('span', text), button(tr('Choisir sur la carte'), () => leave(async () => { const point = await pickOnMap(message); if (point) apply(point); })));
        item.append(line);
      };
      if (action.type === 'message') {
        const label = el('label', null, 'field'), text = el('textarea', null, 'input');
        text.rows = 3;
        text.maxLength = 500;
        text.value = action.text;
        text.addEventListener('input', () => { action.text = text.value; });
        label.append(el('span', tr('Message'), 'label'), text);
        item.append(label);
        choose(tr('Qui le reçoit'), [['all', tr('Toute la table')], ['hero', tr('Le joueur du pion et vous')], ['gm', tr('Vous seul')]], 'to');
      } else if (action.type === 'door') {
        choose(tr('Effet'), [['open', tr('Ouvrir, même verrouillée')], ['close', tr('Fermer')], ['toggle', tr('Ouvrir ou fermer')]], 'state');
        const known = (scene.walls || []).some(w => w.id === action.doorId);
        place(known ? tr('Porte choisie.') : tr('Aucune porte choisie.'), tr('Cliquez la porte.'), point => {
          const [door] = (scene.walls || []).filter(w => w.wallType === 'door').map(w => ({ w, d: distToSegment(point.x, point.y, w.x1, w.y1, w.x2, w.y2) })).sort((a, b) => a.d - b.d);
          if (door?.d <= 60) action.doorId = door.w.id;
          else notify(tr('Aucune porte à cet endroit.'));
        });
      } else if (action.type === 'teleport') {
        place(Number.isFinite(action.x) ? tr('Arrivée choisie.') : tr('Aucune arrivée choisie.'), tr('Cliquez l’arrivée du pion.'), ({ x, y }) => Object.assign(action, { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) }));
      } else {
        choose(tr('Quoi'), Object.entries(kinds), 'kind');
        const options = targets[action.kind]();
        if (options.length) choose(tr('Lequel'), [['', tr('Choisir')], ...options], 'id');
        else item.append(el('p', tr('Rien de ce genre sur cette scène.'), 'hint'));
      }
      const remove = button(tr('Retirer cette action'), () => { draft.actions.splice(index, 1); draw(); });
      item.append(remove);
      return item;
    };
    const fresh = type => ({ message: { type, text: '', to: 'all' }, door: { type, doorId: '', state: 'open' }, teleport: { type }, reveal: { type, kind: 'token', id: '' } })[type];
    const add = button(tr('Ajouter une action'), () => { draft.actions.push(fresh('message')); draw(); list.lastChild.querySelector('select').focus(); });
    const draw = () => { list.replaceChildren(...draft.actions.map(row)); add.classList.toggle('hidden', draft.actions.length >= max); };
    draw();
    return { list, add, draw, start: () => { if (!draft.actions.length) { draft.actions.push(fresh('message')); draw(); } } };
  }
  Object.assign(window, { pickOnMap, actionList });

  /** Réglage du déclencheur d'une zone. `leave(suite)` ferme la fenêtre le temps d'un choix sur la carte. */
  function triggerFields(trigger, leave) {
    const draft = structuredClone(trigger || { enabled: false, once: true, who: 'heroes', actions: [] });
    const box = el('fieldset', null, 'dialog-set'), details = el('div', null, 'stack'), actions = actionList(draft, choose => leave(draft, choose));
    const enabled = checkbox(tr('Déclencher quelque chose à l’entrée'), draft.enabled), once = checkbox(tr('Une seule fois'), draft.once);
    const who = selectField(tr('Qui le déclenche'), [['heroes', tr('Les héros')], ['all', tr('Tous les pions')]]);
    who.control.value = draft.who;
    who.control.addEventListener('change', () => { draft.who = who.control.value; });
    once.control.addEventListener('change', () => { draft.once = once.control.checked; });
    enabled.control.addEventListener('change', () => { draft.enabled = enabled.control.checked; sync(); });
    const sync = () => { details.classList.toggle('hidden', !draft.enabled); if (draft.enabled) actions.start(); };
    details.append(who.wrapper, once.label, actions.list, actions.add);
    box.append(el('legend', tr('Déclencheur')), enabled.label, details);
    sync();
    return { box, value: () => (draft.enabled || draft.actions.length ? draft : null) };
  }

  window.openMapElementEditor = (item, draft) => {
    if (CURRENT_ROLE !== 'mj') return;
    const { traps = [], zones = [], notes = [] } = tacticalMapState;
    if (notes.some(n => n.id === item.id)) return window.openNoteEditor(item);
    const isTrap = traps.some(t => t.id === item.id);
    if (!isTrap && !zones.some(z => z.id === item.id)) return;
    const effect = isTrap ? item : item.effect || {};
    const harmful = isTrap ? item.subType !== 'secret_passage' : item.type === 'hazard';
    const d = dialog(isTrap ? tr('Régler le piège') : tr('Régler la zone'));
    const label = field(tr('Nom'));
    label.control.maxLength = 80;
    label.control.value = draft?.name ?? (item.name || item.label || '');
    d.body.append(label.wrapper);
    let dc, damage, condition;
    if (isTrap) {
      dc = field(tr('Difficulté de détection (DD)'), 'number');
      dc.control.min = 1;
      dc.control.max = 99;
      dc.control.value = item.dc ?? 12;
      d.body.append(dc.wrapper);
    }
    if (harmful) {
      damage = field(tr('Dégâts (nombre ou formule, ex. 2d6+1)'));
      damage.control.maxLength = 40;
      damage.control.value = effect.damage || 0;
      condition = selectField(tr('État infligé'), [['', tr('Aucun')], ...[...RPG_CONDITIONS_CATALOGUE, ...customConditions].map(c => [c.id, c.name])]);
      condition.control.value = effect.condition || '';
      d.body.append(damage.wrapper, condition.wrapper);
    }
    const trigger = isTrap ? null : triggerFields(draft ? draft.trigger : item.trigger, async (kept, choose) => {
      const name = label.control.value;
      d.box.close();
      await choose();
      window.openMapElementEditor(item, { name, trigger: kept });
    });
    if (trigger) d.body.append(trigger.box);
    d.body.append(button(tr('Enregistrer'), run(d.status, async () => {
      const fields = { name: label.control.value };
      if (dc) fields.dc = Number(dc.control.value);
      if (harmful) Object.assign(fields, { damage: damage.control.value, condition: condition.control.value || null });
      if (trigger) fields.trigger = trigger.value();
      if (isTrap) await emit('map:update_trap', { trapId: item.id, fields });
      else await emit('map:update_zone', { zoneId: item.id, fields });
      d.box.close();
    })));
  };

  // --- Synchronisation ------------------------------------------------------
  const refresh = () => {
    const isGM = CURRENT_ROLE === 'mj';
    banner.classList.toggle('hidden', !campaignSettings.movementPaused);
    const paused = campaignSettings.movementPaused;
    const label = paused ? tr('Rendre les déplacements aux joueurs') : tr('Suspendre les déplacements des joueurs');
    pause.innerHTML = Icons.html(paused ? 'play' : 'pause');
    pause.title = label;
    pause.setAttribute('aria-label', label);
    pause.setAttribute('aria-pressed', String(paused));
    conditionsButton.classList.toggle('hidden', !isGM);
    const chosen = whisper.value;
    const choices = [['', tr('Toute la table')], ...recipients().map(([id, label]) => [id, tr`${label} seulement`])];
    // Destinataire parti : ne jamais rebasculer un chuchotement vers toute la table.
    if (!choices.some(([id]) => id === chosen)) choices.push([chosen, tr('Destinataire parti')]);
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
