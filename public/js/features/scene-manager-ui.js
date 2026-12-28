'use strict';

// Scènes : les gérer, changer leur fond, relier leurs passages.
// Partage la portée globale d'app.js.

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
    if (labelFileName) labelFileName.textContent = tr('Choisir une image');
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
        btnApply.textContent = tr('Envoi de l\'image...');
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
            throw new Error(tr.server(data.error) || tr('Erreur lors de l\'upload'));
          }

          socket.emit('map:set_background', {
            roomId: CURRENT_ROOM,
            backgroundUrl: data.url,
            role: CURRENT_ROLE
          }, (res) => {
            btnApply.textContent = tr('Utiliser ce fond');
            btnApply.disabled = false;
            if (res?.success) closeModal();
          });
        } catch (err) {
          console.error('[Battlemap Upload Error]', err);
          notify(tr`Erreur d'upload : ${err.message}`);
          btnApply.textContent = tr('Utiliser ce fond');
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
        badge.textContent = tr`${readyCount}/${scenesWithBg.length} chargés`;
      }
    }

    if (!Array.isArray(scenes) || scenes.length === 0) {
      list.innerHTML = `
        <p class="empty">${tr`Aucune scène.`}</p>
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
      const count = tr.count;
      const facts = [count(s.tokenCount ?? 0, 'pion'), count(s.teleporterCount ?? 0, 'passage'), s.lightingMode === 'night' ? tr('nuit') : tr('jour')];
      if (hasBg && !(cached?.loaded && cached.img?.complete)) facts.push(tr('fond non chargé'));

      row.innerHTML = `
        ${hasBg ? `<img src="${escapeHtml(s.backgroundUrl)}" alt="">` : '<span class="row-grid"></span>'}
        <div class="row-main"><b>${escapeHtml(tr.given(s.name) || tr('Scène sans nom'))}</b><small>${isActive ? tr('Scène en cours, ') : ''}${facts.join(', ')}</small></div>
        <button type="button" data-action="mood" class="btn btn-s">${tr`Ambiance`}</button>
        ${s.layout ? `<button type="button" data-action="rooms" class="btn btn-s">${tr`Repartir de ce plan`}</button>` : ''}
        ${isActive ? '' : `<button type="button" data-action="switch" data-scene-id="${s.id}" class="btn btn-s btn-primary">${tr`Ouvrir`}</button>`}
        <button type="button" data-action="pick-bg" data-scene-id="${s.id}" class="btn btn-s">${hasBg ? tr('Changer le fond') : tr('Ajouter un fond')}</button>
        ${hasBg ? `<button type="button" data-action="clear-bg" data-scene-id="${s.id}" class="btn btn-s">${tr`Retirer le fond`}</button>` : ''}
        ${!isActive && scenes.length > 1 ? `<button type="button" data-action="delete" data-scene-id="${s.id}" class="btn-icon" aria-label="${tr`Supprimer cette scène`}" title="${tr`Supprimer`}">${Icons.html('trash')}</button>` : ''}`;

      row.querySelector('[data-action="mood"]').addEventListener('click', () => window.sceneMoodUI(s.id));
      row.querySelector('[data-action="rooms"]')?.addEventListener('click', () => window.roomsUI({ board: s.layout, name: tr`${s.name}, variante`, night: s.lightingMode === 'night' }));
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
          if (confirm(tr`Retirer le fond de ${tr.given(s.name) || tr('cette scène')} ?`)) {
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
          if (confirm(tr`Supprimer définitivement ${tr.given(s.name) || tr('cette scène')} ?`)) {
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
      opt.textContent = tr.given(tacticalMapState.sceneName) || tr('Scène Principale');
      select.appendChild(opt);
    } else {
      scenes.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `${tr.given(s.name) || s.id} ${s.id === activeId ? tr('(en cours)') : ''}`;
        if (s.id !== activeId) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    }
  }

  const nameInput = document.getElementById('teleport-input-name');
  if (nameInput) {
    nameInput.value = tr('Escalier');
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

      const name = nameInput?.value.trim() || tr('Point de passage');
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
        if (newSceneFileLabel) newSceneFileLabel.textContent = tr('Aucune image, plan quadrillé par défaut');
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
          previewSize.textContent = file.size > 1024 * 1024 ? tr`${sizeMb} Mo` : tr`${sizeKb} Ko`;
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
      if (newSceneFileLabel) newSceneFileLabel.textContent = tr('Aucune image, plan quadrillé par défaut');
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
          notify(tr('Erreur lors de l\'envoi de l\'image : ') + (tr.server(uploadData?.message) || tr('Erreur inconnue')));
        }
      } catch (err) {
        console.error('Erreur upload fond scène :', err);
        notify(tr('Erreur réseau lors de l\'envoi du fichier.'));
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
        notify(tr('Donnez un nom à la scène.'));
        return;
      }

      const lightingMode = lightingSelect?.value || 'day';
      const fogEnabled = fogCheckbox ? fogCheckbox.checked : true;
      let backgroundUrl = null;

      // Si un fichier local PC a été sélectionné, on le téléverse au préalable
      if (newSceneSelectedFile) {
        const originalText = btnCreateSubmit.innerHTML;
        btnCreateSubmit.innerHTML = tr('Envoi de l’image');
        btnCreateSubmit.disabled = true;

        try {
          const formData = new FormData();
          formData.append('file', newSceneSelectedFile);
          const uploadRes = await fetch(`/api/upload?roomId=${encodeURIComponent(CURRENT_ROOM || '')}`, { method: 'POST', body: formData });
          const uploadData = await uploadRes.json();

          if (uploadData?.success && uploadData.url) {
            backgroundUrl = uploadData.url;
          } else {
            notify(tr('Erreur lors de l\'envoi de la carte : ') + (tr.server(uploadData?.message) || tr('Erreur inconnue')));
            btnCreateSubmit.innerHTML = originalText;
            btnCreateSubmit.disabled = false;
            return;
          }
        } catch (err) {
          console.error('Erreur envoi carte :', err);
          notify(tr('Erreur réseau lors de l\'envoi de la carte.'));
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
          if (newSceneFileLabel) newSceneFileLabel.textContent = tr('Aucune image, plan quadrillé par défaut');
          if (btnClearNewSceneFile) btnClearNewSceneFile.classList.add('hidden');
          if (previewContainer) previewContainer.classList.add('hidden');

          if (res.scene) {
            preloadScene(res.scene);
          }
          refreshSceneManagerModalUI();
        } else if (res?.error) {
          notify(tr('Erreur lors de la création de la scène : ') + res.error);
        }
      });
    });
  }
}
