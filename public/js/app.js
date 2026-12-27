/**
 * Foundry Lite - Application Client SPA Temps Réel
 */

// Initialisation du client Socket.io (reste ouvert en permanence entre les vues SPA)
const socket = io({ autoConnect: false });

/** Identifiant unique, y compris en HTTP sur le réseau local où crypto.randomUUID n'existe pas. */
function newOperationId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
let CURRENT_EPOCH = null;
const sessionReady = fetch('/api/session', { credentials: 'same-origin' })
  .then(r => r.json())
  .then(async status => {
    if (!status.authenticated) {
      const response = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const result = await response.json();
      if (!result.success) throw new Error(result.error);
      if (result.recoveryCode) {
        const notice = document.createElement('div');
        notice.className = 'recovery';
        notice.setAttribute('role', 'status');
        const label = document.createElement('p');
        label.textContent = 'Notez ce code : il vous rend votre place à table depuis un autre appareil. Il ne sera plus affiché.';
        const code = document.createElement('input'); code.readOnly = true; code.value = result.recoveryCode;
        code.setAttribute('aria-label', 'Code personnel de récupération'); code.className = 'input';
        const close = document.createElement('button'); close.type = 'button'; close.className = 'btn btn-s'; close.textContent = 'C’est noté'; close.addEventListener('click', () => notice.remove());
        notice.append(label, code, close); document.getElementById('recovery-slot').append(notice);
      }
    }
    socket.connect();
  }).catch(error => { notify(`Connexion personnelle impossible : ${error.message}`); throw error; });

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
let campaignSettings = { speedLimit: true, traps: true, damage: true, vision: true, hpBars: true, monsterHp: true, severalHeroes: false, movementPaused: false };
let customConditions = [];

function applyCampaignOptions(state) {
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
const ROLE_LABELS = { mj: 'MJ', player: 'Joueur', observer: 'Observateur', screen: 'Écran de table' };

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

// ============================================================
// DONNÉES & LOGIQUE DE CRÉATION DE PERSONNAGE (MEDIEVAL RPG)
// ============================================================

const RPG_RACES = {
  humain: {
    id: 'humain',
    name: 'Humain',
    icon: '👤',
    tagline: 'Adaptable et résolu',
    description: 'Les humains excellent dans la polyvalence. Robuste adaptabilité face à toutes les épreuves.',
    hpMod: 2,
    energyMod: 2,
    passive: {
      name: 'Volonté Indomptable',
      description: 'Équilibré en toutes circonstances (+2 PV Max, +2 Énergie Max).'
    }
  },
  elfe: {
    id: 'elfe',
    name: 'Elfe',
    icon: '🧝',
    tagline: 'Grâce et affinité arcanique',
    description: 'Agilité surnaturelle et affinité mystique remarquable.',
    hpMod: -2,
    energyMod: 6,
    passive: {
      name: 'Grâce Arcanique',
      description: 'Canalise les énergies supérieures (+6 Énergie Max, -2 PV Max).'
    }
  },
  nain: {
    id: 'nain',
    name: 'Nain',
    icon: '🧔',
    tagline: 'Inébranlable comme le roc',
    description: 'Forgerons et guerriers coriaces forgés dans les entrailles rocheuses.',
    hpMod: 6,
    energyMod: -2,
    passive: {
      name: 'Cœur de Granit',
      description: 'Résistance physique légendaire (+6 PV Max, -2 Énergie Max).'
    }
  },
  'demi-orc': {
    id: 'demi-orc',
    name: 'Demi-Orc',
    icon: '🐗',
    tagline: 'Férocité sauvage et sang chaud',
    description: 'Force martiale brute capable d\'encaisser les pires chocs.',
    hpMod: 8,
    energyMod: -4,
    passive: {
      name: 'Fureur Sauvage',
      description: 'Dévoué à la puissance martiale brute (+8 PV Max, -4 Énergie Max).'
    }
  },
  halfelin: {
    id: 'halfelin',
    name: 'Halfelin',
    icon: '🍀',
    tagline: 'Chance insolente & esquive',
    description: 'Petits par la taille mais insaisissables et bénis des dieux de la fortune.',
    hpMod: -1,
    energyMod: 4,
    passive: {
      name: 'Chance Insolente',
      description: 'Évite le péril avec nonchalance (+4 Énergie Max, -1 PV Max).'
    }
  },
  drakeide: {
    id: 'drakeide',
    name: 'Drakéide',
    icon: '🐲',
    tagline: 'Lignée draconique fière',
    description: 'Écailles épaisses impénétrables et souffle destructeur intimidant.',
    hpMod: 4,
    energyMod: 0,
    passive: {
      name: 'Souffle Draconique',
      description: 'Écailles épaisses et aura intimidante (+4 PV Max).'
    }
  },
  tieffelin: {
    id: 'tieffelin',
    name: 'Tieffelin',
    icon: '😈',
    tagline: 'Filiation infernale & ruse',
    description: 'Puise dans les flammes des abîmes pour nourrir ses ressources spirituelles.',
    hpMod: 0,
    energyMod: 5,
    passive: {
      name: 'Héritage Infernal',
      description: 'Le feu des abîmes nourrit son esprit (+5 Énergie Max).'
    }
  },
  gnome: {
    id: 'gnome',
    name: 'Gnome',
    icon: '⚙️',
    tagline: 'Esprit ingénieux & vivacité',
    description: 'Inventeurs et illusionnistes perpétuels dotés d\'une vivacité d\'esprit hors pair.',
    hpMod: -3,
    energyMod: 7,
    passive: {
      name: 'Esprit Ingénieux',
      description: 'Vivacité mentale exceptionnelle (+7 Énergie Max, -3 PV Max).'
    }
  },
  gobelin: {
    id: 'gobelin',
    name: 'Gobelin',
    icon: '👺',
    tagline: 'Opportunisme & ruse fourbe',
    description: 'Survivant des ruines prompt à frapper en traître puis à fuir.',
    hpMod: -2,
    energyMod: 5,
    passive: {
      name: 'Fuite Agile',
      description: 'Réflexes d\'anguille forgés par le danger (+5 Énergie Max, -2 PV Max).'
    }
  },
  'demi-elfe': {
    id: 'demi-elfe',
    name: 'Demi-Elfe',
    icon: '🌿',
    tagline: 'Harmonie des deux mondes',
    description: 'Héritage mixte combinant la robustesse humaine et la finesse elfique.',
    hpMod: 1,
    energyMod: 3,
    passive: {
      name: 'Héritage Mixte',
      description: 'Combine constitution et grâce (+1 PV Max, +3 Énergie Max).'
    }
  }
};

const RPG_CLASSES = {
  guerrier: {
    id: 'guerrier',
    name: 'Guerrier',
    icon: '🛡️',
    tagline: 'Maître d\'armes et pilier de combat',
    baseHp: 28,
    baseEnergy: 10,
    role: 'Tank / Dégâts Physiques',
    classPassive: 'Second Souffle (Tenacité au corps-à-corps)'
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    icon: '🔮',
    tagline: 'Érudit des arts mystiques arcaniques',
    baseHp: 16,
    baseEnergy: 26,
    role: 'Dégâts Magiques / Contrôle',
    classPassive: 'Affinité Élémentaire (Sorts destructeurs)'
  },
  voleur: {
    id: 'voleur',
    name: 'Voleur',
    icon: '🗡️',
    tagline: 'Ombre mortelle et frappes chirurgicales',
    baseHp: 20,
    baseEnergy: 16,
    role: 'Dégâts Critiques / Furtivité',
    classPassive: 'Attaque Sournoise (Frappe dans l\'angle mort)'
  },
  clerc: {
    id: 'clerc',
    name: 'Clerc',
    icon: '☀️',
    tagline: 'Serviteur dévoué des puissances saintes',
    baseHp: 24,
    baseEnergy: 18,
    role: 'Soutien / Soins Divins',
    classPassive: 'Bénédiction Lumineuse (Prière protectrice)'
  },
  rodeur: {
    id: 'rodeur',
    name: 'Rôdeur',
    icon: '🏹',
    tagline: 'Traqueur infatigable des contrées sauvages',
    baseHp: 22,
    baseEnergy: 15,
    role: 'Dégâts à Distance / Pistage',
    classPassive: 'Œil du Faucon (Tir précis et pistage)'
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    icon: '⚔️',
    tagline: 'Champion en armure investi d\'un serment sacré',
    baseHp: 26,
    baseEnergy: 14,
    role: 'Tank Saint / Châtiment',
    classPassive: 'Châtiment Divin (Lame sacrée et aura)'
  }
};

const CLASS_STARTING_PACKAGES = {
  guerrier: [
    { name: 'Épée longue d\'acier trempé', type: 'item', icon: '🗡️' },
    { name: 'Potion de soin mineure', type: 'item', icon: '🧪' },
    { name: 'Second Souffle', type: 'spell', icon: '🛡️' }
  ],
  mage: [
    { name: 'Bâton de sorcier gravé', type: 'item', icon: '🪄' },
    { name: 'Fiole de mana concentrée', type: 'item', icon: '🧪' },
    { name: 'Boule de Feu', type: 'spell', icon: '🔥' }
  ],
  voleur: [
    { name: 'Dagues jumelles effilées', type: 'item', icon: '🗡️' },
    { name: 'Outils de crochetage complexes', type: 'item', icon: '🗝️' },
    { name: 'Attaque Sournoise', type: 'spell', icon: '👤' }
  ],
  clerc: [
    { name: 'Masse d\'armes sanctifiée', type: 'item', icon: '🔨' },
    { name: 'Symbole sacré en argent pur', type: 'item', icon: '✨' },
    { name: 'Prière de Guérison', type: 'spell', icon: '☀️' }
  ],
  rodeur: [
    { name: 'Arc long en if & carquois', type: 'item', icon: '🏹' },
    { name: 'Piège à loup en fer forgé', type: 'item', icon: '⛓️' },
    { name: 'Tir Précis Mortel', type: 'spell', icon: '🎯' }
  ],
  paladin: [
    { name: 'Espadon de justice éclatant', type: 'item', icon: '⚔️' },
    { name: 'Flasque d\'eau lustrale', type: 'item', icon: '🧪' },
    { name: 'Châtiment Radiant', type: 'spell', icon: '⚡' }
  ]
};

let currentSelectedRace = 'humain';
let currentSelectedClass = 'guerrier';

// ============================================================
// COULEURS DISTINCTIVES (JETON, FICHE, TAVERNE)
// ⚠️ La couleur JAUNE / OR (#facc15 / #eab308) est réservée au MJ
// ============================================================
const HERO_COLORS = [
  { id: 'red', name: 'Rouge', hex: '#ef4444' },
  { id: 'blue', name: 'Bleu', hex: '#3b82f6' },
  { id: 'emerald', name: 'Vert', hex: '#10b981' },
  { id: 'purple', name: 'Violet', hex: '#a855f7' },
  { id: 'orange', name: 'Orange', hex: '#f97316' },
  { id: 'cyan', name: 'Cyan', hex: '#06b6d4' },
  { id: 'rose', name: 'Rose', hex: '#f43f5e' }
];

let currentSelectedColor = HERO_COLORS[0].hex; // #ef4444 par défaut

// ============================================================
// ATTRIBUTS (FORCE, DEXTÉRITÉ, INTELLIGENCE, CHARISME) & TITRE
// ============================================================

const BASE_ATTRIBUTE = 8;
const MAX_ATTRIBUTE_POINT_BUY = 15;
const TOTAL_POINT_BUY_POINTS = 20;

let currentAttributeMode = 'point-buy'; // 'point-buy' | '3d6'
let currentAttributes = {
  force: 8,
  dexterite: 8,
  intelligence: 8,
  charisme: 8
};

function getForgedTitle() {
  const statusEl = document.getElementById('select-origin-status');
  const conceptEl = document.getElementById('select-origin-concept');
  const status = statusEl ? statusEl.value : 'Réfugié';
  const concept = conceptEl ? conceptEl.value : 'des cendres';
  return `${status} ${concept}`;
}

function calculatePointsRemaining() {
  const spent = Math.max(0, currentAttributes.force - BASE_ATTRIBUTE) +
                Math.max(0, currentAttributes.dexterite - BASE_ATTRIBUTE) +
                Math.max(0, currentAttributes.intelligence - BASE_ATTRIBUTE) +
                Math.max(0, currentAttributes.charisme - BASE_ATTRIBUTE);
  return Math.max(0, TOTAL_POINT_BUY_POINTS - spent);
}

function updateAttributesUI() {
  const pointsRemaining = calculatePointsRemaining();

  // Affichage des valeurs d'attributs
  ['force', 'dexterite', 'intelligence', 'charisme'].forEach((stat) => {
    const valEl = document.getElementById(`attr-val-${stat}`);
    if (valEl) valEl.textContent = currentAttributes[stat];

    // Mise à jour sur le parchemin
    const parchmentStatEl = document.getElementById(`parchment-stat-${stat}`);
    if (parchmentStatEl) parchmentStatEl.textContent = currentAttributes[stat];
  });

  // Compteur visuel de points
  const pointsLeftEl = document.getElementById('attr-points-left');
  if (pointsLeftEl) pointsLeftEl.textContent = pointsRemaining;

  const modeText = document.getElementById('attr-mode-badge');

  if (currentAttributeMode === 'random' || currentAttributeMode === '3d6') {
    if (modeText) modeText.textContent = 'Points tirés au hasard. Relancez, ou répartissez-les vous-même.';

    // Verrouillage de tous les boutons [+] et [-]
    document.querySelectorAll('.attr-btn-minus, .attr-btn-plus').forEach((btn) => {
      btn.disabled = true;
    });
  } else {
    if (modeText) modeText.textContent = 'De 8 à 15 par attribut. Les 20 points doivent être dépensés.';

    // Gestion de l'activation/désactivation des boutons
    ['force', 'dexterite', 'intelligence', 'charisme'].forEach((stat) => {
      const minusBtn = document.querySelector(`.attr-btn-minus[data-stat="${stat}"]`);
      const plusBtn = document.querySelector(`.attr-btn-plus[data-stat="${stat}"]`);

      if (minusBtn) {
        minusBtn.disabled = currentAttributes[stat] <= BASE_ATTRIBUTE;
      }
      if (plusBtn) {
        plusBtn.disabled = currentAttributes[stat] >= MAX_ATTRIBUTE_POINT_BUY || pointsRemaining <= 0;
      }
    });
  }
}

function signed(value) {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0';
}

/** Liste de choix exclusifs : une ligne par option, avec ses effets chiffrés */
function renderChoices(container, attribute, options, selectedId, onSelect) {
  if (!container) return;
  container.innerHTML = options.map((option) => `
    <button type="button" class="choice" data-${attribute}="${option.id}" aria-pressed="${option.id === selectedId}">
      ${Icons.html(option.icon)}
      <span><b>${escapeHtml(option.name)}</b>${option.note ? `<small>${escapeHtml(option.note)}</small>` : ''}</span>
      <span class="choice-hp">${option.hp} PV</span>
      <span class="choice-energy">${option.energy} én.</span>
    </button>`).join('');
  container.querySelectorAll('.choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.choice').forEach((other) => other.setAttribute('aria-pressed', String(other === btn)));
      onSelect(btn.getAttribute(`data-${attribute}`));
      updateCharacterPreview();
    });
  });
}

function initCharacterCreationUI() {
  renderChoices(document.getElementById('races-container'), 'race',
    Object.values(RPG_RACES).map((race) => ({ ...race, hp: signed(race.hpMod), energy: signed(race.energyMod) })),
    currentSelectedRace, (id) => { currentSelectedRace = id; });
  renderChoices(document.getElementById('classes-container'), 'class',
    Object.values(RPG_CLASSES).map((cls) => ({ ...cls, note: cls.role.replace(' / ', ', ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), hp: cls.baseHp, energy: cls.baseEnergy })),
    currentSelectedClass, (id) => { currentSelectedClass = id; });

  // Écouteurs pour les boutons [+] et [-] du Point Buy
  document.querySelectorAll('.attr-btn-minus').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (currentAttributeMode !== 'point-buy') return;
      const stat = btn.getAttribute('data-stat');
      if (stat && currentAttributes[stat] > BASE_ATTRIBUTE) {
        currentAttributes[stat]--;
        updateAttributesUI();
      }
    });
  });

  document.querySelectorAll('.attr-btn-plus').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (currentAttributeMode !== 'point-buy') return;
      const stat = btn.getAttribute('data-stat');
      const pointsLeft = calculatePointsRemaining();
      if (stat && pointsLeft > 0 && currentAttributes[stat] < MAX_ATTRIBUTE_POINT_BUY) {
        currentAttributes[stat]++;
        updateAttributesUI();
      }
    });
  });

  // Bouton Tirage Aléatoire (Option B - Serveur 20 points distribués)
  const btnRollStats = document.getElementById('btn-roll-stats');
  if (btnRollStats) {
    btnRollStats.addEventListener('click', () => {
      btnRollStats.disabled = true;
      socket.emit('char:roll_stats', (res) => {
        btnRollStats.disabled = false;
        if (res?.success && res.stats) {
          currentAttributeMode = 'random';
          currentAttributes.force = res.stats.force;
          currentAttributes.dexterite = res.stats.dexterite;
          currentAttributes.intelligence = res.stats.intelligence;
          currentAttributes.charisme = res.stats.charisme;
          updateAttributesUI();
        } else {
          notify('Échec de la génération des statistiques par le serveur.');
        }
      });
    });
  }

  // Bouton Réinitialiser / Revenir à Point Buy
  const btnResetPointBuy = document.getElementById('btn-reset-point-buy');
  if (btnResetPointBuy) {
    btnResetPointBuy.addEventListener('click', () => {
      currentAttributeMode = 'point-buy';
      currentAttributes = { force: 8, dexterite: 8, intelligence: 8, charisme: 8 };
      updateAttributesUI();
    });
  }

  // Listes déroulantes de l'Historique (Titre)
  const selectOriginStatus = document.getElementById('select-origin-status');
  const selectOriginConcept = document.getElementById('select-origin-concept');

  if (selectOriginStatus) {
    selectOriginStatus.addEventListener('change', updateCharacterPreview);
  }
  if (selectOriginConcept) {
    selectOriginConcept.addEventListener('change', updateCharacterPreview);
  }

  // Initialisation graphique des attributs
  updateAttributesUI();

  // Étape 6 : Initialisation de la sélection des Couleurs Héroïques (Le Jaune est interdit aux joueurs)
  renderColorPalette();
}

/**
 * Génère ou met à jour la palette de couleurs en verrouillant et grisant les couleurs déjà prises par d'autres héros
 */
function renderColorPalette() {
  const charColorsGrid = document.getElementById('char-colors-grid');
  if (!charColorsGrid) return;

  // Récupérer la liste des couleurs déjà prises par d'autres héros dans la salle
  const takenColors = new Set();
  charactersCache.forEach((char) => {
    // Une fiche qui m'est confiée mais reste à remplir garde sa couleur
    if (char?.color && (char.created || !mySlots.includes(Number(char.slot)))) takenColors.add(char.color.toLowerCase());
  });
  // Palette épuisée à grande table : le serveur accepte alors les couleurs partagées
  if (charactersCache.size >= HERO_COLORS.length) takenColors.clear();

  // Si la couleur actuellement sélectionnée est déjà prise par un autre joueur, basculer sur la première disponible
  if (takenColors.has(currentSelectedColor.toLowerCase())) {
    const firstAvailable = HERO_COLORS.find(c => !takenColors.has(c.hex.toLowerCase()));
    if (firstAvailable) {
      currentSelectedColor = firstAvailable.hex;
      const colorLabel = document.getElementById('selected-color-label');
      if (colorLabel) colorLabel.textContent = firstAvailable.name;
    }
  }

  charColorsGrid.innerHTML = HERO_COLORS.map(({ name, hex }) => {
    const isTaken = takenColors.has(hex.toLowerCase());
    const isSelected = hex === currentSelectedColor && !isTaken;
    const label = isTaken ? `${name}, déjà prise` : name;
    return `<button type="button" class="swatch-button color-select-btn${isSelected ? ' is-active' : ''}" data-color="${hex}" style="--hero: ${hex}" title="${label}" aria-label="${label}" aria-pressed="${isSelected}"${isTaken ? ' disabled' : ''}></button>`;
  }).join('');

  charColorsGrid.querySelectorAll('.color-select-btn:not([disabled])').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-color');
      if (hex) {
        currentSelectedColor = hex;
        renderColorPalette();
        const colorObj = HERO_COLORS.find(c => c.hex === hex);
        const colorLabel = document.getElementById('selected-color-label');
        if (colorLabel && colorObj) {
          colorLabel.textContent = colorObj.name;
        }
        updateCharacterPreview();
      }
    });
  });
}

function updateCharacterPreview() {
  const race = RPG_RACES[currentSelectedRace] || RPG_RACES.humain;
  const cls = RPG_CLASSES[currentSelectedClass] || RPG_CLASSES.guerrier;
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

  setText('parchment-name', document.getElementById('char-name-input')?.value.trim() || 'Sans nom');
  document.getElementById('parchment-sheet-card')?.style.setProperty('--hero', currentSelectedColor);
  setText('parchment-title', getForgedTitle());
  setText('parchment-archetype', `${race.name}, ${cls.name.toLowerCase()}`);
  setText('parchment-role', cls.role.replace(' / ', ', '));
  setText('parchment-hp', Math.max(10, cls.baseHp + race.hpMod));
  setText('parchment-hp-detail', `${cls.baseHp} ${cls.name.toLowerCase()}, ${signed(race.hpMod)} ${race.name.toLowerCase()}`);
  setText('parchment-energy', Math.max(4, cls.baseEnergy + race.energyMod));
  setText('parchment-energy-detail', `${cls.baseEnergy} ${cls.name.toLowerCase()}, ${signed(race.energyMod)} ${race.name.toLowerCase()}`);
  const abilities = document.getElementById('parchment-abilities');
  if (abilities) {
    abilities.innerHTML = [`${race.passive.name} (${race.passive.description})`, cls.classPassive]
      .map((text) => text.match(/^(.+?) \((.+)\)$/))
      .map(([, name, effect]) => `<li><b>${escapeHtml(name)}</b><small>${escapeHtml(effect)}</small></li>`).join('');
  }

  const startingPackage = document.getElementById('parchment-starting-package');
  if (startingPackage) {
    startingPackage.innerHTML = (CLASS_STARTING_PACKAGES[currentSelectedClass] || [])
      .map((item) => `<li>${Icons.html(item.icon)}<span>${escapeHtml(item.name)}</span>${item.type === 'spell' ? '<small>sort</small>' : ''}</li>`).join('');
  }

  // Synchronisation des statistiques d'attributs sur le parchemin
  updateAttributesUI();
}

// ============================================================
// 1. GESTION DE LA NAVIGATION SPA (Équipe, Taverne, Carte)
// ============================================================

/**
 * Change la vue active sans recharger la page pour préserver la connexion Socket.io
 * @param {'home'|'create-char'|'team'|'tavern'|'map'} tabId 
 */
function switchView(tabId) {
  const stage = document.querySelector('.stage');
  if (stage && document.body.dataset.view !== tabId) stage.scrollTop = 0;
  // Tant qu'aucune table n'est rejointe, seul l'accueil est accessible
  if (tabId !== 'home' && !CURRENT_ROOM) {
    notify('Rejoignez d’abord une table.');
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
  if (tabId === 'map') initOrRefreshTacticalMap();
  if (tabId === 'investigation') refreshInvestigationBoardUI();
}

// ============================================================
// 2. GESTION DU STATUT RÉSEAU
// ============================================================

function setConnectionStatus(connected) {
  statusIndicator.classList.toggle('is-online', connected);
  statusIndicator.classList.toggle('is-offline', !connected);
  if (connected) statusText.textContent = CURRENT_ROOM && CURRENT_ROLE !== 'player' ? ROLE_LABELS[CURRENT_ROLE] : 'Connecté';
  else statusText.textContent = 'Déconnecté';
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

  if (chatInput) chatInput.placeholder = isSpectator() ? 'Message' : 'Message, ou /r 1d20+3';

  // Les outils de campagne (campaign-ui.js) suivent la visibilité de ce bouton
  document.getElementById('btn-save-room')?.classList.toggle('hidden', !(isJoined && isMJ));

  requestMapRender();
  updateForgeModeUI();
}

/**
 * Configure la vue "Forge de Personnage" selon l'état du joueur :
 * - Si le joueur a déjà forgé son personnage : il ne peut QUE se renommer (étapes 2 à 6 masquées).
 * - L'onglet de navigation passe de "Forger Héros" à "Renommer Héros".
 * - Si le personnage n'est pas encore forgé : toutes les étapes de création sont accessibles.
 */
let forgingAnother = false;
function updateForgeModeUI() {
  const navTabForge = document.getElementById('nav-tab-forge');
  // Seuls les joueurs ont des héros à créer
  navTabForge?.classList.toggle('hidden', CURRENT_ROLE !== 'player');
  if (CURRENT_ROLE !== 'player') return;

  const myChar = getMyCharacter();
  const canForgeAnother = Boolean(myChar?.created) && campaignSettings.severalHeroes;
  if (!canForgeAnother) forgingAnother = false;
  const hasForgedChar = Boolean(myChar?.created) && !forgingAnother;
  const another = document.getElementById('btn-forge-another');
  another?.classList.toggle('hidden', !canForgeAnother);
  if (another) another.textContent = forgingAnother ? `Revenir à ${myChar.name}` : 'Créer un autre héros';

  if (navTabForge) navTabForge.textContent = hasForgedChar ? 'Renommer' : 'Créer un héros';
  document.getElementById('full-forge-steps')?.classList.toggle('hidden', hasForgedChar);
  document.querySelector('.create')?.classList.toggle('is-rename', hasForgedChar);
  document.getElementById('rename-notice-box')?.classList.toggle('hidden', !hasForgedChar);
  const submitBtn = document.getElementById('btn-forge-destiny');
  if (submitBtn) submitBtn.textContent = hasForgedChar ? 'Enregistrer le nom' : 'Créer le héros';
  const charNameInput = document.getElementById('char-name-input');
  if (hasForgedChar && charNameInput && myChar.name) charNameInput.value = myChar.name;
}

/**
 * Récupère le personnage du joueur connecté
 */
function getMyCharacter() {
  return charactersCache.get(myAssignedSlot) || null;
}

// ============================================================
// 3. GESTION DES FICHES DE PERSONNAGES ET INVENTAIRE
// ============================================================

/**
 * Compresse une image côté client via HTML5 Canvas (max 400x400px, WebP 0.8)
 * et l'envoie via POST /api/upload
 * @param {File|Blob} file 
 * @returns {Promise<string>} URL publique de l'image
 */
async function compressAndUploadImage(file) {
  if (!file) throw new Error('Aucun fichier image sélectionné.');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Erreur lors de la lecture du fichier image.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Le fichier sélectionné n\'est pas une image valide.'));
      img.onload = () => {
        // Redimensionnement proportionnel max 400x400px
        const maxDim = 400;
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        // Conversion en Blob WebP (qualité 0.8)
        canvas.toBlob(async (blob) => {
          if (!blob) {
            return reject(new Error('Échec de la conversion Canvas en WebP.'));
          }

          try {
            const formData = new FormData();
            formData.append('file', blob, 'item.webp');

            const res = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, {
              method: 'POST',
              body: formData
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
              throw new Error(data.error || 'Erreur lors de l\'upload de l\'image.');
            }

            const url = data.url || data.data?.url;
            resolve(url);
          } catch (uploadErr) {
            reject(uploadErr);
          }
        }, 'image/webp', 0.8);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Génère le HTML de la grille des objets de l'inventaire
 */
function renderInventoryItemsHTML(slot, inventory = []) {
  if (!inventory || inventory.length === 0) return '<li class="hint">Sac vide</li>';

  return inventory.map((item) => {
    const name = escapeHtml(item.name);
    const data = `data-slot="${slot}" data-item-id="${escapeHtml(item.id || '')}"`;
    const qty = item.qty || 1;
    return `
      <li class="item">
        ${item.imgUrl ? `<img src="${escapeHtml(item.imgUrl)}" alt="">` : Icons.html(item.icon || 'crate')}
        <div><b>${name}</b>${item.desc ? `<small>${escapeHtml(item.desc)}</small>` : ''}</div>
        <div class="stepper stepper-s">
          <button type="button" class="gm-only" data-action="change-item-qty" ${data} data-delta="-1" aria-label="Un de moins : ${name}">−</button>
          <output>${qty}</output>
          <button type="button" class="gm-only" data-action="change-item-qty" ${data} data-delta="1" aria-label="Un de plus : ${name}">+</button>
        </div>
        <button type="button" class="btn-icon btn-icon-s" data-action="remove-item" ${data} aria-label="Jeter : ${name}" title="Jeter">${Icons.html('close')}</button>
      </li>`;
  }).join('');
}

function percentOf(value, max) {
  return Math.max(0, Math.min(100, Math.round((value / max) * 100))) || 0;
}

function createCharacterCardHTML(char) {
  const current = tacticalMapState.currentTurn;
  const isTurn = Boolean(current && typeof current.slot === 'number' && Number(char.slot) === current.slot);
  const vital = (type, label, value, max, deltas) => `
    <div class="vital">
      <div class="vital-head"><span>${label}</span><b class="${type}-text">${value} / ${max}</b></div>
      <div class="gauge gauge-l"><div class="${type}-bar${type === 'energy' ? ' is-energy' : ''}" style="width: ${percentOf(value, max)}%"></div></div>
      <div class="segments gm-only" role="group" aria-label="${label} de ${escapeHtml(char.name)}">
        ${deltas.map((delta) => `<button type="button" data-action="vital-change" data-slot="${char.slot}" data-type="${type}" data-delta="${delta}">${signed(delta)}</button>`).join('')}
      </div>
    </div>`;
  const attributes = char.attributes || {};
  const stat = (label, key) => `<div><dt>${label}</dt><dd>${attributes[key] ?? 8}</dd></div>`;

  return `
    <article data-slot="${char.slot}" class="hero${isTurn ? ' is-turn' : ''}" style="--hero: ${escapeHtml(char.color || '#14242e')}">
      <div class="hero-id">
        <header>
          <span class="char-icon">${Icons.html(char.classIcon || char.raceIcon || 'pawn')}</span>
          <div>
            <h2 class="char-name">${escapeHtml(char.name)}</h2>
            <p>${char.title ? `${escapeHtml(char.title)}<br>` : ''}<span class="char-class">${escapeHtml([char.race, char.class].filter(Boolean).join(', '))}</span></p>
          </div>
          <button type="button" class="btn-icon gm-only" data-action="open-edit-modal" data-slot="${char.slot}" title="Modifier la fiche" aria-label="Modifier la fiche de ${escapeHtml(char.name)}">${Icons.html('pencil')}</button>
        </header>
        <dl class="stat-line">${stat('For', 'force')}${stat('Dex', 'dexterite')}${stat('Int', 'intelligence')}${stat('Cha', 'charisme')}</dl>
      </div>
      <div class="hero-vitals">
        ${vital('hp', 'Points de vie', char.hp, char.maxHp, [-5, -1, 1, 5])}
        ${vital('energy', 'Énergie', char.energy, char.maxEnergy, [-1, 1])}
        <p class="character-conditions"></p>
      </div>
      <div class="hero-bag">
        <div class="sub-head"><h3>Inventaire <span class="char-inv-count" data-slot="${char.slot}">${(char.inventory || []).length}</span></h3>
          <button type="button" class="btn btn-s gm-only" data-action="open-add-item-modal" data-slot="${char.slot}">Ajouter un objet</button></div>
        <ul class="char-inventory-grid" data-slot="${char.slot}">${renderInventoryItemsHTML(char.slot, char.inventory || [])}</ul>
      </div>
    </article>`;
}

/**
 * Met à jour complètement la grille des personnages affichés
 */
function updateCharactersGrid(characters = []) {
  charactersCache.clear();
  const grid = document.getElementById('characters-grid');
  if (!grid) return;

  if (!characters || characters.length === 0) {
    grid.innerHTML = `<p id="no-players-message" class="empty">${CURRENT_ROLE === 'mj' ? 'Aucun héros pour l’instant. Invitez vos joueurs depuis le menu Campagne.' : 'Aucun héros pour l’instant.'}</p>`;
    updateDiceTargetOptions([]);
    renderPartyList();
    return;
  }

  // Stocker dans le cache et générer les cartes
  let html = '';
  characters.forEach((char) => {
    charactersCache.set(Number(char.slot), char);
    html += createCharacterCardHTML(char);
  });
  grid.innerHTML = html;
  refreshCharacterConditions();

  // Si un tour est en cours, réactiver l'aura dorée sur la fiche concernée
  if (tacticalMapState.currentTurn) {
    updateTurnDisplay(tacticalMapState.currentTurn);
  }

  // Mettre à jour les options de cible pour le MJ
  updateDiceTargetOptions(characters);

  // Mettre à jour la palette de couleurs (grise les couleurs nouvellement choisies par d'autres joueurs)
  renderPartyList();
  renderColorPalette();

  // Mettre à jour le mode de la Forge de Personnage (Création complète vs Renommer uniquement)
  updateForgeModeUI();
}

// Les conditions proviennent uniquement des pions effectivement synchronisés.
function refreshCharacterConditions() {
  document.querySelectorAll('#characters-grid article[data-slot]').forEach((card) => {
    const slot = Number(card.dataset.slot);
    const token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && Number(t.slot) === slot);
    const display = card.querySelector('.character-conditions');
    const conditions = Array.isArray(token?.conditions) ? token.conditions.filter(Boolean) : [];
    display.textContent = conditions.map((c) => `${c.name || c.id}${typeof c.duration === 'number' ? `, ${c.duration} tour${c.duration > 1 ? 's' : ''}` : ''}`).join(' ; ');
  });
}

