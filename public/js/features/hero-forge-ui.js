'use strict';

// Création d’un héros : peuples, classes, couleurs, attributs, puis renommage.
// Partage la portée globale d'app.js.

const RPG_RACES = {
  humain: {
    id: 'humain',
    name: tr('Humain'),
    icon: '👤',
    tagline: tr('Adaptable et résolu'),
    description: tr('Les humains excellent dans la polyvalence. Robuste adaptabilité face à toutes les épreuves.'),
    hpMod: 2,
    energyMod: 2,
    passive: {
      name: tr('Volonté Indomptable'),
      description: tr('Équilibré en toutes circonstances (+2 PV Max, +2 Énergie Max).')
    }
  },
  elfe: {
    id: 'elfe',
    name: tr('Elfe'),
    icon: '🧝',
    tagline: tr('Grâce et affinité arcanique'),
    description: tr('Agilité surnaturelle et affinité mystique remarquable.'),
    hpMod: -2,
    energyMod: 6,
    passive: {
      name: tr('Grâce Arcanique'),
      description: tr('Canalise les énergies supérieures (+6 Énergie Max, -2 PV Max).')
    }
  },
  nain: {
    id: 'nain',
    name: tr('Nain'),
    icon: '🧔',
    tagline: tr('Inébranlable comme le roc'),
    description: tr('Forgerons et guerriers coriaces forgés dans les entrailles rocheuses.'),
    hpMod: 6,
    energyMod: -2,
    passive: {
      name: tr('Cœur de Granit'),
      description: tr('Résistance physique légendaire (+6 PV Max, -2 Énergie Max).')
    }
  },
  'demi-orc': {
    id: 'demi-orc',
    name: tr('Demi-Orc'),
    icon: '🐗',
    tagline: tr('Férocité sauvage et sang chaud'),
    description: tr('Force martiale brute capable d\'encaisser les pires chocs.'),
    hpMod: 8,
    energyMod: -4,
    passive: {
      name: tr('Fureur Sauvage'),
      description: tr('Dévoué à la puissance martiale brute (+8 PV Max, -4 Énergie Max).')
    }
  },
  halfelin: {
    id: 'halfelin',
    name: tr('Halfelin'),
    icon: '🍀',
    tagline: tr('Chance insolente & esquive'),
    description: tr('Petits par la taille mais insaisissables et bénis des dieux de la fortune.'),
    hpMod: -1,
    energyMod: 4,
    passive: {
      name: tr('Chance Insolente'),
      description: tr('Évite le péril avec nonchalance (+4 Énergie Max, -1 PV Max).')
    }
  },
  drakeide: {
    id: 'drakeide',
    name: tr('Drakéide'),
    icon: '🐲',
    tagline: tr('Lignée draconique fière'),
    description: tr('Écailles épaisses impénétrables et souffle destructeur intimidant.'),
    hpMod: 4,
    energyMod: 0,
    passive: {
      name: tr('Souffle Draconique'),
      description: tr('Écailles épaisses et aura intimidante (+4 PV Max).')
    }
  },
  tieffelin: {
    id: 'tieffelin',
    name: tr('Tieffelin'),
    icon: '😈',
    tagline: tr('Filiation infernale & ruse'),
    description: tr('Puise dans les flammes des abîmes pour nourrir ses ressources spirituelles.'),
    hpMod: 0,
    energyMod: 5,
    passive: {
      name: tr('Héritage Infernal'),
      description: tr('Le feu des abîmes nourrit son esprit (+5 Énergie Max).')
    }
  },
  gnome: {
    id: 'gnome',
    name: tr('Gnome'),
    icon: '⚙️',
    tagline: tr('Esprit ingénieux & vivacité'),
    description: tr('Inventeurs et illusionnistes perpétuels dotés d\'une vivacité d\'esprit hors pair.'),
    hpMod: -3,
    energyMod: 7,
    passive: {
      name: tr('Esprit Ingénieux'),
      description: tr('Vivacité mentale exceptionnelle (+7 Énergie Max, -3 PV Max).')
    }
  },
  gobelin: {
    id: 'gobelin',
    name: tr('Gobelin'),
    icon: '👺',
    tagline: tr('Opportunisme & ruse fourbe'),
    description: tr('Survivant des ruines prompt à frapper en traître puis à fuir.'),
    hpMod: -2,
    energyMod: 5,
    passive: {
      name: tr('Fuite Agile'),
      description: tr('Réflexes d\'anguille forgés par le danger (+5 Énergie Max, -2 PV Max).')
    }
  },
  'demi-elfe': {
    id: 'demi-elfe',
    name: tr('Demi-Elfe'),
    icon: '🌿',
    tagline: tr('Harmonie des deux mondes'),
    description: tr('Héritage mixte combinant la robustesse humaine et la finesse elfique.'),
    hpMod: 1,
    energyMod: 3,
    passive: {
      name: tr('Héritage Mixte'),
      description: tr('Combine constitution et grâce (+1 PV Max, +3 Énergie Max).')
    }
  }
};

