'use strict';

// Fiches des héros dans l’onglet Équipe, et leur modification par le MJ.
// Partage la portée globale d'app.js.

/**
 * Récupère le personnage du joueur connecté
 */
function getMyCharacter() {
  return charactersCache.get(myAssignedSlot) || null;
}

/**
 * Génère le HTML de la grille des objets de l'inventaire
 */
function renderInventoryItemsHTML(slot, inventory = []) {
  if (!inventory || inventory.length === 0) gainedItems(slot, []);
  if (!inventory || inventory.length === 0) return `<li class="hint">${tr`Sac vide`}</li>`;

  const gained = gainedItems(slot, inventory);
  const own = CURRENT_ROLE === 'player' && mySlots.includes(Number(slot));
  return inventory.map((item) => {
    const name = escapeHtml(tr.given(item.name));
    const data = `data-slot="${slot}" data-item-id="${escapeHtml(item.id || '')}"`;
    const qty = item.qty || 1;
    return `
      <li class="item${gained.has(item.id) ? ' feel-item' : ''}">
        ${item.imgUrl ? `<img src="${escapeHtml(item.imgUrl)}" alt="">` : Icons.html(item.icon || 'crate')}
        <div><b>${name}</b>${item.desc ? `<small>${escapeHtml(tr.server(item.desc))}</small>` : ''}</div>
        <div class="stepper stepper-s">
          <button type="button" ${own ? '' : 'class="gm-only"'} data-action="change-item-qty" ${data} data-delta="-1" aria-label="${tr`Un de moins : ${name}`}">−</button>
          <output>${qty}</output>
          <button type="button" ${own ? '' : 'class="gm-only"'} data-action="change-item-qty" ${data} data-delta="1" aria-label="${tr`Un de plus : ${name}`}">+</button>
        </div>
        <button type="button" class="btn-icon btn-icon-s" data-action="remove-item" ${data} aria-label="${tr`Jeter : ${name}`}" title="${tr`Jeter`}">${Icons.html('close')}</button>
      </li>`;
  }).join('');
}

