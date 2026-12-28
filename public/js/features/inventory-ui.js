'use strict';

// Inventaire des héros : ajouter un objet, changer sa quantité, le jeter.
// Partage la portée globale d'app.js.

/** Objets des héros, et fenêtre d’ajout réservée au MJ. */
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
      notify(tr('Seul le MJ peut ajouter des objets.'));
      return;
    }
    const char = charactersCache.get(Number(slot));
    if (modalItemSlotLabel) {
      modalItemSlotLabel.textContent = char ? tr`Pour ${char.name}` : '';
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
      notify(tr('Choisissez une image PNG, JPEG ou WebP.'));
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
        if (confirm(tr('Jeter cet objet ?'))) {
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
      const slot = changeQtyBtn.getAttribute('data-slot');
      const itemId = changeQtyBtn.getAttribute('data-item-id');
      const delta = parseInt(changeQtyBtn.getAttribute('data-delta'), 10);
      if (slot !== null && itemId && !isNaN(delta)) {
        socket.emit('inv:update_qty', {
          roomId: CURRENT_ROOM,
          slot: Number(slot),
          itemId,
          delta
        }, (response) => { if (response?.error) notify(response.error); });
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
        notify(tr('Donnez un nom à l’objet.'));
        return;
      }

      if (btnSubmitNewItem) btnSubmitNewItem.disabled = true;
      if (btnSubmitItemText) btnSubmitItemText.textContent = tr('Envoi...');

      let imgUrl = null;
      try {
        if (selectedItemFile) {
          if (btnSubmitItemText) btnSubmitItemText.textContent = tr('Compression WebP...');
          imgUrl = await uploadImage(selectedItemFile);
        }

        if (btnSubmitItemText) btnSubmitItemText.textContent = tr('Forgé !');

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
          if (btnSubmitItemText) btnSubmitItemText.textContent = tr('Forger l\'Objet');

          if (response?.success) {
            closeAddItemModal();
          } else if (response?.pending) {
            closeAddItemModal();
            notify(response.error);
          } else {
            notify(tr`Erreur : ${response?.error || tr('Échec de l\'ajout de l\'objet')}`);
          }
        });
      } catch (err) {
        console.error('[Inventory Error]', err);
        notify(tr`Erreur lors du traitement de l'image : ${err.message}`);
        if (btnSubmitNewItem) btnSubmitNewItem.disabled = false;
        if (btnSubmitItemText) btnSubmitItemText.textContent = tr('Forger l\'Objet');
      }
    });
  }
}
