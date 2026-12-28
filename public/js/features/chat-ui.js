'use strict';

// Journal de la table : messages et jets de dés.
// Partage la portée globale d'app.js.

function getSenderName() {
  const name = chatSenderInput?.value?.trim();
  return name && name.length > 0 ? name : tr('Aventurier');
}

function scrollChatToBottom() {
  if (tableLog) tableLog.scrollTop = tableLog.scrollHeight;
}

function formatTime(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  const time = date.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  // Les messages d'une séance passée portent aussi leur date
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}, ${time}`;
}

function appendLogEntry(entry) {
  tableLog.querySelector('.log-empty')?.remove();
  tableLog.appendChild(entry);
  scrollChatToBottom();
  window.trimChatLog?.();
}

function logEntryHead({ sender, color, isMJ, timestamp }, suffix = '') {
  return `
    <div class="entry-head msg-sender-header">
      <span class="swatch" style="--hero: ${isMJ ? 'var(--gm)' : escapeHtml(color || '#14242e')}"></span>
      <b class="msg-sender-name">${escapeHtml(sender)}</b>${suffix}
      <time>${formatTime(timestamp)}</time>
    </div>`;
}

function chatEntry(message) {
  const { sender, text, timestamp, color, isMJ, whisper, to, seq } = tr.message(message);
  const msgEl = document.createElement('div');
  msgEl.className = 'message';
  msgEl.setAttribute('data-sender', sender);
  msgEl.innerHTML = `${logEntryHead({ sender, color, isMJ, timestamp }, whisper ? `<span class="whisper-to">${tr`à ${escapeHtml(to)} seulement`}</span>` : '')}<p>${escapeHtml(text)}</p>`;
  if (seq) msgEl.dataset.seq = seq;
  return msgEl;
}
function appendChatMessage(message) { if (tableLog) appendLogEntry(chatEntry(message)); }

const ROLL_VISIBILITY_LABELS = { private: tr('Lanceur et MJ seulement'), blind: tr('Caché au lanceur') };

/** Détail d'un jet ; les dés écartés apparaissent barrés. */
function diceDetailHTML(terms) {
  return terms.map((term, index) => {
    const sign = term.sign < 0 ? '− ' : (index ? '+ ' : '');
    if (!term.dice) return `${sign}${term.value}`;
    return sign + term.dice.map((die) => die.kept ? die.value : `<s title="${tr`Dé écarté`}">${die.value}</s>`).join(term.sign < 0 ? ' − ' : ' + ');
  }).join(' ');
}

function diceEntry(result) {
  const { sender, terms = [], total, target, isCriticalSuccess, isCriticalFailure, timestamp, color, isMJ } = result;
  const formula = escapeHtml(result.formula);
  const rollEl = document.createElement('div');
  rollEl.className = `roll${isCriticalSuccess ? ' is-crit' : ''}${isCriticalFailure ? ' is-fumble' : ''}`;
  const verdict = isCriticalSuccess ? tr('20 naturel, réussite critique') : isCriticalFailure ? tr('1 naturel, échec critique') : formula;
  const isPlain = terms.length === 1 && (!terms[0].dice || terms[0].dice.length === 1);
  const detail = isCriticalSuccess || isCriticalFailure || !isPlain ? diceDetailHTML(terms) : '';
  const secrecy = !result.blind && ROLL_VISIBILITY_LABELS[result.visibility];
  rollEl.innerHTML = `
    ${logEntryHead({ sender, color, isMJ, timestamp }, target ? `<span>${tr`pour ${escapeHtml(target.name)}`}</span>` : '')}
    <div class="roll-detail">${result.label ? `<b class="roll-label">${escapeHtml(tr.server(result.label, 10))}</b>` : ''}<b>${verdict}</b>${result.blind ? tr('Seul le MJ connaît le résultat.') : detail}${secrecy ? `<small class="roll-secret">${secrecy}</small>` : ''}</div>
    ${result.blind ? '' : `<div class="roll-total">${total}</div>`}`;
  if (result.seq) rollEl.dataset.seq = result.seq;
  return rollEl;
}
function appendDiceResult(result) {
  if (!tableLog) return;
  const entry = diceEntry(result);
  appendLogEntry(entry);
  accent(entry.querySelector('.roll-total'), result.isCriticalSuccess ? 'crit' : result.isCriticalFailure ? 'fumble' : 'total');
}

/**
 * Déclenche l'animation de suspense au centre de l'écran lors du tirage de dé
 */
let suspenseTimeout = null;
let slotMachineInterval = null;

const DIE_SHAPES = {
  4: 'M21 3L40 37H2z',
  6: 'M5 5h32v32H5z',
  8: 'M21 1l18 20-18 20L3 21z',
  10: 'M21 1l19 15v9L21 41 2 25v-9z',
  12: 'M21 1l12 4 8 11v10l-8 11-12 4-12-4L1 26V16L9 5z',
  20: 'M21 1l18 10v20L21 41 3 31V11z',
  100: 'M21 2a19 19 0 1 0 .1 0z'
};

function triggerDiceSuspenseAnimation(dice) {
  // Le MJ doit rester réactif : l'animation est réservée aux joueurs
  if (CURRENT_ROLE === 'mj' || !suspenseOverlay || dice.blind) return;
  clearTimeout(suspenseTimeout);
  clearInterval(slotMachineInterval);

  const isD20 = Number.isInteger(dice.natural);
  const natural = isD20 ? dice.natural : dice.total;
  const sides = isD20 ? 20 : dice.sides || 20;

  overlaySender.textContent = tr`${dice.isMJ ? tr('Le MJ') : dice.sender} lance ${dice.formula}${dice.target ? tr` pour ${dice.target.name}` : ''}`;
  overlayIcon.setAttribute('d', DIE_SHAPES[sides] || DIE_SHAPES[20]);
  overlayVerdict.textContent = '';
  overlaySub.textContent = '';
  overlayVal.textContent = '';
  suspenseOverlay.className = `throw is-rolling is-d${sides}`;
  const moving = window.motionAllowed();
  if (moving) slotMachineInterval = setInterval(() => { overlayVal.textContent = Math.floor(Math.random() * sides) + 1; }, 65);

  suspenseTimeout = setTimeout(() => {
    clearInterval(slotMachineInterval);
    suspenseOverlay.classList.replace('is-rolling', 'is-landed');
    overlayVal.textContent = isD20 ? natural : dice.total;
    if (isD20) {
      overlayVerdict.textContent = natural === 1 ? tr('Échec critique') : natural === 20 ? tr('Réussite critique') : natural >= 10 ? tr('Réussite') : tr('Échec');
      suspenseOverlay.classList.toggle('is-fumble', natural === 1);
      suspenseOverlay.classList.toggle('is-crit', natural === 20);
      if (dice.total !== natural) overlaySub.textContent = tr`Total : ${dice.total}`;
    } else if (dice.rolls?.length > 1) {
      overlaySub.textContent = dice.rolls.join(' + ');
    }
    if (isD20 && natural === 20 && moving && typeof confetti === 'function') {
      confetti({ particleCount: 140, spread: 100, startVelocity: 42, origin: { y: 0.5 }, colors: ['#1f5f8b', '#dce9ef', '#ffffff'], shapes: ['square'], disableForReducedMotion: true });
    }
    suspenseTimeout = setTimeout(() => suspenseOverlay.classList.add('hidden'), 3200);
  }, moving ? 2000 : 0);
}

function emitDiceRoll(formula, { visibility = window.diceVisibility?.() || 'public', label } = {}) {
  if (!formula) return;

  // Récupérer la cible sélectionnée par le MJ dans le combo box
  let target = null;
  if (diceTargetSelect && CURRENT_ROLE === 'mj') {
    const selectedVal = diceTargetSelect.value;
    if (selectedVal !== 'all') {
      const slotIndex = Number(selectedVal);
      const char = charactersCache.get(slotIndex);
      target = {
        slot: slotIndex,
        name: char ? char.name : tr('un héros')
      };
    }
  }

  const send = (cast) => socket.emit('dice:roll', {
    cast,
    roomId: CURRENT_ROOM,
    sender: getSenderName(),
    isMJ: CURRENT_ROLE === 'mj',
    target,
    visibility,
    label,
    formula: formula.trim()
  }, (res) => {
    window.throwDone?.();
    if (res && !res.success) notify(res.error);
    else if (visibility !== 'public' && window.secretsAway?.()) notify(tr('Jet lancé : le résultat est sur votre téléphone.'));
  });
  // Le joueur peut d'abord charger son lancer, ou y renoncer.
  const cast = window.prepareThrow?.(formula, { secret: visibility !== 'public' });
  if (cast instanceof Promise) cast.then((chosen) => { if (chosen) send(chosen); });
  else send(cast);
}

/** Dés rapides et envoi du chat. */
function initChatUI() {
  // 3. Boutons rapides de dés
  document.addEventListener('click', (event) => {
    const diceBtn = event.target.closest('button[data-quick-dice]');
    if (diceBtn) {
      emitDiceRoll(diceBtn.getAttribute('data-quick-dice'));
    }
  });

  // 4. Envoi du chat et détection des commandes /r ou /roll
  if (chatForm && chatInput) {
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;

      const rollMatch = text.match(/^\/(?:r|roll)\s+(.+)$/i);
      if (rollMatch) {
        emitDiceRoll(rollMatch[1].trim());
      } else {
        const whisper = window.resolveWhisper?.(text) || { text };
        if (whisper.error) {
          notify(whisper.error);
          return;
        }
        socket.emit('chat:message', {
          roomId: CURRENT_ROOM,
          sender: getSenderName(),
          text: whisper.text,
          whisperTo: whisper.to,
          color: CURRENT_ROLE === 'mj' ? '#facc15' : currentSelectedColor,
          isMJ: CURRENT_ROLE === 'mj'
        }, (res) => {
          if (res && !res.success) notify(res.error);
        });
      }

      chatInput.value = '';
      chatInput.focus();
    });
  }
}