/**
 * Met à jour le menu déroulant des cibles de dé du MJ
 */
function updateDiceTargetOptions(characters = []) {
  if (!diceTargetSelect) return;
  const currentVal = diceTargetSelect.value;
  let optionsHTML = '<option value="all">Toute la table</option>';
  characters.forEach((char) => {
    optionsHTML += `<option value="${char.slot}">${escapeHtml(char.name)}</option>`;
  });
  diceTargetSelect.innerHTML = optionsHTML;
  if (diceTargetSelect.querySelector(`option[value="${currentVal}"]`)) {
    diceTargetSelect.value = currentVal;
  }
}

function renderCharacter(slot, char) {
  // Sauvegarde dans le cache local
  charactersCache.set(Number(slot), char);

  const card = document.querySelector(`article[data-slot="${slot}"]`);
  if (!card) {
    // Si la carte n'est pas encore rendue, on met à jour la liste complète
    const currentChars = Array.from(charactersCache.values());
    updateCharactersGrid(currentChars);
    return;
  }

  refreshCharacterConditions();
  renderPartyList();

  const setText = (selector, text) => { const el = card.querySelector(selector); if (el) el.textContent = text; };
  const setWidth = (selector, percent) => { const el = card.querySelector(selector); if (el) el.style.width = `${percent}%`; };

  card.style.setProperty('--hero', char.color || '#14242e');
  setText('.char-name', char.name);
  setText('.char-class', [char.race, char.class].filter(Boolean).join(', '));
  setText('.hp-text', `${char.hp} / ${char.maxHp}`);
  setWidth('.hp-bar', percentOf(char.hp, char.maxHp));
  setText('.energy-text', `${char.energy} / ${char.maxEnergy}`);
  setWidth('.energy-bar', percentOf(char.energy, char.maxEnergy));

  // Nom du héros dans la liste des cibles de dé du MJ
  const targetOption = diceTargetSelect?.querySelector(`option[value="${slot}"]`);
  if (targetOption) targetOption.textContent = char.name;

  if (Array.isArray(char.inventory)) {
    card.querySelector('.char-inventory-grid').innerHTML = renderInventoryItemsHTML(slot, char.inventory);
    setText('.char-inv-count', char.inventory.length);
  }
}

function emitVitalsUpdate(slot, hpChange = 0, energyChange = 0) {
  socket.emit('char:update_vitals', {
    roomId: CURRENT_ROOM,
    slot: Number(slot),
    hpChange: Number(hpChange),
    energyChange: Number(energyChange),
    role: CURRENT_ROLE
  });
}

// Valeurs affichées à l'ouverture de la fiche : le serveur refuse d'écraser un changement survenu depuis
let editExpect = null;

/**
 * Ouvre la modale d'édition MJ et pré-remplit les champs avec les données actuelles
 */
function openMjEditModal(slot) {
  const slotIndex = Number(slot);
  const char = charactersCache.get(slotIndex);
  if (!char) return;

  editSlotInput.value = slotIndex;
  modalSlotLabel.textContent = `${char.name}, ${char.class}`;

  editNameInput.value = char.name || '';
  editClassInput.value = char.class || '';
  editHpInput.value = char.hp;
  editMaxHpInput.value = char.maxHp;
  editEnergyInput.value = char.energy;
  editMaxEnergyInput.value = char.maxEnergy;

  editExpect = { name: char.name, class: char.class, hp: char.hp, maxHp: char.maxHp, energy: char.energy, maxEnergy: char.maxEnergy };
  editModal.classList.remove('hidden');
}

/**
 * Ferme la modale d'édition MJ
 */
function closeMjEditModal() {
  editModal.classList.add('hidden');
}

// ============================================================
// 4. GESTION DU CHAT ET DES DÉS (VUE TAVERNE)
// ============================================================

function getSenderName() {
  const name = chatSenderInput?.value?.trim();
  return name && name.length > 0 ? name : 'Aventurier';
}

function scrollChatToBottom() {
  if (tableLog) tableLog.scrollTop = tableLog.scrollHeight;
}

function formatTime(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  // Les messages d'une séance passée portent aussi leur date
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${time}`;
}

/** Message bref en bas de l'écran, à la place des alertes du navigateur */
function notify(message) {
  const stack = document.getElementById('toasts');
  if (!stack) return;
  const toast = document.createElement('p');
  toast.textContent = message;
  stack.append(toast);
  while (stack.children.length > 3) stack.firstElementChild.remove();
  setTimeout(() => toast.remove(), 6000);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[m]);
}

function appendLogEntry(entry) {
  tableLog.querySelector('.log-empty')?.remove();
  tableLog.appendChild(entry);
  scrollChatToBottom();
  window.trimChatLog?.();
}

function logEntryHead({ sender, color, isMJ, timestamp }, suffix = '') {
  return `
    <div class="entry-head msg-sender-header">
      <span class="swatch" style="--hero: ${isMJ ? 'var(--gm)' : escapeHtml(color || '#14242e')}"></span>
      <b class="msg-sender-name">${escapeHtml(sender)}</b>${suffix}
      <time>${formatTime(timestamp)}</time>
    </div>`;
}

function chatEntry({ sender, text, timestamp, color, isMJ, whisper, to, seq }) {
  const msgEl = document.createElement('div');
  msgEl.className = 'message';
  msgEl.setAttribute('data-sender', sender);
  msgEl.innerHTML = `${logEntryHead({ sender, color, isMJ, timestamp }, whisper ? `<span class="whisper-to">à ${escapeHtml(to)} seulement</span>` : '')}<p>${escapeHtml(text)}</p>`;
  if (seq) msgEl.dataset.seq = seq;
  return msgEl;
}
function appendChatMessage(message) { if (tableLog) appendLogEntry(chatEntry(message)); }

const ROLL_VISIBILITY_LABELS = { private: 'Lanceur et MJ seulement', blind: 'Caché au lanceur' };

/** Détail d'un jet ; les dés écartés apparaissent barrés. */
function diceDetailHTML(terms) {
  return terms.map((term, index) => {
    const sign = term.sign < 0 ? '− ' : (index ? '+ ' : '');
    if (!term.dice) return `${sign}${term.value}`;
    return sign + term.dice.map((die) => die.kept ? die.value : `<s title="Dé écarté">${die.value}</s>`).join(term.sign < 0 ? ' − ' : ' + ');
  }).join(' ');
}

function diceEntry(result) {
  const { sender, terms = [], total, target, isCriticalSuccess, isCriticalFailure, timestamp, color, isMJ } = result;
  const formula = escapeHtml(result.formula);
  const rollEl = document.createElement('div');
  rollEl.className = `roll${isCriticalSuccess ? ' is-crit' : ''}${isCriticalFailure ? ' is-fumble' : ''}`;
  const verdict = isCriticalSuccess ? '20 naturel, réussite critique' : isCriticalFailure ? '1 naturel, échec critique' : formula;
  const isPlain = terms.length === 1 && (!terms[0].dice || terms[0].dice.length === 1);
  const detail = isCriticalSuccess || isCriticalFailure || !isPlain ? diceDetailHTML(terms) : '';
  const secrecy = !result.blind && ROLL_VISIBILITY_LABELS[result.visibility];
  rollEl.innerHTML = `
    ${logEntryHead({ sender, color, isMJ, timestamp }, target ? `<span>pour ${escapeHtml(target.name)}</span>` : '')}
    <div class="roll-detail">${result.label ? `<b class="roll-label">${escapeHtml(result.label)}</b>` : ''}<b>${verdict}</b>${result.blind ? 'Seul le MJ connaît le résultat.' : detail}${secrecy ? `<small class="roll-secret">${secrecy}</small>` : ''}</div>
    ${result.blind ? '' : `<div class="roll-total">${total}</div>`}`;
  if (result.seq) rollEl.dataset.seq = result.seq;
  return rollEl;
}
function appendDiceResult(result) { if (tableLog) appendLogEntry(diceEntry(result)); }

/**
 * Déclenche l'animation de suspense au centre de l'écran lors du tirage de dé
 */
let suspenseTimeout = null;
let slotMachineInterval = null;

const DIE_SHAPES = {
  4: 'M21 3L40 37H2z',
  6: 'M5 5h32v32H5z',
  8: 'M21 1l18 20-18 20L3 21z',
  10: 'M21 1l19 15v9L21 41 2 25v-9z',
  12: 'M21 1l12 4 8 11v10l-8 11-12 4-12-4L1 26V16L9 5z',
  20: 'M21 1l18 10v20L21 41 3 31V11z',
  100: 'M21 2a19 19 0 1 0 .1 0z'
};

function triggerDiceSuspenseAnimation(dice) {
  // Le MJ doit rester réactif : l'animation est réservée aux joueurs
  if (CURRENT_ROLE === 'mj' || !suspenseOverlay || dice.blind) return;
  clearTimeout(suspenseTimeout);
  clearInterval(slotMachineInterval);

  const isD20 = Number.isInteger(dice.natural);
  const natural = isD20 ? dice.natural : dice.total;
  const sides = isD20 ? 20 : dice.sides || 20;

  overlaySender.textContent = `${dice.isMJ ? 'Le MJ' : dice.sender} lance ${dice.formula}${dice.target ? ` pour ${dice.target.name}` : ''}`;
  overlayIcon.setAttribute('d', DIE_SHAPES[sides] || DIE_SHAPES[20]);
  overlayVerdict.textContent = '';
  overlaySub.textContent = '';
  overlayVal.textContent = '';
  suspenseOverlay.className = `throw is-rolling is-d${sides}`;
  slotMachineInterval = setInterval(() => { overlayVal.textContent = Math.floor(Math.random() * sides) + 1; }, 65);

  suspenseTimeout = setTimeout(() => {
    clearInterval(slotMachineInterval);
    suspenseOverlay.classList.replace('is-rolling', 'is-landed');
    overlayVal.textContent = isD20 ? natural : dice.total;
    if (isD20) {
      overlayVerdict.textContent = natural === 1 ? 'Échec critique' : natural === 20 ? 'Réussite critique' : natural >= 10 ? 'Réussite' : 'Échec';
      suspenseOverlay.classList.toggle('is-fumble', natural === 1);
      suspenseOverlay.classList.toggle('is-crit', natural === 20);
      if (dice.total !== natural) overlaySub.textContent = `Total : ${dice.total}`;
    } else if (dice.rolls?.length > 1) {
      overlaySub.textContent = dice.rolls.join(' + ');
    }
    if (isD20 && natural === 20 && typeof confetti === 'function') {
      confetti({ particleCount: 140, spread: 100, startVelocity: 42, origin: { y: 0.5 }, colors: ['#1f5f8b', '#dce9ef', '#ffffff'], shapes: ['square'], disableForReducedMotion: true });
    }
    suspenseTimeout = setTimeout(() => suspenseOverlay.classList.add('hidden'), 3200);
  }, 2000);
}

function emitDiceRoll(formula, { visibility = window.diceVisibility?.() || 'public', label } = {}) {
  if (!formula) return;

  // Récupérer la cible sélectionnée par le MJ dans le combo box
  let target = null;
  if (diceTargetSelect && CURRENT_ROLE === 'mj') {
    const selectedVal = diceTargetSelect.value;
    if (selectedVal !== 'all') {
      const slotIndex = Number(selectedVal);
      const char = charactersCache.get(slotIndex);
      target = {
        slot: slotIndex,
        name: char ? char.name : 'un héros'
      };
    }
  }

  socket.emit('dice:roll', {
    roomId: CURRENT_ROOM,
    sender: getSenderName(),
    isMJ: CURRENT_ROLE === 'mj',
    target,
    visibility,
    label,
    formula: formula.trim()
  }, (res) => {
    if (res && !res.success) notify(res.error);
  });
}

// ============================================================
// 6. INITIALISATION DES INTERACTIONS UTILISATEURS
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  // 1. Gestion des clics sur la barre de navigation SPA
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetTab = tab.getAttribute('data-tab');
      if (targetTab) switchView(targetTab);
    });
  });

  // Panneau de table : ouvert par défaut sauf sur petit écran
  const btnToggleDock = document.getElementById('btn-toggle-dock');
  const setDockOpen = (isOpen) => {
    document.body.classList.toggle('dock-closed', !isOpen);
    btnToggleDock?.setAttribute('aria-expanded', String(isOpen));
  };
  btnToggleDock?.addEventListener('click', () => setDockOpen(document.body.classList.contains('dock-closed')));
  setDockOpen(window.innerWidth > 900);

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
    document.getElementById('btn-join').textContent = createCampaign.checked ? 'Créer la table' : 'Rejoindre la table';
  });

  // 1.1 Bouton Sauvegarder la Table pour le MJ
  const btnSaveRoom = document.getElementById('btn-save-room');
  if (btnSaveRoom) {
    btnSaveRoom.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      btnSaveRoom.textContent = 'Enregistrement';
      socket.emit('room:save', { roomId: CURRENT_ROOM }, (res) => {
        if (res?.success) {
          btnSaveRoom.textContent = 'Partie enregistrée';
          setTimeout(() => {
            btnSaveRoom.textContent = 'Enregistrer la partie';
          }, 2500);
        } else {
          notify(`Erreur lors de la sauvegarde : ${res?.error || 'Inconnue'}`);
          btnSaveRoom.textContent = 'Enregistrer la partie';
        }
      });
    });
  }

  // 2. Boutons +/- des jauges de personnages (Réservé au MJ)
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action="vital-change"]');
    if (!button) return;

    if (CURRENT_ROLE !== 'mj') {
      notify('Seul le MJ peut modifier les fiches.');
      return;
    }

    const slot = button.getAttribute('data-slot');
    const type = button.getAttribute('data-type');
    const delta = parseInt(button.getAttribute('data-delta'), 10);

    if (slot === null || isNaN(delta)) return;

    if (type === 'hp') {
      emitVitalsUpdate(slot, delta, 0);
    } else if (type === 'energy') {
      emitVitalsUpdate(slot, 0, delta);
    }
  });

  // 3. Boutons rapides de dés
  document.addEventListener('click', (event) => {
    const diceBtn = event.target.closest('button[data-quick-dice]');
    if (diceBtn) {
      emitDiceRoll(diceBtn.getAttribute('data-quick-dice'));
    }
  });

  // 4. Envoi du chat et détection des commandes /r ou /roll
  if (chatForm && chatInput) {
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;

      const rollMatch = text.match(/^\/(?:r|roll)\s+(.+)$/i);
      if (rollMatch) {
        emitDiceRoll(rollMatch[1].trim());
      } else {
        const whisper = window.resolveWhisper?.(text) || { text };
        if (whisper.error) {
          notify(whisper.error);
          return;
        }
        socket.emit('chat:message', {
          roomId: CURRENT_ROOM,
          sender: getSenderName(),
          text: whisper.text,
          whisperTo: whisper.to,
          color: CURRENT_ROLE === 'mj' ? '#facc15' : currentSelectedColor,
          isMJ: CURRENT_ROLE === 'mj'
        }, (res) => {
          if (res && !res.success) notify(res.error);
        });
      }

      chatInput.value = '';
      chatInput.focus();
    });
  }

  // 5. Ouverture de la modale MJ via le bouton crayon ✏️
  document.addEventListener('click', (event) => {
    const editBtn = event.target.closest('button[data-action="open-edit-modal"]');
    if (!editBtn) return;
    const slot = editBtn.getAttribute('data-slot');
    if (slot !== null) {
      openMjEditModal(slot);
    }
  });

  // Fermeture modale
  if (btnCloseModal) btnCloseModal.addEventListener('click', closeMjEditModal);
  if (btnCancelModal) btnCancelModal.addEventListener('click', closeMjEditModal);

  // Clic à l'extérieur pour fermer
  if (editModal) {
    editModal.addEventListener('click', (e) => {
      if (e.target === editModal) closeMjEditModal();
    });
  }

  // 6. Soumission du formulaire d'édition complète MJ
  if (editForm) {
    editForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const slot = parseInt(editSlotInput.value, 10);
      const name = editNameInput.value.trim();
      const charClass = editClassInput.value.trim();
      const hp = parseInt(editHpInput.value, 10);
      const maxHp = parseInt(editMaxHpInput.value, 10);
      const energy = parseInt(editEnergyInput.value, 10);
      const maxEnergy = parseInt(editMaxEnergyInput.value, 10);

      if (isNaN(slot) || !name || !charClass || isNaN(maxHp) || maxHp <= 0) {
        notify('Remplissez les champs obligatoires.');
        return;
      }

      // Émission de la mise à jour complète réservée au MJ
      socket.emit('char:update_full', {
        roomId: CURRENT_ROOM,
        slot,
        expect: editExpect,
        fields: {
          name,
          class: charClass,
          hp,
          maxHp,
          energy,
          maxEnergy
        }
      }, (response) => {
        if (response?.success) {
          closeMjEditModal();
        } else {
          if (response?.current) Object.assign(editExpect, response.current);
          notify(response?.error || 'La fiche n’a pas pu être enregistrée.');
        }
      });
    });
  }

  // 7. Initialisation de la Forge de Personnage (Création de Héros)
  initCharacterCreationUI();
  updateCharacterPreview();

  const charNameInput = document.getElementById('char-name-input');
  if (charNameInput) {
    charNameInput.addEventListener('input', updateCharacterPreview);
  }

  const charCreateForm = document.getElementById('char-create-form');
  if (charCreateForm) {
    charCreateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = charNameInput?.value.trim();
      if (!name) {
        notify('Donnez un nom à votre héros.');
        return;
      }
      if (!CURRENT_ROOM) {
        notify('Rejoignez d’abord une table.');
        return;
      }

      const myChar = getMyCharacter();
      const hasForgedChar = Boolean(myChar && myChar.created) && !forgingAnother;

      const submitBtn = document.getElementById('btn-forge-destiny');
      if (submitBtn) {
        submitBtn.disabled = true;
      }

      if (hasForgedChar) {
        // Mode Renommer uniquement : aucun re-calcul d'attributs requis
        socket.emit('char:rename', {
          roomId: CURRENT_ROOM,
          slot: myAssignedSlot,
          name
        }, (response) => {
          if (submitBtn) {
            submitBtn.disabled = false;
          }

          if (response?.success) {
            CURRENT_USER_NAME = name;
            // Mise à jour de l'expéditeur du chat avec le nouveau nom
            if (chatSenderInput) {
              chatSenderInput.value = name;
            }
            updateForgeModeUI();
            switchView('team');
          } else {
            notify(`Erreur : ${response?.error || 'Échec du renommage du héros'}`);
          }
        });
      } else {
        // Mode Création complète : vérification des 20 points
        const pointsRemaining = calculatePointsRemaining();
        if (pointsRemaining > 0) {
          if (submitBtn) {
            submitBtn.disabled = false;
          }
          notify(`Il reste ${pointsRemaining} point${pointsRemaining > 1 ? 's' : ''} à répartir.`);
          return;
        }

        socket.emit('char:create', {
          roomId: CURRENT_ROOM,
          name,
          raceId: currentSelectedRace,
          classId: currentSelectedClass,
          title: getForgedTitle(),
          attributes: { ...currentAttributes },
          color: currentSelectedColor
        }, (response) => {
          if (submitBtn) {
            submitBtn.disabled = false;
          }

          if (response?.success) {
            CURRENT_USER_NAME = name;
            if (response.character) {
              const { slot } = response.character;
              charactersCache.set(slot, response.character);
              setMySlots([...new Set([...mySlots, slot])]);
              forgingAnother = false;
              selectHero(slot);
            }
            if (chatSenderInput) {
              chatSenderInput.value = name;
            }
            updateForgeModeUI();
            switchView('map');
          } else {
            notify(`Erreur : ${response?.error || 'le héros n’a pas été créé'}`);
          }
        });
      }
    });
  }

  // 8. Gestion du formulaire de connexion au salon (Vue Accueil)
  const joinForm = document.getElementById('join-form');
  const lobbyConsole = document.getElementById('lobby-console');
  const btnClearLobby = document.getElementById('btn-clear-lobby');

  function logLobby(msg, tone = '') {
    const status = document.getElementById('lobby-status');
    if (status) {
      status.textContent = msg;
      status.classList.toggle('is-error', tone === 'error');
    }
    if (!lobbyConsole) return;
    const line = document.createElement('p');
    line.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
    lobbyConsole.appendChild(line);
    lobbyConsole.scrollTop = lobbyConsole.scrollHeight;
  }

  btnClearLobby?.addEventListener('click', () => lobbyConsole?.replaceChildren());

  if (joinForm) {
    joinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const roomId = document.getElementById('roomId')?.value.trim() || 'table-ronde';
      const username = document.getElementById('username')?.value.trim();
      const role = document.getElementById('role')?.value || 'player';

      if (!username) {
        logLobby('Indiquez un pseudo.', 'error');
        return;
      }

      logLobby(`Connexion à ${roomId}`);

      // Mettre à jour l'expéditeur du chat avec le pseudo et le rôle
      if (chatSenderInput) {
        chatSenderInput.value = username;
      }
      CURRENT_ROLE = role;
      CURRENT_USER_NAME = username;

      await sessionReady;
      if (!socket.connected) await new Promise(resolve => socket.once('connect', resolve));
      if (document.getElementById('campaign-create')?.checked) {
        const created = await new Promise(resolve => socket.emit('room:create', { roomId }, resolve));
        if (!created?.success) { logLobby(created?.error || 'Création impossible.', 'error'); return; }
      }
      const invitationCode = document.getElementById('campaign-invitation')?.value.trim();
      socket.emit('room:join', { roomId, username, invitationCode, ...(SCREEN_VIEW && { view: 'screen' }) }, (res) => {
        if (res?.success) {
          CURRENT_ROOM = roomId;
          CURRENT_ROLE = res.user.role;
          CURRENT_EPOCH = res.epoch;
          setMySlots(res.ownSlots);
          applyCampaignOptions(res);
          window.onJoined?.(res);
          logLobby(`Table ${roomId} rejointe`);
          
          // Mise à jour de l'affichage de la salle dans la navbar
          const currentRoomEl = document.getElementById('current-room');
          if (currentRoomEl) currentRoomEl.textContent = roomId;

          // Synchronisation immédiate des fiches de la salle (vide au début pour le MJ, ou avec les joueurs connectés)
          if (Array.isArray(res.characters)) {
            updateCharactersGrid(res.characters);
          } else {
            socket.emit('char:get_all', { roomId: CURRENT_ROOM }, (charRes) => {
              if (charRes?.success && Array.isArray(charRes.characters)) {
                updateCharactersGrid(charRes.characters);
              }
            });
          }

          // Synchronisation de la carte tactique
          if (res?.map && typeof updateTacticalMapState === 'function') {
            updateTacticalMapState(res.map);
          }

          // Mise à jour des permissions UI selon le rôle (MJ vs Joueur)
          applyRolePermissions();
          setConnectionStatus(true);
          window.loadChatHistory?.();

          // Si c'est un joueur avec un personnage déjà forgé (partie sauvegardée), l'assigner
          const existingChar = res.character;
          const hasForgedChar = existingChar && existingChar.created;

          if (hasForgedChar && charNameInput) {
            charNameInput.value = existingChar.name;
          }

          if (CURRENT_ROLE === 'player' && !hasForgedChar) {
            if (charNameInput && !charNameInput.value) charNameInput.value = username;
            updateCharacterPreview();
            switchView('create-char');
          } else {
            switchView('map');
          }
        } else {
          logLobby(res?.error || 'Connexion à la table impossible.', 'error');
          document.body.classList.remove('is-screen-loading');
        }
      });
    });
  }

  // 9. Initialisation de l'Inventaire & Modale d'ajout d'objets (Réservée au MJ)
  function initInventoryUI() {
    let selectedItemFile = null;
    const modalNewItem = document.getElementById('modal-new-item');
    const formNewItem = document.getElementById('form-new-item');
    const itemSlotInput = document.getElementById('item-slot-input');
    const itemNameInput = document.getElementById('item-name-input');
    const itemDescInput = document.getElementById('item-desc-input');
    const itemQtyInput = document.getElementById('item-qty-input');
    const itemFileInput = document.getElementById('item-file-input');
    const itemDropzone = document.getElementById('item-dropzone');
    const dropzoneDefaultPrompt = document.getElementById('dropzone-default-prompt');
    const dropzonePreviewContainer = document.getElementById('dropzone-preview-container');
    const itemPreviewImg = document.getElementById('item-preview-img');
    const itemPreviewName = document.getElementById('item-preview-name');
    const btnRemoveItemImg = document.getElementById('btn-remove-item-img');
    const btnCloseNewItemModal = document.getElementById('btn-close-new-item-modal');
    const btnCancelNewItem = document.getElementById('btn-cancel-new-item');
    const btnSubmitNewItem = document.getElementById('btn-submit-new-item');
    const btnSubmitItemText = document.getElementById('btn-submit-item-text');
    const modalItemSlotLabel = document.getElementById('modal-item-slot-label');

    function openAddItemModal(slot) {
      if (CURRENT_ROLE !== 'mj') {
        notify('Seul le MJ peut ajouter des objets.');
        return;
      }
      const char = charactersCache.get(Number(slot));
      if (modalItemSlotLabel) {
        modalItemSlotLabel.textContent = char ? `Pour ${char.name}` : '';
      }
      if (itemSlotInput) itemSlotInput.value = slot;
      if (itemNameInput) itemNameInput.value = '';
      if (itemDescInput) itemDescInput.value = '';
      if (itemQtyInput) itemQtyInput.value = '1';
      resetItemFilePreview();
      if (modalNewItem) modalNewItem.classList.remove('hidden');
    }

    function closeAddItemModal() {
      if (modalNewItem) modalNewItem.classList.add('hidden');
      resetItemFilePreview();
    }

    function resetItemFilePreview() {
      selectedItemFile = null;
      if (itemFileInput) itemFileInput.value = '';
      if (dropzoneDefaultPrompt) dropzoneDefaultPrompt.classList.remove('hidden');
      if (dropzonePreviewContainer) dropzonePreviewContainer.classList.add('hidden');
      if (itemPreviewImg) itemPreviewImg.src = '';
      if (itemPreviewName) itemPreviewName.textContent = '';
    }

    function handleFileSelected(file) {
      if (!file || !file.type.startsWith('image/')) {
        notify('Choisissez une image PNG, JPEG ou WebP.');
        return;
      }
      selectedItemFile = file;
      if (dropzoneDefaultPrompt) dropzoneDefaultPrompt.classList.add('hidden');
      if (dropzonePreviewContainer) dropzonePreviewContainer.classList.remove('hidden');
      if (itemPreviewImg) itemPreviewImg.src = URL.createObjectURL(file);
      if (itemPreviewName) itemPreviewName.textContent = file.name;
    }

    if (itemDropzone) {
      itemDropzone.addEventListener('click', () => {
        if (itemFileInput) itemFileInput.click();
      });
      itemDropzone.addEventListener('keydown', (e) => {
        if (e.target !== itemDropzone || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (itemFileInput) itemFileInput.click();
      });
      itemDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        itemDropzone.classList.add('is-over');
      });
      itemDropzone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        itemDropzone.classList.remove('is-over');
      });
      itemDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        itemDropzone.classList.remove('is-over');
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleFileSelected(e.dataTransfer.files[0]);
        }
      });
    }

    if (itemFileInput) {
      itemFileInput.addEventListener('change', () => {
        if (itemFileInput.files && itemFileInput.files.length > 0) {
          handleFileSelected(itemFileInput.files[0]);
        }
      });
    }

    if (btnRemoveItemImg) {
      btnRemoveItemImg.addEventListener('click', (e) => {
        e.stopPropagation();
        resetItemFilePreview();
      });
    }

    if (btnCloseNewItemModal) btnCloseNewItemModal.addEventListener('click', closeAddItemModal);
    if (btnCancelNewItem) btnCancelNewItem.addEventListener('click', closeAddItemModal);

    if (modalNewItem) {
      modalNewItem.addEventListener('click', (e) => {
        if (e.target === modalNewItem) closeAddItemModal();
      });
    }

    // Clics délégués sur les cartes d'inventaire
    document.addEventListener('click', (event) => {
      // 1. Ouvrir la modale d'ajout
      const openBtn = event.target.closest('button[data-action="open-add-item-modal"]');
      if (openBtn) {
        const slot = openBtn.getAttribute('data-slot');
        if (slot !== null) openAddItemModal(slot);
        return;
      }

      // 2. Jeter un objet [x]
      const removeBtn = event.target.closest('button[data-action="remove-item"]');
      if (removeBtn) {
        const slot = removeBtn.getAttribute('data-slot');
        const itemId = removeBtn.getAttribute('data-item-id');
        if (slot !== null && itemId) {
          if (confirm('Jeter cet objet ?')) {
            socket.emit('inv:remove_item', {
              roomId: CURRENT_ROOM,
              slot: Number(slot),
              itemId
            });
          }
        }
        return;
      }

      // 3. Modifier la quantité (+/-)
      const changeQtyBtn = event.target.closest('button[data-action="change-item-qty"]');
      if (changeQtyBtn) {
        if (CURRENT_ROLE !== 'mj') {
          notify('Seul le MJ peut modifier les quantités.');
          return;
        }
        const slot = changeQtyBtn.getAttribute('data-slot');
        const itemId = changeQtyBtn.getAttribute('data-item-id');
        const delta = parseInt(changeQtyBtn.getAttribute('data-delta'), 10);
        if (slot !== null && itemId && !isNaN(delta)) {
          socket.emit('inv:update_qty', {
            roomId: CURRENT_ROOM,
            slot: Number(slot),
            itemId,
            delta
          });
        }
        return;
      }
    });

    // Soumission du formulaire d'ajout d'objet
    if (formNewItem) {
      formNewItem.addEventListener('submit', async (e) => {
        e.preventDefault();
        const slot = parseInt(itemSlotInput.value, 10);
        const name = itemNameInput.value.trim();
        const desc = itemDescInput.value.trim();
        const qty = Math.max(1, parseInt(itemQtyInput.value, 10) || 1);

        if (!name) {
          notify('Donnez un nom à l’objet.');
          return;
        }

        if (btnSubmitNewItem) btnSubmitNewItem.disabled = true;
        if (btnSubmitItemText) btnSubmitItemText.textContent = 'Envoi...';

        let imgUrl = null;
        try {
          if (selectedItemFile) {
            if (btnSubmitItemText) btnSubmitItemText.textContent = 'Compression WebP...';
            imgUrl = await compressAndUploadImage(selectedItemFile);
          }

          if (btnSubmitItemText) btnSubmitItemText.textContent = 'Forgé !';

          socket.emit('inv:add_item', {
            roomId: CURRENT_ROOM,
            slot,
            item: {
              name,
              desc,
              qty,
              imgUrl
            }
          }, (response) => {
            if (btnSubmitNewItem) btnSubmitNewItem.disabled = false;
            if (btnSubmitItemText) btnSubmitItemText.textContent = 'Forger l\'Objet';

            if (response?.success) {
              closeAddItemModal();
            } else {
              notify(`Erreur : ${response?.error || 'Échec de l\'ajout de l\'objet'}`);
            }
          });
        } catch (err) {
          console.error('[Inventory Error]', err);
          notify(`Erreur lors du traitement de l'image : ${err.message}`);
          if (btnSubmitNewItem) btnSubmitNewItem.disabled = false;
          if (btnSubmitItemText) btnSubmitItemText.textContent = 'Forger l\'Objet';
        }
      });
    }
  }

  // Initialisation de la gestion d'inventaire
  initInventoryUI();

  // Initialisation de l'interface et des événements de la Carte Tactique
  initTacticalMapUI();

  // Application initiale des permissions de rôle
  applyRolePermissions();
});

