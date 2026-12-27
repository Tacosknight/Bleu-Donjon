'use strict';

// Pièges et zones : la fenêtre du MJ.
// Partage la portée globale d'app.js.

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
      <p class="empty">${tr`Aucun piège sur cette carte.`}</p>
    `;
    return;
  }

  traps.forEach((trap, index) => {
    const isPassage = trap.subType === 'secret_passage';
    const row = document.createElement('div');
    row.className = 'row';
    const status = trap.triggered ? tr('déclenché') : trap.disarmed ? tr('désamorcé') : trap.revealed ? tr('révélé') : tr('caché');
    const effect = isPassage ? '' : tr`, ${trap.damage || 0} dégâts${trap.condition ? `, ${(RPG_CONDITIONS_CATALOGUE.find((c) => c.id === trap.condition)?.name || escapeHtml(String(trap.condition))).toLowerCase()}` : ''}`;
    row.innerHTML = `
      ${Icons.html(TRAP_ICONS[trap.subType] || 'trap')}
      <div class="row-main"><b>${escapeHtml(tr.given(trap.label) || tr`Piège ${index + 1}`)}</b><small>${status}${effect}</small></div>
      <label class="inline">${tr`DD`} <input type="number" min="5" max="30" value="${trap.dc || 12}" data-trap-id="${trap.id}" class="input input-s trap-dc-input"></label>
      ${isPassage ? '' : `<button type="button" data-action="toggle-disarm" data-trap-id="${trap.id}" class="btn btn-s">${trap.disarmed ? tr('Réarmer') : tr('Désamorcer')}</button>`}
      <button type="button" data-action="toggle-reveal" data-trap-id="${trap.id}" class="btn btn-s">${trap.revealed ? tr('Cacher') : tr('Révéler')}</button>
      <button type="button" data-action="edit" class="btn btn-s">${tr`Régler`}</button>
      <button type="button" data-action="delete" data-trap-id="${trap.id}" class="btn-icon" aria-label="${tr`Retirer ce piège`}" title="${tr`Retirer`}">${Icons.html('trash')}</button>`;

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
            characterName: tr('Maître du Jeu'),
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
      if (confirm(tr('Retirer tous les pièges de la carte ?'))) {
        socket.emit('map:clear_traps', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }

  if (btnClearTraps) {
    btnClearTraps.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm(tr('Retirer tous les pièges de la carte ?'))) {
        socket.emit('map:clear_traps', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }

  if (btnClearZones) {
    btnClearZones.addEventListener('click', () => {
      if (!CURRENT_ROOM || CURRENT_ROLE !== 'mj') return;
      if (confirm(tr('Retirer toutes les zones de la carte ?'))) {
        socket.emit('map:clear_zones', { roomId: CURRENT_ROOM, role: CURRENT_ROLE });
      }
    });
  }
}
