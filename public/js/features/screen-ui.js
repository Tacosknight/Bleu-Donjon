'use strict';

// Écran de table : une vue sans commandes ni secrets, pour une télévision ou un projecteur.
// Le serveur ne lui envoie que ce qu'elle affiche ; le MJ choisit ce qu'elle montre.
(() => {
  const { el, button, field, dialog, emit, run } = window.VttUI;

  // --- Côté écran ------------------------------------------------------------
  let frame = null; // { sceneId, x, y, w, h } choisi par le MJ, ou null pour la carte entière
  const strip = el('div', null, 'screen-strip');
  strip.setAttribute('role', 'status');
  const who = el('strong'), next = el('span'), lost = el('span', 'Connexion perdue, nouvel essai', 'screen-lost hidden');
  const full = button('Plein écran', () => document.documentElement.requestFullscreen?.().catch(() => {}));
  strip.append(who, next, lost, full);
  document.getElementById('map-canvas-container').append(strip);

  /** Cadre la zone demandée au plus grand, sans la couper ; sinon la carte entière. */
  window.fitScreenView = () => {
    const rect = mapCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const { w, h } = getMapWorldDimensions();
    const area = frame && frame.sceneId === tacticalMapState.id ? frame : { x: 0, y: 0, w, h };
    mapCamera.zoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, Math.min(rect.width / area.w, rect.height / area.h)));
    mapCamera.x = rect.width / 2 - (area.x + area.w / 2) * mapCamera.zoom;
    mapCamera.y = rect.height / 2 - (area.y + area.h / 2) * mapCamera.zoom;
    cameraInitialized = true;
    updateZoomDisplay();
    requestMapRender();
  };
  window.renderScreenTurn = () => {
    if (CURRENT_ROLE !== 'screen') return;
    const turn = tacticalMapState.currentTurn;
    const order = tacticalMapState.turnSystem?.turnOrder || [];
    const at = turn ? order.findIndex(entry => (entry.id ?? entry.slot) === (turn.id ?? turn.slot)) : -1;
    who.textContent = turn ? turn.name : tacticalMapState.sceneName || '';
    next.textContent = at < 0 ? '' : `Manche ${tacticalMapState.turnRound || turn.round || 1}${order.length > 1 ? `, ensuite ${order[(at + 1) % order.length].name}` : ''}`;
    strip.classList.toggle('is-turn', Boolean(turn));
  };
  /** Suite d'une entrée à la table, première ou après une coupure. */
  window.onJoined = result => {
    document.body.classList.remove('is-screen-loading');
    if (CURRENT_ROLE !== 'screen') return;
    frame = result.frame || null;
    lost.classList.add('hidden');
    // Le lien ne porte plus de code et suffit à rouvrir l'écran après un redémarrage.
    history.replaceState(null, '', `/#${new URLSearchParams({ ecran: CURRENT_ROOM })}`);
    document.title = `${CURRENT_ROOM}, écran de table`;
    window.renderScreenTurn();
    if (cameraInitialized) window.fitScreenView();
  };
  socket.on('screen:framed', data => {
    if (CURRENT_ROLE !== 'screen') return;
    frame = data.frame;
    window.fitScreenView();
  });
  socket.on('disconnect', () => { if (CURRENT_ROLE === 'screen') lost.classList.remove('hidden'); });

  if (SCREEN_VIEW) {
    const link = new URLSearchParams(location.hash.slice(1));
    document.body.classList.add('is-screen-loading');
    document.getElementById('roomId').value = link.get('ecran');
    document.getElementById('username').value = 'Écran';
    document.getElementById('campaign-invitation').value = link.get('invitation') || '';
    // Après DOMContentLoaded, où app.js prend en main ce formulaire
    window.addEventListener('DOMContentLoaded', () => document.getElementById('join-form').requestSubmit());
    sessionReady.catch(() => document.body.classList.remove('is-screen-loading'));
  }

  // --- Côté MJ -----------------------------------------------------------------
  const quick = document.getElementById('btn-frame-screen');
  const screens = () => tableMembers.filter(user => user.role === 'screen').length;
  const viewOf = () => {
    const rect = mapCanvas.getBoundingClientRect(), { x, y, zoom } = mapCamera;
    return { x: -x / zoom, y: -y / zoom, w: rect.width / zoom, h: rect.height / zoom };
  };
  const show = async data => {
    const { screens: count } = await emit('screen:frame', data);
    return count ? 'L’écran suit ce cadrage.' : 'Cadrage gardé : aucun écran n’est ouvert pour l’instant.';
  };
  window.frameScreen = () => show(viewOf()).then(notify, error => notify(error.message));
  quick.addEventListener('click', window.frameScreen);
  window.addEventListener('campaign-options', () => quick.classList.toggle('hidden', !screens()));

  function screenUI() {
    const d = dialog('Écran de table');
    const here = button('Ouvrir sur cet ordinateur', () => window.open(`/#${new URLSearchParams({ ecran: CURRENT_ROOM })}`, 'ecran-de-table', 'popup,width=1280,height=720'));
    const frames = el('div', null, 'actions');
    frames.append(button('Montrer ma vue', run(d.status, async () => { d.status.textContent = await show(viewOf()); })),
      button('Montrer toute la carte', run(d.status, async () => { d.status.textContent = await show({ whole: true }); })));
    d.body.append(
      el('p', 'Pour une télévision ou un projecteur : la carte seule, telle que la voit le groupe. Ni notes, ni pions cachés, ni messages.'),
      el('h3', 'Ouvrir l’écran'), el('p', 'Déplacez la fenêtre sur le second écran, puis passez en plein écran.', 'hint'), here,
      button('Lien pour un autre appareil', () => { d.box.close(); window.inviteUI('screen'); }),
      el('h3', 'Cadrage'), frames, el('p', 'Raccourci : Maj + E. Un changement de scène revient à la carte entière.', 'hint'));
  }
  const entry = button('Écran de table', screenUI);
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === 'Participants').after(entry);

  // --- Joueur de plusieurs héros --------------------------------------------------
  document.getElementById('party-list').addEventListener('click', event => {
    const pick = event.target.closest('[data-play-hero]');
    if (!pick) return;
    selectHero(Number(pick.dataset.playHero));
    const token = getMyPlayerToken();
    if (token && document.body.dataset.view === 'map') centerCameraOnToken(token);
  });
  document.getElementById('btn-forge-another').addEventListener('click', () => {
    forgingAnother = !forgingAnother;
    updateForgeModeUI();
    if (!forgingAnother) return;
    const name = document.getElementById('char-name-input');
    name.value = '';
    name.focus();
    renderColorPalette();
    updateCharacterPreview();
  });
})();
