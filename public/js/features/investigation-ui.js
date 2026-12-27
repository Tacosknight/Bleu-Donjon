'use strict';

// Mur d’enquête : indices, liens et déductions.
// Partage la portée globale d'app.js.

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
    title.textContent = tr('Couper cette ficelle');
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
      if (confirm(tr`Couper cette ficelle ?`)) {
        socket.emit('investigation:delete_link', { roomId: CURRENT_ROOM, linkId: link.id });
      }
    });
  });
}

const CLUE_STATUS = { neutral: tr('neutre'), suspect: tr('suspect'), ally: tr('allié'), enemy: tr('ennemi'), witness: tr('témoin'), missing: tr('disparu'), evidence: tr('preuve') };

function clueTypeLabel(clue) {
  if (clue.type === 'npc') return tr`Personnage, ${CLUE_STATUS[clue.status] || tr('neutre')}`;
  if (clue.type === 'document') return tr('Document');
  if (clue.type === 'sealed') return clue.isSealed ? tr('Lettre scellée') : tr('Lettre ouverte');
  return tr('Note');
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

  if (countClues) countClues.textContent = tr`${clues.length} indice${clues.length > 1 ? 's' : ''}`;
  if (countLinks) countLinks.textContent = tr`${links.length} ficelle${links.length > 1 ? 's' : ''}`;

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
      ? `<p class="clue-sealed">${tr`${Icons.html('seal')}Sceau intact`}</p>`
      : `${clue.image ? `<img src="${escapeHtml(clue.image)}" alt="">` : ''}${clue.content ? `<p>${escapeHtml(clue.content)}</p>` : ''}`;
    card.innerHTML = `
      <header><span>${clueTypeLabel(clue)}</span><button type="button" data-inv-action="delete" class="btn-icon btn-icon-s" aria-label="${tr`Supprimer cet indice`}" title="${tr`Supprimer`}">${Icons.html('close')}</button></header>
      <h3>${escapeHtml(tr.given(clue.title))}</h3>
      ${body}
      <footer>
        <small>${escapeHtml(tr.given(clue.author) || '')}${deductions ? tr`, ${deductions} déduction${deductions > 1 ? 's' : ''}` : ''}</small>
        <button type="button" data-inv-action="link" class="btn-icon btn-icon-s" aria-label="${tr`Relier cet indice`}" title="${tr`Relier`}">${Icons.html('string')}</button>
        <button type="button" data-inv-action="inspect" class="btn-icon btn-icon-s" aria-label="${tr`Ouvrir cet indice`}" title="${tr`Ouvrir`}">${Icons.html('expand')}</button>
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
        if (confirm(tr`Supprimer l’indice ${clue.title} ?`)) {
          socket.emit('investigation:delete_clue', { roomId: CURRENT_ROOM, clueId: clue.id });
        }
      });
    }

    // Déplacement de la carte (Drag-and-Drop)
    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || invLinkModeActive || !e.isPrimary) return;
      e.stopPropagation();

      const startCardX = clue.x;
      const startCardY = clue.y;
      const startPointerX = e.clientX;
      const startPointerY = e.clientY;

      card.classList.add('is-dragged');

      const onPointerMove = (moveEvt) => {
        if (moveEvt.pointerId !== e.pointerId) return;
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

      const onPointerUp = (upEvt) => {
        if (upEvt.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);

        card.classList.remove('is-dragged');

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
      window.addEventListener('pointercancel', onPointerUp);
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
  if (notice) notice.textContent = invLinkPendingFromId ? tr('Cliquez sur le second indice.') : tr('Cliquez sur le premier indice à relier.');
  btn?.classList.toggle('is-active', invLinkModeActive);
  btn?.setAttribute('aria-pressed', String(invLinkModeActive));
  if (btnText) btnText.textContent = invLinkModeActive ? tr('Annuler le lien') : tr('Relier deux indices');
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

  if (fromLabel) fromLabel.textContent = c1 ? c1.title : tr('Indice A');
  if (toLabel) toLabel.textContent = c2 ? c2.title : tr('Indice B');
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

  if (titleEl) titleEl.textContent = tr.given(clue.title);
  if (metaEl) {
    const timeStr = clue.createdAt ? new Date(clue.createdAt).toLocaleDateString(LOCALE, { hour: '2-digit', minute: '2-digit' }) : '';
    metaEl.textContent = tr`ajouté par ${clue.author || tr('un joueur')}${timeStr ? tr` le ${timeStr}` : ''}`;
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
    if (contentP) contentP.textContent = clue.content || tr('Aucun texte.');

    if (clue.image && imgContainer && imgEl) {
      imgEl.src = clue.image;
      imgContainer.classList.remove('hidden');
    } else if (imgContainer) {
      imgContainer.classList.add('hidden');
    }

    if (clue.type === 'npc' && npcBar) {
      npcBar.classList.remove('hidden');
      if (npcBadge) {
        npcBadge.textContent = (CLUE_STATUS[clue.status] || tr('neutre')).replace(/^./, (c) => c.toUpperCase());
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
  if (countEl) countEl.textContent = tr`${deductions.length} déduction${deductions.length > 1 ? 's' : ''}`;

  if (deductions.length === 0) {
    list.innerHTML = `<p class="hint">${tr`Aucune pour l’instant.`}</p>`;
    return;
  }

  list.innerHTML = '';
  deductions.forEach((d) => {
    const row = document.createElement('div');
    row.className = 'deduction';
    const time = d.createdAt ? new Date(d.createdAt).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) : '';
    row.innerHTML = `<div class="entry-head"><b>${escapeHtml(d.author || tr('Un joueur'))}</b><time>${time}</time></div><p>${escapeHtml(d.text)}</p>`;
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
      if (e.target.closest('#investigation-cards-layer') || e.target.closest('button') || !e.isPrimary) return;
      invIsPanning = true;
      invPanStartX = e.clientX - invPanX;
      invPanStartY = e.clientY - invPanY;
      container.style.cursor = 'grabbing';
    });

    window.addEventListener('pointermove', (e) => {
      if (!invIsPanning || !e.isPrimary) return;
      invPanX = e.clientX - invPanStartX;
      invPanY = e.clientY - invPanStartY;
      updateInvestigationBoardTransform();
    });

    ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, (e) => {
      if (invIsPanning && e.isPrimary) {
        invIsPanning = false;
        if (container) container.style.cursor = 'grab';
      }
    }));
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
      if (confirm(tr('Supprimer tous les indices et toutes les ficelles ?'))) {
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
        if (labelImage) labelImage.textContent = tr('Aucune image');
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
        if (contentLabel) contentLabel.textContent = tr('Ce que l’on sait');
      } else if (type === 'sealed') {
        if (npcOptions) npcOptions.classList.add('hidden');
        if (contentLabel) contentLabel.textContent = tr('Contenu de la lettre');
      } else {
        if (npcOptions) npcOptions.classList.add('hidden');
        if (contentLabel) contentLabel.textContent = tr('Texte');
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
      if (labelImage) labelImage.textContent = tr('Aucune image');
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
        notify(tr('Donnez un titre à l’indice.'));
        return;
      }

      const content = contentInput?.value.trim() || '';
      const color = colorRadio?.value || '#fef3c7';
      const status = statusSelect?.value || 'neutral';
      const role = roleInput?.value.trim() || '';

      let image = null;

      if (invNewClueSelectedImageFile) {
        const originalText = btnSubmitAddClue.innerHTML;
        btnSubmitAddClue.innerHTML = tr('Envoi de l’image');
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
      const author = myChar?.name || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Aventurier'));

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
      const unsealedBy = myChar?.name || (CURRENT_ROLE === 'mj' ? tr('Le Maître du Jeu') : tr('Un Aventurier'));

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
      if (confirm(tr('Supprimer cet indice ?'))) {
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
      const author = myChar?.name || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Aventurier'));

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