// ============================================================
// 7. MOTEUR DE CARTE TACTIQUE (BATTLEMAP, FOG OF WAR & TOKENS)
// ============================================================

let tacticalMapState = {
  backgroundUrl: null,
  fogEnabled: true,
  lightingMode: 'day', // 'day' ou 'night'
  lights: [],          // Sources de lumière fixes [{ id, x, y, radius, color, type, label, enabled }]
  tokens: [],
  fog: { tiles: {} }, // Grille des cases connues (voir shared/fog-mask.js)
  walls: [],
  zones: [],           // Terrains difficiles et zones de danger [{ id, name, type, subType, shape, x, y, w, h, r, color, effect }]
  traps: [],           // Pièges et découvertes dissimulées [{ id, name, type, subType, x, y, r, dc, damage, condition, revealed, triggered, disarmed }]
  teleporters: [],     // Téléporteurs et points de transition de scène [{ id, name, type, x, y, r, targetSceneId, targetX, targetY }]
  activeSceneId: 'scene_main',
  sceneName: 'Rez-de-chaussée',
  scenes: [],
  currentTurn: null
};

let mapCamera = {
  x: 0,
  y: 0,
  zoom: 1.0,
  minZoom: 0.15,
  maxZoom: 3.0
};

let mapActiveTool = 'select'; // 'select' | 'pan' | 'fog-rect' | 'fog-circle' | 'measure' | 'aoe-*' | 'wall' | 'wall-delete' | 'zone-*' | 'trap-*' | 'teleport' | 'teleport-delete'
let isMapPanning = false;
let panStart = { x: 0, y: 0 };
let cameraStart = { x: 0, y: 0 };

let draggedToken = null;
let dragIgnoresWalls = false; // MJ : Maj pressée pendant le glisser
let dragFree = false; // Alt : lâcher sans aimantation
let dragOffset = { x: 0, y: 0 };
let dragTokenInitialPos = { x: 0, y: 0 };
let dragWaypoints = []; // Points de passage pour le tracé du chemin (Ghost Pathing)
let lastMoveEmitTime = 0;

let fogDrawState = {
  isDrawing: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0,
  points: []          // Sommets du polygone en cours
};
let fogHides = false; // Les outils de brouillard masquent au lieu de révéler

let measureState = {
  isMeasuring: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0,
  type: 'measure' // 'measure' | 'aoe-circle' | 'aoe-cone' | 'aoe-line'
};

let lastLightRadius = 400; // portée reprise de la dernière lumière réglée
const isWallTool = (tool) => ['wall', 'door', 'window', 'chasm'].includes(tool);

const remoteMeasurements = new Map();
let lastMeasureEmitTime = 0;

// Variables pour le tracé et la gestion des Murs manuels
let wallDrawState = {
  isDrawing: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0
};
let hoveredWall = null;
let wallCollisionActive = null;

// Variables pour le tracé des Terrains difficiles et Zones de danger (Feature 3)
let zoneDrawState = {
  isDrawing: false,
  subType: 'swamp',
  shape: 'rect', // 'rect' ou 'circle'
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0
};
let hoveredZone = null;

// Variables pour les Pièges et Découvertes dissimulées (Feature 4)
let hoveredTrap = null;

// Variables pour les Téléporteurs et Transitions de scène (Feature 6)
let hoveredTeleport = null;
let pendingTeleportCoords = { x: 500, y: 500 };

// Variables pour la Craie tactique et les Pings animés (Feature 2)
let chalkState = {
  isDrawing: false,
  color: '#f8fafc',
  width: 6,
  isEphemeral: true, // true = disparaît au bout de 5s, false = permanent
  currentPoints: []
};
let ephemeralDrawings = []; // Tracés éphémères [{ id, author, color, width, points, createdAt, maxAge: 5000 }]
let activePings = [];       // Halos lumineux de ping [{ id, x, y, color, author, createdAt, maxAge: 3500 }]
let hoveredDrawing = null;  // Tracé survolé en mode gomme

// Variables pour les Objets & PNJ Bac à Sable (Feature 3)
let hoveredProp = null;
let draggedProp = null;
let dragPropOffset = { x: 0, y: 0 };
let dragPropInitialPos = { x: 0, y: 0 };
let propEditPendingCoords = { x: 1200, y: 800 };
let selectedPropForDetail = null;
let selectedPropForEdit = null;
const propImageCache = new Map();

let hoveredToken = null;
let mapCanvas = null;
let mapCtx = null;
let mapContainer = null;
let bgImage = null;
let bgImageLoading = false;
let bgImageUrl = null;
let mapAnimationId = null;
let cameraInitialized = false;

const DEFAULT_MAP_WIDTH = 2400;
const DEFAULT_MAP_HEIGHT = 1600;

const TOOL_HINTS = {
  note: 'Cliquez pour écrire une note. Les joueurs ne la voient pas.',
  measure: 'Glissez pour mesurer une distance.',
  'aoe-circle': 'Glissez depuis le centre pour régler le rayon.',
  'aoe-cone': 'Glissez depuis le lanceur pour orienter le cône.',
  'aoe-line': 'Glissez depuis le lanceur pour tracer la ligne.',
  wall: 'Glissez pour tracer un mur. Les extrémités s\'accrochent entre elles.',
  chasm: 'Glissez pour tracer un gouffre.',
  door: 'Glissez pour poser une porte.',
  window: 'Glissez pour poser une fenêtre : on voit au travers, on ne passe pas.',
  'grid-fit': 'Tracez un carré autour des cases indiquées, d’un coin à l’autre.',
  light: 'Cliquez pour poser un brasero.',
  'wall-delete': 'Cliquez sur un mur, une porte ou un gouffre pour le retirer.',
  'zone-swamp': 'Glissez pour tracer un marais.',
  'zone-water': 'Glissez pour tracer une étendue d\'eau.',
  'zone-rubble': 'Glissez pour tracer des gravats.',
  'zone-web': 'Glissez pour tracer des toiles d\'araignée.',
  'zone-fire': 'Glissez pour tracer des flammes.',
  'zone-poison': 'Glissez pour tracer une nappe de poison.',
  'zone-acid': 'Glissez pour tracer une flaque d\'acide.',
  'zone-delete': 'Cliquez sur une zone pour la retirer.',
  'trap-pit': 'Cliquez pour poser une fosse.',
  'trap-snare': 'Cliquez pour poser des mâchoires.',
  'trap-poison-dart': 'Cliquez pour poser des fléchettes.',
  'trap-secret-passage': 'Cliquez pour poser un passage secret.',
  'trap-delete': 'Cliquez sur un piège pour le retirer.',
  teleport: 'Cliquez à l\'endroit du passage.',
  'teleport-delete': 'Cliquez sur un passage pour le retirer.',
  prop: 'Cliquez pour poser un objet.',
  'prop-delete': 'Cliquez sur un objet pour le retirer.',
  chalk: '',
  ping: 'Cliquez pour signaler un point à la table.',
  'chalk-eraser': 'Cliquez sur un trait pour le gommer.'
};

/**
 * Met à jour l'état complet de la carte tactique
 */
function updateTacticalMapState(newMap) {
  if (!newMap) return;
  tacticalMapState = {
    ...tacticalMapState,
    ...newMap
  };
  if (!Array.isArray(tacticalMapState.tokens)) tacticalMapState.tokens = [];
  refreshCharacterConditions();
  if (!Array.isArray(tacticalMapState.walls)) tacticalMapState.walls = [];
  if (!Array.isArray(tacticalMapState.lights)) tacticalMapState.lights = [];
  if (!Array.isArray(tacticalMapState.zones)) tacticalMapState.zones = [];
  if (!Array.isArray(tacticalMapState.traps)) tacticalMapState.traps = [];
  if (!Array.isArray(tacticalMapState.teleporters)) tacticalMapState.teleporters = [];
  if (!Array.isArray(tacticalMapState.drawings)) tacticalMapState.drawings = [];
  if (!Array.isArray(tacticalMapState.props)) tacticalMapState.props = [];
  if (!Array.isArray(tacticalMapState.scenes)) tacticalMapState.scenes = [];
  if (newMap.activeSceneId) tacticalMapState.activeSceneId = newMap.activeSceneId;
  if (newMap.sceneName || newMap.name) tacticalMapState.sceneName = newMap.sceneName || newMap.name;
  if (!tacticalMapState.lightingMode) tacticalMapState.lightingMode = 'day';

  const hudSceneName = document.getElementById('hud-scene-name');
  if (hudSceneName && tacticalMapState.sceneName) {
    hudSceneName.textContent = tacticalMapState.sceneName;
  }

  if (tacticalMapState.backgroundUrl) {
    loadBackgroundImage(tacticalMapState.backgroundUrl);
  } else {
    bgImage = null;
  }

  if (newMap.turnSystem && typeof newMap.turnSystem.round === 'number') {
    tacticalMapState.turnRound = newMap.turnSystem.round;
    tacticalMapState.turnOrder = newMap.turnSystem.turnOrder || [];
  }
  if (typeof updateTurnDisplay === 'function') {
    updateTurnDisplay(tacticalMapState.currentTurn);
  }

  refreshTrapsModalUI();
  refreshConditionsModalUI();
  updateMapSettingsUI();
  if (CURRENT_ROLE !== 'mj') {
    exploreCurrentPosition();
  }
  requestMapRender();
}

/**
 * Initialise ou rafraîchit la vue de la carte tactique
 */
function initOrRefreshTacticalMap() {
  resizeMapCanvas();

  if (CURRENT_ROOM && (!tacticalMapState.tokens || tacticalMapState.tokens.length === 0)) {
    socket.emit('map:get_state', { roomId: CURRENT_ROOM }, (res) => {
      if (res?.success && res.map) {
        updateTacticalMapState(res.map);
      }
    });
  }

  if (!cameraInitialized) {
    setTimeout(openSceneView, 60);
  } else {
    requestMapRender();
  }
}

/**
 * Convertit des coordonnées d'écran (CSS pixels relatifs au canvas) en coordonnées monde
 */
function screenToWorld(clientX, clientY) {
  if (!mapCanvas) return { x: 0, y: 0 };
  const rect = mapCanvas.getBoundingClientRect();
  const screenX = clientX - rect.left;
  const screenY = clientY - rect.top;
  return {
    x: (screenX - mapCamera.x) / mapCamera.zoom,
    y: (screenY - mapCamera.y) / mapCamera.zoom
  };
}

/** Placement de l'image dans le monde : une case y fait toujours 50 px. */
function mapBackground() {
  return tacticalMapState.background || { x: 0, y: 0, scale: 1 };
}
const mapGrid = () => tacticalMapState.grid || Grid.DEFAULT_GRID;
/** Distance entre deux points, selon la règle de mesure et l'unité de la scène. */
const mapDistance = (a, b) => Grid.distance(a, b, mapGrid().measure);
const formatDistance = (pixels, digits) => Grid.format(pixels, mapGrid(), digits);

/**
 * Point d'arrivée d'un pion lâché en (x, y). Scène aimantée : la case la plus proche que
 * le pion peut atteindre ; à défaut, l'endroit exact, et le serveur tranchera.
 */
function tokenLanding(token, start, x, y, free = false) {
  if (free || !mapGrid().snap) return { x, y };
  const target = Grid.snapToken({ x, y }, token.size);
  const radius = (token.size || 40) / 2;
  const reach = CURRENT_ROLE === 'mj' ? Infinity : getTokenSpeed(token, [start, { x, y }]).standardPx;
  const reachable = (p) => mapDistance(start, p) <= reach + 0.001 && (dragIgnoresWalls || !(tacticalMapState.walls || []).some((w) => w.blocksMovement !== false && (
    doSegmentsIntersect(start.x, start.y, p.x, p.y, w.x1, w.y1, w.x2, w.y2) || distToSegment(p.x, p.y, w.x1, w.y1, w.x2, w.y2) < radius)));
  const options = [];
  for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) options.push({ x: target.x + dx * Grid.CELL, y: target.y + dy * Grid.CELL });
  options.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return options.find(reachable) || { x, y };
}

/**
 * Dimensions du monde de la Battlemap (soit l'image naturelle, soit la taille par défaut)
 */
function getMapWorldDimensions() {
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const { x, y, scale } = mapBackground();
    return { w: Math.round(x + bgImage.naturalWidth * scale), h: Math.round(y + bgImage.naturalHeight * scale) };
  }
  return {
    w: DEFAULT_MAP_WIDTH,
    h: DEFAULT_MAP_HEIGHT
  };
}

/**
 * Catalogue des 11 altérations d'état et bénédictions tactiques
 */
const RPG_CONDITIONS_CATALOGUE = [
  { id: 'blinded', name: 'Aveuglé', icon: '[x_x]', color: '#64748b', desc: 'Ne voit plus rien.' },
  { id: 'prone', name: 'À terre', icon: '[v]', color: '#78716c', desc: 'Se déplace deux fois moins vite.' },
  { id: 'restrained', name: 'Entravé', icon: '[#]', color: '#a8a29e', desc: 'Ne peut pas se déplacer.' },
  { id: 'invisible', name: 'Invisible', icon: '[?]', color: '#38bdf8', desc: 'Caché même à découvert.' },
  { id: 'burning', name: 'Brûlé', icon: '[♨]', color: '#f97316', desc: 'Subit des brûlures.' },
  { id: 'poisoned', name: 'Empoisonné', icon: '[☣]', color: '#22c55e', desc: 'Affaibli par le poison.' },
  { id: 'cursed', name: 'Maudit', icon: '[☠]', color: '#a855f7', desc: 'Frappé d’une malédiction.' },
  { id: 'blessed', name: 'Béni', icon: '[✦]', color: '#eab308', desc: 'Protégé par une bénédiction.' },
  { id: 'asleep', name: 'Endormi', icon: '[Zz]', color: '#6366f1', desc: 'Ne peut ni agir ni bouger.' },
  { id: 'charmed', name: 'Amoureux', icon: '[<3]', color: '#ec4899', desc: 'N’attaque plus celui qui l’a charmé.' },
  { id: 'confused', name: 'Confus', icon: '[~?]', color: '#e11d48', desc: 'Désorienté.' }
];

function hasTokenCondition(token, conditionId) {
  if (!token || !Array.isArray(token.conditions)) return false;
  return token.conditions.some((c) => c && c.id === conditionId);
}

function getTokenConditions(token) {
  if (!token || !Array.isArray(token.conditions)) return [];
  return token.conditions;
}

/**
 * Ajoute un point de passage au déplacement actif (Ghost Pathing)
 */
function addDragWaypoint(x, y) {
  if (!draggedToken) return;
  const prev = dragWaypoints.length > 0 ? dragWaypoints[dragWaypoints.length - 1] : dragTokenInitialPos;
  if (!prev) return;
  const d = Math.hypot(x - prev.x, y - prev.y);
  if (d < 15) return;
  dragWaypoints.push({ x: Math.round(x), y: Math.round(y) });
  requestMapRender();
}

/**
 * Retire le dernier point de passage du déplacement actif
 */
function removeLastDragWaypoint() {
  if (dragWaypoints.length > 0) {
    dragWaypoints.pop();
    requestMapRender();
  }
}

// Cache mémoire RAM des images de scènes préchargées (sceneId -> { url, img, loaded, error })
const preloadedScenesCache = new Map();

/**
 * Précharge en mémoire RAM l'image de fond d'une scène pour transition instantanée
 */
function preloadScene(scene) {
  if (!scene || !scene.backgroundUrl) return Promise.resolve(null);
  const sceneId = scene.id;
  const existing = preloadedScenesCache.get(sceneId);
  if (existing && existing.url === scene.backgroundUrl && existing.loaded && existing.img?.complete) {
    return Promise.resolve(existing.img);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const record = { url: scene.backgroundUrl, img, loaded: false, error: false };
    preloadedScenesCache.set(sceneId, record);

    img.onload = () => {
      record.loaded = true;
      resolve(img);
    };
    img.onerror = () => {
      record.error = true;
      console.warn('[Preload] Échec préchargement image pour la scène :', scene.name || sceneId);
      resolve(null);
    };
    img.src = scene.backgroundUrl;
  });
}

/**
 * Précharge l'ensemble des scènes enregistrées dans la salle
 */
async function preloadAllScenes(notify = false) {
  const scenes = tacticalMapState.scenes || [];
  const scenesWithBg = scenes.filter((s) => Boolean(s.backgroundUrl));
  const badge = document.getElementById('preload-scenes-badge');

  if (scenesWithBg.length === 0) {
    if (badge) {
      badge.textContent = 'Aucun fond à charger';
    }
    if (notify) notify('Aucune scène n’a d’image de fond.');
    return;
  }

  if (badge) {
    badge.textContent = 'Chargement';
  }

  const promises = scenesWithBg.map((s) => preloadScene(s));
  await Promise.allSettled(promises);

  let readyCount = 0;
  scenesWithBg.forEach((s) => {
    const cached = preloadedScenesCache.get(s.id);
    if (cached && cached.loaded && cached.img?.complete) readyCount++;
  });

  if (badge) {
    badge.textContent = `${readyCount}/${scenesWithBg.length} chargés`;
  }

  if (notify) {
    notify(`${readyCount} fonds sur ${scenesWithBg.length} sont chargés.`);
  }
}

/**
 * Charge l'image d'arrière-plan de la carte (avec utilisation prioritaire du cache de préchargement)
 */
function loadBackgroundImage(url) {
  if (url && url === bgImageUrl && (bgImage || bgImageLoading)) {
    if (bgImage && !cameraInitialized) openSceneView();
    requestMapRender();
    return;
  }
  bgImageUrl = url;
  if (!url) {
    bgImage = null;
    bgImageLoading = false;
    requestMapRender();
    return;
  }

  // 1. Vérifier si l'image est déjà disponible et prête dans le cache de préchargement
  const activeSceneId = tacticalMapState.activeSceneId || tacticalMapState.id;
  if (activeSceneId && preloadedScenesCache.has(activeSceneId)) {
    const cached = preloadedScenesCache.get(activeSceneId);
    if (cached && cached.url === url && cached.loaded && cached.img?.complete && cached.img.naturalWidth > 0) {
      bgImage = cached.img;
      bgImageLoading = false;
      if (!cameraInitialized) {
        openSceneView();
      }
      requestMapRender();
      return;
    }
  }

  // 2. Recherche par URL dans le cache si l'ID ne correspondait pas
  for (const [, cached] of preloadedScenesCache.entries()) {
    if (cached && cached.url === url && cached.loaded && cached.img?.complete && cached.img.naturalWidth > 0) {
      bgImage = cached.img;
      bgImageLoading = false;
      if (activeSceneId) preloadedScenesCache.set(activeSceneId, cached);
      if (!cameraInitialized) {
        openSceneView();
      }
      requestMapRender();
      return;
    }
  }

  // 3. Sinon, chargement asynchrone et mise en cache automatique
  bgImageLoading = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (bgImageUrl !== url) return;
    bgImage = img;
    bgImageLoading = false;
    if (activeSceneId) {
      preloadedScenesCache.set(activeSceneId, { url, img, loaded: true, error: false });
    }
    if (!cameraInitialized) {
      openSceneView();
    }
    requestMapRender();
  };
  img.onerror = () => {
    if (bgImageUrl !== url) return;
    console.warn('[Battlemap] Impossible de charger l\'image de fond :', url);
    bgImage = null;
    bgImageLoading = false;
    if (!cameraInitialized) openSceneView();
    requestMapRender();
  };
  img.src = url;
}

/**
 * Ajuste le zoom en restant centré sur les coordonnées spécifiées
 */
function setZoom(newZoom, centerX, centerY) {
  if (!mapCanvas) return;
  const clampedZoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, newZoom));
  if (Math.abs(clampedZoom - mapCamera.zoom) < 0.001) return;

  const rect = mapCanvas.getBoundingClientRect();
  const screenX = typeof centerX === 'number' ? centerX : rect.width / 2;
  const screenY = typeof centerY === 'number' ? centerY : rect.height / 2;

  const worldX = (screenX - mapCamera.x) / mapCamera.zoom;
  const worldY = (screenY - mapCamera.y) / mapCamera.zoom;

  mapCamera.zoom = Math.round(clampedZoom * 100) / 100;
  mapCamera.x = screenX - worldX * mapCamera.zoom;
  mapCamera.y = screenY - worldY * mapCamera.zoom;

  updateZoomDisplay();
  requestMapRender();
}

/**
 * Met à jour le label de zoom dans la barre d'outils
 */
function updateZoomDisplay() {
  const zoomDisplay = document.getElementById('map-zoom-display');
  if (zoomDisplay) {
    zoomDisplay.textContent = `${Math.round(mapCamera.zoom * 100)}%`;
  }
}

/**
 * Recentre la vue sur la carte
 */
function centerMapCamera() {
  if (!mapCanvas) return;
  if (CURRENT_ROLE === 'screen') return window.fitScreenView();
  const { w, h } = getMapWorldDimensions();
  const rect = mapCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const zoomX = (rect.width * 0.9) / w;
  const zoomY = (rect.height * 0.9) / h;
  const targetZoom = Math.min(1.0, Math.max(mapCamera.minZoom, Math.min(zoomX, zoomY)));

  mapCamera.zoom = Math.floor(targetZoom * 20) / 20;
  mapCamera.x = (rect.width - w * mapCamera.zoom) / 2;
  mapCamera.y = (rect.height - h * mapCamera.zoom) / 2;

  cameraInitialized = true;
  updateZoomDisplay();
  requestMapRender();
}

/** Vue à l'ouverture d'une scène : celle choisie par le MJ, sinon la carte entière. */
function openSceneView() {
  if (CURRENT_ROLE === 'screen') return window.fitScreenView();
  const { start } = tacticalMapState;
  const rect = mapCanvas?.getBoundingClientRect();
  if (!start || !rect?.width || !rect.height) return centerMapCamera();
  mapCamera.zoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, start.zoom));
  cameraInitialized = true;
  updateZoomDisplay();
  centerCameraOnToken(start);
}

/**
 * Recentre la caméra sur un pion spécifique
 */
function centerCameraOnToken(token) {
  if (!mapCanvas || !token) return;
  const rect = mapCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  mapCamera.x = (rect.width / 2) - (token.x * mapCamera.zoom);
  mapCamera.y = (rect.height / 2) - (token.y * mapCamera.zoom);
  requestMapRender();
}

/**
 * Adapte la taille interne du Canvas HTML5 à son conteneur CSS
 */
function resizeMapCanvas() {
  const container = document.getElementById('map-canvas-container');
  if (!container || !mapCanvas) return;
  const rect = container.getBoundingClientRect();
  const w = Math.floor(rect.width);
  const h = Math.floor(rect.height);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (w > 0 && h > 0 && (mapCanvas.width !== Math.round(w * ratio) || mapCanvas.height !== Math.round(h * ratio))) {
    // Garder le même point au centre quand le panneau s'ouvre ou que l'écran change
    if (cameraInitialized) {
      mapCamera.x += (w - (parseFloat(mapCanvas.style.width) || w)) / 2;
      mapCamera.y += (h - (parseFloat(mapCanvas.style.height) || h)) / 2;
    }
    mapCanvas.style.width = `${w}px`;
    mapCanvas.style.height = `${h}px`;
    mapCanvas.width = Math.round(w * ratio);
    mapCanvas.height = Math.round(h * ratio);
    if (CURRENT_ROLE === 'screen' && cameraInitialized) window.fitScreenView();
    requestMapRender();
  }
}

/**
 * Vérifie si le client connecté a le droit de déplacer ce pion
 */
function canUserMoveToken(token) {
  if (!token || token.locked) return false;

  // Le MJ a un contrôle absolu sur tous les pions
  if (CURRENT_ROLE === 'mj') return true;
  if (campaignSettings.movementPaused) return false;

  // Feature 5 : Entravé ou Endormi -> Incapable de se déplacer
  if (hasTokenCondition(token, 'restrained') || hasTokenCondition(token, 'asleep')) {
    return false;
  }

  // Un joueur ne déplace que son propre pion : librement hors combat, à son tour en combat
  if (token.type === 'player') {
    const isOwner = isMyPlayerToken(token);

    if (!isOwner) return false;

    if (!tacticalMapState.currentTurn) return true;
    return tacticalMapState.currentTurn.slot === token.slot;
  }

  return false;
}

/**
 * Affiche l'infobulle d'informations tactiques d'un pion
 */
function showMapTooltip(token, clientX, clientY) {
  const tooltip = document.getElementById('map-token-tooltip');
  if (!tooltip || !mapContainer) return;

  document.getElementById('tooltip-token-icon').innerHTML = Icons.html(token.icon || 'pawn');
  document.getElementById('tooltip-token-name').textContent = token.name || 'Pion';
  document.getElementById('tooltip-token-type').textContent = token.type === 'monster' ? 'Monstre ou PNJ' : 'Héros';

  const hasHp = typeof token.hp === 'number' && typeof token.maxHp === 'number' && token.maxHp > 0;
  document.getElementById('tooltip-token-hp-container').classList.toggle('hidden', !hasHp);
  if (hasHp) {
    const pct = Math.max(0, Math.min(100, Math.round((token.hp / token.maxHp) * 100)));
    document.getElementById('tooltip-token-hp-val').textContent = `${token.hp} / ${token.maxHp}`;
    document.getElementById('tooltip-token-hp-bar').style.width = `${pct}%`;
  }

  const conditions = getTokenConditions(token);
  document.getElementById('tooltip-token-conditions-container').classList.toggle('hidden', !conditions.length);
  document.getElementById('tooltip-token-conditions-list').textContent = conditions
    .map((c) => `${c.name}${typeof c.duration === 'number' ? ` (${c.duration} tours)` : ''}`).join(', ');

  tooltip.classList.remove('hidden');
  const frame = mapContainer.getBoundingClientRect();
  let left = clientX - frame.left + 18;
  let top = clientY - frame.top + 18;
  if (left + tooltip.offsetWidth > frame.width) left = clientX - frame.left - tooltip.offsetWidth - 14;
  if (top + tooltip.offsetHeight > frame.height) top = clientY - frame.top - tooltip.offsetHeight - 14;
  tooltip.style.left = `${Math.max(8, left)}px`;
  tooltip.style.top = `${Math.max(8, top)}px`;
}

/**
 * Masque l'infobulle tactique
 */
function hideMapTooltip() {
  const tooltip = document.getElementById('map-token-tooltip');
  if (tooltip) tooltip.classList.add('hidden');
}

/**
 * Met à jour l'outil actif dans l'interface
 */
