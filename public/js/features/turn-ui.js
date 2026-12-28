'use strict';

// Tour de jeu : groupe, tour actif, annonce et carillon.
// Partage la portée globale d'app.js.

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
  window.renderMyHero?.();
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
      <div class="party-row${mySlots.length === 1 && Number(char.slot) === myAssignedSlot ? ' is-only-hero' : ''}${isTurn ? ' is-turn' : ''}${played ? ' is-played' : ''}" style="--hero: ${escapeHtml(char.color || '#14242e')}"${isTurn ? ' aria-current="true"' : ''}>
        ${Icons.html(char.classIcon || char.raceIcon || 'pawn')}
        ${mine ? `<button type="button" class="party-pick" data-play-hero="${char.slot}" aria-pressed="${played}" title="${played ? tr('Le héros que vous jouez') : tr('Jouer ce héros')}">${name}</button>` : `<strong>${name}</strong>`}
        ${char.maxHp > 0 ? `<span>${tr`${char.hp} / ${char.maxHp} PV`}</span>
        <div class="gauge"><div style="width: ${percent}%"></div></div>` : ''}
      </div>`;
  }).join('');
}

function updateTurnDisplay(currentTurn) {
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('turn-active-name', currentTurn?.name || tr('Exploration libre'));
  setText('turn-round-badge', tr`Manche ${tacticalMapState.turnRound || currentTurn?.round || 1}`);
  document.getElementById('turn-round-badge')?.classList.toggle('hidden', !currentTurn?.name);

  const hasRoll = typeof currentTurn?.roll === 'number';
  setText('turn-d20-badge', hasRoll ? tr`Initiative ${currentTurn.roll}` : '');
  document.getElementById('turn-d20-badge')?.classList.toggle('hidden', !hasRoll);

  const isMyTurn = CURRENT_ROLE === 'player' && mySlots.includes(currentTurn?.slot);
  document.getElementById('btn-finish-my-turn')?.classList.toggle('hidden', !isMyTurn);

  document.querySelectorAll('article[data-slot]').forEach((card) => {
    card.classList.toggle('is-turn', isTurnOfSlot(currentTurn, Number(card.dataset.slot)));
  });
  renderPartyList();
  window.renderScreenTurn?.();
  window.renderBudget?.();
  accentTurn(currentTurn);
}

let turnShown = null; // dernier tour affiché : { place, key, round }
/** Tour, manche, début ou fin de combat : ce qui vient de changer se voit. Rien à l'arrivée sur une table. */
function accentTurn(turn) {
  const now = { place: `${CURRENT_ROOM}|${CURRENT_EPOCH}|${tacticalMapState.activeSceneId}`, key: turn ? String(turn.id ?? turn.tokenId ?? turn.slot) : null, round: turn ? tacticalMapState.turnRound || turn.round || 1 : null }, before = turnShown;
  turnShown = now;
  if (!before || before.place !== now.place || (before.key === now.key && before.round === now.round)) return;
  if (!before.key || !now.key) return accent(document.getElementById('map-turn-banner'), 'combat');
  accent(document.querySelector('.initiative-list .is-turn') || document.getElementById('turn-active-name'), 'turn');
  if (before.round !== now.round) accent(document.getElementById('turn-round-badge'), 'round');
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
