'use strict';

// Jouer par Internet : ouvrir la table au dehors, donner à chacun son lien, et revenir par ce lien.
(() => {
  const { el, button, dialog, emit, run } = window.VttUI;

  async function api(path, method = 'GET', body) {
    let response;
    try { response = await fetch(`/api${path}`, { method, credentials: 'same-origin', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); }
    catch { throw new Error(tr('Le serveur ne répond pas.')); }
    const result = await response.json().catch(() => null);
    if (!result?.success) throw new Error(tr.server(result?.error) || tr('Action impossible.'));
    return result;
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* absent en HTTP hors de cet ordinateur */ }
    const area = el('textarea');
    area.value = text;
    (document.querySelector('dialog[open]:last-of-type') || document.body).append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }

  // --- MJ -----------------------------------------------------------------------------------------
  const entry = button(tr('Jouer par Internet'), () => window.internetUI()), badge = el('span', tr('ouvert'), 'internet-badge hidden');
  entry.className = 'menu-item';
  entry.append(' ', badge);
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Inviter')).after(entry);
  let known = 'closed';
  socket.on('internet:state', state => {
    badge.classList.toggle('hidden', state.status !== 'open');
    if (known === 'publishing' && state.status === 'open' && !document.querySelector('dialog.internet')) notify(tr('Votre table est ouverte sur Internet. Le lien est dans Campagne, Jouer par Internet.'));
    if (['open', 'publishing'].includes(known) && state.error && !document.querySelector('dialog.internet')) notify(tr.server(state.error));
    known = state.status;
    window.dispatchEvent(new CustomEvent('internet', { detail: state }));
  });
  document.getElementById('btn-campaign-menu').addEventListener('click', () => {
    if (CURRENT_ROLE === 'mj') api('/internet').then(({ state, enabled }) => { entry.classList.toggle('hidden', !enabled); badge.classList.toggle('hidden', state.status !== 'open'); known = state.status; }).catch(() => {});
  });

  window.internetUI = () => {
    const d = dialog(tr('Jouer par Internet'));
    d.box.classList.add('internet');
    const view = el('div', null, 'stack');
    d.body.append(view);
    let canControl = false, shown = null, last = null;
    const say = (text, wrong = false) => { const node = el('p', text, `verdict${wrong ? ' is-error' : ''}`); node.setAttribute('role', 'status'); return node; };
    const close = (label = tr('Couper l’accès')) => { const node = button(label, run(d.status, async () => { await api('/internet', 'DELETE'); })); return node; };

    function closed({ error }) {
      const open = button(tr('Ouvrir la table sur Internet'), run(d.status, async () => { open.disabled = true; try { await api('/internet', 'POST', {}); } finally { open.disabled = false; } }));
      open.classList.add('btn-primary');
      const terms = el('a', tr('Conditions de Cloudflare'));
      Object.assign(terms, { href: 'https://www.cloudflare.com/website-terms/', target: '_blank', rel: 'noopener noreferrer' });
      const about = el('ul', null, 'internet-facts');
      for (const fact of [
        tr('La partie passe par le relais gratuit de Cloudflare, qui n’en garantit pas la disponibilité et le destine aux essais.'),
        tr('La première fois, Bleu Donjon télécharge le programme officiel du relais (20 à 70 Mo) et le range dans son dossier de données.'),
        tr('L’adresse est publique mais ne se devine pas, et il faut toujours une invitation pour entrer. Elle change à chaque ouverture.')
      ]) about.append(el('li', fact));
      view.replaceChildren(...(error ? [say(tr.server(error), true)] : []), el('p', tr('Vos joueurs ouvrent un lien, où qu’ils soient. Ils n’installent rien.')), about, terms,
        ...(canControl ? [open] : [el('p', tr('L’accès s’ouvre depuis l’ordinateur où tourne Bleu Donjon, à l’adresse qui commence par http://localhost.'), 'notice')]));
      if (shown) open.focus();
    }
    function waiting({ status, percent }) {
      const bar = el('progress'), text = status === 'downloading' ? tr`Téléchargement du relais : ${percent} %` : tr('Ouverture de l’accès, moins d’une minute en général.');
      if (status === 'downloading') Object.assign(bar, { max: 100, value: percent });
      bar.setAttribute('aria-label', tr('Avancement'));
      if (shown === status) { view.querySelector('progress').replaceWith(bar); view.querySelector('.internet-step').textContent = text; return; }
      view.replaceChildren(el('p', text, 'internet-step'), bar, ...(canControl ? [close(tr('Annuler'))] : []));
    }
    function publishing({ since }) {
      const age = el('p', null, 'hint'), tell = () => { const minutes = Math.floor((Date.now() - since) / 60000); age.textContent = minutes < 1 ? tr('Attente : moins d’une minute.') : tr`Attente : ${minutes} min.`; };
      tell();
      const clock = setInterval(() => { if (age.isConnected) tell(); else clearInterval(clock); }, 10000), bar = el('progress');
      bar.setAttribute('aria-label', tr('Avancement'));
      view.replaceChildren(say(tr('Le relais marche. Cloudflare n’a pas encore publié votre adresse.')), bar, age,
        el('p', tr('Cela prend de quelques secondes à un quart d’heure. Le lien apparaîtra ici dès qu’il fonctionne : vous pouvez fermer cette fenêtre et continuer à préparer la partie. Ne recommencez pas, l’attente repartirait de zéro.')),
        ...(canControl ? [close(tr('Annuler'))] : []));
    }
    async function open({ origin, confirmed }) {
      const people = el('ul', null, 'dialog-list'), actions = el('div', null, 'actions'), address = el('p', origin, 'internet-address');
      const invite = button(tr('Inviter une nouvelle personne'), () => window.inviteUI());
      actions.append(invite, ...(canControl ? [close()] : []));
      view.replaceChildren(say(tr('Votre table est ouverte sur Internet.')), address,
        ...(confirmed ? [] : [el('p', tr('Votre adresse est publiée, mais cet ordinateur ne la joint pas encore : certaines box mettent quelques minutes à la connaître. Vos joueurs peuvent essayer.'), 'notice')]),
        ...(amOwner ? [el('h3', tr('Ceux qui ont déjà leur place')), people, el('p', tr('Chaque lien rend sa place et son héros à une seule personne : envoyez-le-lui en privé. Il sert une fois, pendant 24 heures au plus. Copier un nouveau lien annule le précédent.'), 'hint')] : []), actions);
      if (!amOwner) return;
      const { members } = await emit('room:members:list');
      const guests = members.filter(member => ['player', 'observer'].includes(member.role));
      people.replaceChildren(...guests.map(member => {
        const row = el('li', null, 'dialog-row'), who = el('span');
        who.append(el('b', member.name), el('small', member.connected ? tr('À la table') : tr('Absent')));
        const link = button(tr('Copier son lien'), run(d.status, async () => {
          const { code } = await api('/session/return', 'POST', { roomId: CURRENT_ROOM, memberId: member.memberId });
          const text = `${origin}/#${new URLSearchParams({ retour: code })}`;
          link.dataset.link = text;
          if (await copy(text)) { d.status.textContent = tr`Lien de ${member.name} copié. Envoyez-le-lui en privé.`; return; }
          const shownLink = el('input', null, 'input');
          Object.assign(shownLink, { readOnly: true, value: text });
          shownLink.setAttribute('aria-label', tr`Lien de ${member.name}`);
          row.querySelector('input')?.remove();
          row.append(shownLink);
          shownLink.select();
        }));
        link.setAttribute('aria-label', tr`Copier le lien de ${member.name}`);
        row.append(who, link);
        return row;
      }));
      if (!guests.length) people.append(el('li', tr('Personne pour l’instant. Commencez par inviter.'), 'hint'));
    }
    const draw = state => {
      last = state;
      const { status } = state, busy = ['opening', 'downloading'].includes(status);
      if (busy) waiting(state);
      else if (status === 'publishing') publishing(state);
      else if (status === 'open') run(d.status, () => open(state))();
      else closed(state);
      shown = status;
    };
    const follow = event => draw(event.detail);
    window.addEventListener('internet', follow);
    d.box.addEventListener('close', () => window.removeEventListener('internet', follow));
    run(d.status, async () => { const result = await api('/internet'); ({ canControl } = result); if (!last || result.state.status !== last.status) draw(result.state); else { shown = null; draw(last); } })();
  };

  // --- Joueur : #retour=code ---------------------------------------------------------------------------
  async function returnUI() {
    history.replaceState(null, '', location.pathname); // le code ne reste ni dans l'adresse ni dans l'historique
    const d = dialog(tr('Reprendre votre place'));
    let settled = false;
    d.box.addEventListener('close', () => { if (!settled) endPairing(); });
    const { campaigns = [] } = await api('/campaigns').catch(() => ({}));
    d.body.append(el('p', tr('Ce lien vous rend votre place à la table, avec votre héros. Il ne sert qu’une fois : ce navigateur s’en souviendra ensuite, tant que l’adresse reste la même.')));
    if (campaigns.length) d.body.append(el('p', tr`Ce navigateur a déjà sa place ici : ${campaigns.map(c => c.name).join(', ')}. Continuez seulement si ce lien est bien le vôtre.`, 'notice'));
    const accept = button(tr('Rejoindre la table'), run(d.status, async () => {
      accept.disabled = true;
      try {
        const { roomId, username } = await api('/session/return/claim', 'POST', { code: RETURN_CODE });
        recoveryStore.clear();
        settled = true;
        d.box.close();
        endPairing();
        document.getElementById('roomId').value = roomId;
        document.getElementById('username').value = username || '';
        document.getElementById('campaign-invitation').value = '';
        await sessionReady;
        if (username) document.getElementById('join-form').requestSubmit();
        else document.getElementById('username').focus();
      } finally { accept.disabled = false; }
    }));
    accept.classList.add('btn-primary');
    d.body.append(accept);
    accept.focus();
  }
  if (RETURN_CODE) window.addEventListener('DOMContentLoaded', returnUI);
})();
