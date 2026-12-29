'use strict';

// Objets et PNJ posés sur la carte : les examiner, les modifier.
// Partage la portée globale d'app.js.

/**
 * Ouvre la modale d'inspection et d'interaction avec un objet ou PNJ personnalisé
 */
function openPropDetailModal(prop) {
  if (!prop) return;
  selectedPropForDetail = prop;

  const iconEl = document.getElementById('prop-detail-icon');
  if (iconEl) iconEl.innerHTML = Icons.html(prop.icon || '[■]');

  const nameEl = document.getElementById('prop-detail-name');
  if (nameEl) nameEl.textContent = tr.given(prop.name) || tr('Objet sans nom');

  const stateEl = document.getElementById('prop-detail-state');
  if (stateEl) stateEl.textContent = window.mechanismState(prop) || (prop.look ? '' : tr('Intact'));

  const descEl = document.getElementById('prop-detail-desc');
  if (descEl) descEl.textContent = prop.description || (prop.device || prop.piece ? '' : tr('Aucune description disponible.'));

  // Image d'illustration
  const imgBox = document.getElementById('prop-detail-img-box');
  const imgEl = document.getElementById('prop-detail-img');
  if (prop.imageUrl && prop.imageUrl.trim()) {
    if (imgEl) imgEl.src = prop.imageUrl.trim();
    if (imgBox) imgBox.classList.remove('hidden');
  } else {
    if (imgBox) imgBox.classList.add('hidden');
  }

  window.showPropLock(prop);
  window.showMechanism(prop);
  window.puzzles.show(prop);

  // Document secret / Parchemin
  const docBox = document.getElementById('prop-detail-doc-box');
  const docText = document.getElementById('prop-detail-doc-text');
  const hasDoc = Boolean(prop.revealedDoc && prop.revealedDoc.trim());
  if (hasDoc && (prop.isDocRevealed || CURRENT_ROLE === 'mj')) {
    if (docText) {
      let content = prop.revealedDoc;
      if (!prop.isDocRevealed && CURRENT_ROLE === 'mj') {
        content += tr('\n\nLes joueurs ne voient pas encore ce document.');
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
      btnToggleReveal.textContent = prop.isDocRevealed ? tr('Cacher le document') : tr('Montrer le document');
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
    modalTitle.textContent = prop ? tr`Modifier ${prop.name || tr('l’objet')}` : tr('Nouvel objet ou PNJ');
  }

  const btnDelete = document.getElementById('btn-prop-delete-edit');
  if (btnDelete) {
    btnDelete.classList.toggle('hidden', !prop);
  }
  document.getElementById('btn-prop-mechanism').classList.toggle('hidden', !prop);

  const nameInput = document.getElementById('prop-edit-name');
  if (nameInput) nameInput.value = prop?.name || '';

  const stateInput = document.getElementById('prop-edit-state');
  if (stateInput) stateInput.value = prop?.stateLabel || tr('Intact');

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

  window.fillPropLock(prop);

  const radiusSelect = document.getElementById('prop-edit-radius');
  if (radiusSelect) radiusSelect.value = String(prop?.interactionRadius || 120);

  const secretInput = document.getElementById('prop-edit-secret');
  if (secretInput) secretInput.value = prop?.secretNotes || '';

  // Remplissage du menu déroulant des portes
  const doorSelect = document.getElementById('prop-edit-door-select');
  if (doorSelect) {
    doorSelect.innerHTML = `<option value="">${tr`Aucune`}</option>`;
    const doors = (tacticalMapState.walls || []).filter((w) => w.wallType === 'door');
    doors.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      const status = d.isOpen ? tr('ouverte') : tr('fermée');
      const locked = d.isLocked ? tr(', verrouillée') : '';
      opt.textContent = tr`Porte ${doors.indexOf(d) + 1}, ${status}${locked}`;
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
            notify(tr('Erreur lors de l\'envoi de l\'image.'));
          }
        })
        .catch((err) => {
          console.error('Erreur envoi image objet:', err);
          notify(tr('Erreur réseau lors de l\'envoi de l\'image.'));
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

      const name = document.getElementById('prop-edit-name')?.value.trim() || tr('Élément Interactif');
      const stateLabel = document.getElementById('prop-edit-state')?.value.trim() || tr('Intact');
      const icon = document.getElementById('prop-edit-icon')?.value || '[■]';
      const size = parseInt(document.getElementById('prop-edit-size')?.value, 10) || 44;
      const imageUrl = document.getElementById('prop-edit-img-url')?.value.trim() || '';
      const description = document.getElementById('prop-edit-desc')?.value.trim() || '';
      const isDocRevealed = Boolean(document.getElementById('prop-edit-doc-revealed')?.checked);
      const revealedDoc = document.getElementById('prop-edit-doc')?.value.trim() || '';
      const linkedDoorId = document.getElementById('prop-edit-door-select')?.value || null;
      const interactionRadius = parseInt(document.getElementById('prop-edit-radius')?.value, 10) || 120;
      const secretNotes = document.getElementById('prop-edit-secret')?.value.trim() || '';
      const lock = window.readPropLock();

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
          secretNotes,
          lock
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
          secretNotes,
          lock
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

  document.getElementById('btn-prop-mechanism').addEventListener('click', () => {
    const prop = selectedPropForEdit;
    closeEdit();
    if (prop) window.openMechanism(prop);
  });

  // Suppression d'un objet depuis la modale d'édition
  const btnDeleteEdit = document.getElementById('btn-prop-delete-edit');
  if (btnDeleteEdit) {
    btnDeleteEdit.addEventListener('click', () => {
      if (!selectedPropForEdit || !CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm(tr`Supprimer ${selectedPropForEdit.name || tr('cet objet')} ?`)) {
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
      const author = CURRENT_USER_NAME || tr('Maître du Jeu');
      socket.emit('prop:export_investigation', {
        roomId: CURRENT_ROOM,
        propId: selectedPropForDetail.id,
        authorName: author
      });
      notify(tr`${selectedPropForDetail.name || tr('L’objet')} est ajouté à l’enquête.`);
    });
  }

  // Envoi d'une action improvisée dans le chat
  const btnSendAction = document.getElementById('btn-prop-send-action');
  const actionInput = document.getElementById('prop-action-input');

  const sendPropAction = () => {
    const text = actionInput?.value.trim();
    if (!text || !CURRENT_ROOM) return;
    const author = CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('Le Maître du Jeu') : tr('Un aventurier'));
    const propName = selectedPropForDetail?.name || tr('un élément de décor');

    socket.emit('chat:message', {
      roomId: CURRENT_ROOM,
      sender: author,
      text: tr`${propName} : ${text}`,
      role: CURRENT_ROLE
    });

    if (actionInput) actionInput.value = '';
    notify(tr`Envoyé à la table.`);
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