function setMapTool(toolName) {
  mapActiveTool = toolName;
  document.querySelectorAll('.map-tool-btn').forEach((btn) => {
    const isCurrent = btn.getAttribute('data-map-tool') === toolName;
    btn.classList.toggle('active', isCurrent);
    btn.classList.toggle('is-active', isCurrent);
    btn.setAttribute('aria-pressed', String(isCurrent));
  });
  // Le bouton du rail reste marqué quand l'outil actif vient de son menu
  document.querySelectorAll('.tool-group').forEach((group) => {
    group.querySelector('.tool-trigger')?.classList.toggle('is-active', Boolean(group.querySelector(`.menu [data-map-tool="${toolName}"]`)));
  });

  document.getElementById('chalk-settings-bar')?.classList.toggle('hidden', toolName !== 'chalk');
  fogDrawState.isDrawing = false;
  fogDrawState.points = [];
  updateFogNotice();

  const measureNotice = document.getElementById('hud-measure-notice');
  if (measureNotice) {
    measureNotice.textContent = TOOL_HINTS[toolName] || '';
    measureNotice.classList.toggle('hidden', !TOOL_HINTS[toolName]);
  }

  if (!mapCanvas) return;
  if (toolName === 'pan') mapCanvas.style.cursor = 'grab';
  else if (toolName === 'select') mapCanvas.style.cursor = 'default';
  else mapCanvas.style.cursor = toolName.endsWith('-delete') || toolName === 'chalk-eraser' ? 'pointer' : 'crosshair';
  requestMapRender();
}

/** Consigne affichée pendant l'usage d'un outil de brouillard. */
function updateFogNotice() {
  const notice = document.getElementById('hud-fog-drawing-notice');
  if (!notice) return;
  const verb = fogHides ? 'masquer' : 'révéler';
  notice.textContent = mapActiveTool === 'fog-poly'
    ? `Cliquez chaque sommet de la zone à ${verb}. Entrée ou double-clic pour finir, Échap pour annuler.`
    : `Glissez sur la carte pour ${verb} une zone.`;
  notice.classList.toggle('hidden', !(mapActiveTool.startsWith('fog-') && CURRENT_ROLE === 'mj'));
}

/** Les trois formes de brouillard révèlent, ou masquent à nouveau. */
function setFogHides(hides) {
  fogHides = hides;
  document.querySelectorAll('[data-fog-mode]').forEach((button) => {
    const isCurrent = (button.dataset.fogMode === 'hide') === hides;
    button.classList.toggle('is-active', isCurrent);
    button.setAttribute('aria-pressed', String(isCurrent));
  });
  updateFogNotice();
  requestMapRender();
}

function sendFogArea(area) {
  if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
  socket.emit(fogHides ? 'map:hide_fog' : 'map:reveal_fog', { area }, (res) => {
    if (!res?.success) notify(res?.error || 'Le brouillard n’a pas pu être modifié.');
  });
}

function addFogPoint(x, y) {
  const { points } = fogDrawState;
  // Cliquer sur le premier sommet referme la forme
  if (points.length >= 3 && Math.hypot(points[0].x - x, points[0].y - y) <= 12 / mapCamera.zoom) return finishFogPolygon();
  points.push({ x: Math.round(x), y: Math.round(y) });
  Object.assign(fogDrawState, { isDrawing: true, currentX: x, currentY: y });
  requestMapRender();
}

function finishFogPolygon() {
  const { points } = fogDrawState;
  if (points.length < 3) return;
  sendFogArea({ type: 'polygon', points });
  cancelFogPolygon();
}

function cancelFogPolygon() {
  fogDrawState.points = [];
  fogDrawState.isDrawing = false;
  requestMapRender();
}

/** Touches propres au polygone en cours ; renvoie true si la touche a servi. */
function handleFogPolygonKey(key) {
  if (mapActiveTool !== 'fog-poly' || !fogDrawState.points.length) return false;
  if (key === 'Enter') finishFogPolygon();
  else if (key === 'Escape') cancelFogPolygon();
  else if (key === 'Backspace') {
    fogDrawState.points.pop();
    if (!fogDrawState.points.length) cancelFogPolygon();
    requestMapRender();
  } else return false;
  return true;
}

/**
 * Initialise l'ouverture, fermeture et interaction des menus déroulants tactiques
 */
function initDropdowns() {
  const containers = document.querySelectorAll('.tool-group, .campaign');
  const setOpen = (container, isOpen) => {
    container.classList.toggle('open', isOpen);
    container.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', String(isOpen));
  };
  const closeAll = () => containers.forEach((container) => {
    if (container.classList.contains('open') && container.id !== 'tactical-shortcuts-panel') setOpen(container, false);
  });

  document.querySelectorAll('.tool-trigger, #btn-campaign-menu').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const container = trigger.closest('.tool-group, .campaign');
      const wasOpen = container.classList.contains('open');
      closeAll();
      setOpen(container, !wasOpen);
    });
  });

  // Choisir une action ou cliquer ailleurs referme le menu
  window.addEventListener('click', (e) => {
    if (e.target.closest('.menu-item') || !e.target.closest('.tool-group .menu, .campaign .menu')) closeAll();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [...containers].find((container) => container.classList.contains('open') && container.contains(document.activeElement));
    closeAll();
    open?.querySelector('[aria-expanded]')?.focus();
  });
}

/**
 * Met à jour les libellés de paramètres HUD (brouillard, éclairage jour/nuit, torche)
 */
function updateMapSettingsUI() {
  const isNight = tacticalMapState.lightingMode === 'night';
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('hud-fog-status', tacticalMapState.fogEnabled ? 'Brouillard' : 'Sans brouillard');
  setText('hud-lighting-status', isNight ? 'Nuit' : 'Jour');
  setText('label-day-night-btn', isNight ? 'Passer au jour' : 'Passer à la nuit');

  const hasTorch = Boolean(getMyPlayerToken()?.hasTorch);
  setText('torch-status-text', CURRENT_ROLE === 'mj' ? 'Torche du pion survolé' : hasTorch ? 'Éteindre ma torche' : 'Allumer ma torche');
  const torchBtn = document.getElementById('btn-toggle-my-torch');
  torchBtn?.classList.toggle('is-active', hasTorch);
  torchBtn?.setAttribute('aria-pressed', String(hasTorch));
}

/**
 * Initialise l'ensemble des interactions du moteur de carte et des modales
 */
