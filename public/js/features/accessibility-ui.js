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
  socket.on('chat:broadcast', ({ sender, text, whisper, spin }) => window.afterSpin(spin, () => window.announce(`${sender}${whisper ? ', message privé' : ''} : ${text}`)));
  socket.on('dice:result', result => window.announce(result.blind
    ? `${result.sender} : jet caché, seul le MJ connaît le résultat.`
    : `${result.sender}${result.label ? `, ${result.label}` : ''} : ${result.formula}, résultat ${result.total}${result.isCriticalSuccess ? ', réussite critique' : result.isCriticalFailure ? ', échec critique' : ''}.`));
  socket.on('turn:changed', ({ currentTurn }) => {
    if (!currentTurn) return;
    window.announce(CURRENT_ROLE === 'player' && mySlots.includes(currentTurn.slot) ? `À vous de jouer, ${currentTurn.name}.` : `Tour de ${currentTurn.name}.`);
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
  const DIRECTIONS = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];
  const whereFrom = (from, to) => {
    const distance = mapDistance(from, to);
    if (distance < 1) return 'au même endroit';
    const turn = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4));
    return `à ${formatDistance(distance)}, ${DIRECTIONS[(turn + 8) % 8]}`;
  };
  const showOnMap = target => {
    switchView('map');
    window.showTable(false);
    centerCameraOnToken(target);
    mapCanvas.focus({ preventScroll: true });
  };

  function tokensUI() {
    const d = dialog('Pions et objets visibles');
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
        const row = el('li', null, 'dialog-row'), text = el('span', item.name || 'Sans nom');
        text.append(el('small', describe(item)));
        row.append(text, ...actions(item));
        list.append(row);
      });
      return list;
    };
    const place = item => mine && mine.id !== item.id ? whereFrom(mine, item) : cellOf(item);
    const tokens = (tacticalMapState.tokens || []).filter(isTokenVisibleToCurrentClient);
    const describe = token => [
      token.type === 'player' ? 'Héros' : 'Créature',
      isTurnOfToken(tacticalMapState.currentTurn, token) && 'à son tour',
      typeof token.hp === 'number' && token.maxHp > 0 && `${token.hp} PV sur ${token.maxHp}`,
      place(token),
      ...getTokenConditions(token).map(condition => condition.name)
    ].filter(Boolean).join(', ');
    d.body.append(tokens.length ? rows(tokens, describe, token => [
      act('Voir', `Voir ${token.name} sur la carte`, () => showOnMap(token)),
      ...(!isSpectator() && canUserMoveToken(token) ? [act('Déplacer', `Déplacer ${token.name} avec les flèches`, () => {
        chooseToken(token);
        showOnMap(token);
        notify(`Flèches du clavier : ${token.name} avance d’une case.`);
      })] : [])
    ]) : el('p', 'Aucun pion visible.', 'hint'));

    const props = tacticalMapState.props || [];
    if (props.length) {
      d.body.append(el('h3', 'Objets'), rows(props, prop => [place(prop), prop.stateLabel].filter(Boolean).join(', '),
        prop => isSpectator() ? [] : [act('Examiner', `Examiner ${prop.name || 'cet objet'}`, () => inspectProp(prop))]));
    }
  }
  document.getElementById('btn-token-list').addEventListener('click', tokensUI);

  // --- Affichage -----------------------------------------------------------------------
  function displayUI() {
    const d = dialog('Affichage');
    const current = window.vttDisplay.get();
    const text = selectField('Taille du texte', [['normal', 'Normale'], ['large', 'Grande'], ['huge', 'Très grande']]);
    const contrast = selectField('Contraste', [['auto', 'Comme cet appareil'], ['normal', 'Normal'], ['more', 'Renforcé']]);
    const motion = selectField('Animations', [['auto', 'Comme cet appareil'], ['off', 'Coupées']]);
    motion.control.value = current.motion;
    motion.control.addEventListener('change', () => window.vttDisplay.set({ motion: motion.control.value }));
    text.control.value = current.text;
    contrast.control.value = current.contrast;
    text.control.addEventListener('change', () => window.vttDisplay.set({ text: text.control.value }));
    contrast.control.addEventListener('change', () => window.vttDisplay.set({ contrast: contrast.control.value }));
    d.body.append(text.wrapper, contrast.wrapper, motion.wrapper, el('p', 'Animations coupées : météo, sorts et pions immobiles, scènes et dés sans mouvement. Ces réglages ne concernent que cet appareil.', 'hint'), button('Mes dés', () => { d.box.close(); window.diceSettings(); }));
  }
  document.querySelectorAll('[data-open-display]').forEach(node => node.addEventListener('click', displayUI));

  // --- Carte X : arrêter la scène sans se nommer ---------------------------------------
  document.getElementById('btn-safety').addEventListener('click', () => {
    const d = dialog('Carte X');
    const raise = button('Lever la carte', run(d.status, async () => {
      await ask('safety:raise');
      d.box.close();
    }));
    raise.classList.add('btn-danger');
    d.body.append(el('p', 'Quelque chose vous met mal à l’aise ? Levez la carte : toute la table est prévenue qu’il faut s’arrêter ou changer de sujet.'),
      el('p', 'Votre nom n’est montré à personne, pas même au MJ, et rien n’est conservé.', 'hint'), raise);
  });
  let raised = null;
  socket.on('safety:raised', () => {
    if (raised?.isConnected) return;
    const d = dialog('La carte X est levée');
    raised = d.box;
    d.box.classList.add('is-safety');
    d.body.append(el('p', 'Quelqu’un demande d’arrêter cette scène ou de changer de sujet. Personne n’a à se justifier.'));
  });
})();