const RPG_CLASSES = {
  guerrier: {
    id: 'guerrier',
    name: tr('Guerrier'),
    icon: '🛡️',
    tagline: tr('Maître d\'armes et pilier de combat'),
    baseHp: 28,
    baseEnergy: 10,
    role: tr('Tank / Dégâts Physiques'),
    classPassive: tr('Second Souffle (Tenacité au corps-à-corps)')
  },
  mage: {
    id: 'mage',
    name: tr('Mage'),
    icon: '🔮',
    tagline: tr('Érudit des arts mystiques arcaniques'),
    baseHp: 16,
    baseEnergy: 26,
    role: tr('Dégâts Magiques / Contrôle'),
    classPassive: tr('Affinité Élémentaire (Sorts destructeurs)')
  },
  voleur: {
    id: 'voleur',
    name: tr('Voleur'),
    icon: '🗡️',
    tagline: tr('Ombre mortelle et frappes chirurgicales'),
    baseHp: 20,
    baseEnergy: 16,
    role: tr('Dégâts Critiques / Furtivité'),
    classPassive: tr('Attaque Sournoise (Frappe dans l\'angle mort)')
  },
  clerc: {
    id: 'clerc',
    name: tr('Clerc'),
    icon: '☀️',
    tagline: tr('Serviteur dévoué des puissances saintes'),
    baseHp: 24,
    baseEnergy: 18,
    role: tr('Soutien / Soins Divins'),
    classPassive: tr('Bénédiction Lumineuse (Prière protectrice)')
  },
  rodeur: {
    id: 'rodeur',
    name: tr('Rôdeur'),
    icon: '🏹',
    tagline: tr('Traqueur infatigable des contrées sauvages'),
    baseHp: 22,
    baseEnergy: 15,
    role: tr('Dégâts à Distance / Pistage'),
    classPassive: tr('Œil du Faucon (Tir précis et pistage)')
  },
  paladin: {
    id: 'paladin',
    name: tr('Paladin'),
    icon: '⚔️',
    tagline: tr('Champion en armure investi d\'un serment sacré'),
    baseHp: 26,
    baseEnergy: 14,
    role: tr('Tank Saint / Châtiment'),
    classPassive: tr('Châtiment Divin (Lame sacrée et aura)')
  }
};

const CLASS_STARTING_PACKAGES = {
  guerrier: [
    { name: tr('Épée longue d\'acier trempé'), type: 'item', icon: '🗡️' },
    { name: tr('Potion de soin mineure'), type: 'item', icon: '🧪' },
    { name: tr('Second Souffle'), type: 'spell', icon: '🛡️' }
  ],
  mage: [
    { name: tr('Bâton de sorcier gravé'), type: 'item', icon: '🪄' },
    { name: tr('Fiole de mana concentrée'), type: 'item', icon: '🧪' },
    { name: tr('Boule de Feu'), type: 'spell', icon: '🔥' }
  ],
  voleur: [
    { name: tr('Dagues jumelles effilées'), type: 'item', icon: '🗡️' },
    { name: tr('Outils de crochetage complexes'), type: 'item', icon: '🗝️' },
    { name: tr('Attaque Sournoise'), type: 'spell', icon: '👤' }
  ],
  clerc: [
    { name: tr('Masse d\'armes sanctifiée'), type: 'item', icon: '🔨' },
    { name: tr('Symbole sacré en argent pur'), type: 'item', icon: '✨' },
    { name: tr('Prière de Guérison'), type: 'spell', icon: '☀️' }
  ],
  rodeur: [
    { name: tr('Arc long en if & carquois'), type: 'item', icon: '🏹' },
    { name: tr('Piège à loup en fer forgé'), type: 'item', icon: '⛓️' },
    { name: tr('Tir Précis Mortel'), type: 'spell', icon: '🎯' }
  ],
  paladin: [
    { name: tr('Espadon de justice éclatant'), type: 'item', icon: '⚔️' },
    { name: tr('Flasque d\'eau lustrale'), type: 'item', icon: '🧪' },
    { name: tr('Châtiment Radiant'), type: 'spell', icon: '⚡' }
  ]
};