function initTacticalMapUI() {
  mapCanvas = document.getElementById('tactical-map-canvas');
  mapContainer = document.getElementById('map-canvas-container');
  if (!mapCanvas || !mapContainer) return;
  mapCtx = mapCanvas.getContext('2d');

  resizeMapCanvas();
  new ResizeObserver(resizeMapCanvas).observe(mapContainer);

  // Initialisation des menus déroulants par catégorie
  initDropdowns();

  // 1. Outils de la barre supérieure
  document.querySelectorAll('.map-tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.getAttribute('data-map-tool');
      if (tool) setMapTool(tool);
    });
  });

  // Zoom buttons
  const btnZoomIn = document.getElementById('btn-map-zoom-in');
  if (btnZoomIn) {
    btnZoomIn.addEventListener('click', () => setZoom(mapCamera.zoom + 0.25));
  }

  const btnZoomOut = document.getElementById('btn-map-zoom-out');
  if (btnZoomOut) {
    btnZoomOut.addEventListener('click', () => setZoom(mapCamera.zoom - 0.25));
  }

  const btnCenter = document.getElementById('btn-map-center');
  if (btnCenter) {
    btnCenter.addEventListener('click', centerMapCamera);
  }

  // Réinitialiser le brouillard (MJ)
  document.querySelectorAll('[data-fog-mode]').forEach((button) => button.addEventListener('click', () => setFogHides(button.dataset.fogMode === 'hide')));
  mapCanvas.addEventListener('dblclick', () => {
    if (mapActiveTool !== 'fog-poly' || !fogDrawState.points.length) return;
    // Le second clic du double-clic a déjà ajouté un sommet au même endroit
    fogDrawState.points.pop();
    finishFogPolygon();
  });
  const btnResetFog = document.getElementById('btn-reset-fog');
  if (btnResetFog) {
    btnResetFog.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm('Recouvrir toute la carte de brouillard pour les joueurs ?')) {
        socket.emit('map:reset_fog', {});
      }
    });
  }

  // Réinitialiser les murs (MJ)
  const btnClearWalls = document.getElementById('btn-clear-walls');
  if (btnClearWalls) {
    btnClearWalls.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm('Retirer tous les murs de la carte ?')) {
        socket.emit('map:clear_walls', { roomId: CURRENT_ROOM, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.walls = [];
            hoveredWall = null;
            requestMapRender();
          }
        });
      }
    });
  }

  // Basculer Mode Jour / Mode Nuit (MJ)
  const btnToggleDayNight = document.getElementById('btn-toggle-day-night');
  if (btnToggleDayNight) {
    btnToggleDayNight.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      const nextMode = tacticalMapState.lightingMode === 'night' ? 'day' : 'night';
      socket.emit('map:set_lighting_mode', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, mode: nextMode }, (res) => {
        if (res?.success) {
          tacticalMapState.lightingMode = res.lightingMode;
          updateMapSettingsUI();
          requestMapRender();
        }
      });
    });
  }

  // Effacer les lumières fixes (MJ)
  const btnClearLights = document.getElementById('btn-clear-lights');
  if (btnClearLights) {
    btnClearLights.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm('Retirer tous les braseros de la carte ?')) {
        socket.emit('map:clear_lights', { roomId: CURRENT_ROOM, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.lights = [];
            requestMapRender();
          }
        });
      }
    });
  }

  // Allumer / éteindre sa torche personnelle (Joueur ou MJ)
  const btnToggleTorch = document.getElementById('btn-toggle-my-torch');
  if (btnToggleTorch) {
    btnToggleTorch.addEventListener('click', () => {
      let targetToken = getMyPlayerToken();
      if (CURRENT_ROLE === 'mj' && hoveredToken) {
        targetToken = hoveredToken;
      }
      if (!targetToken) {
        if (CURRENT_ROLE === 'mj') {
          notify('Survolez un pion, puis appuyez sur T pour sa torche.');
        } else {
          notify('Votre pion n’est pas sur la carte.');
        }
        return;
      }
      socket.emit('map:toggle_torch', { roomId: CURRENT_ROOM, tokenId: targetToken.id, role: CURRENT_ROLE }, (res) => {
        if (res?.success) {
          targetToken.hasTorch = res.hasTorch;
          updateMapSettingsUI();
          requestMapRender();
        }
      });
    });
  }

  // 2. Événements Souris sur le Canvas
  mapCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // Sous Windows, ce menu arrive après un glisser de caméra au bouton droit : rien à ouvrir.
    if (Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) > 5) return;
    if (CURRENT_ROLE === 'mj') {
      const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

      // Clic droit par le MJ sur n'importe quel pion : édition (PV, nom, taille, image) ou retrait
      if (hoveredToken) {
        isMapPanning = false;
        window.openTokenEditor(hoveredToken.id);
        return;
      }

      // Clic droit par le MJ sur une lumière fixe : portée, extinction, retrait
      const clickedLight = findLightAtPoint(worldX, worldY, 22);
      if (clickedLight) {
        isMapPanning = false;
        window.openLightEditor(clickedLight);
        return;
      }

      // Clic droit par le MJ sur un mur ou une porte
      const clickedWall = findWallAtPoint(worldX, worldY);
      if (clickedWall) {
        if (clickedWall.wallType === 'door') {
          // Verrouiller / Déverrouiller la porte à clé
          socket.emit('map:lock_door', { roomId: CURRENT_ROOM, doorId: clickedWall.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success && res.door) {
              const idx = (tacticalMapState.walls || []).findIndex((w) => w.id === res.door.id);
              if (idx !== -1) tacticalMapState.walls[idx] = res.door;
              requestMapRender();
            }
          });
          return;
        }

        if (confirm('Retirer ce mur ?')) {
          socket.emit('map:remove_wall', { roomId: CURRENT_ROOM, wallId: clickedWall.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success) {
              tacticalMapState.walls = (tacticalMapState.walls || []).filter((w) => w.id !== clickedWall.id);
              hoveredWall = null;
              requestMapRender();
            }
          });
        }
        return;
      }

      // Clic droit par le MJ sur un objet interactif : ouvrir l'édition rapide
      const clickedPropRight = findPropAtPoint(worldX, worldY, 12);
      if (clickedPropRight) {
        openPropEditModal(clickedPropRight);
        return;
      }

      const editable = findNoteAtPoint(worldX, worldY) || findTrapAtPoint(worldX, worldY, 30) || findZoneAtPoint(worldX, worldY);
      if (editable) {
        isMapPanning = false;
        window.openMapElementEditor(editable);
      }
    }
  });

  mapCanvas.addEventListener('mousedown', (e) => {
    const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

    // Pan caméra : Clic molette (1), clic droit (2), ou outil 'pan' avec clic gauche (0)
    if (e.button === 1 || e.button === 2 || (e.button === 0 && mapActiveTool === 'pan')) {
      isMapPanning = true;
      panStart = { x: e.clientX, y: e.clientY };
      cameraStart = { x: mapCamera.x, y: mapCamera.y };
      mapCanvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button === 0) {
      // Raccourci universel Alt + Clic gauche : Signal d'attention lumineux (Ping)
      if (e.altKey) {
        sendMapPing(worldX, worldY);
        return;
      }

      // Outil Signal d'Attention (Ping)
      if (mapActiveTool === 'ping') {
        sendMapPing(worldX, worldY);
        return;
      }

      if (mapActiveTool === 'note' && CURRENT_ROLE === 'mj') {
        window.openNoteEditor({ x: Math.round(worldX), y: Math.round(worldY) });
        return;
      }

      // Outil Craie Tactique (Dessin libre)
      if (mapActiveTool === 'chalk') {
        chalkState.isDrawing = true;
        chalkState.currentPoints = [{ x: Math.round(worldX), y: Math.round(worldY) }];
        requestMapRender();
        return;
      }

      // Outil Gomme à Craie
      if (mapActiveTool === 'chalk-eraser') {
        const targetDrawing = findDrawingAtPoint(worldX, worldY, 15);
        if (targetDrawing && CURRENT_ROLE !== 'mj' && !targetDrawing.mine) {
          notify('Vous ne pouvez gommer que vos propres traits.');
          return;
        }
        if (targetDrawing && CURRENT_ROOM) {
          socket.emit('draw:erase', { roomId: CURRENT_ROOM, drawingId: targetDrawing.id });
          tacticalMapState.drawings = (tacticalMapState.drawings || []).filter((d) => d.id !== targetDrawing.id);
          hoveredDrawing = null;
          requestMapRender();
        }
        return;
      }

      // Outil de pose de Brasero / Source lumineuse fixe (MJ uniquement)
      if (mapActiveTool === 'light' && CURRENT_ROLE === 'mj') {
        const lightData = {
          x: Math.round(worldX),
          y: Math.round(worldY),
          radius: lastLightRadius,
          label: 'Brasero'
        };
        socket.emit('map:add_light', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, light: lightData }, (res) => {
          if (res?.success && res.light) {
            if (!Array.isArray(tacticalMapState.lights)) tacticalMapState.lights = [];
            tacticalMapState.lights.push(res.light);
            requestMapRender();
          }
        });
        return;
      }

      // Outils de tracé de murs, gouffres et portes (MJ uniquement)
      if (isWallTool(mapActiveTool) && CURRENT_ROLE === 'mj') {
        const snap = findSnapEndpoint(worldX, worldY);
        wallDrawState.isDrawing = true;
        wallDrawState.toolType = mapActiveTool;
        wallDrawState.startX = snap.x;
        wallDrawState.startY = snap.y;
        wallDrawState.currentX = snap.x;
        wallDrawState.currentY = snap.y;
        requestMapRender();
        return;
      }

      // Outil de démolition de mur (MJ uniquement)
      if (mapActiveTool === 'wall-delete' && CURRENT_ROLE === 'mj') {
        const targetWall = findWallAtPoint(worldX, worldY);
        if (targetWall && CURRENT_ROOM) {
          socket.emit('map:remove_wall', { roomId: CURRENT_ROOM, wallId: targetWall.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success) {
              tacticalMapState.walls = (tacticalMapState.walls || []).filter((w) => w.id !== targetWall.id);
              hoveredWall = null;
              requestMapRender();
            }
          });
        }
        return;
      }

      // Outils de tracé de surfaces et zones de danger (MJ uniquement)
      if (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete' && CURRENT_ROLE === 'mj') {
        const subType = mapActiveTool.replace('zone-', '');
        zoneDrawState.isDrawing = true;
        zoneDrawState.subType = subType;
        zoneDrawState.shape = 'rect';
        zoneDrawState.startX = Math.round(worldX);
        zoneDrawState.startY = Math.round(worldY);
        zoneDrawState.currentX = Math.round(worldX);
        zoneDrawState.currentY = Math.round(worldY);
        requestMapRender();
        return;
      }

      // Outil de dissipation de zone (MJ uniquement)
      if (mapActiveTool === 'zone-delete' && CURRENT_ROLE === 'mj') {
        const targetZone = findZoneAtPoint(worldX, worldY);
        if (targetZone && CURRENT_ROOM) {
          socket.emit('map:remove_zone', { roomId: CURRENT_ROOM, zoneId: targetZone.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success) {
              tacticalMapState.zones = (tacticalMapState.zones || []).filter((z) => z.id !== targetZone.id);
              hoveredZone = null;
              requestMapRender();
            }
          });
        }
        return;
      }

      // Outils de pose de pièges et mécanismes dissimulés (MJ uniquement)
      if (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete' && CURRENT_ROLE === 'mj') {
        const rawType = mapActiveTool.replace('trap-', '');
        const trapType = rawType.replace(/-/g, '_');
        const trapConfigs = {
          'pit': { label: 'Fosse', dc: 12, damage: 5, condition: 'prone', r: 25 },
          'snare': { label: 'Piège à mâchoires', dc: 13, damage: 6, condition: 'restrained', r: 25 },
          'poison_dart': { label: 'Fléchettes empoisonnées', dc: 14, damage: 4, condition: 'poisoned', r: 25 },
          'secret_passage': { label: 'Passage secret', dc: 13, damage: 0, condition: null, r: 30 }
        };
        const cfg = trapConfigs[trapType] || { label: 'Mécanisme', dc: 12, damage: 5, condition: null, r: 25 };
        const trapData = {
          x: Math.round(worldX),
          y: Math.round(worldY),
          r: cfg.r,
          subType: trapType,
          label: cfg.label,
          dc: cfg.dc,
          damage: cfg.damage,
          condition: cfg.condition,
          revealed: false,
          triggered: false,
          disarmed: false
        };
        socket.emit('map:add_trap', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, trap: trapData }, (res) => {
          if (res?.success && res.trap) {
            if (!Array.isArray(tacticalMapState.traps)) tacticalMapState.traps = [];
            if (!tacticalMapState.traps.some((t) => t.id === res.trap.id)) {
              tacticalMapState.traps.push(res.trap);
            }
            requestMapRender();
            if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
          }
        });
        return;
      }

      // Outil de démantèlement de piège (MJ uniquement)
      if (mapActiveTool === 'trap-delete' && CURRENT_ROLE === 'mj') {
        const targetTrap = findTrapAtPoint(worldX, worldY, 30);
        if (targetTrap && CURRENT_ROOM) {
          socket.emit('map:remove_trap', { roomId: CURRENT_ROOM, trapId: targetTrap.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success) {
              tacticalMapState.traps = (tacticalMapState.traps || []).filter((t) => t.id !== targetTrap.id);
              hoveredTrap = null;
              requestMapRender();
              if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
            }
          });
        }
        return;
      }

      // Outil de pose de téléporteur / transition de scène (MJ uniquement)
      if (mapActiveTool === 'teleport' && CURRENT_ROLE === 'mj') {
        openTeleportConfigModal(Math.round(worldX), Math.round(worldY));
        return;
      }

      // Outil de démantèlement de téléporteur (MJ uniquement)
      if (mapActiveTool === 'teleport-delete' && CURRENT_ROLE === 'mj') {
        const targetTp = findTeleporterAtPoint(worldX, worldY, 35);
        if (targetTp && CURRENT_ROOM) {
          socket.emit('scene:remove_teleporter', { roomId: CURRENT_ROOM, teleporterId: targetTp.id, role: CURRENT_ROLE });
        }
        return;
      }

      // Outil de pose d'Objet / PNJ Bac à Sable (MJ uniquement)
      if (mapActiveTool === 'prop' && CURRENT_ROLE === 'mj') {
        openPropEditModal(null, { x: Math.round(worldX), y: Math.round(worldY) });
        return;
      }

      // Outil de suppression d'Objet / PNJ (MJ uniquement)
      if (mapActiveTool === 'prop-delete' && CURRENT_ROLE === 'mj') {
        const targetProp = findPropAtPoint(worldX, worldY, 15);
        if (targetProp && CURRENT_ROOM) {
          if (confirm(`Retirer ${targetProp.name || 'cet objet'} de la carte ?`)) {
            socket.emit('prop:remove', { roomId: CURRENT_ROOM, propId: targetProp.id, role: CURRENT_ROLE });
            tacticalMapState.props = (tacticalMapState.props || []).filter((p) => p.id !== targetProp.id);
            hoveredProp = null;
            requestMapRender();
          }
        }
        return;
      }

      // Outils de mesure et de gabarits de sorts AoE
      if (mapActiveTool === 'measure' || mapActiveTool === 'aoe-circle' || mapActiveTool === 'aoe-cone' || mapActiveTool === 'aoe-line') {
        measureState.isMeasuring = true;
        measureState.type = mapActiveTool;
        measureState.startX = worldX;
        measureState.startY = worldY;
        measureState.currentX = worldX;
        measureState.currentY = worldY;

        // Aimantation au centre d'un pion proche
        const tokens = tacticalMapState.tokens || [];
        for (let i = tokens.length - 1; i >= 0; i--) {
          const t = tokens[i];
          const radius = (t.size || 40) / 2;
          if (Math.hypot(worldX - t.x, worldY - t.y) <= radius + 12) {
            measureState.startX = t.x;
            measureState.startY = t.y;
            break;
          }
        }
        requestMapRender();
        return;
      }

      // Outil Sélection / Déplacement de pions et Interaction avec les Portes
      if (mapActiveTool === 'select') {
        const tokens = tacticalMapState.tokens || [];
        let clickedToken = null;

        // Détection du pion sous le curseur (recherche inverse pour prendre le pion au-dessus)
        for (let i = tokens.length - 1; i >= 0; i--) {
          const t = tokens[i];
          const radius = (t.size || 40) / 2;
          const dist = Math.hypot(worldX - t.x, worldY - t.y);
          if (dist <= radius + 6) {
            clickedToken = t;
            break;
          }
        }

        if (clickedToken) {
          if (!isTokenVisibleToCurrentClient(clickedToken) || isSpectator()) {
            return;
          }
          if (isMyPlayerToken(clickedToken)) selectHero(clickedToken.slot);
          if (canUserMoveToken(clickedToken)) {
            draggedToken = clickedToken;
            dragIgnoresWalls = false;
            dragFree = false;
            dragTokenInitialPos = { x: clickedToken.x, y: clickedToken.y };
            dragOffset = { x: worldX - clickedToken.x, y: worldY - clickedToken.y };
            dragWaypoints = [];
            mapCanvas.style.cursor = 'grabbing';
            hideMapTooltip();
          } else {
            if (clickedToken.locked) {
              notify('Ce pion est verrouillé.');
            } else if (CURRENT_ROLE !== 'mj' && campaignSettings.movementPaused) {
              notify('Le MJ a suspendu les déplacements.');
            } else if (hasTokenCondition(clickedToken, 'restrained')) {
              notify('Ce pion est entravé, il ne peut pas bouger.');
            } else if (hasTokenCondition(clickedToken, 'asleep')) {
              notify('Ce pion est endormi, il ne peut pas bouger.');
            } else {
              const isOwner = isMyPlayerToken(clickedToken);
              if (isOwner) {
                const activeTurnName = tacticalMapState.currentTurn?.name || 'En attente';
                notify(`Ce n’est pas votre tour. C’est à ${activeTurnName} de jouer.`);
              } else {
                notify('Vous ne pouvez déplacer que votre pion.');
              }
            }
          }
          return;
        }

        const clickedNote = CURRENT_ROLE === 'mj' && findNoteAtPoint(worldX, worldY);
        if (clickedNote) {
          window.openNoteEditor(clickedNote);
          return;
        }

        // Clic sur une porte interactive pour basculer Ouvert / Fermé
        const clickedDoor = findWallAtPoint(worldX, worldY, 18);
        if (clickedDoor && clickedDoor.wallType === 'door') {
          if (CURRENT_ROLE !== 'mj') {
            if (isSpectator()) return;
            if (getMyPlayerToken()) {
              const distToDoor = Math.min(...getMyPlayerTokens().map((t) => distToSegment(t.x, t.y, clickedDoor.x1, clickedDoor.y1, clickedDoor.x2, clickedDoor.y2)));
              if (distToDoor > 120) {
                notify(`Approchez-vous à moins de ${formatDistance(120)} de la porte.`);
                return;
              }
            }
          }

          socket.emit('map:toggle_door', { roomId: CURRENT_ROOM, doorId: clickedDoor.id, role: CURRENT_ROLE }, (res) => {
            if (res?.success && res.door) {
              const idx = (tacticalMapState.walls || []).findIndex((w) => w.id === res.door.id);
              if (idx !== -1) tacticalMapState.walls[idx] = res.door;
              requestMapRender();
            } else if (res?.locked) {
              notify('La porte est verrouillée.');
            }
          });
          return;
        }

        // Clic sur un objet ou PNJ interactif (Bac à sable)
        const clickedProp = findPropAtPoint(worldX, worldY, 12);
        if (clickedProp) {
          if (CURRENT_ROLE === 'mj') {
            draggedProp = clickedProp;
            dragPropInitialPos = { x: clickedProp.x, y: clickedProp.y };
            dragPropOffset = { x: worldX - clickedProp.x, y: worldY - clickedProp.y };
            mapCanvas.style.cursor = 'grabbing';
            hideMapTooltip();
          } else {
            const maxDist = clickedProp.interactionRadius || 120;
            if (getMyPlayerToken()) {
              const dist = Math.min(...getMyPlayerTokens().map((t) => Math.hypot(t.x - clickedProp.x, t.y - clickedProp.y)));
              if (dist > maxDist) {
                notify(`Trop loin de ${clickedProp.name || 'cet objet'} : ${formatDistance(dist)}. Approchez-vous à moins de ${formatDistance(maxDist)}.`);
                return;
              }
            }
            openPropDetailModal(clickedProp);
          }
          return;
        }
      }

      // Outils Révélation du Brouillard (MJ uniquement)
      if (mapActiveTool === 'fog-poly' && CURRENT_ROLE === 'mj') {
        addFogPoint(worldX, worldY);
        return;
      }
      if ((mapActiveTool === 'fog-rect' || mapActiveTool === 'fog-circle') && CURRENT_ROLE === 'mj') {
        fogDrawState.isDrawing = true;
        fogDrawState.startX = worldX;
        fogDrawState.startY = worldY;
        fogDrawState.currentX = worldX;
        fogDrawState.currentY = worldY;
        requestMapRender();
      }
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!mapCanvas) return;
    const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

    // Mise à jour des coordonnées HUD
    const hudCoords = document.getElementById('hud-coordinates');
    if (hudCoords) {
      hudCoords.textContent = `${Math.round(worldX)}, ${Math.round(worldY)}`;
    }

    // 1. Pan de caméra actif
    if (isMapPanning) {
      const dx = e.clientX - panStart.x;
      const dy = e.clientY - panStart.y;
      mapCamera.x = cameraStart.x + dx;
      mapCamera.y = cameraStart.y + dy;
      requestMapRender();
      return;
    }

    // 1b. Tracé de Craie Tactique libre en cours
    if (chalkState.isDrawing) {
      const pts = chalkState.currentPoints;
      const lastPt = pts[pts.length - 1];
      if (!lastPt || Math.hypot(worldX - lastPt.x, worldY - lastPt.y) >= 4) {
        pts.push({ x: Math.round(worldX), y: Math.round(worldY) });
        requestMapRender();
      }
      return;
    }

    // 1c. Déplacement d'un objet interactif en cours (MJ)
    if (draggedProp && CURRENT_ROLE === 'mj') {
      draggedProp.x = Math.round(worldX - dragPropOffset.x);
      draggedProp.y = Math.round(worldY - dragPropOffset.y);

      const now = Date.now();
      if (now - lastMoveEmitTime > 35 && CURRENT_ROOM) {
        lastMoveEmitTime = now;
        socket.emit('prop:move', {
          roomId: CURRENT_ROOM,
          propId: draggedProp.id,
          x: draggedProp.x,
          y: draggedProp.y,
          role: CURRENT_ROLE
        });
      }
      requestMapRender();
      return;
    }

    // 2. Déplacement d'un pion actif avec détection physique de collision contre les murs
    if (draggedToken) {
      let targetX = worldX - dragOffset.x;
      let targetY = worldY - dragOffset.y;
      const tokenRadius = (draggedToken.size || 40) / 2;
      const currentPath = [dragTokenInitialPos, { x: targetX, y: targetY }];
      const speed = getTokenSpeed(draggedToken, currentPath);

      // Restriction physique du déplacement à la zone de mouvement autorisée pour les joueurs
      if (CURRENT_ROLE !== 'mj') {
        const dX = targetX - dragTokenInitialPos.x;
        const dY = targetY - dragTokenInitialPos.y;
        const distFromStart = mapDistance(dragTokenInitialPos, { x: targetX, y: targetY });
        if (distFromStart > speed.standardPx) {
          targetX = dragTokenInitialPos.x + (dX / distFromStart) * speed.standardPx;
          targetY = dragTokenInitialPos.y + (dY / distFromStart) * speed.standardPx;
        }
      }

      // Détection de collision physique contre les murs (joueurs ET monstres bloqués)
      // Maj maintenue par le MJ : le pion traverse les murs.
      dragIgnoresWalls = CURRENT_ROLE === 'mj' && (dragIgnoresWalls || e.shiftKey);
      const collision = dragIgnoresWalls ? { collided: false } : checkWallCollision(draggedToken.x, draggedToken.y, targetX, targetY, tokenRadius);

      if (!collision.collided) {
        draggedToken.x = targetX;
        draggedToken.y = targetY;
      } else {
        // Glissement le long des parois (axe X)
        const slideX = checkWallCollision(draggedToken.x, draggedToken.y, targetX, draggedToken.y, tokenRadius);
        if (!slideX.collided) {
          draggedToken.x = targetX;
        } else {
          // Glissement le long des parois (axe Y)
          const slideY = checkWallCollision(draggedToken.x, draggedToken.y, draggedToken.x, targetY, tokenRadius);
          if (!slideY.collided) {
            draggedToken.y = targetY;
          } else {
            // Mouvement totalement bloqué par la paroi
            const isChasm = collision.wall?.wallType === 'chasm';
            const isDoor = collision.wall?.wallType === 'door';
            wallCollisionActive = { x: targetX, y: targetY, time: Date.now(), isChasm, isDoor };
          }
        }
      }

      // Aperçu pour la table, une quinzaine de fois par seconde ; seul le lâcher compte
      const now = Date.now();
      if (now - lastMoveEmitTime > 65 && CURRENT_ROOM) {
        lastMoveEmitTime = now;
        socket.volatile.emit('map:drag_token', { tokenId: draggedToken.id, x: Math.round(draggedToken.x), y: Math.round(draggedToken.y) });
      }

      dragFree = e.altKey;
      requestMapRender();
      return;
    }

    // 3. Mesure ou Gabarit AoE actif
    if (measureState.isMeasuring) {
      measureState.currentX = worldX;
      measureState.currentY = worldY;

      // Émission throttled à ~35ms pour le suivi en direct chez les autres joueurs
      const now = Date.now();
      if (now - lastMeasureEmitTime > 35 && CURRENT_ROOM) {
        lastMeasureEmitTime = now;
        socket.emit('map:measure', {
          roomId: CURRENT_ROOM,
          type: measureState.type,
          startX: measureState.startX,
          startY: measureState.startY,
          currentX: measureState.currentX,
          currentY: measureState.currentY,
          sender: CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? 'Maître du Jeu' : 'Joueur'),
          color: mySelectedColor || (MAP_THEME.line),
          isMJ: CURRENT_ROLE === 'mj'
        });
      }

      requestMapRender();
      return;
    }

    // 4. Tracé de brouillard actif (MJ)
    if (fogDrawState.isDrawing && CURRENT_ROLE === 'mj') {
      fogDrawState.currentX = worldX;
      fogDrawState.currentY = worldY;
      requestMapRender();
      return;
    }

    // 4b. Tracé de mur, gouffre ou porte actif (MJ)
    if (wallDrawState.isDrawing && CURRENT_ROLE === 'mj') {
      const snap = findSnapEndpoint(worldX, worldY, e.altKey);
      wallDrawState.currentX = snap.x;
      wallDrawState.currentY = snap.y;
      requestMapRender();
      return;
    }

    // 4c. Tracé de surface ou zone de danger actif (MJ)
    if (zoneDrawState.isDrawing && CURRENT_ROLE === 'mj') {
      zoneDrawState.currentX = worldX;
      zoneDrawState.currentY = worldY;
      requestMapRender();
      return;
    }

    // 5. Détection du survol d'éléments interactifs
    // A0. Survol en mode Gomme à Craie
    if (mapActiveTool === 'chalk-eraser') {
      const prevHoverDrawing = hoveredDrawing;
      hoveredDrawing = findDrawingAtPoint(worldX, worldY, 15);
      if (hoveredDrawing !== prevHoverDrawing) requestMapRender();
      mapCanvas.style.cursor = hoveredDrawing ? 'pointer' : 'crosshair';
      return;
    }

    // A. Survol en mode Détection / Démolition de Mur (MJ)
    if (CURRENT_ROLE === 'mj' && mapActiveTool === 'wall-delete') {
      const prevHover = hoveredWall;
      hoveredWall = findWallAtPoint(worldX, worldY);
      if (hoveredWall !== prevHover) requestMapRender();
      mapCanvas.style.cursor = hoveredWall ? 'pointer' : 'crosshair';
      return;
    }

    // A2. Survol en mode Dissipation de Zone (MJ)
    if (CURRENT_ROLE === 'mj' && mapActiveTool === 'zone-delete') {
      const prevHoverZone = hoveredZone;
      hoveredZone = findZoneAtPoint(worldX, worldY);
      if (hoveredZone !== prevHoverZone) requestMapRender();
      mapCanvas.style.cursor = hoveredZone ? 'pointer' : 'crosshair';
      return;
    }

    // A3. Survol en mode Démantèlement de Piège (MJ)
    if (CURRENT_ROLE === 'mj' && mapActiveTool === 'trap-delete') {
      const prevHoverTrap = hoveredTrap;
      hoveredTrap = findTrapAtPoint(worldX, worldY, 30);
      if (hoveredTrap !== prevHoverTrap) requestMapRender();
      mapCanvas.style.cursor = hoveredTrap ? 'pointer' : 'crosshair';
      return;
    }

    // A4. Survol en mode Démantèlement de Téléporteur (MJ)
    if (CURRENT_ROLE === 'mj' && mapActiveTool === 'teleport-delete') {
      const prevHoverTp = hoveredTeleport;
      hoveredTeleport = findTeleporterAtPoint(worldX, worldY, 35);
      if (hoveredTeleport !== prevHoverTp) requestMapRender();
      mapCanvas.style.cursor = hoveredTeleport ? 'pointer' : 'crosshair';
      return;
    }

    // A5. Survol en mode Suppression d'Objet (MJ)
    if (CURRENT_ROLE === 'mj' && mapActiveTool === 'prop-delete') {
      const prevHoverProp = hoveredProp;
      hoveredProp = findPropAtPoint(worldX, worldY, 15);
      if (hoveredProp !== prevHoverProp) requestMapRender();
      mapCanvas.style.cursor = hoveredProp ? 'pointer' : 'crosshair';
      return;
    }

    // Détection continue du survol d'un téléporteur
    const prevHoverTp = hoveredTeleport;
    hoveredTeleport = findTeleporterAtPoint(worldX, worldY, 35);
    if (hoveredTeleport !== prevHoverTp) requestMapRender();

    // B. Survol en mode Tracé de Mur, Gouffre ou Porte (MJ avec aimantation)
    if (CURRENT_ROLE === 'mj' && isWallTool(mapActiveTool)) {
      const snap = findSnapEndpoint(worldX, worldY);
      mapCanvas.style.cursor = snap.snapped ? 'copy' : 'crosshair';
    }

    // B2. Détection du survol de porte ou d'objet en mode Sélection (Joueurs et MJ)
    if (mapActiveTool === 'select') {
      const doorNear = findWallAtPoint(worldX, worldY, 18);
      if (doorNear && doorNear.wallType === 'door') {
        if (hoveredWall !== doorNear) {
          hoveredWall = doorNear;
          requestMapRender();
        }
        mapCanvas.style.cursor = 'pointer';
      } else if (hoveredWall && hoveredWall.wallType === 'door') {
        hoveredWall = null;
        requestMapRender();
      }

      // Détection continue du survol d'un objet interactif
      const propNear = findPropAtPoint(worldX, worldY, 12);
      if (propNear !== hoveredProp) {
        hoveredProp = propNear;
        requestMapRender();
      }
      if (hoveredProp) {
        mapCanvas.style.cursor = 'pointer';
      }
    }

    // C. Détection du survol de pion
    const rect = mapCanvas.getBoundingClientRect();
    if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
      const tokens = tacticalMapState.tokens || [];
      let foundToken = null;

      for (let i = tokens.length - 1; i >= 0; i--) {
        const t = tokens[i];
        const radius = (t.size || 40) / 2;
        const dist = Math.hypot(worldX - t.x, worldY - t.y);
        if (dist <= radius + 6) {
          foundToken = t;
          break;
        }
      }

      if (foundToken) {
        if (!isTokenVisibleToCurrentClient(foundToken)) {
          foundToken = null;
        }
      }

      if (foundToken) {
        hoveredToken = foundToken;
        if (
          mapActiveTool === 'measure' ||
          mapActiveTool.startsWith('aoe-') ||
          isWallTool(mapActiveTool) ||
          mapActiveTool === 'light' ||
          mapActiveTool === 'teleport' ||
          (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete') ||
          (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete')
        ) {
          mapCanvas.style.cursor = 'crosshair';
        } else {
          mapCanvas.style.cursor = canUserMoveToken(foundToken) ? 'grab' : 'pointer';
        }
        showMapTooltip(foundToken, e.clientX, e.clientY);
      } else {
        hoveredToken = null;
        hideMapTooltip();
        if (mapActiveTool === 'pan') {
          mapCanvas.style.cursor = 'grab';
        } else if (
          mapActiveTool.startsWith('fog-') ||
          mapActiveTool === 'measure' ||
          mapActiveTool.startsWith('aoe-') ||
          isWallTool(mapActiveTool) ||
          mapActiveTool === 'light' ||
          mapActiveTool === 'teleport' ||
          (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete') ||
          (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete')
        ) {
          mapCanvas.style.cursor = 'crosshair';
        } else if (mapActiveTool === 'wall-delete' || mapActiveTool === 'zone-delete' || mapActiveTool === 'trap-delete' || mapActiveTool === 'teleport-delete') {
          mapCanvas.style.cursor = 'pointer';
        } else {
          mapCanvas.style.cursor = hoveredTeleport ? 'pointer' : 'default';
        }
      }
      requestMapRender();
    }
  });

  window.addEventListener('mouseup', () => {
    if (isMapPanning) {
      isMapPanning = false;
      mapCanvas.style.cursor = mapActiveTool === 'pan' ? 'grab' : 'default';
    }

    // Fin du tracé de Craie Tactique
    if (chalkState.isDrawing) {
      chalkState.isDrawing = false;
      const pts = chalkState.currentPoints;
      if (pts.length > 0 && CURRENT_ROOM) {
        const stroke = {
          id: `draw_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          author: CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? 'Maître du Jeu' : 'Aventurier'),
          color: chalkState.color,
          width: chalkState.width,
          isEphemeral: chalkState.isEphemeral,
          points: pts,
          createdAt: Date.now()
        };

        if (stroke.isEphemeral) {
          ephemeralDrawings.push({ ...stroke, maxAge: 5000 });
        } else {
          if (!Array.isArray(tacticalMapState.drawings)) tacticalMapState.drawings = [];
          tacticalMapState.drawings.push({ ...stroke, mine: true });
        }

        socket.emit('draw:stroke', { roomId: CURRENT_ROOM, stroke });
      }
      chalkState.currentPoints = [];
      requestMapRender();
    }

    // Fin du déplacement d'un objet interactif par le MJ
    if (draggedProp) {
      const movedDist = Math.hypot(draggedProp.x - dragPropInitialPos.x, draggedProp.y - dragPropInitialPos.y);
      if (CURRENT_ROOM) {
        socket.emit('prop:move', {
          roomId: CURRENT_ROOM,
          propId: draggedProp.id,
          x: draggedProp.x,
          y: draggedProp.y,
          role: CURRENT_ROLE
        });
      }
      // Si c'était un simple clic (< 5px), ouvrir la fiche d'inspection / interaction
      if (movedDist < 5) {
        openPropDetailModal(draggedProp);
      }
      draggedProp = null;
      mapCanvas.style.cursor = 'default';
      requestMapRender();
    }

    // Fin du tracé de mesure ou de gabarit AoE
    if (measureState.isMeasuring) {
      measureState.isMeasuring = false;
      if (CURRENT_ROOM) {
        socket.emit('map:clear_measure', { roomId: CURRENT_ROOM });
      }
      requestMapRender();
    }

    // Fin du tracé de mur, gouffre ou porte par le MJ
    if (wallDrawState.isDrawing && CURRENT_ROLE === 'mj') {
      wallDrawState.isDrawing = false;
      const len = Math.hypot(wallDrawState.currentX - wallDrawState.startX, wallDrawState.currentY - wallDrawState.startY);
      if (len >= 15 && CURRENT_ROOM) {
        const wallData = {
          x1: Math.round(wallDrawState.startX),
          y1: Math.round(wallDrawState.startY),
          x2: Math.round(wallDrawState.currentX),
          y2: Math.round(wallDrawState.currentY),
          wallType: wallDrawState.toolType
        };
        socket.emit('map:add_wall', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, wall: wallData }, (res) => {
          if (res?.success && res.wall) {
            if (!Array.isArray(tacticalMapState.walls)) tacticalMapState.walls = [];
            if (!tacticalMapState.walls.some((w) => w.id === res.wall.id)) {
              tacticalMapState.walls.push(res.wall);
            }
            requestMapRender();
          }
        });
      }
      requestMapRender();
    }

    // Fin du tracé de surface ou zone de danger par le MJ
    if (zoneDrawState.isDrawing && CURRENT_ROLE === 'mj') {
      zoneDrawState.isDrawing = false;
      const minX = Math.min(zoneDrawState.startX, zoneDrawState.currentX);
      const minY = Math.min(zoneDrawState.startY, zoneDrawState.currentY);
      const w = Math.abs(zoneDrawState.currentX - zoneDrawState.startX);
      const h = Math.abs(zoneDrawState.currentY - zoneDrawState.startY);

      if (w >= 15 && h >= 15 && CURRENT_ROOM) {
        const subType = zoneDrawState.subType || 'swamp';
        const isHazard = ['fire', 'poison', 'acid'].includes(subType);
        const type = isHazard ? 'hazard' : 'difficult';
        const zoneLabels = {
          'swamp': 'Marais',
          'water': 'Eau profonde',
          'rubble': 'Gravats',
          'web': 'Toiles d’araignée',
          'fire': 'Flammes',
          'poison': 'Poison',
          'acid': 'Acide'
        };
        const damages = { 'fire': 4, 'poison': 3, 'acid': 5 };
        const conditions = { 'fire': 'burning', 'poison': 'poisoned' };

        const zoneData = {
          type,
          subType,
          shape: 'rect',
          x: Math.round(minX),
          y: Math.round(minY),
          w: Math.round(w),
          h: Math.round(h),
          label: zoneLabels[subType] || 'Zone d\'effet',
          damage: damages[subType] || 0,
          condition: conditions[subType] || null,
          slowFactor: 0.5
        };

        socket.emit('map:add_zone', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, zone: zoneData }, (res) => {
          if (res?.success && res.zone) {
            if (!Array.isArray(tacticalMapState.zones)) tacticalMapState.zones = [];
            if (!tacticalMapState.zones.some((z) => z.id === res.zone.id)) {
              tacticalMapState.zones.push(res.zone);
            }
            requestMapRender();
          }
        });
      }
      requestMapRender();
    }

    if (draggedToken) {
      // Preview remains local; the server alone accepts movement and applies traps/hazards.
      const movedTokenId = draggedToken.id;
      Object.assign(draggedToken, tokenLanding(draggedToken, dragTokenInitialPos, draggedToken.x, draggedToken.y, dragFree));
      if (CURRENT_ROOM) {
        socket.emit('map:move_token', {
          operationId: newOperationId(),
          roomId: CURRENT_ROOM,
          tokenId: movedTokenId,
          x: draggedToken.x,
          y: draggedToken.y,
          ignoreWalls: dragIgnoresWalls
        }, (response) => {
          if (response?.success && response.token) {
            const index = tacticalMapState.tokens.findIndex(t => t.id === movedTokenId);
            if (index !== -1) tacticalMapState.tokens[index] = response.token;
          } else if (response?.error) {
            notify(response.error);
            socket.emit('map:drag_token', { tokenId: movedTokenId, end: true });
          }
          requestMapRender();
        });
      }

      dragWaypoints = [];
      draggedToken = null;
      mapCanvas.style.cursor = 'default';
      requestMapRender();
    }

    if (fogDrawState.isDrawing && mapActiveTool !== 'fog-poly' && CURRENT_ROLE === 'mj') {
      fogDrawState.isDrawing = false;
      let area = null;

      if (mapActiveTool === 'fog-rect') {
        const x = Math.min(fogDrawState.startX, fogDrawState.currentX);
        const y = Math.min(fogDrawState.startY, fogDrawState.currentY);
        const w = Math.abs(fogDrawState.currentX - fogDrawState.startX);
        const h = Math.abs(fogDrawState.currentY - fogDrawState.startY);
        if (w >= 10 && h >= 10) {
          area = { type: 'rect', x, y, w, h };
        }
      } else if (mapActiveTool === 'fog-circle') {
        const dx = fogDrawState.currentX - fogDrawState.startX;
        const dy = fogDrawState.currentY - fogDrawState.startY;
        const r = Math.round(Math.hypot(dx, dy));
        if (r >= 10) {
          area = { type: 'circle', x: fogDrawState.startX, y: fogDrawState.startY, r };
        }
      }

      if (area) sendFogArea(area);
      requestMapRender();
    }
  });

  // Zoom via molette centré sur le curseur
  mapCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const rect = mapCanvas.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;
    setZoom(mapCamera.zoom * factor, cursorX, cursorY);
  }, { passive: false });

  // 3. Modale d'ajout de Monstre (MJ)
  initMonsterModalUI();

  // 4. Modale de changement de fond de Battlemap (MJ)
  initMapBgModalUI();

  // 5. Modale d'invocation des Pions Joueurs (MJ)
  initPlayerTokensModalUI();

  // 6. Contrôles de Tour de Jeu
  initTurnControlsUI();

  // 7. Modale des Altérations d'État & Conditions
  initConditionsModalUI();

  // 8. Modale de gestion des Pièges & Mécanismes (MJ)
  initTrapsModalUI();

  // 9. Modales de gestion des Scènes et Téléporteurs (MJ)
  initSceneManagerModalUI();
  initTeleportConfigModalUI();

  // 10. Panneau ancré des raccourcis clavier tactiques
  initTacticalShortcutsUI();

  // 11. Carnet d'Enquête & Mur de Détective Collaboratif
  initInvestigationUI();

  // 12. Craie Tactique & Signaux d'Attention (Pings)
  initChalkUI();

  // 13. Fiches de PNJ & Objets Personnalisables "Bac à Sable"
  initPropsUI();

  if (tacticalMapState.currentTurn) {
    updateTurnDisplay(tacticalMapState.currentTurn);
  }

  updateMapSettingsUI();
}

/**
 * Initialise les contrôles et boutons de la Craie Tactique et des Pings
 */
function initChalkUI() {
  const chalkBar = document.getElementById('chalk-settings-bar');
  const authorName = () => CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? 'Maître du Jeu' : 'Aventurier');

  // Un clic sur la palette ne doit rien tracer sur la carte
  ['pointerdown', 'mousedown', 'click'].forEach((type) => chalkBar?.addEventListener(type, (e) => e.stopPropagation()));

  document.getElementById('chalk-permanent')?.addEventListener('change', (e) => {
    chalkState.isEphemeral = !e.target.checked;
  });

  const bindChoice = (selector, apply) => {
    const buttons = document.querySelectorAll(selector);
    buttons.forEach((btn) => btn.addEventListener('click', () => {
      apply(btn);
      buttons.forEach((other) => {
        other.classList.toggle('is-active', other === btn);
        other.setAttribute('aria-pressed', String(other === btn));
      });
    }));
  };
  bindChoice('.chalk-color-btn', (btn) => { chalkState.color = btn.dataset.color || '#f8fafc'; });
  bindChoice('.chalk-width-btn', (btn) => { chalkState.width = Number(btn.dataset.width) || 6; });

  document.getElementById('btn-close-chalk-bar')?.addEventListener('click', () => setMapTool('select'));

  document.getElementById('btn-clear-my-chalk')?.addEventListener('click', () => {
    if (!CURRENT_ROOM) return;
    const author = authorName();
    socket.emit('draw:clear', { roomId: CURRENT_ROOM, all: false }, (res) => {
      if (!res?.success) return;
      // Les tracés permanents sont retirés par la mise à jour du serveur.
      ephemeralDrawings = ephemeralDrawings.filter((d) => d.author !== author);
      requestMapRender();
    });
  });

  document.getElementById('btn-clear-all-chalk')?.addEventListener('click', () => {
    if (!CURRENT_ROOM || !confirm('Effacer tous les traits de craie de la carte ?')) return;
    socket.emit('draw:clear', { roomId: CURRENT_ROOM, all: true, role: CURRENT_ROLE }, (res) => {
      if (!res?.success) return;
      tacticalMapState.drawings = [];
      ephemeralDrawings = [];
      requestMapRender();
    });
  });
}

/**
 * Ouvre la modale d'inspection et d'interaction avec un objet ou PNJ personnalisé
 */
function openPropDetailModal(prop) {
  if (!prop) return;
  selectedPropForDetail = prop;

  const iconEl = document.getElementById('prop-detail-icon');
  if (iconEl) iconEl.innerHTML = Icons.html(prop.icon || '[■]');

  const nameEl = document.getElementById('prop-detail-name');
  if (nameEl) nameEl.textContent = prop.name || 'Objet sans nom';

  const stateEl = document.getElementById('prop-detail-state');
  if (stateEl) stateEl.textContent = prop.stateLabel || 'Intact';

  const descEl = document.getElementById('prop-detail-desc');
  if (descEl) descEl.textContent = prop.description || 'Aucune description disponible.';

  // Image d'illustration
  const imgBox = document.getElementById('prop-detail-img-box');
  const imgEl = document.getElementById('prop-detail-img');
  if (prop.imageUrl && prop.imageUrl.trim()) {
    if (imgEl) imgEl.src = prop.imageUrl.trim();
    if (imgBox) imgBox.classList.remove('hidden');
  } else {
    if (imgBox) imgBox.classList.add('hidden');
  }

  // Document secret / Parchemin
  const docBox = document.getElementById('prop-detail-doc-box');
  const docText = document.getElementById('prop-detail-doc-text');
  const hasDoc = Boolean(prop.revealedDoc && prop.revealedDoc.trim());
  if (hasDoc && (prop.isDocRevealed || CURRENT_ROLE === 'mj')) {
    if (docText) {
      let content = prop.revealedDoc;
      if (!prop.isDocRevealed && CURRENT_ROLE === 'mj') {
        content += '\n\nLes joueurs ne voient pas encore ce document.';
      }
      docText.textContent = content;
    }
    if (docBox) docBox.classList.remove('hidden');
  } else {
    if (docBox) docBox.classList.add('hidden');
  }

  // Notes secrètes du MJ
  const secretBox = document.getElementById('prop-detail-secret-box');
  const secretText = document.getElementById('prop-detail-secret-text');
  if (CURRENT_ROLE === 'mj' && prop.secretNotes && prop.secretNotes.trim()) {
    if (secretText) secretText.textContent = prop.secretNotes;
    if (secretBox) secretBox.classList.remove('hidden');
  } else {
    if (secretBox) secretBox.classList.add('hidden');
  }

  // Barre d'outils du Maître du Jeu
  const mjActionsBox = document.getElementById('prop-mj-actions');
  const btnToggleReveal = document.getElementById('btn-prop-toggle-doc-reveal');
  const btnTriggerDoor = document.getElementById('btn-prop-trigger-door');
  if (CURRENT_ROLE === 'mj') {
    if (mjActionsBox) mjActionsBox.classList.remove('hidden');
    if (btnToggleReveal) {
      btnToggleReveal.classList.toggle('hidden', !hasDoc);
      btnToggleReveal.textContent = prop.isDocRevealed ? 'Cacher le document' : 'Montrer le document';
    }
    if (btnTriggerDoor) {
      if (prop.linkedDoorId) {
        btnTriggerDoor.classList.remove('hidden');
      } else {
        btnTriggerDoor.classList.add('hidden');
      }
    }
  } else {
    if (mjActionsBox) mjActionsBox.classList.add('hidden');
  }

  // Espace d'action joueur
  const actionInput = document.getElementById('prop-action-input');
  if (actionInput) actionInput.value = '';

  const modal = document.getElementById('modal-prop-detail');
  if (modal) modal.classList.remove('hidden');
}

/**
 * Ouvre la modale de création / édition d'un objet ou PNJ interactif (MJ)
 */
function openPropEditModal(prop = null, defaultCoords = null) {
  selectedPropForEdit = prop;
  propEditPendingCoords = defaultCoords || (prop ? { x: prop.x, y: prop.y } : { x: 1200, y: 800 });

  const modalTitle = document.getElementById('prop-edit-modal-title');
  if (modalTitle) {
    modalTitle.textContent = prop ? `Modifier ${prop.name || 'l’objet'}` : 'Nouvel objet ou PNJ';
  }

  const btnDelete = document.getElementById('btn-prop-delete-edit');
  if (btnDelete) {
    btnDelete.classList.toggle('hidden', !prop);
  }

  const nameInput = document.getElementById('prop-edit-name');
  if (nameInput) nameInput.value = prop?.name || '';

  const stateInput = document.getElementById('prop-edit-state');
  if (stateInput) stateInput.value = prop?.stateLabel || 'Intact';

  const iconSelect = document.getElementById('prop-edit-icon');
  if (iconSelect) iconSelect.value = prop?.icon || '[■]';

  const sizeSelect = document.getElementById('prop-edit-size');
  if (sizeSelect) sizeSelect.value = String(prop?.size || 44);

  const imgUrlInput = document.getElementById('prop-edit-img-url');
  if (imgUrlInput) imgUrlInput.value = prop?.imageUrl || '';

  const prevBox = document.getElementById('prop-edit-img-preview-box');
  const prevImg = document.getElementById('prop-edit-img-preview');
  if (prop?.imageUrl && prop.imageUrl.trim()) {
    if (prevImg) prevImg.src = prop.imageUrl.trim();
    if (prevBox) prevBox.classList.remove('hidden');
  } else {
    if (prevBox) prevBox.classList.add('hidden');
  }

  const descInput = document.getElementById('prop-edit-desc');
  if (descInput) descInput.value = prop?.description || '';

  const docRevCheck = document.getElementById('prop-edit-doc-revealed');
  if (docRevCheck) docRevCheck.checked = Boolean(prop?.isDocRevealed);

  const docInput = document.getElementById('prop-edit-doc');
  if (docInput) docInput.value = prop?.revealedDoc || '';

  const radiusSelect = document.getElementById('prop-edit-radius');
  if (radiusSelect) radiusSelect.value = String(prop?.interactionRadius || 120);

  const secretInput = document.getElementById('prop-edit-secret');
  if (secretInput) secretInput.value = prop?.secretNotes || '';

  // Remplissage du menu déroulant des portes
  const doorSelect = document.getElementById('prop-edit-door-select');
  if (doorSelect) {
    doorSelect.innerHTML = '<option value="">Aucune</option>';
    const doors = (tacticalMapState.walls || []).filter((w) => w.wallType === 'door');
    doors.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      const status = d.isOpen ? 'ouverte' : 'fermée';
      const locked = d.isLocked ? ', verrouillée' : '';
      opt.textContent = `Porte ${doors.indexOf(d) + 1}, ${status}${locked}`;
      doorSelect.appendChild(opt);
    });
    doorSelect.value = prop?.linkedDoorId || '';
  }

  const modal = document.getElementById('modal-prop-edit');
  if (modal) modal.classList.remove('hidden');
}

/**
 * Initialise les modales, l'upload de fichiers locaux et les boutons des Objets Bac à Sable
 */
function initPropsUI() {
  const modalDetail = document.getElementById('modal-prop-detail');
  const btnCloseDetail = document.getElementById('btn-close-modal-prop-detail');

  const closeDetail = () => {
    if (modalDetail) modalDetail.classList.add('hidden');
    selectedPropForDetail = null;
  };
  if (btnCloseDetail) btnCloseDetail.addEventListener('click', closeDetail);

  const modalEdit = document.getElementById('modal-prop-edit');
  const btnCloseEdit = document.getElementById('btn-close-modal-prop-edit');
  const btnCancelEdit = document.getElementById('btn-cancel-modal-prop-edit');

  const closeEdit = () => {
    if (modalEdit) modalEdit.classList.add('hidden');
    selectedPropForEdit = null;
  };
  if (btnCloseEdit) btnCloseEdit.addEventListener('click', closeEdit);
  if (btnCancelEdit) btnCancelEdit.addEventListener('click', closeEdit);

  // Bouton "+ Objet / PNJ" dans la barre d'outils tactique
  const btnOpenToolbar = document.getElementById('btn-open-prop-modal');
  if (btnOpenToolbar) {
    btnOpenToolbar.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj') return;
      const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
      openPropEditModal(null, { x: Math.round(center.x), y: Math.round(center.y) });
    });
  }

  // Envoi d'image depuis le PC
  const btnBrowsePc = document.getElementById('btn-prop-browse-pc');
  const fileInput = document.getElementById('prop-edit-file');
  const imgUrlInput = document.getElementById('prop-edit-img-url');
  const btnClearImg = document.getElementById('btn-prop-clear-img');
  const prevBox = document.getElementById('prop-edit-img-preview-box');
  const prevImg = document.getElementById('prop-edit-img-preview');

  if (btnBrowsePc && fileInput) {
    btnBrowsePc.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const formData = new FormData();
      formData.append('image', file);

      fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, {
        method: 'POST',
        body: formData
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.url) {
            if (imgUrlInput) imgUrlInput.value = data.url;
            if (prevImg) prevImg.src = data.url;
            if (prevBox) prevBox.classList.remove('hidden');
          } else {
            notify('Erreur lors de l\'envoi de l\'image.');
          }
        })
        .catch((err) => {
          console.error('Erreur envoi image objet:', err);
          notify('Erreur réseau lors de l\'envoi de l\'image.');
        });
    });
  }

  if (imgUrlInput) {
    imgUrlInput.addEventListener('input', (e) => {
      const url = e.target.value.trim();
      if (url) {
        if (prevImg) prevImg.src = url;
        if (prevBox) prevBox.classList.remove('hidden');
      } else {
        if (prevBox) prevBox.classList.add('hidden');
      }
    });
  }

  if (btnClearImg) {
    btnClearImg.addEventListener('click', () => {
      if (fileInput) fileInput.value = '';
      if (imgUrlInput) imgUrlInput.value = '';
      if (prevBox) prevBox.classList.add('hidden');
      if (prevImg) prevImg.src = '';
    });
  }

  // Enregistrement de l'objet (Création ou Mise à jour)
  const btnSaveEdit = document.getElementById('btn-save-prop-edit');
  if (btnSaveEdit) {
    btnSaveEdit.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;

      const name = document.getElementById('prop-edit-name')?.value.trim() || 'Élément Interactif';
      const stateLabel = document.getElementById('prop-edit-state')?.value.trim() || 'Intact';
      const icon = document.getElementById('prop-edit-icon')?.value || '[■]';
      const size = parseInt(document.getElementById('prop-edit-size')?.value, 10) || 44;
      const imageUrl = document.getElementById('prop-edit-img-url')?.value.trim() || '';
      const description = document.getElementById('prop-edit-desc')?.value.trim() || '';
      const isDocRevealed = Boolean(document.getElementById('prop-edit-doc-revealed')?.checked);
      const revealedDoc = document.getElementById('prop-edit-doc')?.value.trim() || '';
      const linkedDoorId = document.getElementById('prop-edit-door-select')?.value || null;
      const interactionRadius = parseInt(document.getElementById('prop-edit-radius')?.value, 10) || 120;
      const secretNotes = document.getElementById('prop-edit-secret')?.value.trim() || '';

      if (selectedPropForEdit) {
        const updates = {
          name,
          stateLabel,
          icon,
          size,
          imageUrl,
          description,
          isDocRevealed,
          revealedDoc,
          linkedDoorId,
          interactionRadius,
          secretNotes
        };
        socket.emit('prop:update', {
          roomId: CURRENT_ROOM,
          propId: selectedPropForEdit.id,
          updates,
          role: CURRENT_ROLE
        });
      } else {
        const coords = propEditPendingCoords || { x: 1200, y: 800 };
        const propData = {
          name,
          stateLabel,
          icon,
          size,
          x: coords.x,
          y: coords.y,
          imageUrl,
          description,
          isDocRevealed,
          revealedDoc,
          linkedDoorId,
          interactionRadius,
          secretNotes
        };
        socket.emit('prop:add', {
          roomId: CURRENT_ROOM,
          propData,
          role: CURRENT_ROLE
        });
      }

      closeEdit();
    });
  }

  // Suppression d'un objet depuis la modale d'édition
  const btnDeleteEdit = document.getElementById('btn-prop-delete-edit');
  if (btnDeleteEdit) {
    btnDeleteEdit.addEventListener('click', () => {
      if (!selectedPropForEdit || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm(`Supprimer ${selectedPropForEdit.name || 'cet objet'} ?`)) {
        socket.emit('prop:remove', {
          roomId: CURRENT_ROOM,
          propId: selectedPropForEdit.id,
          role: CURRENT_ROLE
        });
        tacticalMapState.props = (tacticalMapState.props || []).filter((p) => p.id !== selectedPropForEdit.id);
        hoveredProp = null;
        closeEdit();
        requestMapRender();
      }
    });
  }

  // Actions depuis la modale de détail
  const btnEditOpen = document.getElementById('btn-prop-edit-open');
  if (btnEditOpen) {
    btnEditOpen.addEventListener('click', () => {
      const propToEdit = selectedPropForDetail;
      closeDetail();
      if (propToEdit) openPropEditModal(propToEdit);
    });
  }

  const btnToggleReveal = document.getElementById('btn-prop-toggle-doc-reveal');
  if (btnToggleReveal) {
    btnToggleReveal.addEventListener('click', () => {
      if (!selectedPropForDetail || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      const newRevealed = !selectedPropForDetail.isDocRevealed;
      selectedPropForDetail.isDocRevealed = newRevealed;
      socket.emit('prop:update', {
        roomId: CURRENT_ROOM,
        propId: selectedPropForDetail.id,
        updates: { isDocRevealed: newRevealed },
        role: CURRENT_ROLE
      });
      openPropDetailModal(selectedPropForDetail);
    });
  }

  const btnTriggerDoor = document.getElementById('btn-prop-trigger-door');
  if (btnTriggerDoor) {
    btnTriggerDoor.addEventListener('click', () => {
      if (!selectedPropForDetail || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      socket.emit('prop:trigger_door', {
        roomId: CURRENT_ROOM,
        propId: selectedPropForDetail.id,
        role: CURRENT_ROLE
      });
    });
  }

  const btnExportClue = document.getElementById('btn-prop-export-clue');
  if (btnExportClue) {
    btnExportClue.addEventListener('click', () => {
      if (!selectedPropForDetail || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      const author = CURRENT_USER_NAME || 'Maître du Jeu';
      socket.emit('prop:export_investigation', {
        roomId: CURRENT_ROOM,
        propId: selectedPropForDetail.id,
        authorName: author
      });
      notify(`${selectedPropForDetail.name || 'L’objet'} est ajouté à l’enquête.`);
    });
  }

  // Envoi d'une action improvisée dans le chat
  const btnSendAction = document.getElementById('btn-prop-send-action');
  const actionInput = document.getElementById('prop-action-input');

  const sendPropAction = () => {
    const text = actionInput?.value.trim();
    if (!text || !CURRENT_ROOM) return;
    const author = CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? 'Le Maître du Jeu' : 'Un aventurier');
    const propName = selectedPropForDetail?.name || 'un élément de décor';

    socket.emit('chat:message', {
      roomId: CURRENT_ROOM,
      sender: author,
      text: `${propName} : ${text}`,
      role: CURRENT_ROLE
    });

    if (actionInput) actionInput.value = '';
    notify(`Envoyé à la table.`);
  };

  if (btnSendAction) btnSendAction.addEventListener('click', sendPropAction);
  if (actionInput) {
    actionInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendPropAction();
      }
    });
  }
}

/**
 * Initialise la modale d'invocation de monstre
 */
function initMonsterModalUI() {
  const modalAddMonster = document.getElementById('modal-add-monster');
  const btnOpenModal = document.getElementById('btn-open-monster-modal');
  const btnCloseModal = document.getElementById('btn-close-monster-modal');
  const btnCancel = document.getElementById('btn-cancel-monster');
  const formAdd = document.getElementById('form-add-monster');
  const iconInput = document.getElementById('monster-icon-input');
  const colorInput = document.getElementById('monster-color-input');

  if (!modalAddMonster || !formAdd) return;

  const openModal = () => {
    modalAddMonster.classList.remove('hidden');
    const nameInput = document.getElementById('monster-name-input');
    if (nameInput) nameInput.focus();
  };

  const closeModal = () => {
    modalAddMonster.classList.add('hidden');
  };

  if (btnOpenModal) btnOpenModal.addEventListener('click', openModal);
  if (btnCloseModal) btnCloseModal.addEventListener('click', closeModal);
  if (btnCancel) btnCancel.addEventListener('click', closeModal);

  // Symboles proposés ; le champ libre l'emporte s'il est rempli
  let presetIcon = '👹';
  document.querySelectorAll('#monster-icon-presets .btn-preset-icon').forEach((btn) => {
    btn.addEventListener('click', () => {
      const icon = btn.getAttribute('data-icon');
      if (!icon) return;
      presetIcon = icon;
      if (iconInput) iconInput.value = '';
      document.querySelectorAll('#monster-icon-presets .btn-preset-icon').forEach((other) => other.classList.toggle('is-active', other === btn));
    });
  });

  // Sélecteur de couleurs de socle
  document.querySelectorAll('#monster-color-presets button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.getAttribute('data-color');
      if (color && colorInput) {
        colorInput.value = color;
        document.querySelectorAll('#monster-color-presets button').forEach((other) => other.classList.toggle('is-active', other === btn));
      }
    });
  });

  // Soumission du formulaire
  formAdd.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

    const name = document.getElementById('monster-name-input')?.value.trim();
    const icon = iconInput?.value.trim() || presetIcon;
    const hp = parseInt(document.getElementById('monster-hp-input')?.value, 10) || 15;
    const maxHp = parseInt(document.getElementById('monster-max-hp-input')?.value, 10) || 15;
    const color = colorInput?.value || '#dc2626';

    if (!name) {
      notify('Donnez un nom à la créature.');
      return;
    }

    let imageUrl = null;
    const imageFile = document.getElementById('monster-image-input')?.files[0];
    if (imageFile) {
      try { imageUrl = await compressAndUploadImage(imageFile); }
      catch (err) { notify(`Image refusée : ${err.message}`); return; }
    }

    // Spawn du monstre au centre de la vue courante
    const rect = mapCanvas ? mapCanvas.getBoundingClientRect() : { width: 800, height: 600 };
    const spawnX = Math.round((rect.width / 2 - mapCamera.x) / mapCamera.zoom);
    const spawnY = Math.round((rect.height / 2 - mapCamera.y) / mapCamera.zoom);

    socket.emit('map:add_token', {
      roomId: CURRENT_ROOM,
      role: CURRENT_ROLE,
      token: {
        name,
        icon,
        hp,
        maxHp,
        color,
        x: spawnX,
        y: spawnY,
        imageUrl,
        initiativeMod: parseInt(document.getElementById('monster-init-input')?.value, 10) || 0,
        size: parseInt(document.getElementById('monster-size-input')?.value, 10) || 40
      }
    }, (res) => {
      if (res?.success) {
        closeModal();
        formAdd.reset();
      } else {
        notify(`Erreur : ${res?.error || 'le monstre n’a pas été placé'}`);
      }
    });
  });
}

/**
 * Initialise la modale de configuration du fond de Battlemap
 */
function initMapBgModalUI() {
  const modalMapBg = document.getElementById('modal-map-background');
  const btnOpenModal = document.getElementById('btn-open-bg-modal');
  const btnCloseModal = document.getElementById('btn-close-bg-modal');
  const btnCancel = document.getElementById('btn-cancel-bg-modal');
  const btnApply = document.getElementById('btn-apply-map-bg');
  const btnRemove = document.getElementById('btn-remove-map-bg');
  const fileInput = document.getElementById('map-bg-file-input');
  const btnTriggerFile = document.getElementById('btn-trigger-map-bg-file');
  const labelFileName = document.getElementById('label-map-bg-filename');
  const urlInput = document.getElementById('map-bg-url-input');

  let selectedMapFile = null;

  if (!modalMapBg) return;

  const openModal = () => {
    modalMapBg.classList.remove('hidden');
    if (urlInput) urlInput.value = tacticalMapState.backgroundUrl || '';
    selectedMapFile = null;
    if (labelFileName) labelFileName.textContent = 'Choisir une image';
  };

  const closeModal = () => {
    modalMapBg.classList.add('hidden');
    selectedMapFile = null;
  };

  if (btnOpenModal) btnOpenModal.addEventListener('click', openModal);
  if (btnCloseModal) btnCloseModal.addEventListener('click', closeModal);
  if (btnCancel) btnCancel.addEventListener('click', closeModal);

  if (btnTriggerFile && fileInput) {
    btnTriggerFile.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        selectedMapFile = fileInput.files[0];
        if (labelFileName) {
          labelFileName.textContent = selectedMapFile.name;
        }
      }
    });
  }

  // Retirer le fond
  if (btnRemove) {
    btnRemove.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      socket.emit('map:set_background', {
        roomId: CURRENT_ROOM,
        backgroundUrl: null,
        role: CURRENT_ROLE
      }, (res) => {
        if (res?.success) closeModal();
      });
    });
  }

  // Appliquer le fond
  if (btnApply) {
    btnApply.addEventListener('click', async () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

      if (selectedMapFile) {
        btnApply.textContent = 'Envoi de l\'image...';
        btnApply.disabled = true;

        try {
          const formData = new FormData();
          formData.append('file', selectedMapFile);

          const response = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, {
            method: 'POST',
            body: formData
          });
          const data = await response.json();

          if (!data.success || !data.url) {
            throw new Error(data.error || 'Erreur lors de l\'upload');
          }

          socket.emit('map:set_background', {
            roomId: CURRENT_ROOM,
            backgroundUrl: data.url,
            role: CURRENT_ROLE
          }, (res) => {
            btnApply.textContent = 'Utiliser ce fond';
            btnApply.disabled = false;
            if (res?.success) closeModal();
          });
        } catch (err) {
          console.error('[Battlemap Upload Error]', err);
          notify(`Erreur d'upload : ${err.message}`);
          btnApply.textContent = 'Utiliser ce fond';
          btnApply.disabled = false;
        }
      } else {
        const url = urlInput ? urlInput.value.trim() : '';
        socket.emit('map:set_background', {
          roomId: CURRENT_ROOM,
          backgroundUrl: url || null,
          role: CURRENT_ROLE
        }, (res) => {
          if (res?.success) closeModal();
        });
      }
    });
  }
}

