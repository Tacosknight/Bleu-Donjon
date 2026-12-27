'use strict';

// Invitations et diagnostic de connexion, pour le MJ comme pour qui le rejoint.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;

  // --- Invitation ----------------------------------------------------------------
  const KINDS = [['player', 'Un joueur'], ['mj', 'Un co-MJ, avec tous les droits de jeu'], ['observer', 'Un observateur, qui regarde et écrit'], ['screen', 'Un écran de table']];
  const onLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  window.inviteUI = (kind = 'player') => {
    const d = dialog('Invitation');
    let code = '', origin = '';
    const role = selectField('Pour', KINDS.filter(([value]) => value !== 'mj' || amOwner));
    role.control.value = kind;
    const link = field('Lien d’invitation'), codeField = field('Code d’invitation');
    link.control.readOnly = codeField.control.readOnly = true;
    const address = selectField('Adresse du serveur', []);
    const noAddress = el('p', 'Aucune adresse réseau détectée : ce lien ne fonctionne que sur cet ordinateur.', 'hint');
    const verdict = el('p', '', 'verdict');
    verdict.setAttribute('role', 'status');

    const draw = () => {
      const secret = role.control.value === 'screen' ? { ecran: CURRENT_ROOM, invitation: code } : { campagne: CURRENT_ROOM, invitation: code };
      link.control.value = `${origin}/#${new URLSearchParams(secret)}`;
      codeField.control.value = code;
      codeField.wrapper.classList.toggle('hidden', role.control.value === 'screen');
    };
    const offer = value => {
      if (![...address.control.options].some(option => option.value === value)) {
        const option = el('option', value);
        option.value = value;
        address.control.append(option);
      }
      address.control.value = origin = value;
      address.wrapper.classList.toggle('hidden', address.control.options.length < 2);
    };
    const invite = run(d.status, async () => {
      const response = await emit('room:invite', { as: role.control.value, replaces: code || undefined });
      ({ code } = response);
      if (!origin) {
        const origins = onLocalhost && response.origins?.length ? response.origins : [location.origin];
        origins.forEach(offer);
        offer(origins[0]);
        noAddress.classList.toggle('hidden', !onLocalhost || Boolean(response.origins?.length));
      }
      draw();
      if (!d.body.children.length) d.body.append(...content); // rien à copier avant d'avoir un code
    });
    role.control.addEventListener('change', invite);
    address.control.addEventListener('change', () => { origin = address.control.value; verdict.textContent = ''; draw(); });

    const say = result => {
      verdict.textContent = `${result.reachable ? 'Adresse valable' : 'Adresse inutilisable'}. ${result.message}`;
      verdict.classList.toggle('is-error', !result.reachable);
    };
    const check = value => run(d.status, async () => {
      verdict.classList.remove('is-error');
      verdict.textContent = `Test de ${value()}`;
      const { result } = await emit('room:check_link', { address: value() });
      say(result);
      if (result.reachable) { offer(result.origin); draw(); }
    });
    const other = field('Autre adresse : tunnel ou nom de domaine');
    other.control.placeholder = 'https://ma-table.exemple.fr';
    other.control.inputMode = 'url';
    const otherRow = el('div', null, 'line-form');
    otherRow.append(other.wrapper, button('Tester', () => { if (other.control.value.trim()) check(() => other.control.value.trim())(); }));

    const actions = el('div', null, 'actions');
    actions.append(button('Copier le lien', async () => {
      link.control.select();
      // navigator.clipboard est absent en HTTP hors localhost.
      let copied = false;
      try { await navigator.clipboard.writeText(link.control.value); copied = true; } catch { copied = document.execCommand('copy'); }
      d.status.textContent = copied ? 'Lien copié.' : 'Copie impossible : sélectionnez le lien et copiez-le.';
    }), button('Tester ce lien', check(() => origin)));
    actions.firstChild.classList.add('btn-primary');
    noAddress.classList.add('hidden');
    address.wrapper.classList.add('hidden');
    const content = [role.wrapper, el('p', 'Transmettez ce lien par un canal privé. Il sert une seule fois et expire dans 24 heures.'),
      address.wrapper, noAddress, link.wrapper, actions, codeField.wrapper, el('h3', 'Jouer par Internet'), otherRow, verdict,
      el('p', 'Le test part du serveur : il confirme que l’adresse mène à votre table, pas que le réseau de l’invité l’y autorise.', 'hint')];
    invite();
  };

  // --- Test côté invité --------------------------------------------------------------
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const timed = async (url, options) => {
    const start = performance.now();
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
    return { response, body: await response.json().catch(() => null), ms: Math.round(performance.now() - start) };
  };
  /** Ouvre une connexion d'essai, à part de celle de la table. */
  const tryLive = transports => new Promise(resolve => {
    const probe = io({ transports, forceNew: true, reconnection: false, timeout: 8000 });
    const end = error => { clearTimeout(timer); probe.disconnect(); resolve(error); };
    const timer = setTimeout(() => end(new Error('délai dépassé')), 9000);
    probe.once('connect', () => end(null));
    probe.once('connect_error', end);
  });
  /** Chaque étape rend sa réussite, ou lève une erreur dont le message dit quoi faire. */
  const STEPS = [
    ['Serveur', async () => {
      let result;
      try { result = await timed('/api/health'); }
      catch (error) {
        if (!navigator.onLine) throw new Error('Cet appareil n’a pas de réseau.');
        throw new Error(error.name === 'TimeoutError' ? 'Aucune réponse. Le serveur est arrêté, ou un pare-feu bloque le passage.' : 'Injoignable. Demandez au MJ si le serveur tourne et si le lien est toujours le bon.');
      }
      if (result.body?.status !== 'ok') throw new Error('Cette adresse répond, mais ce n’est pas une table Foundry Lite.');
      const times = [];
      for (let i = 0; i < 4; i++) { times.push((await timed('/api/health')).ms); await pause(60); }
      const ms = times.sort((a, b) => a - b)[1];
      return `Joint en ${ms} ms${ms > 250 ? ' : les déplacements paraîtront lents' : ''}.`;
    }],
    ['Adresse', async () => {
      const { response, body } = await timed('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (response.status === 403) throw new Error(`Le serveur refuse cette adresse. Le MJ doit ajouter ${location.origin} à ALLOWED_ORIGINS, puis redémarrer.`);
      if (response.status === 429) throw new Error('Trop d’essais. Patientez une minute.');
      if (!body?.success) throw new Error('Le serveur a rencontré une erreur. Prévenez le MJ.');
      return 'Acceptée par le serveur.';
    }],
    ['Identité', async () => {
      const { body } = await timed('/api/session');
      if (!body?.authenticated) throw new Error(location.protocol === 'http:' && !onLocalhost ? 'Le navigateur ne garde pas le cookie. Autorisez les cookies ; si le MJ a mis SECURE_COOKIES=true, il faut une adresse en https://.' : 'Le navigateur ne garde pas le cookie de cette page. Autorisez les cookies pour ce site.');
      return 'Reconnue.';
    }],
    ['Temps réel', async () => {
      if (!await tryLive(['websocket'])) return 'Connexion directe ouverte.';
      const error = await tryLive(['polling']);
      if (!error) return 'WebSocket bloqué par le réseau ou le relais : la table fonctionne, mais moins vite.';
      throw new Error('La page s’affiche, mais la connexion en direct est coupée. Un antivirus, un proxy ou le tunnel bloque sans doute /socket.io.');
    }]
  ];
  document.getElementById('btn-test-connection').addEventListener('click', () => {
    const d = dialog('Test de connexion');
    const list = el('ul', null, 'dialog-list checks');
    d.body.append(list);
    (async () => {
      for (const [name, step] of STEPS) {
        const row = el('li'), text = el('span', 'En cours');
        row.append(el('b', name), text);
        list.append(row);
        try { text.textContent = await step(); row.className = 'is-ok'; }
        catch (error) {
          text.textContent = error.message;
          row.className = 'is-error';
          d.status.textContent = 'Connexion impossible en l’état.';
          return;
        }
      }
      d.status.textContent = 'Tout fonctionne : vous pouvez rejoindre la table.';
    })();
  });
})();
