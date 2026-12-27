'use strict';

// Partie d'exemple : le bouton de l'accueil, puis un guide qui montre au MJ six gestes utiles.
// Une étape se coche quand le geste est fait, dans l'ordre que l'on veut.
(() => {
  const { el, button } = window.VttUI;

  // --- Accueil -------------------------------------------------------------------------
  const tryIt = document.getElementById('btn-example'), lobby = document.getElementById('lobby-status');
  // Une personne invitée ou un écran de table vient pour une partie précise.
  if (SCREEN_VIEW || document.getElementById('campaign-invitation').value) document.getElementById('example-offer').classList.add('hidden');
  tryIt.addEventListener('click', async () => {
    const username = document.getElementById('username'), create = document.getElementById('campaign-create');
    tryIt.disabled = true;
    lobby.classList.remove('is-error');
    lobby.textContent = tr('Préparation du donjon');
    try {
      await sessionReady;
      if (!socket.connected) await new Promise(resolve => socket.once('connect', resolve));
      const { success, roomId, error } = await new Promise(resolve => socket.emit('room:create_example', { language: LANGUAGE }, resolve));
      if (!success) throw new Error(tr.server(error));
      document.getElementById('roomId').value = roomId;
      document.getElementById('campaign-invitation').value = '';
      create.checked = false;
      create.dispatchEvent(new Event('change'));
      if (!username.value.trim()) username.value = tr('MJ');
      document.getElementById('join-form').requestSubmit();
    } catch (error) {
      lobby.classList.add('is-error');
      lobby.textContent = error.message;
    } finally { tryIt.disabled = false; }
  });

  // --- Guide ---------------------------------------------------------------------------
  let example = null, state = null, lit = null;
  const ally = () => (tacticalMapState.tokens || []).find(token => token.id === example.tokenId);
  const door = () => (tacticalMapState.walls || []).filter(wall => wall.wallType === 'door').sort((a, b) => Math.hypot(a.x1 - example.x, a.y1 - example.y) - Math.hypot(b.x1 - example.x, b.y1 - example.y))[0];
  const point = ({ x, y }) => { window.showTable(false); switchView('map'); setMapTool('select'); centerCameraOnToken({ x, y }); addMapPing(x, y); };
  /** Entoure une commande jusqu'à ce que l'étape soit faite. */
  const light = node => {
    lit?.classList.remove('is-guided');
    lit = node;
    if (!node) return;
    node.classList.add('is-guided');
    node.scrollIntoView({ block: 'nearest' });
    node.focus({ preventScroll: true });
  };
  const inTable = id => { document.body.classList.remove('dock-closed'); window.showTable(true); light(document.getElementById(id)); };

  const STEPS = [
    { id: 'move', title: tr('Déplacez Mira'), text: tr('Glissez son pion vert dans la salle.'), show: () => point(ally() || example),
      done: () => { const token = ally(); return Boolean(token) && (token.x !== example.x || token.y !== example.y); } },
    { id: 'door', title: tr('Ouvrez une porte'), text: tr('Cliquez sur une porte de l’entrée. Les joueurs verront ce qu’il y a derrière.'), show: () => { const { x1, x2, y1, y2 } = door(); point({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }); },
      done: () => (tacticalMapState.walls || []).some(wall => wall.wallType === 'door' && wall.isOpen) },
    { id: 'dice', title: tr('Lancez un dé'), text: tr('Choisissez un dé dans le panneau de table. Son résultat s’affiche pour tous.'), show: () => { inTable('quick-dice-bar'); document.querySelector('#quick-dice-bar button').focus({ preventScroll: true }); } },
    { id: 'fight', title: tr('Lancez un combat'), text: tr('« Lancer l’initiative » range les créatures par ordre de jeu.'), show: () => inTable('btn-roll-initiative'), done: () => Boolean(tacticalMapState.currentTurn) },
    { id: 'table', title: tr('Tirez un butin'), text: tr('Ouvrez « Butin du donjon » et tirez. Vous seul voyez le résultat, sauf si vous le montrez.'), show: () => window.tablesUI(), action: tr('Ouvrir les tables') },
    { id: 'invite', title: tr('Invitez vos joueurs'), text: tr('Un lien par personne. Il marche une fois, pendant 24 heures.'), show: () => { window.inviteUI(); }, action: tr('Inviter') }
  ];

  const panel = el('section', null, 'guide hidden');
  panel.setAttribute('aria-label', tr('Guide du MJ'));
  document.getElementById('map-canvas-container').append(panel);
  const storeKey = () => `guide:${CURRENT_ROOM}`;
  const save = () => { try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch { /* le guide reprendra du début */ } };
  const load = () => {
    try { const saved = JSON.parse(localStorage.getItem(storeKey())); if (Array.isArray(saved?.done)) return { done: saved.done, closed: saved.closed === true }; } catch { /* rien de gardé */ }
    return { done: [], closed: false };
  };
  const primary = node => { node.classList.add('btn-primary'); return node; };
  const setClosed = closed => { state.closed = closed; light(null); save(); draw(); };

  let drawn = '';
  function draw() {
    const visible = Boolean(example && state) && CURRENT_ROLE === 'mj' && !state.closed;
    panel.classList.toggle('hidden', !visible);
    entry.classList.toggle('hidden', !example || CURRENT_ROLE !== 'mj');
    if (!visible) { drawn = ''; return; }
    const at = STEPS.findIndex(({ id }) => !state.done.includes(id)), step = STEPS[at], signature = `${CURRENT_ROOM} ${at}`;
    if (signature === drawn) return;
    const focused = panel.contains(document.activeElement);
    drawn = signature;
    const count = el('p', step ? tr`Étape ${at + 1} sur ${STEPS.length}` : tr('Guide terminé'), 'guide-count');
    const words = el('div');
    words.setAttribute('role', 'status');
    const actions = el('div', null, 'actions');
    if (step) {
      words.append(count, el('h2', step.title), el('p', step.text));
      actions.append(primary(button(step.action || tr('Montrer'), step.show)), button(tr('Passer'), () => finish(step.id)));
    } else {
      words.append(count, el('h2', tr('La table est à vous')), el('p', tr('Le scénario complet vous attend dans le journal. Quand vos joueurs ont créé leur héros, placez leurs pions près de Mira.')));
      actions.append(primary(button(tr('Lire le scénario'), () => {
        const page = window.journalPages().find(item => !item.shared);
        if (page) window.openPage(page.id); else switchView('journal');
      })));
    }
    const close = button(tr('Fermer le guide'), () => setClosed(true));
    close.className = 'link';
    actions.append(close);
    panel.replaceChildren(words, actions);
    if (focused) actions.querySelector('button').focus({ preventScroll: true });
  }
  function finish(id) {
    if (!example || !state || CURRENT_ROLE !== 'mj' || state.closed || state.done.includes(id)) return;
    state.done.push(id);
    light(null);
    save();
    draw();
  }
  window.guideDone = finish;
  const check = () => {
    if (!example || CURRENT_ROLE !== 'mj') return draw();
    for (const { id, done } of STEPS) if (done?.()) finish(id);
    draw();
  };

  const entry = button(tr('Guide du MJ'), () => {
    drawn = '';
    window.showTable(false);
    switchView('map');
    setClosed(false);
    check();
  });
  entry.className = 'menu-item hidden';
  document.getElementById('campaign-menu-items').prepend(entry);

  window.startGuide = result => {
    example = result.example || null;
    state = example && load();
    drawn = '';
    draw();
  };
  socket.on('campaign:authoritative', check);
  socket.on('campaign:patch', check);
  socket.on('dice:result', () => finish('dice'));
  window.addEventListener('campaign-options', draw);
})();
