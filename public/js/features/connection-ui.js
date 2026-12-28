'use strict';

// Invitations et diagnostic de connexion, pour le MJ comme pour qui le rejoint.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;

  // --- Invitation ----------------------------------------------------------------
  const KINDS = [['player', tr('Un joueur')], ['mj', tr('Un co-MJ, avec tous les droits de jeu')], ['observer', tr('Un observateur, qui regarde et écrit')], ['screen', tr('Un écran de table')]];
  const onLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  /** Adresse à mettre dans un lien : celle de la page, ou sur le PC du serveur celles du réseau. */
  const addressPicker = onChange => {
    const { wrapper, control } = selectField(tr('Adresse du serveur'), []);
    const none = el('p', tr('Aucune adresse réseau détectée : ce lien ne fonctionne que sur cet ordinateur.'), 'hint hidden');
    wrapper.classList.add('hidden');
    const picker = {
      wrapper, none,
      get value() { return control.value; },
      offer(value) {
        if (![...control.options].some(option => option.value === value)) {
          const option = el('option', value);
          option.value = value;
          control.append(option);
        }
        control.value = value;
        wrapper.classList.toggle('hidden', control.options.length < 2);
      },
      /** `internet` : adresse ouverte sur Internet, proposée d'abord pour une invitation. */
      fill(origins, internet, first = true) {
        if (picker.value) return;
        const near = onLocalhost && origins?.length ? origins : [location.origin];
        const known = !internet ? near : first ? [internet, ...near] : [...near, internet];
        [...new Set(known)].forEach(picker.offer);
        picker.offer(known[0]);
        none.classList.toggle('hidden', !onLocalhost || Boolean(internet) || Boolean(origins?.length));
      }
    };
    control.addEventListener('change', onChange);
    return picker;
  };
  window.VttUI.addressPicker = addressPicker;

  window.inviteUI = (kind = 'player') => {
    const d = dialog(tr('Invitation'));
    let code = '';
    const role = selectField(tr('Pour'), KINDS.filter(([value]) => value !== 'mj' || amOwner));
    role.control.value = kind;
    const link = field(tr('Lien d’invitation')), codeField = field(tr('Code d’invitation'));
    link.control.readOnly = codeField.control.readOnly = true;
    const address = addressPicker(() => { verdict.textContent = ''; draw(); });
    const verdict = el('p', '', 'verdict');
    verdict.setAttribute('role', 'status');

    const draw = () => {
      const secret = role.control.value === 'screen' ? { ecran: CURRENT_ROOM, invitation: code } : { campagne: CURRENT_ROOM, invitation: code };
      link.control.value = `${address.value}/#${new URLSearchParams(secret)}`;
      codeField.control.value = code;
      codeField.wrapper.classList.toggle('hidden', role.control.value === 'screen');
    };
    const invite = run(d.status, async () => {
      const response = await emit('room:invite', { as: role.control.value, replaces: code || undefined });
      window.guideDone('invite');
      ({ code } = response);
      address.fill(response.origins, response.internet);
      draw();
      if (!d.body.children.length) d.body.append(...content); // rien à copier avant d'avoir un code
    });
    role.control.addEventListener('change', invite);

    const say = result => {
      verdict.textContent = `${result.reachable ? tr('Adresse valable') : tr('Adresse inutilisable')}. ${tr.server(result.message)}`;
      verdict.classList.toggle('is-error', !result.reachable);
    };
    const check = value => run(d.status, async () => {
      verdict.classList.remove('is-error');
      verdict.textContent = tr`Test de ${value()}`;
      const { result } = await emit('room:check_link', { address: value() });
      say(result);
      if (result.reachable) { address.offer(result.origin); draw(); }
    });
    const other = field(tr('Autre adresse : tunnel ou nom de domaine'));
    other.control.placeholder = 'https://ma-table.exemple.fr';
    other.control.inputMode = 'url';
    const otherRow = el('div', null, 'line-form');
    otherRow.append(other.wrapper, button(tr('Tester'), () => { if (other.control.value.trim()) check(() => other.control.value.trim())(); }));

    const actions = el('div', null, 'actions');
    actions.append(button(tr('Copier le lien'), async () => {
      link.control.select();
      // navigator.clipboard est absent en HTTP hors localhost.
      let copied = false;
      try { await navigator.clipboard.writeText(link.control.value); copied = true; } catch { copied = document.execCommand('copy'); }
      d.status.textContent = copied ? tr('Lien copié.') : tr('Copie impossible : sélectionnez le lien et copiez-le.');
    }), button(tr('Tester ce lien'), check(() => address.value)));
    actions.firstChild.classList.add('btn-primary');
    const content = [role.wrapper, el('p', tr('Transmettez ce lien par un canal privé. Il sert une seule fois et expire dans 24 heures.')),
      address.wrapper, address.none, link.wrapper, actions, codeField.wrapper, el('h3', tr('Jouer par Internet')), button(tr('Ouvrir ou voir l’accès par Internet'), () => { d.box.close(); window.internetUI(); }), otherRow, verdict,
      el('p', tr('Le test part du serveur : il confirme que l’adresse mène à votre table, pas que le réseau de l’invité l’y autorise.'), 'hint')];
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
    const timer = setTimeout(() => end(new Error(tr('délai dépassé'))), 9000);
    probe.once('connect', () => end(null));
    probe.once('connect_error', end);
  });
  /** Chaque étape rend sa réussite, ou lève une erreur dont le message dit quoi faire. */
  const STEPS = [
    [tr('Serveur'), async () => {
      let result;
      try { result = await timed('/api/health'); }
      catch (error) {
        if (!navigator.onLine) throw new Error(tr('Cet appareil n’a pas de réseau.'));
        throw new Error(error.name === 'TimeoutError' ? tr('Aucune réponse. Le serveur est arrêté, ou un pare-feu bloque le passage.') : tr('Injoignable. Demandez au MJ si le serveur tourne et si le lien est toujours le bon.'));
      }
      if (result.body?.status !== 'ok') throw new Error(tr('Cette adresse répond, mais ce n’est pas une table Bleu Donjon.'));
      const times = [];
      for (let i = 0; i < 4; i++) { times.push((await timed('/api/health')).ms); await pause(60); }
      const ms = times.sort((a, b) => a - b)[1];
      return tr`Joint en ${ms} ms${ms > 250 ? tr(' : les déplacements paraîtront lents') : ''}.`;
    }],
    [tr('Adresse'), async () => {
      const { response, body } = await timed('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (response.status === 403) throw new Error(tr`Le serveur refuse cette adresse. Le MJ doit ajouter ${location.origin} à ALLOWED_ORIGINS, puis redémarrer.`);
      if (response.status === 429) throw new Error(tr('Trop d’essais. Patientez une minute.'));
      if (!body?.success) throw new Error(tr('Le serveur a rencontré une erreur. Prévenez le MJ.'));
      return tr('Acceptée par le serveur.');
    }],
    [tr('Identité'), async () => {
      const { body } = await timed('/api/session');
      if (!body?.authenticated) throw new Error(location.protocol === 'http:' && !onLocalhost ? tr('Le navigateur ne garde pas le cookie. Autorisez les cookies ; si le MJ a mis SECURE_COOKIES=true, il faut une adresse en https://.') : tr('Le navigateur ne garde pas le cookie de cette page. Autorisez les cookies pour ce site.'));
      return tr('Reconnue.');
    }],
    [tr('Temps réel'), async () => {
      if (!await tryLive(['websocket'])) return tr('Connexion directe ouverte.');
      const error = await tryLive(['polling']);
      if (!error) return tr('WebSocket bloqué par le réseau ou le relais : la table fonctionne, mais moins vite.');
      throw new Error(tr('La page s’affiche, mais la connexion en direct est coupée. Un antivirus, un proxy ou le tunnel bloque sans doute /socket.io.'));
    }]
  ];
  document.getElementById('btn-test-connection').addEventListener('click', () => {
    const d = dialog(tr('Test de connexion'));
    const list = el('ul', null, 'dialog-list checks');
    d.body.append(list);
    (async () => {
      for (const [name, step] of STEPS) {
        const row = el('li'), text = el('span', tr('En cours'));
        row.append(el('b', name), text);
        list.append(row);
        try { text.textContent = await step(); row.className = 'is-ok'; }
        catch (error) {
          text.textContent = error.message;
          row.className = 'is-error';
          d.status.textContent = tr('Connexion impossible en l’état.');
          return;
        }
      }
      d.status.textContent = tr('Tout fonctionne : vous pouvez rejoindre la table.');
    })();
  });
})();
