'use strict';

// Interface de campagne : l'identité et la connexion Socket.IO restent gérées par app.js.
(() => {
  const inputClass = 'input';
  const buttonClass = 'btn';
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const button = (text, action) => {
    const node = el('button', text, buttonClass);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const field = (label, type = 'text') => {
    const wrapper = el('label', null, 'field');
    wrapper.append(el('span', label, 'label'));
    const control = document.createElement('input');
    control.type = type;
    control.className = inputClass;
    wrapper.append(control);
    return { wrapper, control };
  };
  const selectField = (label, choices) => {
    const wrapper = el('label', null, 'field');
    wrapper.append(el('span', label, 'label'));
    const control = el('select', null, inputClass);
    choices.forEach(([value, text]) => {
      const option = el('option', text);
      option.value = value;
      control.append(option);
    });
    wrapper.append(control);
    return { wrapper, control };
  };
  const ask = (event, data = {}) => new Promise((resolve, reject) => {
    if (!CURRENT_ROOM || !socket.connected) return reject(new Error('Connexion requise.'));
    const timer = setTimeout(() => reject(new Error('Le serveur ne répond pas.')), 10000);
    socket.emit(event, { roomId: CURRENT_ROOM, ...data }, (response) => {
      clearTimeout(timer);
      if (!response?.success) reject(Object.assign(new Error(response?.error || 'Action impossible.'), { response }));
      else resolve(response);
    });
  });
  const emit = async (event, data) => {
    if (CURRENT_ROLE !== 'mj') throw new Error('Connexion MJ requise.');
    return ask(event, data);
  };
  const run = (status, action) => async () => {
    status.textContent = '';
    try { await action(); } catch (error) { status.textContent = error.message || 'Une erreur est survenue.'; }
  };
  const dialog = (title) => {
    const box = el('dialog', null, 'dialog');
    const heading = el('h2', title);
    const headingId = `campaign-dialog-${Math.random().toString(36).slice(2)}`;
    heading.id = headingId;
    box.setAttribute('aria-labelledby', headingId);
    const status = el('p', '', 'dialog-status');
    status.setAttribute('role', 'status');
    const body = el('div', null, 'dialog-body');
    const close = button('Fermer', () => box.close());
    box.append(heading, status, body, close);
    document.body.append(box);
    box.addEventListener('close', () => box.remove(), { once: true });
    box.showModal();
    return { box, body, status };
  };
  // Partagés avec les autres modules d'interface.
  window.VttUI = { el, button, field, selectField, dialog, ask, emit, run };
  const scenes = async () => {
    const response = await emit('scene:list');
    return Array.isArray(response.scenes) ? response.scenes : [];
  };

  function initLogin() {
    // Lien d'invitation : le secret reste dans le fragment, jamais envoyé au serveur par l'URL.
    const link = new URLSearchParams(location.hash.slice(1));
    if (link.get('invitation') && !SCREEN_VIEW) {
      document.getElementById('roomId').value = link.get('campagne') || '';
      document.getElementById('campaign-invitation').value = link.get('invitation');
      history.replaceState(null, '', location.pathname);
      document.getElementById('invitation-hint').textContent = 'Invitation reçue : choisissez votre pseudo puis rejoignez la table.';
      document.getElementById('username')?.focus();
    }
    document.getElementById('btn-recover')?.addEventListener('click', () => {
      const d = dialog('Récupérer mon identité');
      const code = field('Code de récupération');
      code.control.autocomplete = 'off';
      const submit = button('Récupérer', run(d.status, async () => {
        if (!code.control.value.trim()) throw new Error('Saisissez votre code de récupération.');
        const response = await fetch('/api/session/recover', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.control.value.trim() }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Récupération impossible.');
        d.body.replaceChildren();
        d.body.append(el('p', 'Identité récupérée. Le code précédent est invalidé. Conservez le nouveau code ci-dessous avant de recharger.'));
        const newCode = field('Nouveau code de récupération');
        newCode.control.value = result.recoveryCode || '';
        newCode.control.readOnly = true;
        d.body.append(newCode.wrapper, button('Recharger', () => location.reload()));
        d.status.textContent = '';
      }));
      d.body.append(code.wrapper, submit);
      code.control.focus();
    });
  }

  function sceneUI() {
    const d = dialog('Dupliquer une scène');
    const name = field('Nom de la copie (facultatif)');
    run(d.status, async () => {
      const all = await scenes();
      if (!all.length) throw new Error('Aucune scène disponible.');
      const choice = selectField('Scène', all.map(scene => [scene.id, scene.name || scene.id]));
      d.body.append(choice.wrapper, name.wrapper, button('Dupliquer', run(d.status, async () => {
        await emit('scene:duplicate', { sceneId: choice.control.value, name: name.control.value.trim() || undefined });
        d.status.textContent = 'Scène dupliquée.';
      })));
    })();
  }

  function historyUI() {
    const d = dialog('Historique des actions');
    const list = el('ol', null, 'dialog-list');
    const paging = el('div', null, 'dialog-row');
    let offset = 0;
    const refresh = async () => {
      const { result } = await emit('history:list', { offset, limit: 50 });
      list.replaceChildren();
      (result.entries || []).forEach(entry => list.append(el('li', `${new Date(entry.timestamp).toLocaleString('fr-FR')}, ${entry.actor} : ${entry.action}`)));
      if (!result.entries.length) list.append(el('li', 'Aucune entrée.'));
      paging.replaceChildren();
      if (offset > 0) paging.append(button('Plus récent', run(d.status, async () => { offset = Math.max(0, offset - 50); await refresh(); })));
      if (offset + 50 < result.total) paging.append(button('Plus ancien', run(d.status, async () => { offset += 50; await refresh(); })));
    };
    d.body.append(list, paging);
    run(d.status, refresh)();
  }

  function initTools() {
    const save = document.getElementById('btn-save-room');
    if (!save) return;
    const tools = document.getElementById('campaign-menu-items');
    const entry = (text, action) => { const node = button(text, action); node.className = 'menu-item'; return node; };
    tools.append(entry('Inviter', () => window.inviteUI()), entry('Bibliothèque', () => window.libraryUI()), entry('Dupliquer une scène', sceneUI), entry('Historique', historyUI));
  }
  initLogin();
  initTools();
})();