let currentSelectedRace = 'humain';
let currentSelectedClass = 'guerrier';

// ⚠️ La couleur JAUNE / OR (#facc15 / #eab308) est réservée au MJ
const HERO_COLORS = [
  { id: 'red', name: tr('Rouge'), hex: '#ef4444' },
  { id: 'blue', name: tr('Bleu'), hex: '#3b82f6' },
  { id: 'emerald', name: tr('Vert'), hex: '#10b981' },
  { id: 'purple', name: tr('Violet'), hex: '#a855f7' },
  { id: 'orange', name: tr('Orange'), hex: '#f97316' },
  { id: 'cyan', name: tr('Cyan'), hex: '#06b6d4' },
  { id: 'rose', name: tr('Rose'), hex: '#f43f5e' }
];

let currentSelectedColor = HERO_COLORS[0].hex; // #ef4444 par défaut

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
  const status = statusEl ? statusEl.selectedOptions[0].textContent : tr('Réfugié');
  const concept = conceptEl ? conceptEl.selectedOptions[0].textContent : tr('des cendres');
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
    if (modeText) modeText.textContent = tr('Points tirés au hasard. Relancez, ou répartissez-les vous-même.');

    // Verrouillage de tous les boutons [+] et [-]
    document.querySelectorAll('.attr-btn-minus, .attr-btn-plus').forEach((btn) => {
      btn.disabled = true;
    });
  } else {
    if (modeText) modeText.textContent = tr('De 8 à 15 par attribut. Les 20 points doivent être dépensés.');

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
      <span class="choice-hp">${tr`${option.hp} PV`}</span>
      <span class="choice-energy">${tr`${option.energy} én.`}</span>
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
          notify(tr('Échec de la génération des statistiques par le serveur.'));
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
    const label = isTaken ? tr`${name}, déjà prise` : name;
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

  setText('parchment-name', document.getElementById('char-name-input')?.value.trim() || tr('Sans nom'));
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
      .map((item) => `<li>${Icons.html(item.icon)}<span>${escapeHtml(item.name)}</span>${item.type === 'spell' ? '<small>' + tr('sort') + '</small>' : ''}</li>`).join('');
  }

  // Synchronisation des statistiques d'attributs sur le parchemin
  updateAttributesUI();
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
  // Un joueur crée les siens ; le MJ en prépare, pour un joueur ou pour plus tard.
  const byGM = CURRENT_ROLE === 'mj';
  navTabForge?.classList.toggle('hidden', CURRENT_ROLE !== 'player' && !byGM);
  if (CURRENT_ROLE !== 'player' && !byGM) return;

  const myChar = byGM ? null : getMyCharacter();
  const canForgeAnother = Boolean(myChar?.created) && campaignSettings.severalHeroes;
  if (!canForgeAnother) forgingAnother = false;
  const hasForgedChar = Boolean(myChar?.created) && !forgingAnother;
  const another = document.getElementById('btn-forge-another');
  another?.classList.toggle('hidden', !canForgeAnother);
  if (another) another.textContent = forgingAnother ? tr`Revenir à ${myChar.name}` : tr('Créer un autre héros');

  if (navTabForge) {
    // Au téléphone, la barre du bas n'a la place que d'un mot court.
    const wide = document.createElement('span'), narrow = document.createElement('span');
    wide.className = 'tab-wide';
    wide.textContent = hasForgedChar ? tr('Renommer') : tr('Créer un héros');
    narrow.className = 'tab-narrow';
    narrow.textContent = tr('Héros');
    navTabForge.replaceChildren(wide, narrow);
  }
  document.getElementById('full-forge-steps')?.classList.toggle('hidden', hasForgedChar);
  document.querySelector('.create')?.classList.toggle('is-rename', hasForgedChar);
  document.getElementById('rename-notice-box')?.classList.toggle('hidden', !hasForgedChar);
  const submitBtn = document.getElementById('btn-forge-destiny');
  if (submitBtn) submitBtn.textContent = hasForgedChar ? tr('Enregistrer le nom') : tr('Créer le héros');
  const charNameInput = document.getElementById('char-name-input');
  if (hasForgedChar && charNameInput && myChar.name) charNameInput.value = myChar.name;
}

