'use strict';

// Second appareil du MJ : QR code sur l'ordinateur, accord sur le téléphone, liste des appareils liés.
(() => {
  const { el, button, dialog, run, addressPicker } = window.VttUI;

  async function api(path, method = 'GET', body) {
    let response;
    try { response = await fetch(`/api${path}`, { method, credentials: 'same-origin', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); }
    catch { throw new Error(tr('Le serveur ne répond pas.')); }
    const result = await response.json().catch(() => null);
    if (!result?.success) throw new Error(tr.server(result?.error) || tr('Action impossible.'));
    return result;
  }
  const loadScript = src => new Promise((resolve, reject) => {
    const node = el('script');
    node.src = src;
    node.onload = resolve;
    node.onerror = () => reject(new Error(tr('Le QR code n’a pas pu être dessiné.')));
    document.head.append(node);
  });

  /** QR noir sur blanc avec sa marge : les deux sont nécessaires à la lecture. */
  function drawCode(canvas, text) {
    const code = window.qrcode(0, 'M');
    code.addData(text);
    code.make();
    const count = code.getModuleCount(), margin = 4, cell = Math.max(3, Math.floor(560 / (count + margin * 2)));
    canvas.width = canvas.height = (count + margin * 2) * cell;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) if (code.isDark(row, col)) ctx.fillRect((col + margin) * cell, (row + margin) * cell, cell, cell);
  }

  // --- Ordinateur du MJ -----------------------------------------------------------
  function devicesUI() {
    const d = dialog(tr('Lier mon téléphone'));
    const pairing = el('div', null, 'stack'), list = el('ul', null, 'dialog-list');
    const canvas = el('canvas', null, 'qr');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', tr('QR code à scanner avec le téléphone'));
    const countdown = el('p', '', 'hint');
    let code = null, timer = null, until = 0;
    const link = () => `${address.value}/#${new URLSearchParams({ appareil: code })}`;
    const draw = () => { if (code) { drawCode(canvas, link()); canvas.dataset.link = link(); } };
    const address = addressPicker(draw);

    const hideCode = message => {
      clearInterval(timer);
      code = null;
      const again = button(tr('Afficher un code'), showCode);
      again.classList.add('btn-primary');
      pairing.replaceChildren(el('p', message), again);
    };
    const showCode = run(d.status, async () => {
      const [pair] = await Promise.all([api('/session/pair', 'POST', { roomId: CURRENT_ROOM }), window.qrcode || loadScript('/js/vendor/qrcode.js')]);
      if (!d.box.isConnected) return api('/session/pair', 'DELETE');
      ({ code } = pair);
      address.fill(pair.origins, pair.internet, false);
      until = performance.now() + pair.seconds * 1000;
      draw();
      const steps = el('ol', null, 'steps');
      steps.append(el('li', tr('Mettez le téléphone sur le même réseau que cet ordinateur.')), el('li', tr('Scannez ce code avec son appareil photo.')), el('li', tr('Touchez « Lier ce téléphone ».')));
      pairing.replaceChildren(steps, address.wrapper, address.none, canvas, countdown,
        el('p', tr('Ne montrez ce code à personne : il donne tous vos droits de MJ, y compris sur vos autres campagnes.'), 'hint'));
      const tick = () => {
        const left = Math.ceil((until - performance.now()) / 1000);
        if (left <= 0) return hideCode(tr('Le code a expiré.'));
        countdown.textContent = tr`Valable une seule fois, encore ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`;
      };
      clearInterval(timer);
      timer = setInterval(tick, 1000);
      tick();
    });

    const drawList = ({ devices, canManage }) => {
      list.replaceChildren(...devices.map(item => {
        const row = el('li', null, 'dialog-row'), text = el('span', tr.given(item.device) || tr('Navigateur'));
        text.append(el('small', item.current ? tr('Cet appareil') : `${item.linked ? tr('Lié par QR code') : tr('Autre navigateur')}${item.createdAt ? tr`, le ${new Date(item.createdAt).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`));
        row.append(text);
        if (canManage && !item.current) {
          const remove = button(tr('Retirer'), run(d.status, async () => {
            if (!confirm(tr`Retirer « ${tr.given(item.device) || tr('Navigateur')} » ? Il perd aussitôt l’accès à toutes vos tables.`)) return;
            drawList(await api(`/session/devices/${item.id}`, 'DELETE'));
            d.status.textContent = tr('Appareil retiré.');
          }));
          remove.classList.add('btn-danger');
          remove.setAttribute('aria-label', tr`Retirer ${tr.given(item.device) || tr('ce navigateur')}`);
          row.append(remove);
        }
        return row;
      }));
      if (!canManage) {
        pairing.replaceChildren(el('p', tr('Cet appareil est lié à l’ordinateur du MJ. Les autres appareils se gèrent depuis cet ordinateur.')), button(tr('Dissocier cet appareil'), run(d.status, async () => {
          if (!confirm(tr('Dissocier cet appareil ? Il quitte la table et perd vos droits de MJ.'))) return;
          await api('/session/logout', 'POST', {});
          location.replace('/');
        })));
      } else if (!pairing.children.length) showCode();
    };
    const refresh = run(d.status, async () => drawList(await api('/session/devices')));
    const linked = ({ device }) => {
      hideCode(tr`${device} : appareil lié. Votre table s’y ouvre.`);
      refresh();
    };
    socket.on('session:linked', linked);
    d.box.addEventListener('close', () => {
      clearInterval(timer);
      socket.off('session:linked', linked);
      if (code) api('/session/pair', 'DELETE').catch(() => {});
    });
    d.body.append(pairing, el('h3', tr('Appareils ouverts avec votre identité')), list);
    refresh();
  }
  const entry = button(tr('Lier mon téléphone'), devicesUI);
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Écran de table')).after(entry);

  // --- Téléphone ----------------------------------------------------------------------
  /** Ouvre directement la table d'où vient le code. */
  function openTable({ roomId, username }) {
    document.getElementById('roomId').value = roomId;
    document.getElementById('username').value = username || tr('Maître du Jeu');
    document.getElementById('campaign-invitation').value = '';
    sessionReady.then(() => document.getElementById('join-form').requestSubmit());
  }
  async function claimUI() {
    history.replaceState(null, '', location.pathname); // le code ne reste ni dans l'adresse ni dans l'historique
    const d = dialog(tr('Lier cet appareil'));
    let settled = false;
    d.box.addEventListener('close', () => { if (!settled) endPairing(); });
    // Lier remplace l'identité de ce navigateur : prévenir s'il a déjà des tables.
    const { campaigns = [] } = await api('/campaigns').catch(() => ({}));
    d.body.append(el('p', tr('Cet appareil aura les mêmes droits que l’ordinateur du MJ, sur toutes ses campagnes. L’ordinateur peut le retirer à tout moment.')));
    if (campaigns.length) d.body.append(el('p', tr`Ce navigateur a déjà sa place à une table : ${campaigns.map(c => c.name).join(', ')}. Il la perdra, sauf si vous avez noté son code de récupération.`, 'notice'));
    const accept = button(tr('Lier ce téléphone'), run(d.status, async () => {
      accept.disabled = true;
      try {
        const target = await api('/session/pair/claim', 'POST', { code: PAIRING_CODE });
        recoveryStore.clear();
        settled = true;
        d.box.close();
        endPairing();
        openTable(target);
      } finally { accept.disabled = false; }
    }));
    accept.classList.add('btn-primary');
    d.body.append(accept);
    accept.focus();
  }
  if (PAIRING_CODE) window.addEventListener('DOMContentLoaded', claimUI);

  // Retiré depuis l'ordinateur, ou identité récupérée ailleurs : cet onglet n'a plus aucun droit.
  socket.on('session:revoked', () => {
    CURRENT_ROOM = null;
    document.querySelectorAll('dialog.dialog').forEach(box => box.close());
    const d = dialog(tr('Appareil retiré'));
    d.box.addEventListener('close', () => location.replace('/'));
    d.body.append(el('p', tr('Cet appareil n’a plus accès à la table. Pour revenir, demandez un nouveau code ou utilisez votre code de récupération.')));
  });
})();
