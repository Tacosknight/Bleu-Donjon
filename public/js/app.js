/**
 * Bleu Donjon : socle du navigateur, chargé en premier.
 * Connexion, identité, rôle, réglages de la campagne, onglets et démarrage. Les autres scripts partagent sa portée.
 */

// Initialisation du client Socket.io (reste ouvert en permanence entre les vues SPA)
tr.page(document.body);
const socket = io({ autoConnect: false });
// Les refus du serveur arrivent en français : ils sont traduits ici, une fois pour toutes.
if (LANGUAGE !== 'fr') {
  const emitNow = socket.emit.bind(socket);
  socket.emit = (event, ...args) => {
    const answer = args.at(-1);
    if (typeof answer === 'function') args[args.length - 1] = (response, ...rest) => answer(response?.error ? { ...response, error: tr.server(response.error) } : response, ...rest);
    return emitNow(event, ...args);
  };
  // Les modèles livrés et les briques de sort sont partagés avec le serveur, donc écrits en français.
  for (const template of SheetRules.BUILTIN) {
    template.name = tr.given(template.name);
    for (const section of template.sections) {
      section.name = tr.given(section.name);
      for (const field of section.fields) field.label = tr.server(field.label);
    }
  }
  for (const bind of Object.values(SheetRules.BINDS)) bind.name = tr.given(bind.name);
  for (const names of [SheetRules.TYPES, SpellParts.FORMS, SpellParts.ENDINGS]) for (const key of Object.keys(names)) names[key] = tr.given(names[key]);
  for (const kind of Object.keys(SheetRules.WORN)) SheetRules.WORN[kind] = tr.given(SheetRules.WORN[kind]);
  for (const matter of Object.values(SpellParts.MATTERS)) matter.name = matter.en || tr.given(matter.name);
  for (const [, spells] of SpellParts.PRESETS) for (const preset of spells) preset.name = preset.en || tr.given(preset.name);
}

/** Identifiant unique, y compris en HTTP sur le réseau local où crypto.randomUUID n'existe pas. */
function newOperationId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
let CURRENT_EPOCH = null;
// Ouvert par le QR code du MJ : #appareil=code. devices-ui.js demande l'accord, puis laisse la page continuer.
const PAIRING_CODE = new URLSearchParams(location.hash.slice(1)).get('appareil');
// Lien personnel d'un joueur qui revient par Internet : #retour=code (internet-ui.js).
const RETURN_CODE = new URLSearchParams(location.hash.slice(1)).get('retour');
let endPairing = null;
const pairingDone = PAIRING_CODE || RETURN_CODE ? new Promise((resolve) => { endPairing = resolve; }) : Promise.resolve();
// Le code personnel ne se redemande pas : il reste affichable, dans cet onglet, jusqu'à « C'est noté ».
const RECOVERY_KEY = 'vtt-recovery-code';
const recoveryStore = {
  get() { try { return sessionStorage.getItem(RECOVERY_KEY); } catch { return null; } },
  set(code) { try { sessionStorage.setItem(RECOVERY_KEY, code); } catch { /* stockage refusé : le code reste à l'écran */ } },
  clear() { try { sessionStorage.removeItem(RECOVERY_KEY); } catch { /* rien n'y était */ } }
};
function showRecoveryCode(value) {
  const notice = document.createElement('div');
  notice.className = 'recovery';
  notice.setAttribute('role', 'status');
  const label = document.createElement('p');
  label.textContent = tr('Notez ce code : il vous rend votre place à table depuis un autre appareil. Il ne sera plus affiché.');
  const code = document.createElement('input'); code.readOnly = true; code.value = value;
  code.setAttribute('aria-label', tr('Code personnel de récupération')); code.className = 'input';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'btn btn-s'; close.textContent = tr('C’est noté');
  close.addEventListener('click', () => { recoveryStore.clear(); notice.remove(); });
  notice.append(label, code, close); document.getElementById('recovery-slot').append(notice);
}
const sessionReady = pairingDone.then(() => fetch('/api/session', { credentials: 'same-origin' }))
  .then(r => r.json())
  .then(async status => {
    if (!status.authenticated) {
      const response = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const result = await response.json();
      if (!result.success) throw new Error(tr.server(result.error));
      // Identité neuve : un code gardé pour la précédente ne vaut plus rien.
      if (result.recoveryCode) recoveryStore.set(result.recoveryCode); else recoveryStore.clear();
      if (result.recoveryCode) showRecoveryCode(result.recoveryCode);
    } else if (recoveryStore.get()) showRecoveryCode(recoveryStore.get());
    // Les messages du serveur trouvent leurs écouteurs une fois tous les scripts chargés.
    if (document.readyState === 'loading') await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    socket.connect();
  }).catch(error => { notify(tr`Connexion personnelle impossible : ${error.message}`); throw error; });

