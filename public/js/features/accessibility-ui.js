'use strict';

// Lecture d'écran, clavier, réglages d'affichage, liste des pions et carte de sécurité.
(() => {
  const { el, button, selectField, dialog, ask, run } = window.VttUI;

  // --- Annonces ----------------------------------------------------------------
  // Une seule zone lue par les lecteurs d'écran : le journal, lui, est rechargé par blocs.
  const announcer = document.getElementById('announcer');
  window.announce = text => {
    const line = el('p', text);
    announcer.append(line);
    while (announcer.children.length > 5) announcer.firstElementChild.remove();
    setTimeout(() => line.remove(), 10000);
  };
  socket.on('chat:broadcast', message => window.afterSpin(message.spin, () => { const { sender, text, whisper } = tr.message(message); window.announce(tr`${sender}${whisper ? tr(', message privé') : ''} : ${text}`); }));
  socket.on('dice:result', result => window.announce(result.blind
    ? tr`${result.sender} : jet caché, seul le MJ connaît le résultat.`
    : tr`${result.sender}${result.label ? `, ${tr.server(result.label, 10)}` : ''} : ${result.formula}, résultat ${result.total}${result.isCriticalSuccess ? tr(', réussite critique') : result.isCriticalFailure ? tr(', échec critique') : ''}.`));
  socket.on('turn:changed', ({ currentTurn }) => {
    if (!currentTurn) return;
    window.announce(CURRENT_ROLE === 'player' && mySlots.includes(currentTurn.slot) ? tr`À vous de jouer, ${currentTurn.name}.` : tr`Tour de ${currentTurn.name}.`);
  });

  // --- Fenêtres --------------------------------------------------------------------
  // Le clavier entre dans la fenêtre ouverte, n'en sort pas, puis revient d'où il venait.
  const behind = [document.querySelector('.topbar'), document.querySelector('.shell')];
  const openers = new Map();
  const modals = [...document.querySelectorAll('.modal')];
  const watch = new MutationObserver(records => {
    for (const { target } of records) {
      const open = !target.classList.contains('hidden');
      if (open === openers.has(target)) continue;
      if (open) {
        openers.set(target, document.activeElement);
        const box = target.querySelector('.modal-box');
        if (!target.contains(document.activeElement)) { box.tabIndex = -1; box.focus({ preventScroll: true }); }
      }
      const opener = openers.get(target);
      if (!open) openers.delete(target);
      behind.forEach(node => { node.inert = openers.size > 0; });
      modals.forEach(modal => { modal.inert = openers.size > 1 && openers.has(modal) && [...openers.keys()].at(-1) !== modal; });
      if (!open && opener?.isConnected) opener.focus({ preventScroll: true });
    }
  });
  modals.forEach(modal => watch.observe(modal, { attributes: true, attributeFilter: ['class'] }));

  // --- Liste des pions ---------------------------------------------------------------
  const DIRECTIONS = [tr('à l’est'), tr('au sud-est'), tr('au sud'), tr('au sud-ouest'), tr('à l’ouest'), tr('au nord-ouest'), tr('au nord'), tr('au nord-est')];
  const whereFrom = (from, to) => {
    const distance = mapDistance(from, to);
    if (distance < 1) return tr('au même endroit');
    const turn = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4));
    return tr`à ${formatDistance(distance)}, ${DIRECTIONS[(turn + 8) % 8]}`;
  };
  const showOnMap = target => {
    switchView('map');
    window.showTable(false);
    centerCameraOnToken(target);
    mapCanvas.focus({ preventScroll: true });
  };

  function tokensUI() {
    const d = dialog(tr('Pions et objets visibles'));
    const mine = getMyPlayerToken();
    const act = (text, label, action) => {
      const node = button(text, () => { d.box.close(); action(); });
      node.setAttribute('aria-label', label);
      node.classList.add('btn-s');
      return node;
    };
    const rows = (items, describe, actions) => {
      const list = el('ul', null, 'dialog-list');
      items.forEach(item => {
        const row = el('li', null, 'dialog-row'), text = el('span', item.name || tr('Sans nom'));
        text.append(el('small', describe(item)));
        row.append(text, ...actions(item));
        list.append(row);
      });
      return list;
    };
    const place = item => mine && mine.id !== item.id ? whereFrom(mine, item) : cellOf(item);
    const tokens = (tacticalMapState.tokens || []).filter(isTokenVisibleToCurrentClient);
    const describe = token => [
      token.type === 'player' ? tr('Héros') : tr('Créature'),
      isTurnOfToken(tacticalMapState.currentTurn, token) && tr('à son tour'),
      typeof vitalsOf(token).hp === 'number' && vitalsOf(token).maxHp > 0 && tr`${vitalsOf(token).hp} PV sur ${vitalsOf(token).maxHp}`,
      place(token),
      ...getTokenConditions(token).map(condition => condition.name),
      isConcentrating(token) && tr('Concentré'),
      window.canSearch(token) && tr('À fouiller'),
      window.hasShop(token) && tr('Boutique ouverte'),
      window.isCharging(token.id) && tr('Charge une attaque')
    ].filter(Boolean).join(', ');
    d.body.append(tokens.length ? rows(tokens, describe, token => [
      act(tr('Voir'), tr`Voir ${token.name} sur la carte`, () => showOnMap(token)),
      ...(CURRENT_ROLE === 'player' && window.canSearch(token) ? [act(tr('Fouiller'), tr`Fouiller ${token.name}`, () => window.searchBody(token))] : []),
      ...(CURRENT_ROLE === 'player' && window.hasShop(token) && !tacticalMapState.currentTurn ? [act(tr('Entrer'), tr`Entrer chez ${token.name}`, () => window.enterShop(token))] : []),
      ...(!isSpectator() && canUserMoveToken(token) ? [act(tr('Déplacer'), tr`Déplacer ${token.name} avec les flèches`, () => {
        chooseToken(token);
        showOnMap(token);
        notify(tr`Flèches du clavier : ${token.name} avance d’une case.`);
      })] : [])
    ]) : el('p', tr('Aucun pion visible.'), 'hint'));

    const danger = window.bossDanger();
    if (danger.length) d.body.append(el('h3', tr('Attaque annoncée')), rows(danger, item => item.text, () => []));

    const spells = (tacticalMapState.spells || []).filter(spell => !spell.unseen).map(spell => ({ ...spell, name: spell.name || tr('Un sort') }));
    if (spells.length) d.body.append(el('h3', tr('Sorts sur la carte')), rows(spells, spell => {
      const token = SpellParts.needsAim(spell.form) ? null : (tacticalMapState.tokens || []).find(item => item.id === spell.tokenId);
      return [SpellParts.describe(spell), SpellParts.needsAim(spell.form) ? place(spell) : token && place(token)].filter(Boolean).join(', ');
    }, () => []));

    const props = tacticalMapState.props || [];
    if (props.length) {
      d.body.append(el('h3', tr('Objets')), rows(props, prop => [place(prop), window.mechanismState(prop)].filter(Boolean).join(', '),
        prop => isSpectator() ? [] : [act(tr('Examiner'), tr`Examiner ${prop.name || tr('cet objet')}`, () => inspectProp(prop))]));
    }
  }
  document.getElementById('btn-token-list').addEventListener('click', tokensUI);

  // --- Affichage -----------------------------------------------------------------------
  function displayUI() {
    const d = dialog(tr('Affichage'));
    const current = window.vttDisplay.get();
    const text = selectField(tr('Taille du texte'), [['normal', tr('Normale')], ['large', tr('Grande')], ['huge', tr('Très grande')]]);
    const contrast = selectField(tr('Contraste'), [['auto', tr('Comme cet appareil')], ['normal', tr('Normal')], ['more', tr('Renforcé')]]);
    const motion = selectField(tr('Animations'), [['auto', tr('Comme cet appareil')], ['off', tr('Coupées')]]);
    motion.control.value = current.motion;
    motion.control.addEventListener('change', () => window.vttDisplay.set({ motion: motion.control.value }));
    const language = selectField(tr('Langue'), [['auto', tr('Celle du navigateur')], ['fr', 'Français'], ['en', 'English']]);
    language.control.value = current.language;
    language.control.addEventListener('change', () => { window.vttDisplay.set({ language: language.control.value }); location.reload(); });
    text.control.value = current.text;
    contrast.control.value = current.contrast;
    const feel = window.vttDisplay.feel();
    const slider = (label, key) => {
      const wrapper = el('label', null, 'field sound-slider'), control = el('input'), shown = el('span'), head = el('span', label, 'label');
      const show = () => { shown.textContent = `${control.value} %`; };
      shown.setAttribute('aria-hidden', 'true'); // le curseur annonce déjà sa valeur
      Object.assign(control, { type: 'range', min: 0, max: 100, step: 5, value: Math.round(feel[key] * 100) });
      control.addEventListener('input', show);
      control.addEventListener('change', () => window.vttDisplay.set({ [key]: Number(control.value) }));
      show();
      head.append(shown);
      wrapper.append(head, control);
      return wrapper;
    };
    const calm = el('label', null, 'check'), box = el('input');
    Object.assign(box, { type: 'checkbox', checked: !feel.flash });
    box.addEventListener('change', () => window.vttDisplay.set({ flash: box.checked ? 'off' : 'on' }));
    calm.append(box, el('span', tr('Sans éclats de lumière')));
    text.control.addEventListener('change', () => window.vttDisplay.set({ text: text.control.value }));
    contrast.control.addEventListener('change', () => window.vttDisplay.set({ contrast: contrast.control.value }));
    d.body.append(language.wrapper, text.wrapper, contrast.wrapper, motion.wrapper, slider(tr('Intensité des effets'), 'intensity'), slider(tr('Secousse de la carte'), 'shake'), calm, el('p', tr('Animations coupées : météo, sorts et pions immobiles, scènes et dés sans mouvement. Ces réglages ne concernent que cet appareil.'), 'hint'), button(tr('Mes dés'), () => { d.box.close(); window.diceSettings(); }));
  }
  const other = document.getElementById('btn-language');
  if (LANGUAGE !== 'fr') Object.assign(other, { lang: 'fr', textContent: 'Français' });
  other.addEventListener('click', () => { window.vttDisplay.set({ language: LANGUAGE === 'fr' ? 'en' : 'fr' }); location.reload(); });
  document.querySelectorAll('[data-open-display]').forEach(node => node.addEventListener('click', displayUI));

  // --- Carte X : arrêter la scène sans se nommer ---------------------------------------
  document.getElementById('btn-safety').addEventListener('click', () => {
    const d = dialog(tr('Carte X'));
    const raise = button(tr('Lever la carte'), run(d.status, async () => {
      await ask('safety:raise');
      d.box.close();
    }));
    raise.classList.add('btn-danger');
    d.body.append(el('p', tr('Quelque chose vous met mal à l’aise ? Levez la carte : toute la table est prévenue qu’il faut s’arrêter ou changer de sujet.')),
      el('p', tr('Votre nom n’est montré à personne, pas même au MJ, et rien n’est conservé.'), 'hint'), raise);
  });
  let raised = null;
  socket.on('safety:raised', () => {
    if (raised?.isConnected) return;
    const d = dialog(tr('La carte X est levée'));
    raised = d.box;
    d.box.classList.add('is-safety');
    d.body.append(el('p', tr('Quelqu’un demande d’arrêter cette scène ou de changer de sujet. Personne n’a à se justifier.')));
  });
})();
