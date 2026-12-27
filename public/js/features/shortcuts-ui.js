'use strict';

// Raccourcis clavier de la carte, et leur réglage.
// Partage la portée globale d'app.js.

/**
 * Vérifie si la vue Carte Tactique est actuellement active à l'écran
 */
function isTacticalMapActive() {
  const mapEl = document.getElementById('view-map');
  return Boolean(mapEl && !mapEl.classList.contains('hidden'));
}

/**
 * Vérifie si l'utilisateur est en train de saisir du texte dans un champ
 */
function isUserTyping() {
  const activeEl = document.activeElement;
  if (!activeEl) return false;
  const tag = activeEl.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl.isContentEditable;
}

/**
 * Vérifie si une fenêtre modale bloquante est actuellement ouverte à l'écran
 */
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  [...document.querySelectorAll('.modal:not(.hidden)')].pop()?.querySelector('[data-close]')?.click();
});

function isAnyModalOpen() {
  return Boolean(document.querySelector('.modal:not(.hidden), dialog[open]'));
}

/**
 * Affiche une brève notification discrète au centre du canvas lors de l'activation d'un raccourci
 */
let shortcutToastTimeout = null;
function showShortcutTriggerFeedback(actionName) {
  const toast = document.getElementById('hud-shortcut-toast');
  const toastText = document.getElementById('hud-shortcut-toast-text');
  if (!toast || !toastText) return;

  toastText.textContent = actionName;
  toast.classList.remove('hidden');
  toast.style.opacity = '1';

  if (shortcutToastTimeout) clearTimeout(shortcutToastTimeout);
  shortcutToastTimeout = setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 1200);
}

/**
 * Actionne (ouvre / ferme) la porte la plus proche du pion joueur (ou du centre de vue)
 */
function toggleNearestDoor() {
  const myToken = typeof getMyPlayerToken === 'function' ? getMyPlayerToken() : null;
  const canvas = document.getElementById('tactical-map-canvas');
  const rect = canvas?.getBoundingClientRect();
  const searchX = myToken ? myToken.x : ((rect ? rect.width / 2 : 600) - mapCamera.x) / mapCamera.zoom;
  const searchY = myToken ? myToken.y : ((rect ? rect.height / 2 : 600) - mapCamera.y) / mapCamera.zoom;

  const doors = (tacticalMapState.walls || []).filter((w) => w.wallType === 'door');
  if (doors.length === 0) {
    showShortcutTriggerFeedback(tr('Aucune porte sur la carte'));
    return;
  }

  let nearestDoor = null;
  let minDist = Infinity;
  for (const door of doors) {
    const dist = distToSegment(searchX, searchY, door.x1, door.y1, door.x2, door.y2);
    if (dist < minDist) {
      minDist = dist;
      nearestDoor = door;
    }
  }

  if (nearestDoor) {
    if (CURRENT_ROLE !== 'mj' && minDist > 120) {
      showShortcutTriggerFeedback(tr`Porte trop loin, à plus de ${formatDistance(120)}`);
      return;
    }
    if (CURRENT_ROLE !== 'mj' && nearestDoor.canPick) { window.pickLock({ doorId: nearestDoor.id }); return; }

    socket.emit('map:toggle_door', { roomId: CURRENT_ROOM, doorId: nearestDoor.id, role: CURRENT_ROLE }, (res) => {
      if (res?.success && res.door) {
        const idx = (tacticalMapState.walls || []).findIndex((w) => w.id === res.door.id);
        if (idx !== -1) tacticalMapState.walls[idx] = res.door;
        requestMapRender();
        showShortcutTriggerFeedback(res.door.isOpen ? tr('Porte ouverte') : tr('Porte fermée'));
      } else if (res?.locked) {
        showShortcutTriggerFeedback(tr('Porte verrouillée'));
      }
    });
  }
}

/**
 * Valide le tour du joueur ou passe au tour suivant (MJ)
 */
function finishMyTurnShortcut() {
  const btn = document.getElementById('btn-finish-my-turn');
  if (btn && !btn.disabled && btn.getClientRects().length) btn.click();
  else showShortcutTriggerFeedback(tr('Fin de tour indisponible'));
}