// Configuration de la salle et rôle du client actuel (défini lors de la création / connexion)
let CURRENT_ROOM = null;
let CURRENT_ROLE = 'player';
let CURRENT_USER_NAME = '';
let myAssignedSlot = null;
let mySlots = [];              // tous mes héros ; myAssignedSlot est celui que je joue en ce moment
let myMemberId = null;
let amOwner = false;            // propriétaire de la campagne, et non co-MJ
let tableMembers = [];
// Réglages décidés par le MJ et appliqués par le serveur ; le client s'y aligne pour l'affichage.
let campaignSettings = { speedLimit: true, traps: true, damage: true, vision: true, hpBars: true, monsterHp: true, severalHeroes: false, movementPaused: false, sceneAmbience: true, moments: true, spells: true, approvals: true, turnActions: true, spoils: true, experience: true };
let customConditions = [];

function applyCampaignOptions(state) {
  if (state?.serverTime) window.onSoundClock(state.serverTime);
  if (state?.user?.memberId) myMemberId = state.user.memberId;
  if (Array.isArray(state?.room?.users)) tableMembers = state.room.users;
  if (typeof state?.owner === 'boolean') amOwner = state.owner;
  const { severalHeroes } = campaignSettings;
  if (state?.settings) campaignSettings = { ...campaignSettings, ...state.settings };
  if (severalHeroes !== campaignSettings.severalHeroes) updateForgeModeUI();
  if (Array.isArray(state?.customConditions)) customConditions = state.customConditions;
  window.dispatchEvent(new Event('campaign-options'));
}

/** Héros confiés à ce participant. Celui qu'il jouait reste choisi s'il l'a toujours. */
function setMySlots(slots) {
  mySlots = Array.isArray(slots) ? slots : [];
  if (!mySlots.includes(myAssignedSlot)) myAssignedSlot = mySlots[0] ?? null;
}

/** Choisit lequel de mes héros je joue : torche, renommage, centrage. */
function selectHero(slot) {
  if (!mySlots.includes(slot) || slot === myAssignedSlot) return;
  myAssignedSlot = slot;
  updateForgeModeUI();
  updateMapSettingsUI();
  updateTurnDisplay(tacticalMapState.currentTurn);
  requestMapRender();
}

/** Observateur ou écran de table : regarde sans agir, à travers les yeux du groupe. */
function isSpectator() {
  return CURRENT_ROLE === 'observer' || CURRENT_ROLE === 'screen';
}
const ROLE_LABELS = { mj: tr('MJ'), player: tr('Joueur'), observer: tr('Observateur'), screen: tr('Écran de table') };

// Ouvert par le lien d'un écran de table : #ecran=campagne
const SCREEN_VIEW = new URLSearchParams(location.hash.slice(1)).has('ecran');

/** Le tour actif est-il celui de ce héros (par emplacement) ? */
function isTurnOfSlot(turn, slot) {
  return Boolean(turn) && Number.isInteger(turn.slot) && turn.slot === Number(slot);
}

