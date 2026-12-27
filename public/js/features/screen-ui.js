'use strict';

// Écran de table : une vue sans commandes ni secrets, pour une télévision ou un projecteur.
// Le serveur ne lui envoie que ce qu'elle affiche ; le MJ choisit ce qu'elle montre.
(() => {
  const { el, button, field, dialog, emit, run } = window.VttUI;

  // --- Côté écran ------------------------------------------------------------
  // { sceneId, x, y, w, h } choisi par le MJ, { follow } pour suivre un pion, ou null pour la carte entière
  let frame = null;
  let followedScene = null;
  const strip = el('div', null, 'screen-strip');
  strip.setAttribute('role', 'status');
  const who = el('strong'), next = el('span'), lost = el('span', tr('Connexion perdue, nouvel essai'), 'screen-lost hidden');
  const full = button(tr('Plein écran'), () => document.documentElement.requestFullscreen?.().catch(() => {}));
  strip.append(who, next, lost, full);
  document.getElementById('map-canvas-container').append(strip);

  const FOLLOW_VIEW = 700; // côté montré autour du pion suivi, soit 14 cases
  const followed = () => {
    const tokens = tacticalMapState.tokens || [];
    return frame.follow === 'turn' ? tacticalMapState.currentTurn && tokens.find(token => isTurnOfToken(tacticalMapState.currentTurn, token)) : tokens.find(token => token.id === frame.follow);
  };
  /** Cadre la zone demandée au plus grand, sans la couper ; sinon la carte entière. */
  window.fitScreenView = () => {
    const rect = mapCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const { w, h } = getMapWorldDimensions();
    let area = { x: 0, y: 0, w, h };
    if (frame?.follow) {
      const target = followed();
      // Hors de vue de la table : garder le cadre, sans révéler où il est passé.
      if (!target && cameraInitialized && followedScene === tacticalMapState.id) return;
      if (target) area = { x: target.x - FOLLOW_VIEW / 2, y: target.y - FOLLOW_VIEW / 2, w: FOLLOW_VIEW, h: FOLLOW_VIEW };
      followedScene = tacticalMapState.id;
    } else if (frame && frame.sceneId === tacticalMapState.id) area = frame;
    mapCamera.zoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, Math.min(rect.width / area.w, rect.height / area.h)));
    mapCamera.x = rect.width / 2 - (area.x + area.w / 2) * mapCamera.zoom;
    mapCamera.y = rect.height / 2 - (area.y + area.h / 2) * mapCamera.zoom;
    cameraInitialized = true;
    updateZoomDisplay();
    requestMapRender();
  };
  window.renderScreenTurn = () => {
    if (CURRENT_ROLE !== 'screen') return;
    if (frame?.follow && cameraInitialized) window.fitScreenView();
    const turn = tacticalMapState.currentTurn;
    const order = tacticalMapState.turnSystem?.turnOrder || [];
    const at = turn ? order.findIndex(entry => (entry.id ?? entry.slot) === (turn.id ?? turn.slot)) : -1;
    who.textContent = turn ? turn.name : tr.given(tacticalMapState.sceneName) || '';
    next.textContent = at < 0 ? '' : tr`Manche ${tacticalMapState.turnRound || turn.round || 1}${order.length > 1 ? tr`, ensuite ${order[(at + 1) % order.length].name}` : ''}`;
    strip.classList.toggle('is-turn', Boolean(turn));
  };
  /** Suite d'une entrée à la table, première ou après une coupure. */
  window.onJoined = result => {
    document.body.classList.remove('is-screen-loading');
    window.startGuide(result);
    if (CURRENT_ROLE !== 'screen') return;
    frame = result.frame || null;
    lost.classList.add('hidden');
    // Le lien ne porte plus de code et suffit à rouvrir l'écran après un redémarrage.
    history.replaceState(null, '', `/#${new URLSearchParams({ ecran: CURRENT_ROOM })}`);
    document.title = tr`${CURRENT_ROOM}, écran de table`;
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
    document.getElementById('username').value = tr('Écran');
    document.getElementById('campaign-invitation').value = link.get('invitation') || '';
    // Après DOMContentLoaded, où app.js prend en main ce formulaire
    window.addEventListener('DOMContentLoaded', () => document.getElementById('join-form').requestSubmit());
    sessionReady.catch(() => document.body.classList.remove('is-screen-loading'));
  }

  // --- Côté MJ -----------------------------------------------------------------
  const quick = document.getElementById('btn-frame-screen');
  const screens = () => tableMembers.filter(user => user.role === 'screen').length;
  let size = null; // dernière taille de la carte : elle est nulle quand un autre onglet est ouvert
  const viewOf = () => {
    const now = mapCanvas.getBoundingClientRect(), { x, y, zoom } = mapCamera;
    if (now.width > 0 && now.height > 0) size = { width: now.width, height: now.height };
    if (!size) throw new Error(tr('Ouvrez d’abord la carte.'));
    const rect = size;
    return { x: -x / zoom, y: -y / zoom, w: rect.width / zoom, h: rect.height / zoom };
  };
  const show = async data => {
    const { screens: count } = await emit('screen:frame', data);
    return count ? tr('L’écran suit ce cadrage.') : tr('Cadrage gardé : aucun écran n’est ouvert pour l’instant.');
  };
  window.frameTable = show;
  // Demandé depuis le téléphone du MJ : c'est la vue de cet ordinateur que la table doit voir.
  socket.on('screen:view_request', async () => {
    try { await show(viewOf()); } catch (error) { notify(error.message); }
  });
  window.frameScreen = async () => show(viewOf()).then(notify, error => notify(error.message));
  quick.addEventListener('click', window.frameScreen);
  window.addEventListener('campaign-options', () => quick.classList.toggle('hidden', !screens()));

  window.screenUI = () => {
    const onPhone = matchMedia('(max-width: 700px)').matches;
    const d = dialog(tr('Écran de table'));
    const here = button(tr('Ouvrir sur cet ordinateur'), () => window.open(`/#${new URLSearchParams({ ecran: CURRENT_ROOM })}`, 'ecran-de-table', 'popup,width=1280,height=720'));
    const frames = el('div', null, 'actions');
    if (onPhone) frames.append(button(tr('Garder la vue de l’ordinateur'), run(d.status, async () => { d.status.textContent = await show({ fromComputer: true }); })));
    frames.append(button(onPhone ? tr('Montrer la vue de ce téléphone') : tr('Montrer ma vue'), run(d.status, async () => { d.status.textContent = await show(viewOf()); })),
      button(tr('Montrer toute la carte'), run(d.status, async () => { d.status.textContent = await show({ whole: true }); })),
      button(tr('Suivre le combattant actif'), run(d.status, async () => { d.status.textContent = await show({ follow: 'turn' }); })));
    d.body.append(
      el('p', tr('Pour une télévision ou un projecteur : la carte seule, telle que la voit le groupe. Ni notes, ni pions cachés, ni messages.')),
      el('h3', tr('Ouvrir l’écran')), ...(onPhone ? [] : [el('p', tr('Déplacez la fenêtre sur le second écran, puis passez en plein écran.'), 'hint'), here]),
      button(tr('Lien pour un autre appareil'), () => { d.box.close(); window.inviteUI('screen'); }),
      el('h3', tr('Cadrage')), frames, el('p', tr`${onPhone ? '' : tr('Raccourci : Maj + E. ')}Pour suivre un pion précis, ouvrez sa fiche depuis l’ordre d’initiative ou l’onglet Diriger. Un changement de scène revient à la carte entière.`, 'hint'));
  };
  const entry = button(tr('Écran de table'), () => window.screenUI());
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Participants')).after(entry);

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