// Données exhaustives des raccourcis clavier pour Joueurs et MJ
const TACTICAL_SHORTCUTS = {
  player: [
    {
      category: tr('Pions et vue'),
      items: [
        { key: 'C', action: tr('Centrer la vue sur mon héros'), run: () => { const tok = getMyPlayerToken(); tok ? centerCameraOnToken(tok) : centerMapCamera(); } },
        { key: 'V', action: tr('Déplacer les pions'), run: () => setMapTool('select') },
        { key: 'O', action: tr('Déplacer la vue'), run: () => setMapTool('pan') },
        { key: '+', action: tr('Zoom avant'), run: () => setZoom(mapCamera.zoom * 1.2) },
        { key: '-', action: tr('Zoom arrière'), run: () => setZoom(mapCamera.zoom / 1.2) },
        { key: '0', action: tr('Zoom à 100 %'), run: () => setZoom(1) },
        { key: 'Shift + L', action: tr('Lister les pions et objets visibles'), run: () => document.getElementById('btn-token-list')?.click() },
      ]
    },
    {
      category: tr('Actions'),
      items: [
        { key: 'T', action: tr('Allumer ou éteindre ma torche'), run: () => document.getElementById('btn-toggle-my-torch')?.click() },
        { key: 'E', action: tr('Ouvrir ou fermer la porte proche'), run: () => toggleNearestDoor() },
        { key: 'M', action: tr('Mesurer une distance'), run: () => setMapTool('measure') },
        { key: 'Q', action: tr('Dessiner à la craie'), run: () => setMapTool('chalk') },
        { key: 'Shift + Q', action: tr('Gommer un trait'), run: () => setMapTool('chalk-eraser') },
        { key: 'I', action: tr('Signaler un point'), run: () => setMapTool('ping') },
        { key: 'P', action: tr('Finir mon tour'), run: () => finishMyTurnShortcut() },
      ]
    }
  ],
  mj: [
    {
      category: tr('Murs et portes'),
      items: [
        { key: 'W', action: tr('Tracer un mur'), run: () => setMapTool('wall') },
        { key: 'D', action: tr('Poser une porte'), run: () => setMapTool('door') },
        { key: 'G', action: tr('Tracer un gouffre'), run: () => setMapTool('chasm') },
        { key: 'X', action: tr('Retirer un segment'), run: () => setMapTool('wall-delete') },
        { key: 'Shift + W', action: tr('Poser une fenêtre'), run: () => setMapTool('window') },
      ]
    },
    {
      category: tr('Lumière et brouillard'),
      items: [
        { key: 'L', action: tr('Poser un brasero'), run: () => setMapTool('light') },
        { key: 'N', action: tr('Passer du jour à la nuit'), run: () => document.getElementById('btn-toggle-day-night')?.click() },
        { key: 'F', action: tr('Brouillard : rectangle'), run: () => setMapTool('fog-rect') },
        { key: 'H', action: tr('Brouillard : cercle'), run: () => setMapTool('fog-circle') },
        { key: 'Shift + F', action: tr('Recouvrir toute la carte'), run: () => document.getElementById('btn-reset-fog')?.click() },
        { key: 'Shift + H', action: tr('Brouillard : polygone'), run: () => setMapTool('fog-poly') },
        { key: 'J', action: tr('Brouillard : révéler ou masquer'), run: () => { setFogHides(!fogHides); if (!mapActiveTool.startsWith('fog-')) setMapTool('fog-rect'); } },
      ]
    },
    {
      category: tr('Terrains et dangers'),
      items: [
        { key: '1', action: tr('Marais'), run: () => setMapTool('zone-swamp') },
        { key: '2', action: tr('Eau profonde'), run: () => setMapTool('zone-water') },
        { key: '3', action: tr('Gravats'), run: () => setMapTool('zone-rubble') },
        { key: '4', action: tr('Toiles d\'araignée'), run: () => setMapTool('zone-web') },
        { key: '5', action: tr('Flammes'), run: () => setMapTool('zone-fire') },
        { key: '6', action: tr('Poison'), run: () => setMapTool('zone-poison') },
        { key: '7', action: tr('Acide'), run: () => setMapTool('zone-acid') },
        { key: '8', action: tr('Retirer une zone'), run: () => setMapTool('zone-delete') },
        { key: '9', action: tr('Déclencheur'), run: () => setMapTool('zone-trigger') },
      ]
    },
    {
      category: tr('Pièges et secrets'),
      items: [
        { key: 'Shift + 1', action: tr('Poser une fosse'), run: () => setMapTool('trap-pit') },
        { key: 'Shift + 2', action: tr('Poser des mâchoires'), run: () => setMapTool('trap-snare') },
        { key: 'Shift + 3', action: tr('Poser des fléchettes'), run: () => setMapTool('trap-poison-dart') },
        { key: 'Shift + 4', action: tr('Poser un passage secret'), run: () => setMapTool('trap-secret-passage') },
        { key: 'Shift + 5', action: tr('Retirer un piège'), run: () => setMapTool('trap-delete') },
        { key: 'K', action: tr('Gérer les pièges'), run: () => document.getElementById('btn-open-traps-modal')?.click() },
      ]
    },
    {
      category: tr('Scènes, pions et tours'),
      items: [
        { key: 'S', action: tr('Gérer les scènes'), run: () => document.getElementById('btn-open-scene-manager')?.click() },
        { key: 'Shift + T', action: tr('Poser un passage'), run: () => setMapTool('teleport') },
        { key: 'Shift + X', action: tr('Retirer un passage'), run: () => setMapTool('teleport-delete') },
        { key: 'B', action: tr('Ajouter un monstre ou un PNJ'), run: () => document.getElementById('btn-open-monster-modal')?.click() },
        { key: 'Shift + B', action: tr('Placer un héros'), run: () => document.getElementById('btn-open-player-tokens-modal')?.click() },
        { key: 'A', action: tr('États des pions'), run: () => document.getElementById('btn-open-conditions-modal')?.click() },
        { key: 'R', action: tr('Tour suivant'), run: () => document.getElementById('btn-next-turn')?.click() },
        { key: 'Shift + R', action: tr('Lancer l’initiative'), run: () => document.getElementById('btn-roll-initiative')?.click() },
        { key: 'Shift + E', action: tr('Montrer ma vue sur l’écran de table'), run: () => window.frameScreen() },
        { key: 'Shift + S', action: tr('Choisir plusieurs pions'), run: () => setMapTool('group') },
      ]
    },
    {
      category: tr('Objets et PNJ'),
      items: [
        { key: 'Shift + O', action: tr('Poser un objet'), run: () => setMapTool('prop') },
        { key: 'Shift + P', action: tr('Rédiger une fiche d\'objet'), run: () => document.getElementById('btn-open-prop-modal')?.click() },
        { key: 'Shift + D', action: tr('Retirer un objet'), run: () => setMapTool('prop-delete') },
      ]
    }
  ]
};