function isTurnOfToken(turn, token) {
  if (!turn || !token) return false;
  return token.type === 'player' ? isTurnOfSlot(turn, token.slot) : turn.type === 'monster' && turn.tokenId === token.id;
}

function isMyPlayerToken(token) {
  return token?.type === 'player' && mySlots.includes(token.slot);
}

// Cache local des personnages (pour pré-remplir la modale MJ)
const charactersCache = new Map();

// Éléments du DOM (Statut & Cartes)
const statusIndicator = document.getElementById('status-indicator');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');

// Éléments de la modale MJ
const editModal = document.getElementById('mj-edit-modal');
const editForm = document.getElementById('mj-edit-form');
const editSlotInput = document.getElementById('edit-slot');
const editNameInput = document.getElementById('edit-name');
const editClassInput = document.getElementById('edit-class');
const editHpInput = document.getElementById('edit-hp');
const editMaxHpInput = document.getElementById('edit-max-hp');
const editEnergyInput = document.getElementById('edit-energy');
const editMaxEnergyInput = document.getElementById('edit-max-energy');
const modalSlotLabel = document.getElementById('modal-char-slot-label');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnCancelModal = document.getElementById('btn-cancel-modal');

// Éléments du DOM (Taverne - Chat & Dés)
const tableLog = document.getElementById('table-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSenderInput = document.getElementById('chat-sender');
const diceTargetSelect = document.getElementById('dice-target-select');
const mjTargetContainer = document.getElementById('mj-target-container');

// Éléments de l'overlay de suspense de dés
const suspenseOverlay = document.getElementById('dice-suspense-overlay');
const overlaySender = document.getElementById('dice-overlay-sender');
const overlayIcon = document.getElementById('dice-overlay-icon');
const overlayVal = document.getElementById('dice-overlay-val');
const overlayVerdict = document.getElementById('dice-overlay-verdict');
const overlaySub = document.getElementById('dice-overlay-sub');
const appBody = document.getElementById('app-body') || document.body;

/**
 * Change la vue active sans recharger la page pour préserver la connexion Socket.io
 * @param {'home'|'create-char'|'team'|'tavern'|'map'} tabId 
 */
function switchView(tabId) {
  const stage = document.querySelector('.stage');
  if (stage && document.body.dataset.view !== tabId) stage.scrollTop = 0;
  // Tant qu'aucune table n'est rejointe, seul l'accueil est accessible
  if (tabId !== 'home' && !CURRENT_ROOM) {
    notify(tr('Rejoignez d’abord une table.'));
    return;
  }

  document.body.dataset.view = tabId;
  document.querySelectorAll('.spa-view').forEach((view) => {
    view.classList.toggle('hidden', view.id !== `view-${tabId}`);
  });
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    const isCurrent = tab.getAttribute('data-tab') === tabId;
    tab.classList.toggle('is-active', isCurrent);
    if (isCurrent) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });

  if (tabId !== 'create-char' && forgingAnother) { forgingAnother = false; updateForgeModeUI(); }
  if (tabId === 'create-char') fillForgeHolder();
  if (tabId === 'map') initOrRefreshTacticalMap();
  if (tabId === 'investigation') refreshInvestigationBoardUI();
  window.onViewChanged?.();
}

function setConnectionStatus(connected) {
  statusIndicator.classList.toggle('is-online', connected);
  statusIndicator.classList.toggle('is-offline', !connected);
  if (connected) statusText.textContent = CURRENT_ROOM && CURRENT_ROLE !== 'player' ? ROLE_LABELS[CURRENT_ROLE] : tr('Connecté');
  else statusText.textContent = tr('Déconnecté');
}

/**
 * Applique les restrictions d'interface :
 * - Tant qu'aucune salle n'est rejointe : les onglets Équipe, Taverne et Carte sont complètement masqués
 * - Quand une salle est rejointe : les onglets apparaissent
 * - Si l'utilisateur est Joueur : boutons +/- et crayon masqués
 */
