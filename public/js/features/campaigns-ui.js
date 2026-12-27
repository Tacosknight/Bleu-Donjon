'use strict';

// Campagnes : liste d'accueil, archives, sauvegardes, participants et avis de version.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run } = window.VttUI;
  const when = value => new Date(value).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  const megabytes = bytes => tr`${(bytes / 1048576).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} Mo`;
  const danger = node => { node.classList.add('btn-danger'); return node; };

  async function api(path, options = {}) {
    let response;
    try { response = await fetch(`/api${path}`, { credentials: 'same-origin', ...options }); }
    catch { throw new Error(tr('Le serveur ne répond pas.')); }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) throw new Error(tr.server(result?.error) || tr('Action impossible.'));
    return result;
  }
  const sendArchive = (query, control) => {
    const file = control.files[0];
    if (!file) throw new Error(tr('Choisissez le fichier de l’archive.'));
    const body = new FormData();
    body.append('file', file);
    return api(`/campaigns/import?${new URLSearchParams(query)}`, { method: 'POST', body });
  };
  const archiveField = () => {
    const input = field(tr('Archive (.zip, ou ancien export .json)'), 'file');
    input.control.accept = '.zip,.json,application/zip,application/json';
    return input;
  };
  const missingText = count => count ? tr` ${count} fichier${count > 1 ? 's' : ''} absent${count > 1 ? 's' : ''} de l’archive.` : '';

  // --- Accueil ---------------------------------------------------------------
  const home = document.getElementById('my-campaigns');
  const openCampaign = campaign => {
    document.getElementById('roomId').value = campaign.name;
    document.getElementById('campaign-invitation').value = '';
    const create = document.getElementById('campaign-create');
    create.checked = false;
    create.dispatchEvent(new Event('change'));
    const username = document.getElementById('username');
    if (!username.value.trim()) username.value = campaign.username || '';
    if (username.value.trim()) document.getElementById('join-form').requestSubmit();
    else { username.focus(); document.getElementById('lobby-status').textContent = tr('Choisissez votre pseudo.'); }
  };
  const deleteCampaign = campaign => {
    const d = dialog(tr`Supprimer « ${campaign.name} »`);
    const name = field(tr('Recopiez le nom de la campagne'));
    d.body.append(el('p', tr('Les participants quittent la table et la campagne va dans la corbeille. Vous pouvez la reprendre depuis cet écran pendant 30 jours ; elle est ensuite effacée avec ses images.')), name.wrapper, danger(button(tr('Supprimer la campagne'), run(d.status, async () => {
      if (name.control.value.trim() !== campaign.name) throw new Error(tr('Le nom ne correspond pas.'));
      await api(`/campaigns?${new URLSearchParams({ roomId: campaign.name })}`, { method: 'DELETE' });
      d.box.close();
      await refreshHome();
    }))));
    name.control.focus();
  };
  async function refreshHome() {
    let campaigns = [], deleted = [];
    try { await sessionReady; ({ campaigns, deleted } = await api('/campaigns')); } catch { /* l'accueil reste utilisable sans la liste */ }
    home.replaceChildren();
    if (!campaigns.length && !deleted.length) return;
    home.append(el('h2', tr('Vos tables')));
    const list = el('ul', null, 'campaigns');
    for (const campaign of campaigns) {
      const row = el('li');
      const open = button('', () => openCampaign(campaign));
      open.className = 'campaign-open';
      const players = campaign.role === 'mj' ? tr`${campaign.owner ? tr('MJ') : tr('Co-MJ')}, ${campaign.players} joueur${campaign.players > 1 ? 's' : ''}` : ROLE_LABELS[campaign.role] || tr('Joueur');
      open.append(el('b', campaign.name), el('span', `${players}${campaign.savedAt ? `, ${when(campaign.savedAt)}` : ''}`));
      row.append(open);
      if (campaign.owner) {
        const remove = button(tr('Supprimer'), () => deleteCampaign(campaign));
        remove.className = 'link';
        remove.setAttribute('aria-label', tr`Supprimer ${campaign.name}`);
        row.append(remove);
      }
      list.append(row);
    }
    for (const item of deleted) {
      const row = el('li', null, 'is-deleted');
      const text = el('div', null, 'campaign-open');
      text.append(el('b', item.name), el('span', tr`Dans la corbeille jusqu’au ${new Date(item.expiresAt).toLocaleDateString(LOCALE)}`));
      const restore = button(tr('Reprendre'), async () => {
        try { await api('/campaigns/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: item.key }) }); await refreshHome(); }
        catch (error) { notify(error.message); }
      });
      restore.className = 'link';
      restore.setAttribute('aria-label', tr`Reprendre ${item.name}`);
      row.append(text, restore);
      list.append(row);
    }
    home.append(list);
  }
  window.refreshHomeCampaigns = refreshHome;
  refreshHome();

  document.getElementById('btn-restore-archive').addEventListener('click', () => {
    const d = dialog(tr('Restaurer une archive'));
    const name = field(tr('Nom de la nouvelle campagne')), file = archiveField();
    name.control.maxLength = 80;
    file.control.addEventListener('change', () => {
      // « Nom 2027-01-31.zip » : proposer le nom sans la date.
      if (!name.control.value) name.control.value = (file.control.files[0]?.name || '').replace(/\.(zip|json)$/i, '').replace(/ \d{4}-\d\d-\d\d.*$/, '').replace(/[^\p{L}\p{N}_ -]+/gu, ' ').trim();
    });
    d.body.append(el('p', tr('Crée une campagne dont vous serez le MJ. Invitez ensuite les joueurs, puis confiez-leur leur héros dans Campagne, Participants.')), file.wrapper, name.wrapper, button(tr('Restaurer'), run(d.status, async () => {
      if (!name.control.value.trim()) throw new Error(tr('Donnez un nom à la campagne.'));
      d.status.textContent = tr('Envoi de l’archive');
      const result = await sendArchive({ name: name.control.value.trim() }, file.control);
      await refreshHome();
      d.body.replaceChildren(el('p', tr`« ${result.name} » est prête.${missingText(result.missing)}`));
      d.status.textContent = '';
    })));
  });

  // --- Menu Campagne -----------------------------------------------------------
  function savesUI() {
    const d = dialog(tr('Sauvegardes'));
    const name = field(tr('Nom du point de sauvegarde'));
    name.control.maxLength = 200;
    const points = el('div', null, 'dialog-list'), automatic = el('div', null, 'dialog-list');
    const restoreButton = (label, event, data) => button(tr('Restaurer'), run(d.status, async () => {
      if (!confirm(tr`Revenir à « ${label} » ? L’état actuel est d’abord gardé comme point de sauvegarde.`)) return;
      await emit(event, data);
      await refresh();
      d.status.textContent = tr('Restauration effectuée.');
    }));
    const refresh = async () => {
      const [{ result: snapshots }, { result: backups }] = await Promise.all([emit('room:snapshot:list'), emit('room:backup:list')]);
      points.replaceChildren(...snapshots.slice().reverse().map(item => {
        const row = el('div', null, 'dialog-row');
        row.append(el('span', `${item.name}, ${when(item.createdAt)}`), restoreButton(item.name, 'room:snapshot:restore', { snapshotId: item.id }), button(tr('Supprimer'), run(d.status, async () => {
          if (!confirm(tr`Supprimer « ${item.name} » ?`)) return;
          await emit('room:snapshot:delete', { snapshotId: item.id });
          await refresh();
        })));
        return row;
      }));
      if (!snapshots.length) points.append(el('p', tr('Aucun point de sauvegarde.'), 'hint'));
      automatic.replaceChildren(...backups.map(item => {
        const row = el('div', null, 'dialog-row');
        row.append(el('span', when(item.createdAt)), restoreButton(when(item.createdAt), 'room:backup:restore', { backupId: item.id }));
        return row;
      }));
      if (!backups.length) automatic.append(el('p', tr('La première apparaît après quelques minutes de jeu.'), 'hint'));
    };
    d.body.append(name.wrapper, button(tr('Créer un point'), run(d.status, async () => {
      if (!name.control.value.trim()) throw new Error(tr('Indiquez un nom.'));
      await emit('room:snapshot:create', { name: name.control.value.trim() });
      name.control.value = '';
      await refresh();
    })), points, el('h3', tr('Copies automatiques')), el('p', tr('Toutes les dix minutes de jeu, puis espacées avec le temps, jusqu’à six mois.'), 'hint'), automatic);
    run(d.status, refresh)();
  }

  function membersUI() {
    const d = dialog(tr('Participants'));
    const list = el('div', null, 'dialog-list'), foot = el('div', null, 'stack');
    const heroList = el('div', null, 'dialog-list');
    let media;
    const act = (event, data) => run(d.status, async () => draw(await emit(event, data())));
    const memberRow = (member, heroes, owned) => {
      const row = el('div', null, 'dialog-row member');
      const who = el('span');
      who.append(el('b', member.name), el('small', `${member.owner ? tr('MJ, propriétaire') : member.role === 'mj' ? tr('Co-MJ') : ROLE_LABELS[member.role]}${member.connected ? tr(', à la table') : ''}`));
      row.append(who);
      if (member.role === 'player' && heroes.length) {
        const box = el('details', null, 'hero-picks');
        const mine = heroes.filter(h => member.characterIds.includes(h.id));
        const summary = el('summary', mine.length ? mine.map(h => h.name).join(', ') : tr('Aucun héros'));
        summary.setAttribute('aria-label', tr`Héros de ${member.name}`);
        box.append(summary);
        box.open = opened === member.memberId;
        box.addEventListener('toggle', () => { if (box.open) opened = member.memberId; else if (opened === member.memberId) opened = null; });
        for (const hero of heroes) {
          const label = el('label', null, 'check'), pick = document.createElement('input');
          pick.type = 'checkbox';
          pick.checked = member.characterIds.includes(hero.id);
          pick.addEventListener('change', act('room:assign', () => ({ memberId: member.memberId, characterIds: pick.checked ? [...member.characterIds, hero.id] : member.characterIds.filter(id => id !== hero.id) })));
          const holder = owned.get(hero.id);
          label.append(pick, el('span', hero.name + (holder && holder !== member ? tr` (à ${holder.name})` : '')));
          box.append(label);
        }
        row.append(box);
      }
      if (!member.owner && amOwner) {
        const role = selectField(tr('Rôle'), [['player', tr('Joueur')], ['mj', tr('Co-MJ')], ['observer', tr('Observateur')], ['screen', tr('Écran de table')]]);
        role.control.value = member.role;
        role.control.setAttribute('aria-label', tr`Rôle de ${member.name}`);
        role.control.addEventListener('change', run(d.status, async () => {
          const next = role.control.value;
          role.control.value = member.role;
          if (next === 'mj' && !confirm(tr`Faire de ${member.name} un co-MJ ? Cette personne verra tous vos secrets et pourra tout modifier, sauf les rôles et la suppression de la campagne.`)) return;
          draw(await emit('room:set_role', { memberId: member.memberId, as: next }));
        }));
        row.append(role.wrapper);
      }
      if (!member.owner && (amOwner || member.role !== 'mj')) {
        const remove = danger(button(tr('Retirer'), run(d.status, async () => {
          if (!confirm(tr`Retirer ${member.name} de la campagne ? Ses héros restent et pourront être confiés à quelqu’un d’autre.`)) return;
          draw(await emit('room:revoke', { memberId: member.memberId }));
        })));
        remove.setAttribute('aria-label', tr`Retirer ${member.name}`);
        row.append(remove);
      }
      return row;
    };
    let opened = null;
    const draw = result => {
      const { members, heroes, pendingInvites } = result;
      media = result.media || media;
      const owned = new Map(members.flatMap(m => m.characterIds.map(id => [id, m])));
      list.replaceChildren(...members.map(member => memberRow(member, heroes, owned)));
      heroList.replaceChildren(...heroes.map(hero => {
        const row = el('div', null, 'dialog-row member'), who = el('span');
        who.append(el('b', hero.name), el('small', owned.has(hero.id) ? tr`Joué par ${owned.get(hero.id).name}` : tr('Sans joueur')));
        const remove = danger(button(tr('Supprimer'), run(d.status, async () => {
          if (!confirm(tr`Supprimer ${hero.name}, sa fiche et ses pions ? L’état actuel est d’abord gardé comme point de sauvegarde.`)) return;
          await emit('char:delete', { slot: hero.slot });
          draw(await emit('room:members:list'));
        })));
        remove.setAttribute('aria-label', tr`Supprimer ${hero.name}`);
        row.append(who, remove);
        return row;
      }));
      if (!heroes.length) heroList.append(el('p', tr('Aucun héros pour l’instant.'), 'hint'));
      foot.replaceChildren();
      if (pendingInvites) {
        const row = el('div', null, 'dialog-row');
        row.append(el('span', tr`${pendingInvites} invitation${pendingInvites > 1 ? 's' : ''} en attente`), button(tr('Annuler'), run(d.status, async () => draw(await emit('room:revoke', { invitations: true })))));
        foot.append(row);
      }
      if (media) foot.append(el('p', tr`Images et sons de la campagne : ${megabytes(media.used)} sur ${megabytes(media.quota)}.`, 'hint'));
    };
    d.body.append(list, foot, el('h3', tr('Héros')), heroList);
    run(d.status, async () => draw(await emit('room:members:list')))();
  }

  function exportUI() {
    const d = dialog(tr('Exporter la campagne'));
    d.body.append(el('p', tr('L’archive contient les scènes, héros, indices, réglages et images. Le chat, les participants et les sauvegardes n’y sont pas. Votre bibliothèque, commune à toutes vos campagnes, s’exporte depuis sa propre fenêtre.')));
    const link = el('a', tr('Télécharger l’archive'), 'btn');
    link.href = `/api/campaigns/archive?${new URLSearchParams({ roomId: CURRENT_ROOM })}`;
    link.download = '';
    d.body.append(link);
  }
  function importUI() {
    const d = dialog(tr('Importer une campagne'));
    const file = archiveField();
    d.body.append(el('p', tr('L’archive remplace la partie actuelle, gardée comme point de sauvegarde. Les modèles de sa bibliothèque s’ajoutent aux vôtres.')), file.wrapper, button(tr('Importer et remplacer'), run(d.status, async () => {
      if (!file.control.files[0]) throw new Error(tr('Choisissez le fichier de l’archive.'));
      if (!confirm(tr('Remplacer la partie actuelle par cette archive ?'))) return;
      d.status.textContent = tr('Envoi de l’archive');
      const { missing } = await sendArchive({ roomId: CURRENT_ROOM }, file.control);
      d.status.textContent = tr`Campagne importée.${missingText(missing)}`;
    })));
  }
  function clearChatUI() {
    const d = dialog(tr('Effacer les messages'));
    d.body.append(el('p', tr('Tous les messages et jets de la table disparaissent pour tout le monde, sans retour possible.')), danger(button(tr('Effacer les messages'), run(d.status, async () => { await emit('chat:clear'); d.box.close(); }))));
  }

  const menu = document.getElementById('campaign-menu-items');
  const entry = (text, action, cls = '') => { const node = button(text, action); node.className = `menu-item ${cls}`; return node; };
  const invite = [...menu.querySelectorAll('.menu-item')].find(node => node.textContent === tr('Inviter'));
  invite.after(entry(tr('Participants'), membersUI), entry(tr('Sauvegardes'), savesUI));
  menu.append(document.createElement('hr'), entry(tr('Exporter'), exportUI), entry(tr('Importer'), importUI), entry(tr('Effacer les messages'), clearChatUI, 'is-danger'));
  const version = el('p', null, 'menu-note');
  menu.append(version);
  sessionReady.then(() => api('/version')).then(({ version: current, latest }) => {
    version.textContent = tr`Version ${current}`;
    if (!latest) return;
    const link = el('a', tr`Version ${latest.version} disponible`);
    link.href = latest.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    version.append(document.createElement('br'), link);
  }).catch(() => {});

  // --- Messages précédents ----------------------------------------------------
  const older = button(tr('Messages précédents'), () => loadPage());
  older.className = 'link log-older';
  let oldest = null, loading = false;
  async function loadPage({ reset = false } = {}) {
    if (loading && !reset) return;
    loading = true;
    try {
      const { entries, more } = await ask('chat:history', reset ? {} : { before: oldest });
      const nodes = entries.map(({ event, message }) => event === 'dice:result' ? diceEntry(message) : chatEntry(message));
      if (reset) tableLog.replaceChildren();
      const height = tableLog.scrollHeight;
      older.remove();
      tableLog.prepend(...(more ? [older] : []), ...nodes);
      if (entries.length) oldest = entries[0].message.seq;
      if (reset) {
        if (!entries.length) tableLog.append(el('p', tr('Les messages et les jets de dés de la table s’affichent ici.'), 'log-empty'));
        scrollChatToBottom();
      } else tableLog.scrollTop += tableLog.scrollHeight - height;
    } catch (error) { if (!reset) notify(error.message); }
    finally { loading = false; }
  }
  window.loadChatHistory = () => loadPage({ reset: true });

  /** Longue partie : les plus anciens quittent l'écran, mais restent à portée du bouton. */
  const MAX_SHOWN = 300;
  window.trimChatLog = () => {
    const shown = tableLog.querySelectorAll('[data-seq]');
    if (shown.length <= MAX_SHOWN || tableLog.scrollTop + tableLog.clientHeight < tableLog.scrollHeight - 200) return;
    for (const node of [...shown].slice(0, shown.length - MAX_SHOWN)) node.remove();
    oldest = Number(tableLog.querySelector('[data-seq]').dataset.seq);
    tableLog.prepend(older);
  };
  socket.on('chat:cleared', () => loadPage({ reset: true }));
})();