/**
 * Joue un carillon fantastique clair via la Web Audio API sans aucun asset audio externe
 */
const soundsEnabled = () => localStorage.getItem('vtt-sounds') !== 'off';
let pingAudio = null;

function playPingSound() {
  if (!soundsEnabled()) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    pingAudio ||= new AudioCtx();
    if (pingAudio.state === 'suspended') pingAudio.resume().catch(() => {});
    const now = pingAudio.currentTime;
    const osc = pingAudio.createOscillator();
    const gain = pingAudio.createGain();
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.25);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(pingAudio.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  } catch {
    // Audio refusé par le navigateur avant le premier geste de l'utilisateur.
  }
}

function playTurnChime() {
  if (!soundsEnabled()) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Première note de cloche dorée (Mi 5 - 659 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.25, now);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.8);

    // Seconde note plus brillante (La 5 - 880 Hz, décalée de 120ms)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.28, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 1.2);
  } catch (err) {
    // Silencieux si l'audio est temporairement restreint par les règles de geste utilisateur du navigateur
  }
}

/**
 * Met à jour l'affichage du tour actif dans la barre d'outils
 */
/**
 * Liste des héros dans le panneau de table, dans l'ordre d'initiative s'il est connu
 */
function renderPartyList() {
  window.renderInitiativePanel?.();
  const list = document.getElementById('party-list');
  if (!list) return;
  // En combat, les héros engagés figurent déjà dans l'ordre d'initiative juste au-dessus
  const engaged = tacticalMapState.currentTurn ? (tacticalMapState.turnSystem?.turnOrder || []).map((turn) => turn.slot) : [];
  const current = tacticalMapState.currentTurn;
  list.innerHTML = [...charactersCache.values()].filter((char) => !engaged.includes(Number(char.slot))).sort((a, b) => a.slot - b.slot).map((char) => {
    const percent = Math.max(0, Math.min(100, Math.round((char.hp / char.maxHp) * 100))) || 0;
    const isTurn = Boolean(current && typeof current.slot === 'number' && Number(char.slot) === current.slot);
    const mine = mySlots.length > 1 && mySlots.includes(Number(char.slot));
    const played = mine && Number(char.slot) === myAssignedSlot;
    const name = escapeHtml(char.name);
    return `
      <div class="party-row${isTurn ? ' is-turn' : ''}${played ? ' is-played' : ''}" style="--hero: ${escapeHtml(char.color || '#14242e')}"${isTurn ? ' aria-current="true"' : ''}>
        ${Icons.html(char.classIcon || char.raceIcon || 'pawn')}
        ${mine ? `<button type="button" class="party-pick" data-play-hero="${char.slot}" aria-pressed="${played}" title="${played ? 'Le héros que vous jouez' : 'Jouer ce héros'}">${name}</button>` : `<strong>${name}</strong>`}
        <span>${char.hp} / ${char.maxHp} PV</span>
        <div class="gauge"><div style="width: ${percent}%"></div></div>
      </div>`;
  }).join('');
}

function updateTurnDisplay(currentTurn) {
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('turn-active-name', currentTurn?.name || 'Exploration libre');
  setText('turn-round-badge', `Manche ${tacticalMapState.turnRound || currentTurn?.round || 1}`);
  document.getElementById('turn-round-badge')?.classList.toggle('hidden', !currentTurn?.name);

  const hasRoll = typeof currentTurn?.roll === 'number';
  setText('turn-d20-badge', hasRoll ? `Initiative ${currentTurn.roll}` : '');
  document.getElementById('turn-d20-badge')?.classList.toggle('hidden', !hasRoll);

  const isMyTurn = CURRENT_ROLE === 'player' && mySlots.includes(currentTurn?.slot);
  document.getElementById('btn-finish-my-turn')?.classList.toggle('hidden', !isMyTurn);

  document.querySelectorAll('article[data-slot]').forEach((card) => {
    card.classList.toggle('is-turn', isTurnOfSlot(currentTurn, Number(card.dataset.slot)));
  });
  renderPartyList();
  window.renderScreenTurn?.();
}

let turnAlertTimeout = null;

/**
 * Affiche une alerte visuelle au joueur quand c'est son tour
 */
function showTurnNotificationAlert(currentTurn) {
  const alertEl = document.getElementById('turn-player-alert');
  if (!alertEl) return;

  alertEl.classList.remove('hidden');

  if (turnAlertTimeout) {
    clearTimeout(turnAlertTimeout);
  }
  turnAlertTimeout = setTimeout(() => {
    hideTurnNotificationAlert();
  }, 6500);
}

/**
 * Masque l'alerte de tour
 */
function hideTurnNotificationAlert() {
  const alertEl = document.getElementById('turn-player-alert');
  if (alertEl) {
    alertEl.classList.add('hidden');
  }
  if (turnAlertTimeout) {
    clearTimeout(turnAlertTimeout);
    turnAlertTimeout = null;
  }
}

/**
 * Initialise les contrôles de Tour de Jeu
 */
function initTurnControlsUI() {
  const btnNext = document.getElementById('btn-next-turn');
  if (btnNext) {
    btnNext.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      socket.emit('turn:next', {
        roomId: CURRENT_ROOM,
        role: CURRENT_ROLE
      }, (res) => {
        if (res?.error) {
          notify(res.error);
        }
      });
    });
  }

  // Bouton Finir mon tour pour le joueur actif
  const btnFinish = document.getElementById('btn-finish-my-turn');
  if (btnFinish) {
    btnFinish.addEventListener('click', () => {
      if (!CURRENT_ROOM) return;
      socket.emit('turn:finish', {
        roomId: CURRENT_ROOM,
        slot: tacticalMapState.currentTurn?.slot,
        reason: 'manual'
      }, (res) => {
        if (res?.success) {
          btnFinish.classList.add('hidden');
          btnFinish.classList.remove('flex');
        } else if (res?.error) {
          notify(`${res.error}`);
        }
      });
    });
  }

  // Bouton Relancer l'initiative d20 autonome (MJ)
  const btnRollInit = document.getElementById('btn-roll-initiative');
  if (btnRollInit) {
    btnRollInit.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      socket.emit('turn:roll_initiative', {
        roomId: CURRENT_ROOM,
        role: CURRENT_ROLE
      }, (res) => {
        if (res?.error) {
          notify(res.error);
        }
      });
    });
  }

  const btnAck = document.getElementById('btn-ack-turn');
  if (btnAck) {
    btnAck.addEventListener('click', hideTurnNotificationAlert);
  }

  const alertEl = document.getElementById('turn-player-alert');
  if (alertEl) {
    alertEl.addEventListener('click', (e) => {
      if (e.target !== btnAck) hideTurnNotificationAlert();
    });
  }
}

/**
 * Initialise la modale permettant au MJ de faire apparaître / téléporter les pions de joueurs
 */
function initPlayerTokensModalUI() {
  const modal = document.getElementById('modal-spawn-player-tokens');
  const btnOpen = document.getElementById('btn-open-player-tokens-modal');
  const btnClose = document.getElementById('btn-close-player-tokens-modal');
  const btnSpawnAll = document.getElementById('btn-spawn-all-players');
  const listContainer = document.getElementById('spawn-players-list');

  if (!modal) return;

  const renderPlayerList = () => {
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const allChars = [...charactersCache.values()].filter((c) => c && c.created);

    if (allChars.length === 0) {
      listContainer.innerHTML = `
        <p class="empty">Aucun joueur n’a encore créé son héros.</p>
      `;
      return;
    }

    allChars.forEach((char) => {
      const isOnMap = (tacticalMapState.tokens || []).some(
        (t) => t.type === 'player' && (t.slot === char.slot || (t.name && t.name.toLowerCase() === char.name.toLowerCase()))
      );

      const row = document.createElement('div');
      row.className = 'row';
      row.style.setProperty('--hero', char.color || '#14242e');

      row.innerHTML = `
        <span class="row-pawn">${Icons.html(char.classIcon || char.raceIcon || 'pawn')}</span>
        <div class="row-main"><b>${escapeHtml(char.name)}</b><small>${escapeHtml([char.race, char.class].filter(Boolean).join(', '))}${isOnMap ? ', sur la carte' : ''}</small></div>
        ${isOnMap ? `<button type="button" data-slot="${char.slot}" class="btn btn-s btn-despawn-single">Retirer</button>` : ''}
        <button type="button" data-slot="${char.slot}" class="btn btn-s btn-spawn-single">${isOnMap ? 'Amener ici' : 'Placer'}</button>`;

      listContainer.appendChild(row);
    });

    // Attacher les écouteurs sur les boutons individuels
    listContainer.querySelectorAll('.btn-spawn-single').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.getAttribute('data-slot');
        if (slot === null || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

        const rect = mapCanvas ? mapCanvas.getBoundingClientRect() : { width: 800, height: 600 };
        const spawnX = Math.round((rect.width / 2 - mapCamera.x) / mapCamera.zoom);
        const spawnY = Math.round((rect.height / 2 - mapCamera.y) / mapCamera.zoom);

        socket.emit('map:spawn_player_token', {
          roomId: CURRENT_ROOM,
          slot: Number(slot),
          x: spawnX,
          y: spawnY,
          role: CURRENT_ROLE
        }, (res) => {
          if (res?.success) {
            renderPlayerList();
            requestMapRender();
          } else {
            notify(`Erreur : ${res?.error || 'le pion n’a pas été placé'}`);
          }
        });
      });
    });

    listContainer.querySelectorAll('.btn-despawn-single').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.getAttribute('data-slot'));
        const token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && t.slot === slot);
        if (!token || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

        socket.emit('map:remove_token', {
          roomId: CURRENT_ROOM,
          tokenId: token.id,
          role: CURRENT_ROLE
        }, (res) => {
          if (res?.success) {
            tacticalMapState.tokens = tacticalMapState.tokens.filter((t) => t.id !== token.id);
            renderPlayerList();
            requestMapRender();
          }
        });
      });
    });
  };

  const openModal = () => {
    modal.classList.remove('hidden');
    renderPlayerList();
  };

  const closeModal = () => {
    modal.classList.add('hidden');
  };

  if (btnOpen) btnOpen.addEventListener('click', openModal);
  if (btnClose) btnClose.addEventListener('click', closeModal);

  if (btnSpawnAll) {
    btnSpawnAll.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

      const rect = mapCanvas ? mapCanvas.getBoundingClientRect() : { width: 800, height: 600 };
      const startX = Math.round((rect.width / 2 - mapCamera.x) / mapCamera.zoom) - 90;
      const startY = Math.round((rect.height / 2 - mapCamera.y) / mapCamera.zoom);

      socket.emit('map:spawn_all_players', {
        roomId: CURRENT_ROOM,
        startX,
        startY,
        role: CURRENT_ROLE
      }, (res) => {
        if (res?.success) {
          closeModal();
          requestMapRender();
        } else {
          notify(`Erreur : ${res?.error || 'le pion n’a pas été placé'}`);
        }
      });
    });
  }
}

/**
 * Gestionnaire d'interface de la Modale des Altérations d'État & Conditions
 */
let selectedConditionTokenId = null;

function refreshConditionsModalUI() {
  const modal = document.getElementById('modal-token-conditions');
  if (!modal || modal.classList.contains('hidden')) return;

  const select = document.getElementById('modal-conditions-token-select');
  const activeList = document.getElementById('modal-conditions-active-list');
  const grid = document.getElementById('modal-conditions-catalogue-grid');
  if (!select || !activeList || !grid) return;

  const tokens = tacticalMapState.tokens || [];
  if (tokens.length === 0) {
    select.innerHTML = '<option value="">Aucun pion sur le terrain</option>';
    activeList.innerHTML = '<p class="hint">Aucun pion sur la carte.</p>';
    grid.innerHTML = '';
    return;
  }

  // Sélection par défaut
  if (!selectedConditionTokenId || !tokens.some((t) => t.id === selectedConditionTokenId)) {
    if (CURRENT_ROLE !== 'mj') {
      const myToken = getMyPlayerToken();
      selectedConditionTokenId = myToken ? myToken.id : tokens[0].id;
    } else {
      selectedConditionTokenId = tokens[0].id;
    }
  }

  select.innerHTML = tokens.map((t) => {
    const isSel = t.id === selectedConditionTokenId ? 'selected' : '';
    return `<option value="${t.id}" ${isSel}>${escapeHtml(t.name || 'Pion')}${t.type === 'monster' ? ' (monstre)' : ''}</option>`;
  }).join('');

  if (CURRENT_ROLE !== 'mj') {
    select.disabled = true;
  } else {
    select.disabled = false;
  }

  const currentToken = tokens.find((t) => t.id === selectedConditionTokenId);
  if (!currentToken) return;

  // 1. Conditions actives
  const activeConds = getTokenConditions(currentToken);
  if (activeConds.length === 0) {
    activeList.innerHTML = '<p class="hint">Aucun état.</p>';
  } else {
    activeList.innerHTML = activeConds.map((c) => {
      return `
        <div class="row">
          ${Icons.html(conditionIcon(c))}
          <div class="row-main"><b>${escapeHtml(c.name)}</b><small>${typeof c.duration === 'number' ? `${c.duration} ${c.duration > 1 ? 'tours' : 'tour'}` : 'Sans limite'}</small></div>
          <button type="button" data-remove-condition="${c.id}" class="btn btn-s btn-remove-cond">Retirer</button>
        </div>`;
    }).join('');

    activeList.querySelectorAll('.btn-remove-cond').forEach((btn) => {
      btn.addEventListener('click', () => {
        const condId = btn.getAttribute('data-remove-condition');
        if (!condId || !CURRENT_ROOM || !selectedConditionTokenId) return;
        socket.emit('token:remove_condition', {
          roomId: CURRENT_ROOM,
          tokenId: selectedConditionTokenId,
          conditionId: condId,
          role: CURRENT_ROLE
        });
      });
    });
  }

  // 2. Grille du catalogue
  grid.innerHTML = [...RPG_CONDITIONS_CATALOGUE, ...customConditions].map((def) => {
    const isAlreadyActive = activeConds.some((c) => c.id === def.id);
    return `
      <div class="row">
        ${Icons.html(conditionIcon(def))}
        <div class="row-main"><b>${escapeHtml(def.name)}</b><small>${escapeHtml(def.desc)}</small></div>
        <button type="button" data-apply-condition="${def.id}" class="btn btn-s btn-apply-cond">${isAlreadyActive ? 'Prolonger' : 'Ajouter'}</button>
      </div>`;
  }).join('');

  grid.querySelectorAll('.btn-apply-cond').forEach((btn) => {
    btn.addEventListener('click', () => {
      const condId = btn.getAttribute('data-apply-condition');
      const durSel = document.getElementById('modal-condition-duration-select');
      const duration = durSel ? Number(durSel.value) : 3;
      if (!condId || !CURRENT_ROOM || !selectedConditionTokenId) return;

      socket.emit('token:set_condition', {
        roomId: CURRENT_ROOM,
        tokenId: selectedConditionTokenId,
        conditionId: condId,
        duration,
        role: CURRENT_ROLE
      });
    });
  });
}

function initConditionsModalUI() {
  const modal = document.getElementById('modal-token-conditions');
  if (!modal) return;

  const btnOpen1 = document.getElementById('btn-open-conditions-modal');
    const btnClose = document.getElementById('btn-close-modal-conditions');
  const select = document.getElementById('modal-conditions-token-select');
  const btnClearAll = document.getElementById('btn-modal-clear-conditions');

  const openModal = () => {
    modal.classList.remove('hidden');
    refreshConditionsModalUI();
  };

  const closeModal = () => {
    modal.classList.add('hidden');
  };

  if (btnOpen1) btnOpen1.addEventListener('click', openModal);
  if (btnClose) btnClose.addEventListener('click', closeModal);

  if (select) {
    select.addEventListener('change', () => {
      selectedConditionTokenId = select.value;
      refreshConditionsModalUI();
    });
  }

  if (btnClearAll) {
    btnClearAll.addEventListener('click', () => {
      if (!CURRENT_ROOM || !selectedConditionTokenId) return;
      socket.emit('token:clear_conditions', {
        roomId: CURRENT_ROOM,
        tokenId: selectedConditionTokenId,
        role: CURRENT_ROLE
      });
    });
  }
}

/**
 * Rafraîchit les statistiques et le registre des pièges dans la modale MJ
 */
function refreshTrapsModalUI() {
  const modal = document.getElementById('modal-traps-manager');
  if (!modal || modal.classList.contains('hidden')) return;

  const traps = tacticalMapState.traps || [];
  const statTotal = document.getElementById('trap-stat-total');
  const statHidden = document.getElementById('trap-stat-hidden');
  const statRevealed = document.getElementById('trap-stat-revealed');
  const statTriggered = document.getElementById('trap-stat-triggered');
  const list = document.getElementById('modal-traps-list');

  const countHidden = traps.filter((t) => !t.revealed && !t.triggered).length;
  const countRevealed = traps.filter((t) => t.revealed && !t.triggered).length;
  const countTriggered = traps.filter((t) => t.triggered).length;

  if (statTotal) statTotal.textContent = traps.length;
  if (statHidden) statHidden.textContent = countHidden;
  if (statRevealed) statRevealed.textContent = countRevealed;
  if (statTriggered) statTriggered.textContent = countTriggered;

  if (!list) return;
  list.innerHTML = '';

  if (traps.length === 0) {
    list.innerHTML = `
      <p class="empty">Aucun piège sur cette carte.</p>
    `;
    return;
  }

  traps.forEach((trap, index) => {
    const isPassage = trap.subType === 'secret_passage';
    const row = document.createElement('div');
    row.className = 'row';
    const status = trap.triggered ? 'déclenché' : trap.disarmed ? 'désamorcé' : trap.revealed ? 'révélé' : 'caché';
    const effect = isPassage ? '' : `, ${trap.damage || 0} dégâts${trap.condition ? `, ${(RPG_CONDITIONS_CATALOGUE.find((c) => c.id === trap.condition)?.name || escapeHtml(String(trap.condition))).toLowerCase()}` : ''}`;
    row.innerHTML = `
      ${Icons.html(TRAP_ICONS[trap.subType] || 'trap')}
      <div class="row-main"><b>${escapeHtml(trap.label || `Piège ${index + 1}`)}</b><small>${status}${effect}</small></div>
      <label class="inline">DD <input type="number" min="5" max="30" value="${trap.dc || 12}" data-trap-id="${trap.id}" class="input input-s trap-dc-input"></label>
      ${isPassage ? '' : `<button type="button" data-action="toggle-disarm" data-trap-id="${trap.id}" class="btn btn-s">${trap.disarmed ? 'Réarmer' : 'Désamorcer'}</button>`}
      <button type="button" data-action="toggle-reveal" data-trap-id="${trap.id}" class="btn btn-s">${trap.revealed ? 'Cacher' : 'Révéler'}</button>
      <button type="button" data-action="edit" class="btn btn-s">Régler</button>
      <button type="button" data-action="delete" data-trap-id="${trap.id}" class="btn-icon" aria-label="Retirer ce piège" title="Retirer">${Icons.html('trash')}</button>`;

    const dcInput = row.querySelector('.trap-dc-input');
    if (dcInput) {
      dcInput.addEventListener('change', () => {
        const newDc = parseInt(dcInput.value, 10);
        if (!isNaN(newDc) && newDc >= 5) {
          if (CURRENT_ROOM) socket.emit('map:update_trap', { roomId: CURRENT_ROOM, trapId: trap.id, fields: { dc: newDc } });
        }
      });
    }

    row.querySelector('[data-action="edit"]').addEventListener('click', () => window.openMapElementEditor(trap));

    const btnDisarm = row.querySelector('[data-action="toggle-disarm"]');
    if (btnDisarm) {
      btnDisarm.addEventListener('click', () => {
        if (!CURRENT_ROOM) return;
        const willDisarm = !trap.disarmed;
        socket.emit('map:disarm_trap', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, trapId: trap.id, isDisarmed: willDisarm });
      });
    }

    const btnReveal = row.querySelector('[data-action="toggle-reveal"]');
    if (btnReveal) {
      btnReveal.addEventListener('click', () => {
        if (!CURRENT_ROOM) return;
        if (trap.revealed) {
          socket.emit('map:update_trap', { roomId: CURRENT_ROOM, trapId: trap.id, fields: { revealed: false } });
        } else {
          socket.emit('map:reveal_trap', {
            roomId: CURRENT_ROOM,
            trapId: trap.id,
            characterName: 'Maître du Jeu',
            score: trap.dc || 12,
            dc: trap.dc || 12
          });
        }
      });
    }

    const btnDel = row.querySelector('[data-action="delete"]');
    if (btnDel) {
      btnDel.addEventListener('click', () => {
        if (!CURRENT_ROOM) return;
        socket.emit('map:remove_trap', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, trapId: trap.id });
      });
    }

    list.appendChild(row);
  });
}