function applyRolePermissions() {
  const isJoined = Boolean(CURRENT_ROOM);
  const isMJ = CURRENT_ROLE === 'mj';

  // Les classes de <body> pilotent la visibilité de tous les éléments .gm-only et .player-only
  document.body.classList.toggle('is-joined', isJoined);
  document.body.classList.toggle('is-gm', isJoined && isMJ);
  document.body.classList.toggle('is-spectator', isJoined && isSpectator());
  document.body.classList.toggle('is-screen', isJoined && CURRENT_ROLE === 'screen');

  if (chatInput) chatInput.placeholder = isSpectator() ? tr('Message') : tr('Message, ou /r 1d20+3');

  // Les outils de campagne (campaign-ui.js) suivent la visibilité de ce bouton
  document.getElementById('btn-save-room')?.classList.toggle('hidden', !(isJoined && isMJ));

  requestMapRender();
  updateForgeModeUI();
}

/** Message bref en bas de l'écran, à la place des alertes du navigateur */
function notify(message) {
  const stack = document.getElementById('toasts');
  if (!stack) return;
  const toast = document.createElement('p');
  toast.textContent = message;
  stack.append(toast);
  accent(toast, 'notice');
  while (stack.children.length > 3) stack.firstElementChild.remove();
  setTimeout(() => toast.remove(), 6000);
}

/** Met brièvement un élément en valeur (`feel-…` dans screens.css). Sans animation ou sans effets : rien. */
function accent(node, kind) {
  if (!node || !window.motionAllowed() || !(window.vttDisplay.feel().intensity > 0)) return;
  const name = `feel-${kind}`;
  node.classList.remove(name);
  void node.offsetWidth; // relance l'animation si elle était en cours
  node.classList.add(name);
  node.addEventListener('animationend', event => { if (event.target === node) node.classList.remove(name); });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[m]);
}

/** Onglets, filtres du journal de table et bouton d’enregistrement. */
function initNavigation() {
  // 1. Gestion des clics sur la barre de navigation SPA
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetTab = tab.getAttribute('data-tab');
      if (targetTab) switchView(targetTab);
    });
  });

  document.querySelectorAll('[data-log-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tableLog.classList.remove('only-chat', 'only-rolls');
      if (btn.dataset.logFilter) tableLog.classList.add(btn.dataset.logFilter);
      document.querySelectorAll('[data-log-filter]').forEach((other) => other.classList.toggle('is-active', other === btn));
      scrollChatToBottom();
    });
  });

  const createCampaign = document.getElementById('campaign-create');
  createCampaign?.addEventListener('change', () => {
    document.getElementById('btn-join').textContent = createCampaign.checked ? tr('Créer la table') : tr('Rejoindre la table');
  });

  // 1.1 Bouton Sauvegarder la Table pour le MJ
  const btnSaveRoom = document.getElementById('btn-save-room');
  if (btnSaveRoom) {
    btnSaveRoom.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      btnSaveRoom.textContent = tr('Enregistrement');
      socket.emit('room:save', { roomId: CURRENT_ROOM }, (res) => {
        if (res?.success) {
          btnSaveRoom.textContent = tr('Partie enregistrée');
          setTimeout(() => {
            btnSaveRoom.textContent = tr('Enregistrer la partie');
          }, 2500);
        } else {
          notify(tr`Erreur lors de la sauvegarde : ${res?.error || tr('Inconnue')}`);
          btnSaveRoom.textContent = tr('Enregistrer la partie');
        }
      });
    });
  }
}

// Tous les scripts sont alors chargés.
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initVitalsButtons();
  initChatUI();
  initHeroEditor();
  initHeroForge();
  initJoinForm();
  initInventoryUI();
  initTacticalMapUI();
  applyRolePermissions();
});
