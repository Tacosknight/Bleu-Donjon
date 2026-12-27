'use strict';

// Pions : poser un monstre ou un héros, choisir ses états.
// Partage la portée globale d'app.js.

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
      notify(tr('Donnez un nom à la créature.'));
      return;
    }

    let imageUrl = null;
    const imageFile = document.getElementById('monster-image-input')?.files[0];
    if (imageFile) {
      try { imageUrl = await uploadImage(imageFile); }
      catch (err) { notify(tr`Image refusée : ${err.message}`); return; }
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
        notify(tr`Erreur : ${res?.error || tr('le monstre n’a pas été placé')}`);
      }
    });
  });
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
        <p class="empty">${tr`Aucun joueur n’a encore créé son héros.`}</p>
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
        <div class="row-main"><b>${escapeHtml(char.name)}</b><small>${escapeHtml([char.race, char.class].filter(Boolean).map(tr.given).join(', '))}${isOnMap ? tr(', sur la carte') : ''}</small></div>
        ${isOnMap ? `<button type="button" data-slot="${char.slot}" class="btn btn-s btn-despawn-single">${tr`Retirer`}</button>` : ''}
        <button type="button" data-slot="${char.slot}" class="btn btn-s btn-spawn-single">${isOnMap ? tr('Amener ici') : tr('Placer')}</button>`;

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
            notify(tr`Erreur : ${res?.error || tr('le pion n’a pas été placé')}`);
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
          notify(tr`Erreur : ${res?.error || tr('le pion n’a pas été placé')}`);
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
    select.innerHTML = `<option value="">${tr`Aucun pion sur le terrain`}</option>`;
    activeList.innerHTML = `<p class="hint">${tr`Aucun pion sur la carte.`}</p>`;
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
    return `<option value="${t.id}" ${isSel}>${escapeHtml(t.name || tr('Pion'))}${t.type === 'monster' ? tr(' (monstre)') : ''}</option>`;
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
    activeList.innerHTML = `<p class="hint">${tr`Aucun état.`}</p>`;
  } else {
    activeList.innerHTML = activeConds.map((c) => {
      return `
        <div class="row">
          ${Icons.html(conditionIcon(c))}
          <div class="row-main"><b>${escapeHtml(c.name)}</b><small>${typeof c.duration === 'number' ? `${c.duration} ${c.duration > 1 ? tr('tours') : tr('tour')}` : tr('Sans limite')}</small></div>
          <button type="button" data-remove-condition="${c.id}" class="btn btn-s btn-remove-cond">${tr`Retirer`}</button>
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
        <button type="button" data-apply-condition="${def.id}" class="btn btn-s btn-apply-cond">${isAlreadyActive ? tr('Prolonger') : tr('Ajouter')}</button>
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