const bags = new Map(); // héros → { place, items : objet → quantité, fresh : objet → instant du gain }
/** Objets reçus à l'instant : la fiche se redessine plusieurs fois, leur ligne reste en valeur. */
function gainedItems(slot, inventory) {
  const place = `${CURRENT_ROOM}|${CURRENT_EPOCH}`, now = performance.now(), items = new Map(inventory.map(item => [item.id, item.qty || 1])), before = bags.get(Number(slot));
  const known = before?.place === place, fresh = new Map(known ? [...before.fresh].filter(([, at]) => now - at < 1200) : []);
  if (known) for (const [id, qty] of items) if (qty > (before.items.get(id) || 0)) fresh.set(id, now);
  bags.set(Number(slot), { place, items, fresh });
  return window.motionAllowed() && window.vttDisplay.feel().intensity > 0 ? fresh : new Map();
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
  const stats = window.heroStats(char).map(({ label, name, value }) => `<div><dt title="${escapeHtml(name)}">${escapeHtml(label)}</dt><dd>${value}</dd></div>`).join('');
  const vitals = window.heroVitals(char).map(({ type, label, value, max }) => vital(type, escapeHtml(label), value, max, type === 'hp' ? [-5, -1, 1, 5] : [-1, 1])).join('');
  const classic = (char.templateId || SheetRules.CLASSIC) === SheetRules.CLASSIC;

  return `
    <article data-slot="${char.slot}" class="hero${isTurn ? ' is-turn' : ''}" style="--hero: ${escapeHtml(char.color || '#14242e')}">
      <div class="hero-id">
        <header>
          <span class="char-icon">${Icons.html(char.classIcon || char.raceIcon || 'pawn')}</span>
          <div>
            <h2 class="char-name">${escapeHtml(char.name)}</h2>
            <p>${char.title ? `${escapeHtml(char.title)}<br>` : ''}<span class="char-class">${escapeHtml(window.heroSubtitle(char))}</span></p>
          </div>
          ${window.canOpenSheet(char) ? `<button type="button" class="btn btn-s" data-action="open-sheet" data-slot="${char.slot}" aria-label="${tr`Fiche de ${escapeHtml(char.name)}`}">${tr`Fiche`}</button>` : ''}
          <button type="button" class="btn-icon gm-only${classic ? '' : ' hidden'}" data-action="open-edit-modal" data-slot="${char.slot}" title="${tr`Modifier la fiche`}" aria-label="${tr`Modifier la fiche de ${escapeHtml(char.name)}`}">${Icons.html('pencil')}</button>
        </header>
        ${stats ? `<dl class="stat-line">${stats}</dl>` : ''}
      </div>
      <div class="hero-vitals">
        ${vitals}
        <p class="character-conditions"></p>
      </div>
      <div class="hero-bag">
        <div class="sub-head"><h3>${tr`Inventaire`} <span class="char-inv-count" data-slot="${char.slot}">${(char.inventory || []).length}</span></h3>
          ${CURRENT_ROLE === 'mj' || (CURRENT_ROLE === 'player' && mySlots.includes(Number(char.slot))) ? `<button type="button" class="btn btn-s" data-action="give-coins" data-slot="${char.slot}">${tr`Donner des pièces`}</button>` : ''}
          <button type="button" class="btn btn-s gm-only" data-action="open-add-item-modal" data-slot="${char.slot}">${tr`Ajouter un objet`}</button></div>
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
    grid.innerHTML = `<p id="no-players-message" class="empty">${CURRENT_ROLE === 'mj' ? tr('Aucun héros pour l’instant. Invitez vos joueurs depuis le menu Campagne.') : tr('Aucun héros pour l’instant.')}</p>`;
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
  window.refreshSheets();
}

// Les conditions proviennent uniquement des pions effectivement synchronisés.
function refreshCharacterConditions() {
  document.querySelectorAll('#characters-grid article[data-slot]').forEach((card) => {
    const slot = Number(card.dataset.slot);
    const token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && Number(t.slot) === slot);
    const display = card.querySelector('.character-conditions');
    const conditions = Array.isArray(token?.conditions) ? token.conditions.filter(Boolean) : [];
    display.textContent = conditions.map((c) => `${tr.given(c.name) || c.id}${typeof c.duration === 'number' ? tr`, ${c.duration} tour${c.duration > 1 ? 's' : ''}` : ''}`).join(tr(' ; '));
  });
}

/**
 * Met à jour le menu déroulant des cibles de dé du MJ
 */
function updateDiceTargetOptions(characters = []) {
  if (!diceTargetSelect) return;
  const currentVal = diceTargetSelect.value;
  let optionsHTML = `<option value="all">${tr`Toute la table`}</option>`;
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
  window.refreshSheets();

  const setText = (selector, text) => { const el = card.querySelector(selector); if (el) el.textContent = text; };
  const setWidth = (selector, percent) => { const el = card.querySelector(selector); if (el) el.style.width = `${percent}%`; };

  card.style.setProperty('--hero', char.color || '#14242e');
  setText('.char-name', char.name);
  setText('.char-class', window.heroSubtitle(char));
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
  modalSlotLabel.textContent = `${char.name}, ${tr.given(char.class)}`;

  editNameInput.value = char.name || '';
  editClassInput.value = tr.given(char.class) || '';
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

/** Boutons + et - des jauges, pour le MJ. */
function initVitalsButtons() {
  // 2. Boutons +/- des jauges de personnages (Réservé au MJ)
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action="vital-change"]');
    if (!button) return;

    if (CURRENT_ROLE !== 'mj') {
      notify(tr('Seul le MJ peut modifier les fiches.'));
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
}

/** Fenêtre de modification d’une fiche par le MJ. */
function initHeroEditor() {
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
      const shownClass = editClassInput.value.trim(), charClass = shownClass === tr.given(editExpect?.class) ? editExpect.class : shownClass;
      const hp = parseInt(editHpInput.value, 10);
      const maxHp = parseInt(editMaxHpInput.value, 10);
      const energy = parseInt(editEnergyInput.value, 10);
      const maxEnergy = parseInt(editMaxEnergyInput.value, 10);

      if (isNaN(slot) || !name || !charClass || isNaN(maxHp) || maxHp <= 0) {
        notify(tr('Remplissez les champs obligatoires.'));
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
          notify(response?.error || tr('La fiche n’a pas pu être enregistrée.'));
        }
      });
    });
  }
}