// Les codes physiques rendent les chiffres utilisables sur AZERTY et QWERTY.
const SHORTCUT_STORAGE_KEY = 'tactical-shortcuts-v1';
const shortcutItems = Object.entries(TACTICAL_SHORTCUTS).flatMap(([role, sections]) =>
  sections.flatMap((section, sectionIndex) => section.items.map((item, index) => {
    item.id = `${role}.${sectionIndex}.${index}`;
    item.role = role;
    const parts = item.key.split(' + ');
    const key = parts[parts.length - 1];
    item.defaultBinding = { code: /^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : key === '+' ? 'Equal' : 'Minus', shift: parts.length > 1 };
    return item;
  }))
);
let shortcutBindings = {};
let shortcutCapture = null;
try {
  const saved = JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY) || 'null');
  if (saved?.version === 1 && saved.bindings && typeof saved.bindings === 'object') shortcutBindings = saved.bindings;
} catch (_) { /* Stockage indisponible ou invalide : valeurs par défaut. */ }
function shortcutBinding(item) {
  const binding = shortcutBindings[item.id];
  return binding && typeof binding.code === 'string' && typeof binding.shift === 'boolean' ? binding : item.defaultBinding;
}
function shortcutLabel(binding) {
  const name = binding.code.replace(/^Key/, '').replace(/^Digit/, '').replace('Equal', '+').replace('Minus', '-').replace('Space', tr('Espace'));
  return `${binding.shift ? tr('Maj + ') : ''}${name}`;
}
function shortcutSave() {
  try { localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify({ version: 1, bindings: shortcutBindings })); }
  catch (_) { showShortcutTriggerFeedback(tr('Stockage local indisponible')); }
}

/**
 * Construit et actualise le contenu du volet ancré des raccourcis
 */