/**
 * Initialise les interactions de la modale des Pièges et Mécanismes (MJ)
 */
function initTrapsModalUI() {
  const modal = document.getElementById('modal-traps-manager');
  if (!modal) return;

  const btnOpen = document.getElementById('btn-open-traps-modal');
  const btnClose = document.getElementById('btn-close-modal-traps');
  const btnClearAll = document.getElementById('btn-modal-clear-all-traps');
  const btnClearTraps = document.getElementById('btn-clear-traps');
  const btnClearZones = document.getElementById('btn-clear-zones');

  const openModal = () => {
    modal.classList.remove('hidden');
    refreshTrapsModalUI();
  };

  const closeModal = () => {
    modal.classList.add('hidden');
  };

  if (btnOpen) btnOpen.addEventListener('click', openModal);
  if (btnClose) btnClose.addEventListener('click', closeModal);

  if (btnClearAll) {
    btnClearAll.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm('Retirer tous les pièges de la carte ?')) {
        socket.emit('map:clear_traps', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }

  if (btnClearTraps) {
    btnClearTraps.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm('Retirer tous les pièges de la carte ?')) {
        socket.emit('map:clear_traps', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }

  if (btnClearZones) {
    btnClearZones.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm('Retirer toutes les zones de la carte ?')) {
        socket.emit('map:clear_zones', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }
}

// Variables d'état pour la gestion des images locales de scènes
let activeSceneIdForBg = null;
let newSceneSelectedFile = null;

/**
 * Rafraîchit la liste des scènes dans la modale de gestion des scènes (MJ)
 */
function refreshSceneManagerModalUI() {
  const list = document.getElementById('modal-scenes-list');
  const badge = document.getElementById('preload-scenes-badge');
  if (!list) return;

  const renderScenes = (scenes) => {
    // Mettre à jour le badge d'état du préchargement en RAM
    if (badge) {
      const scenesWithBg = (scenes || []).filter((s) => Boolean(s.backgroundUrl));
      if (scenesWithBg.length === 0) {
        badge.textContent = '';
      } else {
        let readyCount = 0;
        scenesWithBg.forEach((s) => {
          const cached = preloadedScenesCache.get(s.id);
          if (cached && cached.loaded && cached.img?.complete) readyCount++;
        });
        badge.textContent = `${readyCount}/${scenesWithBg.length} chargés`;
      }
    }

    if (!Array.isArray(scenes) || scenes.length === 0) {
      list.innerHTML = `
        <p class="empty">Aucune scène.</p>
      `;
      return;
    }

    list.innerHTML = '';
    const activeId = tacticalMapState.activeSceneId;

    scenes.forEach((s) => {
      const isActive = s.id === activeId;
      const row = document.createElement('div');
      row.className = `row${isActive ? ' is-current' : ''}`;
      const hasBg = Boolean(s.backgroundUrl);
      const cached = preloadedScenesCache.get(s.id);
      const count = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
      const facts = [count(s.tokenCount ?? 0, 'pion'), count(s.teleporterCount ?? 0, 'passage'), s.lightingMode === 'night' ? 'nuit' : 'jour'];
      if (hasBg && !(cached?.loaded && cached.img?.complete)) facts.push('fond non chargé');

      row.innerHTML = `
        ${hasBg ? `<img src="${escapeHtml(s.backgroundUrl)}" alt="">` : '<span class="row-grid"></span>'}
        <div class="row-main"><b>${escapeHtml(s.name || 'Scène sans nom')}</b><small>${isActive ? 'Scène en cours, ' : ''}${facts.join(', ')}</small></div>
        ${isActive ? '' : `<button type="button" data-action="switch" data-scene-id="${s.id}" class="btn btn-s btn-primary">Ouvrir</button>`}
        <button type="button" data-action="pick-bg" data-scene-id="${s.id}" class="btn btn-s">${hasBg ? 'Changer le fond' : 'Ajouter un fond'}</button>
        ${hasBg ? `<button type="button" data-action="clear-bg" data-scene-id="${s.id}" class="btn btn-s">Retirer le fond</button>` : ''}
        ${!isActive && scenes.length > 1 ? `<button type="button" data-action="delete" data-scene-id="${s.id}" class="btn-icon" aria-label="Supprimer cette scène" title="Supprimer">${Icons.html('trash')}</button>` : ''}`;

      const btnSwitch = row.querySelector('[data-action="switch"]');
      if (btnSwitch) {
        btnSwitch.addEventListener('click', () => {
          if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
          socket.emit('scene:switch', {
            roomId: CURRENT_ROOM,
            role: CURRENT_ROLE,
            targetSceneId: s.id,
            transportPlayers: true
          });
          const modal = document.getElementById('modal-scene-manager');
          if (modal) modal.classList.add('hidden');
        });
      }

      const btnPickBg = row.querySelector('[data-action="pick-bg"]');
      if (btnPickBg) {
        btnPickBg.addEventListener('click', () => {
          if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
          activeSceneIdForBg = s.id;
          const bgFileInput = document.getElementById('scene-update-bg-file-input');
          if (bgFileInput) {
            bgFileInput.value = '';
            bgFileInput.click();
          }
        });
      }

      const btnClearBg = row.querySelector('[data-action="clear-bg"]');
      if (btnClearBg) {
        btnClearBg.addEventListener('click', () => {
          if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
          if (confirm(`Retirer le fond de ${s.name || 'cette scène'} ?`)) {
            socket.emit('scene:update', {
              roomId: CURRENT_ROOM,
              role: CURRENT_ROLE,
              sceneId: s.id,
              updates: { backgroundUrl: null }
            }, () => {
              preloadedScenesCache.delete(s.id);
              refreshSceneManagerModalUI();
            });
          }
        });
      }

      const btnDelete = row.querySelector('[data-action="delete"]');
      if (btnDelete) {
        btnDelete.addEventListener('click', () => {
          if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
          if (confirm(`Supprimer définitivement ${s.name || 'cette scène'} ?`)) {
            socket.emit('scene:delete', {
              roomId: CURRENT_ROOM,
              role: CURRENT_ROLE,
              sceneId: s.id
            }, () => {
              preloadedScenesCache.delete(s.id);
              refreshSceneManagerModalUI();
            });
          }
        });
      }

      list.appendChild(row);
    });
  };

  if (CURRENT_ROOM) {
    socket.emit('scene:list', { roomId: CURRENT_ROOM }, (res) => {
      if (res?.success && Array.isArray(res.scenes)) {
        tacticalMapState.scenes = res.scenes;
        if (res.activeSceneId) tacticalMapState.activeSceneId = res.activeSceneId;
        renderScenes(res.scenes);
      } else {
        renderScenes(tacticalMapState.scenes || []);
      }
    });
  } else {
    renderScenes(tacticalMapState.scenes || []);
  }
}

/**
 * Ouvre la modale de configuration d'un nouveau téléporteur aux coordonnées spécifiées
 */
function openTeleportConfigModal(x, y) {
  pendingTeleportCoords = { x, y };
  const modal = document.getElementById('modal-teleport-config');
  if (!modal) return;

  const select = document.getElementById('teleport-input-target-scene');
  if (select) {
    select.innerHTML = '';
    const scenes = tacticalMapState.scenes || [];
    const activeId = tacticalMapState.activeSceneId;

    if (scenes.length === 0) {
      const opt = document.createElement('option');
      opt.value = activeId;
      opt.textContent = tacticalMapState.sceneName || 'Scène Principale';
      select.appendChild(opt);
    } else {
      scenes.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `${s.name || s.id} ${s.id === activeId ? '(en cours)' : ''}`;
        if (s.id !== activeId) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    }
  }

  const nameInput = document.getElementById('teleport-input-name');
  if (nameInput) {
    nameInput.value = 'Escalier';
  }

  const targetXInput = document.getElementById('teleport-input-target-x');
  const targetYInput = document.getElementById('teleport-input-target-y');
  if (targetXInput) targetXInput.value = x;
  if (targetYInput) targetYInput.value = y;

  modal.classList.remove('hidden');
}

/**
 * Initialise les interactions de la modale de placement de téléporteur (MJ)
 */
function initTeleportConfigModalUI() {
  const modal = document.getElementById('modal-teleport-config');
  if (!modal) return;

  const btnClose = document.getElementById('btn-close-modal-teleport');
  const btnCancel = document.getElementById('btn-cancel-modal-teleport');
  const btnConfirm = document.getElementById('btn-confirm-modal-teleport');

  const btnPresetCenter = document.getElementById('btn-teleport-preset-center');
  const btnPresetNorth = document.getElementById('btn-teleport-preset-north');
  const btnPresetSouth = document.getElementById('btn-teleport-preset-south');

  const targetXInput = document.getElementById('teleport-input-target-x');
  const targetYInput = document.getElementById('teleport-input-target-y');

  if (btnPresetCenter) {
    btnPresetCenter.addEventListener('click', () => {
      if (targetXInput) targetXInput.value = 600;
      if (targetYInput) targetYInput.value = 600;
    });
  }
  if (btnPresetNorth) {
    btnPresetNorth.addEventListener('click', () => {
      if (targetXInput) targetXInput.value = 600;
      if (targetYInput) targetYInput.value = 200;
    });
  }
  if (btnPresetSouth) {
    btnPresetSouth.addEventListener('click', () => {
      if (targetXInput) targetXInput.value = 600;
      if (targetYInput) targetYInput.value = 1000;
    });
  }

  const closeModal = () => {
    modal.classList.add('hidden');
    setMapTool('select');
  };

  if (btnClose) btnClose.addEventListener('click', closeModal);
  if (btnCancel) btnCancel.addEventListener('click', closeModal);

  if (btnConfirm) {
    btnConfirm.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

      const nameInput = document.getElementById('teleport-input-name');
      const typeSelect = document.getElementById('teleport-input-type');
      const targetSceneSelect = document.getElementById('teleport-input-target-scene');

      const name = nameInput?.value.trim() || 'Point de passage';
      const type = typeSelect?.value || 'stairs_down';
      const targetSceneId = targetSceneSelect?.value || tacticalMapState.activeSceneId;
      const targetX = parseInt(targetXInput?.value, 10) || 500;
      const targetY = parseInt(targetYInput?.value, 10) || 500;

      const teleporterData = {
        x: pendingTeleportCoords.x,
        y: pendingTeleportCoords.y,
        r: 32,
        name,
        type,
        targetSceneId,
        targetX,
        targetY
      };

      socket.emit('scene:add_teleporter', {
        roomId: CURRENT_ROOM,
        role: CURRENT_ROLE,
        teleporter: teleporterData
      }, (res) => {
        if (res?.success && res.teleporter) {
          if (!Array.isArray(tacticalMapState.teleporters)) tacticalMapState.teleporters = [];
          if (!tacticalMapState.teleporters.some((t) => t.id === res.teleporter.id)) {
            tacticalMapState.teleporters.push(res.teleporter);
          }
          requestMapRender();
        }
      });

      closeModal();
    });
  }
}

/**
 * Initialise les interactions de la modale de gestion des scènes (MJ)
 */
function initSceneManagerModalUI() {
  const modal = document.getElementById('modal-scene-manager');
  if (!modal) return;

  const btnOpen = document.getElementById('btn-open-scene-manager');
  const hudScenePill = document.getElementById('hud-scene-pill');
  const btnClose = document.getElementById('btn-close-modal-scenes');
  const btnCreateSubmit = document.getElementById('btn-create-scene-submit');
  const btnPreloadAll = document.getElementById('btn-preload-all-scenes');

  // Sélecteur de fichier local PC pour nouvelle scène
  const btnTriggerNewSceneFile = document.getElementById('btn-trigger-new-scene-file');
  const newSceneFileInput = document.getElementById('new-scene-file-input');
  const newSceneFileLabel = document.getElementById('new-scene-file-label');
  const btnClearNewSceneFile = document.getElementById('btn-clear-new-scene-file');
  const previewContainer = document.getElementById('new-scene-file-preview-container');
  const previewImg = document.getElementById('new-scene-file-preview');
  const previewName = document.getElementById('new-scene-file-name');
  const previewSize = document.getElementById('new-scene-file-size');

  // Input invisible pour mettre à jour le fond d'une scène existante depuis le PC
  const sceneUpdateBgFileInput = document.getElementById('scene-update-bg-file-input');

  const openModal = () => {
    modal.classList.remove('hidden');
    refreshSceneManagerModalUI();
  };

  const closeModal = () => {
    modal.classList.add('hidden');
  };

  if (btnOpen) btnOpen.addEventListener('click', openModal);
  if (hudScenePill) {
    hudScenePill.addEventListener('click', () => {
      if (CURRENT_ROLE === 'mj') openModal();
    });
  }
  if (btnClose) btnClose.addEventListener('click', closeModal);

  // Bouton de préchargement de toutes les scènes en RAM
  if (btnPreloadAll) {
    btnPreloadAll.addEventListener('click', () => {
      preloadAllScenes(true);
    });
  }

  // Déclencheur du sélecteur de fichier PC
  if (btnTriggerNewSceneFile && newSceneFileInput) {
    btnTriggerNewSceneFile.addEventListener('click', () => {
      newSceneFileInput.click();
    });
  }

  // Changement de fichier local pour la nouvelle scène
  if (newSceneFileInput) {
    newSceneFileInput.addEventListener('change', () => {
      const file = newSceneFileInput.files?.[0];
      if (!file) {
        newSceneSelectedFile = null;
        if (newSceneFileLabel) newSceneFileLabel.textContent = 'Aucune image, plan quadrillé par défaut';
        if (btnClearNewSceneFile) btnClearNewSceneFile.classList.add('hidden');
        if (previewContainer) previewContainer.classList.add('hidden');
        return;
      }

      newSceneSelectedFile = file;
      if (newSceneFileLabel) {
        newSceneFileLabel.textContent = file.name;
        newSceneFileLabel.title = file.name;
      }
      if (btnClearNewSceneFile) btnClearNewSceneFile.classList.remove('hidden');

      // Pré-remplir automatiquement le nom de la scène si le champ est vide
      const nameInput = document.getElementById('new-scene-name-input');
      if (nameInput && !nameInput.value.trim()) {
        const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        nameInput.value = baseName;
      }

      // Générer l'aperçu miniature local immédiat
      const reader = new FileReader();
      reader.onload = (e) => {
        if (previewImg) previewImg.src = e.target.result;
        if (previewName) previewName.textContent = file.name;
        if (previewSize) {
          const sizeKb = (file.size / 1024).toFixed(1);
          const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
          previewSize.textContent = file.size > 1024 * 1024 ? `${sizeMb} Mo` : `${sizeKb} Ko`;
        }
        if (previewContainer) previewContainer.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });
  }

  // Vider le fichier sélectionné
  if (btnClearNewSceneFile) {
    btnClearNewSceneFile.addEventListener('click', () => {
      newSceneSelectedFile = null;
      if (newSceneFileInput) newSceneFileInput.value = '';
      if (newSceneFileLabel) newSceneFileLabel.textContent = 'Aucune image, plan quadrillé par défaut';
      btnClearNewSceneFile.classList.add('hidden');
      if (previewContainer) previewContainer.classList.add('hidden');
    });
  }

  // Changement de fichier local pour mettre à jour une scène existante
  if (sceneUpdateBgFileInput) {
    sceneUpdateBgFileInput.addEventListener('change', async () => {
      const file = sceneUpdateBgFileInput.files?.[0];
      if (!file || !activeSceneIdForBg || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

      const targetSceneId = activeSceneIdForBg;
      try {
        const formData = new FormData();
        formData.append('file', file);
        const uploadRes = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, { method: 'POST', body: formData });
        const uploadData = await uploadRes.json();

        if (uploadData?.success && uploadData.url) {
          socket.emit('scene:update', {
            roomId: CURRENT_ROOM,
            role: CURRENT_ROLE,
            sceneId: targetSceneId,
            updates: { backgroundUrl: uploadData.url }
          }, (res) => {
            if (res?.success && res.scene) {
              preloadScene(res.scene);
            }
            refreshSceneManagerModalUI();
          });
        } else {
          notify('Erreur lors de l\'envoi de l\'image : ' + (uploadData?.message || 'Erreur inconnue'));
        }
      } catch (err) {
        console.error('Erreur upload fond scène :', err);
        notify('Erreur réseau lors de l\'envoi du fichier.');
      } finally {
        sceneUpdateBgFileInput.value = '';
        activeSceneIdForBg = null;
      }
    });
  }

  // Soumission de la création d'une nouvelle scène
  if (btnCreateSubmit) {
    btnCreateSubmit.addEventListener('click', async () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;

      const nameInput = document.getElementById('new-scene-name-input');
      const lightingSelect = document.getElementById('new-scene-lighting-select');
      const fogCheckbox = document.getElementById('new-scene-fog-checkbox');

      const name = nameInput?.value.trim();
      if (!name) {
        notify('Donnez un nom à la scène.');
        return;
      }

      const lightingMode = lightingSelect?.value || 'day';
      const fogEnabled = fogCheckbox ? fogCheckbox.checked : true;
      let backgroundUrl = null;

      // Si un fichier local PC a été sélectionné, on le téléverse au préalable
      if (newSceneSelectedFile) {
        const originalText = btnCreateSubmit.innerHTML;
        btnCreateSubmit.innerHTML = 'Envoi de l’image';
        btnCreateSubmit.disabled = true;

        try {
          const formData = new FormData();
          formData.append('file', newSceneSelectedFile);
          const uploadRes = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, { method: 'POST', body: formData });
          const uploadData = await uploadRes.json();

          if (uploadData?.success && uploadData.url) {
            backgroundUrl = uploadData.url;
          } else {
            notify('Erreur lors de l\'envoi de la carte : ' + (uploadData?.message || 'Erreur inconnue'));
            btnCreateSubmit.innerHTML = originalText;
            btnCreateSubmit.disabled = false;
            return;
          }
        } catch (err) {
          console.error('Erreur envoi carte :', err);
          notify('Erreur réseau lors de l\'envoi de la carte.');
          btnCreateSubmit.innerHTML = originalText;
          btnCreateSubmit.disabled = false;
          return;
        } finally {
          btnCreateSubmit.innerHTML = originalText;
          btnCreateSubmit.disabled = false;
        }
      }

      socket.emit('scene:create', {
        roomId: CURRENT_ROOM,
        role: CURRENT_ROLE,
        scene: {
          name,
          backgroundUrl,
          lightingMode,
          fogEnabled
        }
      }, (res) => {
        if (res?.success) {
          if (nameInput) nameInput.value = '';
          newSceneSelectedFile = null;
          if (newSceneFileInput) newSceneFileInput.value = '';
          if (newSceneFileLabel) newSceneFileLabel.textContent = 'Aucune image, plan quadrillé par défaut';
          if (btnClearNewSceneFile) btnClearNewSceneFile.classList.add('hidden');
          if (previewContainer) previewContainer.classList.add('hidden');

          if (res.scene) {
            preloadScene(res.scene);
          }
          refreshSceneManagerModalUI();
        } else if (res?.error) {
          notify('Erreur lors de la création de la scène : ' + res.error);
        }
      });
    });
  }
}

