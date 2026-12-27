'use strict';

// Accueil : créer une table ou en rejoindre une.
// Partage la portée globale d'app.js.

/** Formulaire de l’accueil : créer ou rejoindre une table. */
function initJoinForm() {
  const charNameInput = document.getElementById('char-name-input');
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
    line.textContent = `${new Date().toLocaleTimeString(LOCALE)}  ${msg}`;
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
        logLobby(tr('Indiquez un pseudo.'), 'error');
        return;
      }

      logLobby(tr`Connexion à ${roomId}`);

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
        if (!created?.success) { logLobby(created?.error || tr('Création impossible.'), 'error'); return; }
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
          logLobby(tr`Table ${roomId} rejointe`);
          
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
            // Téléphone : un joueur arrive sur son héros, ses dés et le chat
            window.showTable(CURRENT_ROLE === 'player');
          }
        } else {
          logLobby(res?.error || tr('Connexion à la table impossible.'), 'error');
          document.body.classList.remove('is-screen-loading');
        }
      });
    });
  }
}