/** Joueurs à qui le MJ peut confier le héros qu'il crée. Personne par défaut. */
function fillForgeHolder() {
  const pick = document.getElementById('forge-holder');
  if (CURRENT_ROLE !== 'mj' || !pick) return;
  const fill = (players) => {
    const chosen = pick.value;
    pick.replaceChildren(new Option(tr('Personne pour l’instant'), ''), ...players.map(({ memberId, name }) => new Option(name, memberId)));
    if ([...pick.options].some(({ value }) => value === chosen)) pick.value = chosen;
  };
  if (!pick.options.length) fill([]);
  socket.emit('room:members:list', { roomId: CURRENT_ROOM }, (response) => { if (response?.success) fill(response.members.filter(({ role }) => role === 'player')); });
}

/** Formulaire qui crée ou renomme un héros. */
function initHeroForge() {
  // 7. Initialisation de la Forge de Personnage (Création de Héros)
  initCharacterCreationUI();
  updateCharacterPreview();

  const charNameInput = document.getElementById('char-name-input');
  if (charNameInput) {
    charNameInput.addEventListener('input', updateCharacterPreview);
  }

  document.getElementById('btn-team-new-hero')?.addEventListener('click', () => { switchView('create-char'); charNameInput?.focus(); });
  const charCreateForm = document.getElementById('char-create-form');
  if (charCreateForm) {
    charCreateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = charNameInput?.value.trim();
      if (!name) {
        notify(tr('Donnez un nom à votre héros.'));
        return;
      }
      if (!CURRENT_ROOM) {
        notify(tr('Rejoignez d’abord une table.'));
        return;
      }

      const byGM = CURRENT_ROLE === 'mj', holder = document.getElementById('forge-holder');
      const myChar = byGM ? null : getMyCharacter();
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
            notify(tr`Erreur : ${response?.error || tr('Échec du renommage du héros')}`);
          }
        });
      } else {
        // Mode Création complète : vérification des 20 points
        const templateId = window.syncForgeTemplate(), classic = templateId === SheetRules.CLASSIC;
        const pointsRemaining = calculatePointsRemaining();
        if (classic && pointsRemaining > 0) {
          if (submitBtn) {
            submitBtn.disabled = false;
          }
          notify(tr`Il reste ${pointsRemaining} point${pointsRemaining > 1 ? 's' : ''} à répartir.`);
          return;
        }

        socket.emit('char:create', {
          roomId: CURRENT_ROOM,
          name,
          templateId,
          ...(classic && { raceId: currentSelectedRace, classId: currentSelectedClass, title: getForgedTitle(), attributes: { ...currentAttributes } }),
          ...(byGM && holder?.value && { memberId: holder.value }),
          color: currentSelectedColor
        }, (response) => {
          if (submitBtn) {
            submitBtn.disabled = false;
          }

          if (response?.success && byGM) {
            // Le MJ garde son nom et sa vue : le héros l'attend dans l'onglet Équipe.
            const { slot } = response.character;
            charactersCache.set(slot, response.character);
            notify(holder?.value ? tr`${name} est créé et confié à ${holder.selectedOptions[0].text}.` : tr`${name} est créé. Vous pourrez le confier à un joueur depuis Campagne, Participants.`);
            charNameInput.value = '';
            if (holder) holder.value = '';
            updateCharacterPreview();
            switchView('team');
            if (!classic) window.openNewSheet({ slot });
          } else if (response?.success) {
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
            if (!classic) window.openNewSheet({ slot: response.character.slot });
          } else {
            notify(tr`Erreur : ${response?.error || tr('le héros n’a pas été créé')}`);
          }
        });
      }
    });
  }
}