function renderTacticalShortcutsPanel(tab = 'player') {
  if (shortcutCapture) { shortcutCapture.abort(); shortcutCapture = null; }
  document.querySelectorAll('[data-shortcut]').forEach((hint) => {
    const item = shortcutItems.find((entry) => entry.id === hint.dataset.shortcut);
    if (item) hint.textContent = shortcutLabel(shortcutBinding(item));
  });
  const container = document.getElementById('shortcuts-list-container');
  if (!container) return;
  document.getElementById('tab-shortcuts-player')?.classList.toggle('is-active', tab === 'player');
  document.getElementById('tab-shortcuts-mj')?.classList.toggle('is-active', tab === 'mj');

  const sections = TACTICAL_SHORTCUTS[tab] || [];
  container.innerHTML = '';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'link';
  reset.textContent = tr('Rétablir les raccourcis d\'origine');
  reset.addEventListener('click', () => { shortcutBindings = {}; shortcutSave(); renderTacticalShortcutsPanel(tab); });
  container.appendChild(reset);

  sections.forEach((sec) => {
    const secEl = document.createElement('section');

    const header = document.createElement('h4');
    header.textContent = sec.category;
    secEl.appendChild(header);

    const list = document.createElement('div');

    sec.items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'shortcut';
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = item.action;
      action.disabled = item.role === 'mj' && CURRENT_ROLE !== 'mj';
      action.addEventListener('click', () => { item.run(); });
      const binding = document.createElement('button');
      binding.type = 'button';
      binding.textContent = shortcutLabel(shortcutBinding(item));
      binding.setAttribute('aria-label', tr`Modifier le raccourci : ${item.action}`);
      binding.addEventListener('click', () => {
        if (shortcutCapture) shortcutCapture.abort();
        shortcutCapture = new AbortController();
        binding.textContent = tr('Appuyez sur une touche, Échap annule');
        const capture = (e) => {
          e.preventDefault(); e.stopImmediatePropagation();
          if (e.key === 'Escape') { renderTacticalShortcutsPanel(tab); return; }
          if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || !/^(Key[A-Z]|Digit[0-9]|Equal|Minus|Space|Numpad[0-9]|NumpadAdd|NumpadSubtract)$/.test(e.code)) {
            binding.textContent = tr('Touche invalide, réessayez');
            window.addEventListener('keydown', capture, { capture: true, once: true, signal: shortcutCapture.signal });
            return;
          }
          const next = { code: e.code, shift: e.shiftKey };
          const conflict = shortcutItems.find((other) => other !== item && (other.role === item.role || other.role === 'player' || item.role === 'player') && shortcutBinding(other).code === next.code && shortcutBinding(other).shift === next.shift);
          if (conflict) {
            binding.textContent = tr`Conflit : ${conflict.action}`;
            window.addEventListener('keydown', capture, { capture: true, once: true, signal: shortcutCapture.signal });
            return;
          }
          shortcutBindings[item.id] = next;
          shortcutSave();
          renderTacticalShortcutsPanel(tab);
        };
        window.addEventListener('keydown', capture, { capture: true, once: true, signal: shortcutCapture.signal });
      });
      row.append(action, binding);

      list.appendChild(row);
    });

    secEl.appendChild(list);
    container.appendChild(secEl);
  });
}

/**
 * Initialise le panneau ancré des raccourcis et le gestionnaire global d'événements clavier
 */
function initTacticalShortcutsUI() {
  const panel = document.getElementById('tactical-shortcuts-panel');
  const btnToggle = document.getElementById('btn-toggle-shortcuts-panel');
  const btnClose = document.getElementById('btn-close-shortcuts-panel');

  const tabPlayer = document.getElementById('tab-shortcuts-player');
  const tabMj = document.getElementById('tab-shortcuts-mj');

  let currentTab = CURRENT_ROLE === 'mj' ? 'mj' : 'player';

  const setPanelOpen = (isOpen) => {
    panel?.classList.toggle('open', isOpen);
    btnToggle?.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) renderTacticalShortcutsPanel(currentTab);
    else if (shortcutCapture) { shortcutCapture.abort(); shortcutCapture = null; }
  };

  btnToggle?.addEventListener('click', () => setPanelOpen(!panel?.classList.contains('open')));
  btnClose?.addEventListener('click', () => { setPanelOpen(false); btnToggle?.focus(); });

  // Éviter que les clics dans le panneau n'interagissent avec le canvas sous-jacent
  if (panel) {
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  if (tabPlayer) {
    tabPlayer.addEventListener('click', () => {
      currentTab = 'player';
      renderTacticalShortcutsPanel('player');
    });
  }

  if (tabMj) {
    tabMj.addEventListener('click', () => {
      currentTab = 'mj';
      renderTacticalShortcutsPanel('mj');
    });
  }

  renderTacticalShortcutsPanel(currentTab);

  window.addEventListener('keydown', (e) => {
    if (!isTacticalMapActive() || isUserTyping() || isAnyModalOpen() || e.isComposing || e.keyCode === 229 || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    if (handleFogPolygonKey(e.key)) { e.preventDefault(); return; }
    // Ne pas intercepter la navigation ou l'activation d'un contrôle focalisé.
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.closest('button, a, [role="button"]')) return;
    const item = shortcutItems.find((entry) => {
      const binding = shortcutBinding(entry);
      if (isSpectator() && !entry.id.startsWith('player.0.')) return false; // la vue seulement
      return (entry.role === 'player' || CURRENT_ROLE === 'mj') && binding.code === e.code && binding.shift === e.shiftKey;
    });
    if (!item) return;
    e.preventDefault();
    item.run();
  });
}