// ------------------------------------------------------------
// RACCOURCIS CLAVIER TACTIQUES & VOLET ANCRÉ (FEATURE RACCOURCIS)
// ------------------------------------------------------------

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
    showShortcutTriggerFeedback('Aucune porte sur la carte');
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
      showShortcutTriggerFeedback(`Porte trop loin, à plus de ${formatDistance(120)}`);
      return;
    }

    socket.emit('map:toggle_door', { roomId: CURRENT_ROOM, doorId: nearestDoor.id, role: CURRENT_ROLE }, (res) => {
      if (res?.success && res.door) {
        const idx = (tacticalMapState.walls || []).findIndex((w) => w.id === res.door.id);
        if (idx !== -1) tacticalMapState.walls[idx] = res.door;
        requestMapRender();
        showShortcutTriggerFeedback(res.door.isOpen ? 'Porte ouverte' : 'Porte fermée');
      } else if (res?.locked) {
        showShortcutTriggerFeedback('Porte verrouillée');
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
  else showShortcutTriggerFeedback('Fin de tour indisponible');
}

// Données exhaustives des raccourcis clavier pour Joueurs et MJ
const TACTICAL_SHORTCUTS = {
  player: [
    {
      category: 'Pions et vue',
      items: [
        { key: 'C', action: 'Centrer la vue sur mon héros', run: () => { const tok = getMyPlayerToken(); tok ? centerCameraOnToken(tok) : centerMapCamera(); } },
        { key: 'V', action: 'Déplacer les pions', run: () => setMapTool('select') },
        { key: 'O', action: 'Déplacer la vue', run: () => setMapTool('pan') },
        { key: '+', action: 'Zoom avant', run: () => setZoom(mapCamera.zoom * 1.2) },
        { key: '-', action: 'Zoom arrière', run: () => setZoom(mapCamera.zoom / 1.2) },
        { key: '0', action: 'Zoom à 100 %', run: () => setZoom(1) },
      ]
    },
    {
      category: 'Actions',
      items: [
        { key: 'T', action: 'Allumer ou éteindre ma torche', run: () => document.getElementById('btn-toggle-my-torch')?.click() },
        { key: 'E', action: 'Ouvrir ou fermer la porte proche', run: () => toggleNearestDoor() },
        { key: 'M', action: 'Mesurer une distance', run: () => setMapTool('measure') },
        { key: 'Q', action: 'Dessiner à la craie', run: () => setMapTool('chalk') },
        { key: 'Shift + Q', action: 'Gommer un trait', run: () => setMapTool('chalk-eraser') },
        { key: 'I', action: 'Signaler un point', run: () => setMapTool('ping') },
        { key: 'P', action: 'Finir mon tour', run: () => finishMyTurnShortcut() },
      ]
    }
  ],
  mj: [
    {
      category: 'Murs et portes',
      items: [
        { key: 'W', action: 'Tracer un mur', run: () => setMapTool('wall') },
        { key: 'D', action: 'Poser une porte', run: () => setMapTool('door') },
        { key: 'G', action: 'Tracer un gouffre', run: () => setMapTool('chasm') },
        { key: 'X', action: 'Retirer un segment', run: () => setMapTool('wall-delete') },
        { key: 'Shift + W', action: 'Poser une fenêtre', run: () => setMapTool('window') },
      ]
    },
    {
      category: 'Lumière et brouillard',
      items: [
        { key: 'L', action: 'Poser un brasero', run: () => setMapTool('light') },
        { key: 'N', action: 'Passer du jour à la nuit', run: () => document.getElementById('btn-toggle-day-night')?.click() },
        { key: 'F', action: 'Brouillard : rectangle', run: () => setMapTool('fog-rect') },
        { key: 'H', action: 'Brouillard : cercle', run: () => setMapTool('fog-circle') },
        { key: 'Shift + F', action: 'Recouvrir toute la carte', run: () => document.getElementById('btn-reset-fog')?.click() },
        { key: 'Shift + H', action: 'Brouillard : polygone', run: () => setMapTool('fog-poly') },
        { key: 'J', action: 'Brouillard : révéler ou masquer', run: () => { setFogHides(!fogHides); if (!mapActiveTool.startsWith('fog-')) setMapTool('fog-rect'); } },
      ]
    },
    {
      category: 'Terrains et dangers',
      items: [
        { key: '1', action: 'Marais', run: () => setMapTool('zone-swamp') },
        { key: '2', action: 'Eau profonde', run: () => setMapTool('zone-water') },
        { key: '3', action: 'Gravats', run: () => setMapTool('zone-rubble') },
        { key: '4', action: 'Toiles d\'araignée', run: () => setMapTool('zone-web') },
        { key: '5', action: 'Flammes', run: () => setMapTool('zone-fire') },
        { key: '6', action: 'Poison', run: () => setMapTool('zone-poison') },
        { key: '7', action: 'Acide', run: () => setMapTool('zone-acid') },
        { key: '8', action: 'Retirer une zone', run: () => setMapTool('zone-delete') },
      ]
    },
    {
      category: 'Pièges et secrets',
      items: [
        { key: 'Shift + 1', action: 'Poser une fosse', run: () => setMapTool('trap-pit') },
        { key: 'Shift + 2', action: 'Poser des mâchoires', run: () => setMapTool('trap-snare') },
        { key: 'Shift + 3', action: 'Poser des fléchettes', run: () => setMapTool('trap-poison-dart') },
        { key: 'Shift + 4', action: 'Poser un passage secret', run: () => setMapTool('trap-secret-passage') },
        { key: 'Shift + 5', action: 'Retirer un piège', run: () => setMapTool('trap-delete') },
        { key: 'K', action: 'Gérer les pièges', run: () => document.getElementById('btn-open-traps-modal')?.click() },
      ]
    },
    {
      category: 'Scènes, pions et tours',
      items: [
        { key: 'S', action: 'Gérer les scènes', run: () => document.getElementById('btn-open-scene-manager')?.click() },
        { key: 'Shift + T', action: 'Poser un passage', run: () => setMapTool('teleport') },
        { key: 'Shift + X', action: 'Retirer un passage', run: () => setMapTool('teleport-delete') },
        { key: 'B', action: 'Ajouter un monstre ou un PNJ', run: () => document.getElementById('btn-open-monster-modal')?.click() },
        { key: 'Shift + B', action: 'Placer un héros', run: () => document.getElementById('btn-open-player-tokens-modal')?.click() },
        { key: 'A', action: 'États des pions', run: () => document.getElementById('btn-open-conditions-modal')?.click() },
        { key: 'R', action: 'Tour suivant', run: () => document.getElementById('btn-next-turn')?.click() },
        { key: 'Shift + R', action: 'Lancer l’initiative', run: () => document.getElementById('btn-roll-initiative')?.click() },
        { key: 'Shift + E', action: 'Montrer ma vue sur l’écran de table', run: () => window.frameScreen() },
      ]
    },
    {
      category: 'Objets et PNJ',
      items: [
        { key: 'Shift + O', action: 'Poser un objet', run: () => setMapTool('prop') },
        { key: 'Shift + P', action: 'Rédiger une fiche d\'objet', run: () => document.getElementById('btn-open-prop-modal')?.click() },
        { key: 'Shift + D', action: 'Retirer un objet', run: () => setMapTool('prop-delete') },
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
  const name = binding.code.replace(/^Key/, '').replace(/^Digit/, '').replace('Equal', '+').replace('Minus', '-').replace('Space', 'Espace');
  return `${binding.shift ? 'Maj + ' : ''}${name}`;
}
function shortcutSave() {
  try { localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify({ version: 1, bindings: shortcutBindings })); }
  catch (_) { showShortcutTriggerFeedback('Stockage local indisponible'); }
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
  reset.textContent = 'Rétablir les raccourcis d\'origine';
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
      binding.setAttribute('aria-label', `Modifier le raccourci : ${item.action}`);
      binding.addEventListener('click', () => {
        if (shortcutCapture) shortcutCapture.abort();
        shortcutCapture = new AbortController();
        binding.textContent = 'Appuyez sur une touche, Échap annule';
        const capture = (e) => {
          e.preventDefault(); e.stopImmediatePropagation();
          if (e.key === 'Escape') { renderTacticalShortcutsPanel(tab); return; }
          if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || !/^(Key[A-Z]|Digit[0-9]|Equal|Minus|Space|Numpad[0-9]|NumpadAdd|NumpadSubtract)$/.test(e.code)) {
            binding.textContent = 'Touche invalide, réessayez';
            window.addEventListener('keydown', capture, { capture: true, once: true, signal: shortcutCapture.signal });
            return;
          }
          const next = { code: e.code, shift: e.shiftKey };
          const conflict = shortcutItems.find((other) => other !== item && (other.role === item.role || other.role === 'player' || item.role === 'player') && shortcutBinding(other).code === next.code && shortcutBinding(other).shift === next.shift);
          if (conflict) {
            binding.textContent = `Conflit : ${conflict.action}`;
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

// ------------------------------------------------------------
// CARNET D'ENQUÊTE & MUR DE DÉTECTIVE COLLABORATIF (FEATURE)
// ------------------------------------------------------------

let investigationState = {
  clues: [],
  links: []
};

let invPanX = 0;
let invPanY = 0;
let invIsPanning = false;
let invPanStartX = 0;
let invPanStartY = 0;

let invLinkModeActive = false;
let invLinkPendingFromId = null;
let invActiveDetailClueId = null;
let invNewClueSelectedImageFile = null;

let invLinkModalFromId = null;
let invLinkModalToId = null;

/**
 * Rafraîchit les données du tableau d'enquête auprès du serveur
 */
function refreshInvestigationBoardUI() {
  if (!CURRENT_ROOM) return;
  socket.emit('investigation:get', { roomId: CURRENT_ROOM }, (res) => {
    if (res?.success && res.investigation) {
      investigationState.clues = Array.isArray(res.investigation.clues) ? res.investigation.clues : [];
      investigationState.links = Array.isArray(res.investigation.links) ? res.investigation.links : [];
      renderInvestigationBoard();
    }
  });
}

/**
 * Met à jour la position transformée du tableau
 */
function updateInvestigationBoardTransform() {
  const viewport = document.getElementById('investigation-board-viewport');
  if (viewport) {
    viewport.style.transform = `translate(${invPanX}px, ${invPanY}px)`;
  }
}

/**
 * Dessine toutes les ficelles rouges reliant les indices sur le calque SVG
 */
function renderInvestigationStrings() {
  const group = document.getElementById('inv-strings-group');
  if (!group) return;

  group.innerHTML = '';
  const filterType = document.getElementById('inv-filter-type')?.value || 'all';

  const visibleClueIds = new Set(
    (investigationState.clues || [])
      .filter((c) => filterType === 'all' || c.type === filterType)
      .map((c) => c.id)
  );

  (investigationState.links || []).forEach((link) => {
    if (!visibleClueIds.has(link.fromId) || !visibleClueIds.has(link.toId)) return;

    const el1 = document.getElementById(`inv-card-${link.fromId}`);
    const el2 = document.getElementById(`inv-card-${link.toId}`);
    if (!el1 || !el2) return;

    // Calcul des coordonnées d'attache au niveau de l'épingle supérieure
    const w1 = el1.offsetWidth || 190;
    const w2 = el2.offsetWidth || 190;

    const x1 = (parseFloat(el1.style.left) || 0) + w1 / 2;
    const y1 = (parseFloat(el1.style.top) || 0) + el1.offsetHeight / 2;

    const x2 = (parseFloat(el2.style.left) || 0) + w2 / 2;
    const y2 = (parseFloat(el2.style.top) || 0) + el2.offsetHeight / 2;

    // Courbe naturelle de suspension (fléchissement réaliste du fil tendu)
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const sag = Math.min(50, Math.max(15, dist * 0.12));
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2 + sag;

    // Path SVG de la ficelle
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`);
    path.setAttribute('class', 'string');
    path.setAttribute('stroke', link.color || '#b3282d');
    group.appendChild(path);

    // Étiquette au milieu de la ficelle : un clic coupe le lien
    const gLabel = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    gLabel.setAttribute('transform', `translate(${cx}, ${(y1 + y2) / 2 + sag / 2})`);
    gLabel.setAttribute('class', 'string-label');
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = 'Couper cette ficelle';
    const labelText = !link.label ? '×' : link.label.length > 24 ? `${link.label.slice(0, 23)}…` : link.label;
    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    txt.textContent = labelText;
    gLabel.append(title, bgRect, txt);
    group.appendChild(gLabel);
    const width = txt.getComputedTextLength() + 16;
    bgRect.setAttribute('x', -width / 2);
    bgRect.setAttribute('y', -12);
    bgRect.setAttribute('width', width);
    bgRect.setAttribute('height', 24);

    gLabel.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm(`Couper cette ficelle ?`)) {
        socket.emit('investigation:delete_link', { roomId: CURRENT_ROOM, linkId: link.id });
      }
    });
  });
}

const CLUE_STATUS = { neutral: 'neutre', suspect: 'suspect', ally: 'allié', enemy: 'ennemi', witness: 'témoin', missing: 'disparu', evidence: 'preuve' };

function clueTypeLabel(clue) {
  if (clue.type === 'npc') return `Personnage, ${CLUE_STATUS[clue.status] || 'neutre'}`;
  if (clue.type === 'document') return 'Document';
  if (clue.type === 'sealed') return clue.isSealed ? 'Lettre scellée' : 'Lettre ouverte';
  return 'Note';
}

/**
 * Rendu visuel complet du tableau de détective
 */
function renderInvestigationBoard() {
  const cardsLayer = document.getElementById('investigation-cards-layer');
  if (!cardsLayer) return;

  const countClues = document.getElementById('inv-clues-count');
  const countLinks = document.getElementById('inv-links-count');
  const btnClear = document.getElementById('btn-inv-clear-board');
  const filterType = document.getElementById('inv-filter-type')?.value || 'all';

  const clues = investigationState.clues || [];
  const links = investigationState.links || [];

  if (countClues) countClues.textContent = `${clues.length} indice${clues.length > 1 ? 's' : ''}`;
  if (countLinks) countLinks.textContent = `${links.length} ficelle${links.length > 1 ? 's' : ''}`;

  if (btnClear) {
    if (CURRENT_ROLE === 'mj' && clues.length > 0) {
      btnClear.classList.remove('hidden');
    } else {
      btnClear.classList.add('hidden');
    }
  }

  document.getElementById('inv-empty')?.classList.toggle('hidden', clues.length > 0);
  cardsLayer.innerHTML = '';

  const filteredClues = clues.filter((c) => filterType === 'all' || c.type === filterType);

  filteredClues.forEach((clue) => {
    const card = document.createElement('div');
    card.id = `inv-card-${clue.id}`;
    card.setAttribute('data-clue-id', clue.id);

    const isPending = invLinkPendingFromId === clue.id;
    const isSealed = clue.type === 'sealed' && clue.isSealed;

    card.className = `clue${isPending ? ' is-pending' : ''}`;
    card.style.left = `${clue.x}px`;
    card.style.top = `${clue.y}px`;
    card.style.setProperty('--tint', clue.color || '#fef3c7');

    const deductions = Array.isArray(clue.deductions) ? clue.deductions.length : 0;
    const body = isSealed
      ? `<p class="clue-sealed">${Icons.html('seal')}Sceau intact</p>`
      : `${clue.image ? `<img src="${escapeHtml(clue.image)}" alt="">` : ''}${clue.content ? `<p>${escapeHtml(clue.content)}</p>` : ''}`;
    card.innerHTML = `
      <header><span>${clueTypeLabel(clue)}</span><button type="button" data-inv-action="delete" class="btn-icon btn-icon-s" aria-label="Supprimer cet indice" title="Supprimer">${Icons.html('close')}</button></header>
      <h3>${escapeHtml(clue.title)}</h3>
      ${body}
      <footer>
        <small>${escapeHtml(clue.author || '')}${deductions ? `, ${deductions} déduction${deductions > 1 ? 's' : ''}` : ''}</small>
        <button type="button" data-inv-action="link" class="btn-icon btn-icon-s" aria-label="Relier cet indice" title="Relier">${Icons.html('string')}</button>
        <button type="button" data-inv-action="inspect" class="btn-icon btn-icon-s" aria-label="Ouvrir cet indice" title="Ouvrir">${Icons.html('expand')}</button>
      </footer>`;

    // Gestion du clic pour mode ficelle ou inspection
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-inv-action]')) return;

      if (invLinkModeActive) {
        handleClueLinkClick(clue.id);
      } else {
        openClueDetailModal(clue.id);
      }
    });

    const btnInspect = card.querySelector('[data-inv-action="inspect"]');
    if (btnInspect) {
      btnInspect.addEventListener('click', (e) => {
        e.stopPropagation();
        openClueDetailModal(clue.id);
      });
    }

    const btnLink = card.querySelector('[data-inv-action="link"]');
    if (btnLink) {
      btnLink.addEventListener('click', (e) => {
        e.stopPropagation();
        handleClueLinkClick(clue.id);
      });
    }

    const btnDelete = card.querySelector('[data-inv-action="delete"]');
    if (btnDelete) {
      btnDelete.addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`Supprimer l’indice ${clue.title} ?`)) {
          socket.emit('investigation:delete_clue', { roomId: CURRENT_ROOM, clueId: clue.id });
        }
      });
    }

    // Déplacement de la carte (Drag-and-Drop)
    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || invLinkModeActive) return;
      e.stopPropagation();

      invDraggedClueId = clue.id;
      const startCardX = clue.x;
      const startCardY = clue.y;
      const startPointerX = e.clientX;
      const startPointerY = e.clientY;

      card.classList.add('is-dragged');

      const onPointerMove = (moveEvt) => {
        const dx = moveEvt.clientX - startPointerX;
        const dy = moveEvt.clientY - startPointerY;

        const newX = Math.max(20, Math.min(5500, startCardX + dx));
        const newY = Math.max(20, Math.min(5500, startCardY + dy));

        clue.x = newX;
        clue.y = newY;
        card.style.left = `${newX}px`;
        card.style.top = `${newY}px`;

        // Mise à jour immédiate des ficelles connectées pendant le glisser
        renderInvestigationStrings();
      };

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);

        card.classList.remove('is-dragged');
        invDraggedClueId = null;

        // Émission du nouvel emplacement
        socket.emit('investigation:move_clue', {
          roomId: CURRENT_ROOM,
          clueId: clue.id,
          x: clue.x,
          y: clue.y
        });
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    });

    cardsLayer.appendChild(card);
  });

  // Tracer l'ensemble des ficelles
  renderInvestigationStrings();
}

/**
 * Gestion du clic sur un indice en mode de création de lien
 */
function handleClueLinkClick(clueId) {
  if (!invLinkModeActive) {
    invLinkModeActive = true;
    invLinkPendingFromId = clueId;
    updateLinkModeNotice();
    renderInvestigationBoard();
    return;
  }

  if (!invLinkPendingFromId) {
    invLinkPendingFromId = clueId;
    updateLinkModeNotice();
    renderInvestigationBoard();
    return;
  }

  if (invLinkPendingFromId === clueId) {
    // Annulation si on clique sur la même carte
    invLinkPendingFromId = null;
    updateLinkModeNotice();
    renderInvestigationBoard();
    return;
  }

  // Ouvrir la modale de confirmation du lien
  openAddLinkModal(invLinkPendingFromId, clueId);
  invLinkPendingFromId = null;
  invLinkModeActive = false;
  updateLinkModeNotice();
  renderInvestigationBoard();
}

/**
 * Met à jour le bandeau d'alerte lors du mode ficelle rouge
 */
function updateLinkModeNotice() {
  const notice = document.getElementById('inv-link-mode-notice');
  const btn = document.getElementById('btn-inv-toggle-link-mode');
  const btnText = document.getElementById('inv-link-mode-text');

  notice?.classList.toggle('hidden', !invLinkModeActive);
  if (notice) notice.textContent = invLinkPendingFromId ? 'Cliquez sur le second indice.' : 'Cliquez sur le premier indice à relier.';
  btn?.classList.toggle('is-active', invLinkModeActive);
  btn?.setAttribute('aria-pressed', String(invLinkModeActive));
  if (btnText) btnText.textContent = invLinkModeActive ? 'Annuler le lien' : 'Relier deux indices';
}

/**
 * Ouvre la modale de création d'un lien ficelle entre deux indices
 */
function openAddLinkModal(fromId, toId) {
  const modal = document.getElementById('modal-add-link');
  if (!modal) return;

  invLinkModalFromId = fromId;
  invLinkModalToId = toId;

  const c1 = (investigationState.clues || []).find((c) => c.id === fromId);
  const c2 = (investigationState.clues || []).find((c) => c.id === toId);

  const fromLabel = document.getElementById('link-from-title');
  const toLabel = document.getElementById('link-to-title');
  const inputLabel = document.getElementById('inv-link-label-input');

  if (fromLabel) fromLabel.textContent = c1 ? c1.title : 'Indice A';
  if (toLabel) toLabel.textContent = c2 ? c2.title : 'Indice B';
  if (inputLabel) inputLabel.value = '';

  modal.classList.remove('hidden');
}

/**
 * Ouvre la modale de détails et déductions collectives d'un indice
 */
function openClueDetailModal(clueId) {
  const modal = document.getElementById('modal-clue-detail');
  if (!modal) return;

  const clue = (investigationState.clues || []).find((c) => c.id === clueId);
  if (!clue) return;

  invActiveDetailClueId = clueId;

  const titleEl = document.getElementById('detail-clue-title');
  const metaEl = document.getElementById('detail-clue-meta');
  const typeBadge = document.getElementById('detail-clue-type-badge');

  const sealedBox = document.getElementById('detail-clue-sealed-box');
  const contentBox = document.getElementById('detail-clue-content-box');
  const contentP = document.getElementById('detail-clue-content');

  const imgContainer = document.getElementById('detail-clue-image-container');
  const imgEl = document.getElementById('detail-clue-image');

  const npcBar = document.getElementById('detail-clue-npc-bar');
  const npcBadge = document.getElementById('detail-clue-status-badge');
  const npcRole = document.getElementById('detail-clue-npc-role');

  if (titleEl) titleEl.textContent = clue.title;
  if (metaEl) {
    const timeStr = clue.createdAt ? new Date(clue.createdAt).toLocaleDateString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
    metaEl.textContent = `ajouté par ${clue.author || 'un joueur'}${timeStr ? ` le ${timeStr}` : ''}`;
  }

  const isSealed = clue.type === 'sealed' && clue.isSealed;

  if (typeBadge) {
    typeBadge.textContent = clueTypeLabel(clue).split(',')[0];
  }

  if (isSealed) {
    if (sealedBox) sealedBox.classList.remove('hidden');
    if (contentBox) contentBox.classList.add('hidden');
  } else {
    if (sealedBox) sealedBox.classList.add('hidden');
    if (contentBox) contentBox.classList.remove('hidden');
    if (contentP) contentP.textContent = clue.content || 'Aucun texte.';

    if (clue.image && imgContainer && imgEl) {
      imgEl.src = clue.image;
      imgContainer.classList.remove('hidden');
    } else if (imgContainer) {
      imgContainer.classList.add('hidden');
    }

    if (clue.type === 'npc' && npcBar) {
      npcBar.classList.remove('hidden');
      if (npcBadge) {
        npcBadge.textContent = (CLUE_STATUS[clue.status] || 'neutre').replace(/^./, (c) => c.toUpperCase());
      }
      if (npcRole) npcRole.textContent = clue.role || '';
    } else if (npcBar) {
      npcBar.classList.add('hidden');
    }
  }

  // Rendu de la liste des déductions de l'équipe
  renderDeductionsList(clue);

  modal.classList.remove('hidden');
}

/**
 * Affiche la liste des déductions d'équipe dans la modale d'inspection
 */
function renderDeductionsList(clue) {
  const list = document.getElementById('detail-deductions-list');
  const countEl = document.getElementById('detail-deductions-count');
  if (!list) return;

  const deductions = Array.isArray(clue.deductions) ? clue.deductions : [];
  if (countEl) countEl.textContent = `${deductions.length} déduction${deductions.length > 1 ? 's' : ''}`;

  if (deductions.length === 0) {
    list.innerHTML = '<p class="hint">Aucune pour l’instant.</p>';
    return;
  }

  list.innerHTML = '';
  deductions.forEach((d) => {
    const row = document.createElement('div');
    row.className = 'deduction';
    const time = d.createdAt ? new Date(d.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
    row.innerHTML = `<div class="entry-head"><b>${escapeHtml(d.author || 'Un joueur')}</b><time>${time}</time></div><p>${escapeHtml(d.text)}</p>`;
    list.appendChild(row);
  });
}

/**
 * Initialise l'ensemble des interactions du carnet d'enquête
 */
function initInvestigationUI() {
  const container = document.getElementById('investigation-board-container');
  const btnAddClue = document.getElementById('btn-inv-add-clue');
  const btnToggleLinkMode = document.getElementById('btn-inv-toggle-link-mode');
  const btnResetPan = document.getElementById('btn-inv-reset-pan');
  const btnClearBoard = document.getElementById('btn-inv-clear-board');
  const filterSelect = document.getElementById('inv-filter-type');

  // Modale Ajout d'indice
  const modalAddClue = document.getElementById('modal-add-clue');
  const btnCloseAddClue = document.getElementById('btn-close-modal-add-clue');
  const btnCancelAddClue = document.getElementById('btn-cancel-modal-add-clue');
  const btnSubmitAddClue = document.getElementById('btn-submit-add-clue');

  const btnTriggerImage = document.getElementById('btn-trigger-inv-image');
  const fileInputImage = document.getElementById('inv-clue-image-input');
  const labelImage = document.getElementById('inv-clue-image-label');
  const btnClearImage = document.getElementById('btn-clear-inv-image');
  const previewImgContainer = document.getElementById('inv-image-preview-container');
  const previewImg = document.getElementById('inv-image-preview');
  const previewImgName = document.getElementById('inv-image-name');

  // Modale Détail indice
  const modalClueDetail = document.getElementById('modal-clue-detail');
  const btnCloseClueDetail = document.getElementById('btn-close-modal-clue-detail');
  const btnUnsealClue = document.getElementById('btn-inv-unseal-clue');
  const btnDeleteClue = document.getElementById('btn-inv-delete-clue');
  const btnLinkFromDetail = document.getElementById('btn-inv-link-from-detail');
  const btnSubmitDeduction = document.getElementById('btn-submit-deduction');
  const inputNewDeduction = document.getElementById('input-new-deduction');

  // Modale Lien
  const modalAddLink = document.getElementById('modal-add-link');
  const btnCloseAddLink = document.getElementById('btn-close-modal-add-link');
  const btnCancelAddLink = document.getElementById('btn-cancel-modal-add-link');
  const btnConfirmAddLink = document.getElementById('btn-confirm-add-link');

  // Navigation / Pan sur le tableau
  if (container) {
    container.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#investigation-cards-layer') || e.target.closest('button')) return;
      invIsPanning = true;
      invPanStartX = e.clientX - invPanX;
      invPanStartY = e.clientY - invPanY;
      container.style.cursor = 'grabbing';
    });

    window.addEventListener('pointermove', (e) => {
      if (!invIsPanning) return;
      invPanX = e.clientX - invPanStartX;
      invPanY = e.clientY - invPanStartY;
      updateInvestigationBoardTransform();
    });

    window.addEventListener('pointerup', () => {
      if (invIsPanning) {
        invIsPanning = false;
        if (container) container.style.cursor = 'grab';
      }
    });
  }

  // Bouton de recentrage
  if (btnResetPan) {
    btnResetPan.addEventListener('click', () => {
      invPanX = 0;
      invPanY = 0;
      updateInvestigationBoardTransform();
    });
  }

  // Filtrage des indices
  if (filterSelect) {
    filterSelect.addEventListener('change', () => {
      renderInvestigationBoard();
    });
  }

  // Bascule du mode ficelle rouge
  if (btnToggleLinkMode) {
    btnToggleLinkMode.addEventListener('click', () => {
      invLinkModeActive = !invLinkModeActive;
      invLinkPendingFromId = null;
      updateLinkModeNotice();
      renderInvestigationBoard();
    });
  }

  // Vider le tableau (MJ)
  if (btnClearBoard) {
    btnClearBoard.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm('Supprimer tous les indices et toutes les ficelles ?')) {
        socket.emit('investigation:clear_all', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }

  // --- Gestion de la modale d'ajout d'indice ---
  if (btnAddClue) {
    btnAddClue.addEventListener('click', () => {
      if (modalAddClue) {
        modalAddClue.classList.remove('hidden');
        const titleInput = document.getElementById('new-clue-title-input');
        if (titleInput) {
          titleInput.value = '';
          titleInput.focus();
        }
        const contentInput = document.getElementById('new-clue-content-input');
        if (contentInput) contentInput.value = '';
        invNewClueSelectedImageFile = null;
        if (fileInputImage) fileInputImage.value = '';
        if (labelImage) labelImage.textContent = 'Aucune image';
        if (btnClearImage) btnClearImage.classList.add('hidden');
        if (previewImgContainer) previewImgContainer.classList.add('hidden');
      }
    });
  }

  const closeAddClue = () => {
    if (modalAddClue) modalAddClue.classList.add('hidden');
  };
  if (btnCloseAddClue) btnCloseAddClue.addEventListener('click', closeAddClue);
  if (btnCancelAddClue) btnCancelAddClue.addEventListener('click', closeAddClue);

  // Sélecteur de type d'indice (Note, PNJ, Document, Scellé)
  document.querySelectorAll('.btn-clue-type-select').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-clue-type');
      const valInput = document.getElementById('new-clue-type-val');
      if (valInput) valInput.value = type;

      document.querySelectorAll('.btn-clue-type-select').forEach((other) => other.classList.toggle('is-active', other === btn));

      const npcOptions = document.getElementById('new-clue-npc-options');
      const contentLabel = document.getElementById('new-clue-content-label');

      if (type === 'npc') {
        if (npcOptions) npcOptions.classList.remove('hidden');
        if (contentLabel) contentLabel.textContent = 'Ce que l’on sait';
      } else if (type === 'sealed') {
        if (npcOptions) npcOptions.classList.add('hidden');
        if (contentLabel) contentLabel.textContent = 'Contenu de la lettre';
      } else {
        if (npcOptions) npcOptions.classList.add('hidden');
        if (contentLabel) contentLabel.textContent = 'Texte';
      }
    });
  });

  // Sélection image locale PC pour l'indice
  if (btnTriggerImage && fileInputImage) {
    btnTriggerImage.addEventListener('click', () => fileInputImage.click());
  }

  if (fileInputImage) {
    fileInputImage.addEventListener('change', () => {
      const file = fileInputImage.files?.[0];
      if (!file) return;

      invNewClueSelectedImageFile = file;
      if (labelImage) labelImage.textContent = file.name;
      if (btnClearImage) btnClearImage.classList.remove('hidden');

      const reader = new FileReader();
      reader.onload = (e) => {
        if (previewImg) previewImg.src = e.target.result;
        if (previewImgName) previewImgName.textContent = file.name;
        if (previewImgContainer) previewImgContainer.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });
  }

  if (btnClearImage) {
    btnClearImage.addEventListener('click', () => {
      invNewClueSelectedImageFile = null;
      if (fileInputImage) fileInputImage.value = '';
      if (labelImage) labelImage.textContent = 'Aucune image';
      btnClearImage.classList.add('hidden');
      if (previewImgContainer) previewImgContainer.classList.add('hidden');
    });
  }

  // Soumission de la création d'indice
  if (btnSubmitAddClue) {
    btnSubmitAddClue.addEventListener('click', async () => {
      if (!CURRENT_ROOM) return;

      const titleInput = document.getElementById('new-clue-title-input');
      const contentInput = document.getElementById('new-clue-content-input');
      const typeVal = document.getElementById('new-clue-type-val')?.value || 'clue';
      const statusSelect = document.getElementById('new-clue-status-select');
      const roleInput = document.getElementById('new-clue-role-input');
      const colorRadio = document.querySelector('input[name="clue-color"]:checked');

      const title = titleInput?.value.trim();
      if (!title) {
        notify('Donnez un titre à l’indice.');
        return;
      }

      const content = contentInput?.value.trim() || '';
      const color = colorRadio?.value || '#fef3c7';
      const status = statusSelect?.value || 'neutral';
      const role = roleInput?.value.trim() || '';

      let image = null;

      if (invNewClueSelectedImageFile) {
        const originalText = btnSubmitAddClue.innerHTML;
        btnSubmitAddClue.innerHTML = 'Envoi de l’image';
        btnSubmitAddClue.disabled = true;

        try {
          const formData = new FormData();
          formData.append('file', invNewClueSelectedImageFile);
          const uploadRes = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, { method: 'POST', body: formData });
          const uploadData = await uploadRes.json();

          if (uploadData?.success && uploadData.url) {
            image = uploadData.url;
          }
        } catch (err) {
          console.error('Erreur upload image indice :', err);
        } finally {
          btnSubmitAddClue.innerHTML = originalText;
          btnSubmitAddClue.disabled = false;
        }
      }

      const myChar = typeof getMyPlayerToken === 'function' ? getMyPlayerToken() : null;
      const author = myChar?.name || (CURRENT_ROLE === 'mj' ? 'Maître du Jeu' : 'Aventurier');

      const clueData = {
        title,
        content,
        type: typeVal,
        status,
        role,
        color,
        image,
        isSealed: typeVal === 'sealed',
        sealedBy: typeVal === 'sealed' ? author : null,
        author,
        authorRole: CURRENT_ROLE,
        x: 120 + Math.floor(Math.random() * 400) - invPanX,
        y: 100 + Math.floor(Math.random() * 250) - invPanY
      };

      socket.emit('investigation:add_clue', {
        roomId: CURRENT_ROOM,
        clue: clueData
      }, (res) => {
        if (res?.success) {
          closeAddClue();
        }
      });
    });
  }

  // --- Modale Détail d'un indice ---
  const closeClueDetail = () => {
    if (modalClueDetail) modalClueDetail.classList.add('hidden');
    invActiveDetailClueId = null;
  };
  if (btnCloseClueDetail) btnCloseClueDetail.addEventListener('click', closeClueDetail);

  // Briser le sceau d'une lettre scellée
  if (btnUnsealClue) {
    btnUnsealClue.addEventListener('click', () => {
      if (!CURRENT_ROOM || !invActiveDetailClueId) return;

      const myChar = typeof getMyPlayerToken === 'function' ? getMyPlayerToken() : null;
      const unsealedBy = myChar?.name || (CURRENT_ROLE === 'mj' ? 'Le Maître du Jeu' : 'Un Aventurier');

      socket.emit('investigation:unseal', {
        roomId: CURRENT_ROOM,
        clueId: invActiveDetailClueId,
        unsealedBy
      });
    });
  }

  // Supprimer un indice depuis sa modale
  if (btnDeleteClue) {
    btnDeleteClue.addEventListener('click', () => {
      if (!CURRENT_ROOM || !invActiveDetailClueId) return;
      if (confirm('Supprimer cet indice ?')) {
        socket.emit('investigation:delete_clue', {
          roomId: CURRENT_ROOM,
          clueId: invActiveDetailClueId
        });
        closeClueDetail();
      }
    });
  }

  // Démarrer une ficelle depuis la modale
  if (btnLinkFromDetail) {
    btnLinkFromDetail.addEventListener('click', () => {
      if (!invActiveDetailClueId) return;
      const fromId = invActiveDetailClueId;
      closeClueDetail();
      handleClueLinkClick(fromId);
    });
  }

  // Soumission d'une déduction d'équipe
  if (btnSubmitDeduction && inputNewDeduction) {
    const submitDeduction = () => {
      const text = inputNewDeduction.value.trim();
      if (!text || !CURRENT_ROOM || !invActiveDetailClueId) return;

      const myChar = typeof getMyPlayerToken === 'function' ? getMyPlayerToken() : null;
      const author = myChar?.name || (CURRENT_ROLE === 'mj' ? 'Maître du Jeu' : 'Aventurier');

      socket.emit('investigation:add_deduction', {
        roomId: CURRENT_ROOM,
        clueId: invActiveDetailClueId,
        deduction: {
          text,
          author,
          authorRole: CURRENT_ROLE
        }
      }, (res) => {
        if (res?.success) {
          inputNewDeduction.value = '';
        }
      });
    };

    btnSubmitDeduction.addEventListener('click', submitDeduction);
    inputNewDeduction.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitDeduction();
      }
    });
  }

  // --- Modale Création Lien Ficelle ---
  const closeAddLink = () => {
    if (modalAddLink) modalAddLink.classList.add('hidden');
    invLinkModalFromId = null;
    invLinkModalToId = null;
  };
  if (btnCloseAddLink) btnCloseAddLink.addEventListener('click', closeAddLink);
  if (btnCancelAddLink) btnCancelAddLink.addEventListener('click', closeAddLink);

  if (btnConfirmAddLink) {
    btnConfirmAddLink.addEventListener('click', () => {
      if (!CURRENT_ROOM || !invLinkModalFromId || !invLinkModalToId) return;

      const labelInput = document.getElementById('inv-link-label-input');
      const colorRadio = document.querySelector('input[name="link-color"]:checked');

      const label = labelInput?.value.trim() || '';
      const color = colorRadio?.value || '#ef4444';

      socket.emit('investigation:add_link', {
        roomId: CURRENT_ROOM,
        link: {
          fromId: invLinkModalFromId,
          toId: invLinkModalToId,
          label,
          color
        }
      }, (res) => {
        if (res?.success) {
          closeAddLink();
        }
      });
    });
  }

  // ----------------------------------------------------------
  // ÉCOUTEURS D'ÉVÉNEMENTS SOCKET.IO DU CARNET D'ENQUÊTE
  // ----------------------------------------------------------

  socket.on('investigation:clue_added', ({ clue }) => {
    if (!clue) return;
    if (!Array.isArray(investigationState.clues)) investigationState.clues = [];
    investigationState.clues.push(clue);
    renderInvestigationBoard();
  });

  socket.on('investigation:clue_updated', ({ clue }) => {
    if (!clue) return;
    const idx = (investigationState.clues || []).findIndex((c) => c.id === clue.id);
    if (idx !== -1) {
      investigationState.clues[idx] = clue;
      renderInvestigationBoard();
      if (invActiveDetailClueId === clue.id) {
        openClueDetailModal(clue.id);
      }
    }
  });

  socket.on('investigation:clue_moved', ({ clueId, x, y }) => {
    const clue = (investigationState.clues || []).find((c) => c.id === clueId);
    if (clue) {
      clue.x = x;
      clue.y = y;
      const card = document.getElementById(`inv-card-${clueId}`);
      if (card) {
        card.style.left = `${x}px`;
        card.style.top = `${y}px`;
      }
      renderInvestigationStrings();
    }
  });

  socket.on('investigation:clue_deleted', ({ clueId }) => {
    investigationState.clues = (investigationState.clues || []).filter((c) => c.id !== clueId);
    investigationState.links = (investigationState.links || []).filter((l) => l.fromId !== clueId && l.toId !== clueId);
    renderInvestigationBoard();
    if (invActiveDetailClueId === clueId) {
      closeClueDetail();
    }
  });

  socket.on('investigation:clue_unsealed', ({ clue }) => {
    if (!clue) return;
    const idx = (investigationState.clues || []).findIndex((c) => c.id === clue.id);
    if (idx !== -1) {
      investigationState.clues[idx] = clue;
      renderInvestigationBoard();
      if (invActiveDetailClueId === clue.id) {
        openClueDetailModal(clue.id);
      }
    }
  });

  socket.on('investigation:deduction_added', ({ clueId, deduction }) => {
    const clue = (investigationState.clues || []).find((c) => c.id === clueId);
    if (clue) {
      if (!Array.isArray(clue.deductions)) clue.deductions = [];
      clue.deductions.push(deduction);
      renderInvestigationBoard();
      if (invActiveDetailClueId === clueId) {
        renderDeductionsList(clue);
      }
    }
  });

  socket.on('investigation:link_added', ({ link }) => {
    if (!link) return;
    if (!Array.isArray(investigationState.links)) investigationState.links = [];
    if (!investigationState.links.some((l) => l.id === link.id)) {
      investigationState.links.push(link);
      renderInvestigationBoard();
    }
  });

  socket.on('investigation:link_deleted', ({ linkId }) => {
    investigationState.links = (investigationState.links || []).filter((l) => l.id !== linkId);
    renderInvestigationBoard();
  });

  socket.on('investigation:cleared', () => {
    investigationState.clues = [];
    investigationState.links = [];
    renderInvestigationBoard();
    closeClueDetail();
  });
}
