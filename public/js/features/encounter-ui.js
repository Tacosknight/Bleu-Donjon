'use strict';

// Préparer une rencontre 5E : choisir des créatures, estimer la difficulté, tout poser d'un coup.
(() => {
  const { el, button, field, dialog, emit, run, viewCenter } = window.VttUI;
  const NAMES = { low: tr('Difficulté faible'), moderate: tr('Difficulté modérée'), high: tr('Difficulté élevée'), beyond: tr('Au-delà du budget « élevée »') };
  const MEANING = {
    low: tr('Un ou deux moments de tension, sans perte probable.'),
    moderate: tr('Peut mal tourner sans soins ; un héros peut tomber.'),
    high: tr('Peut être mortelle pour un ou plusieurs héros.'),
    beyond: tr('Plus dangereuse que tout ce que prévoit le SRD pour ce groupe.')
  };
  const points = number => number.toLocaleString(LANGUAGE);
  const ratingOf = cr => (cr.includes('/') ? 1 / Number(cr.split('/')[1]) : Number(cr));

  // Brouillon gardé tant que la page reste ouverte : on peut fermer, regarder la carte et revenir.
  let draft = { id: null, name: '', chosen: [] };
  let levels = null, readFrom = null, hidden = true;
  const total = () => draft.chosen.reduce((sum, item) => sum + item.count, 0);
  function add(id, count = 1) {
    const known = draft.chosen.find(item => item.id === id), next = (known?.count || 0) + count;
    Encounters.read(known ? draft.chosen.map(item => (item === known ? { id, count: next } : item)) : [...draft.chosen, { id, count }]);
    if (known) known.count = next; else draft.chosen.push({ id, count });
  }
  /** Depuis la page d'une créature. Rend la phrase à afficher. */
  window.encounterAdd = (entry, count) => { add(entry.id, count); return tr`${entry.name} : ${draft.chosen.find(item => item.id === entry.id).count} dans la rencontre en préparation.`; };

  /** Niveau de chaque héros, lu sur sa fiche quand elle en a un. */
  function heroLevels() {
    const heroes = [...charactersCache.values()].filter(Boolean).map(hero => {
      let level = 1;
      try { level = SheetRules.numberOf(SheetRules.templateFor(window.sheetState().templates, hero), hero, 'niveau'); } catch { /* cette fiche n'a pas de niveau */ }
      return { name: hero.name, level: Math.max(1, Math.min(20, level)) };
    });
    return heroes.length ? heroes.slice(0, Encounters.MAX_HEROES) : Array.from({ length: 4 }, () => ({ name: '', level: 1 }));
  }

  /** Niveaux du groupe, à corriger : { node, more }. Les mêmes servent à une rencontre et à un lieu. */
  window.partyEditor = changed => {
    // Les corrections du MJ restent, tant que les fiches n'ont pas changé.
    const sheets = heroLevels(), signature = JSON.stringify(sheets);
    if (signature !== readFrom) { levels = sheets; readFrom = signature; }
    const node = el('div', null, 'stack'), heroes = el('div', null, 'encounter-party');
    function drawParty(focus) {
      heroes.replaceChildren(...levels.map((hero, at) => {
        const box = el('div', null, 'encounter-hero'), name = hero.name || tr`Personnage ${at + 1}`, level = field(tr`${name}, niveau`, 'number');
        Object.assign(level.control, { min: 1, max: 20, value: hero.level });
        level.control.addEventListener('input', () => { const value = Number(level.control.value); if (Number.isInteger(value) && value >= 1 && value <= 20) { hero.level = value; changed(); } });
        level.control.addEventListener('change', () => { level.control.value = hero.level; });
        const remove = button('', () => { levels.splice(at, 1); drawParty(Math.min(at, levels.length - 1)); changed(); });
        remove.innerHTML = Icons.html('close');
        remove.classList.add('btn-icon');
        remove.setAttribute('aria-label', tr`Ne pas compter ${name}`);
        box.append(level.wrapper, remove);
        return box;
      }));
      more.disabled = levels.length >= Encounters.MAX_HEROES;
      if (focus >= 0) heroes.children[focus].querySelector('input').focus();
      else if (focus !== undefined) more.focus();
    }
    const more = button(tr('Ajouter un personnage'), () => { levels.push({ name: '', level: levels.at(-1)?.level || 1 }); drawParty(levels.length - 1); changed(); });
    node.append(heroes, more);
    drawParty();
    return { node, more };
  };
  window.partyLevels = () => (levels || heroLevels()).map(({ level }) => level);
  Object.assign(window, { DIFFICULTY_NAMES: NAMES });

  window.encounterUI = saved => {
    if (CURRENT_ROLE !== 'mj') return;
    if (saved) draft = { id: saved.id, name: saved.name, chosen: structuredClone(saved.creatures) };
    const d = dialog(tr('Préparer une rencontre'));
    d.box.classList.add('dialog-wide', 'encounter');
    const kept = el('div', null, 'stack'), party = el('section', null, 'stack'), chosen = el('section', null, 'stack'), foot = el('section', null, 'stack'), book = el('section', null, 'stack');
    const heading = (node, text) => { const title = el('h3', text); title.id = `encounter-${node}`; return title; };
    const meter = el('div', null, 'encounter-meter'), rows = el('ul', null, 'dialog-list'), hints = el('ul', null, 'encounter-hints'), verdict = el('p', null, 'encounter-verdict');
    verdict.setAttribute('role', 'status');
    let byId = new Map();

    // --- Héros ---
    const group = window.partyEditor(() => review());
    party.append(heading('party', tr('Les héros')), group.node);

    // --- Créatures choisies ---
    const step = (item, delta) => run(d.status, () => {
      d.status.textContent = '';
      if (item.count + delta < 1) draft.chosen.splice(draft.chosen.indexOf(item), 1);
      else if (delta > 0) add(item.id);
      else item.count += delta;
      drawChosen(item.id, delta);
    })();
    function drawChosen(focusId, delta) {
      rows.replaceChildren(...draft.chosen.map(item => {
        const entry = byId.get(item.id), line = el('li', null, 'dialog-row'), text = el('span'), name = entry?.name || tr('Créature inconnue');
        text.append(el('b', name), el('small', entry ? tr`FP ${entry.cr}, ${points(Encounters.xpOf(entry.challenge))} PX chacune` : item.id));
        const less = button('−', () => step(item, -1)), plus = button('+', () => step(item, 1)), count = el('output', String(item.count));
        less.setAttribute('aria-label', item.count > 1 ? tr`${name} : une de moins` : tr`Retirer ${name}`);
        plus.setAttribute('aria-label', tr`${name} : une de plus`);
        count.setAttribute('aria-live', 'off');
        for (const node of [less, plus]) node.classList.add('btn-icon');
        line.dataset.id = item.id;
        line.append(text, less, count, plus);
        return line;
      }));
      if (!draft.chosen.length) rows.append(el('li', tr('Aucune créature. Ajoutez-en depuis la liste.'), 'hint'));
      if (focusId) rows.querySelector(`[data-id="${focusId}"]`)?.querySelectorAll('button')[delta > 0 ? 1 : 0].focus();
      review();
      if (focusId && !draft.chosen.some(item => item.id === focusId)) (place.disabled ? group.more : place).focus();
    }

    // --- Difficulté ---
    function review() {
      const list = levels.map(hero => hero.level), known = draft.chosen.filter(item => byId.has(item.id)), limits = Encounters.budget(list);
      const xp = known.reduce((sum, item) => sum + item.count * Encounters.xpOf(byId.get(item.id).challenge), 0), rate = Encounters.rate(xp, list);
      const text = !draft.chosen.length ? tr('Choisissez des créatures pour estimer la difficulté.') : !list.length ? tr('Ajoutez au moins un héros pour estimer la difficulté.') : !rate ? tr('Ces créatures ne rapportent aucun PX.') : tr`${NAMES[rate]}, ${points(xp)} PX.`;
      if (verdict.dataset.text !== text) { verdict.dataset.text = text; verdict.replaceChildren(el('b', text), rate ? ` ${MEANING[rate]}` : ''); }
      // La jauge s'arrête un peu après « élevée » ; chaque repère est un budget du groupe.
      const scale = Math.max(limits[2] * 1.15, 1), bar = el('div', null, 'encounter-bar'), fill = el('span', null, `encounter-fill is-${rate || 'none'}`);
      fill.style.width = `${Math.min(100, xp / scale * 100)}%`;
      bar.append(fill, ...(list.length ? limits.map(limit => { const mark = el('i'); mark.style.left = `${limit / scale * 100}%`; return mark; }) : []));
      bar.setAttribute('aria-hidden', 'true');
      meter.replaceChildren(bar, ...(list.length ? [el('p', tr`Budget du groupe : faible ${points(limits[0])}, modérée ${points(limits[1])}, élevée ${points(limits[2])} PX.`, 'hint')] : []));
      const top = Math.max(0, ...list), strong = known.filter(item => ratingOf(byId.get(item.id).cr) > top).map(item => byId.get(item.id).name);
      hints.replaceChildren(...[
        list.length && strong.length && tr`Facteur de puissance supérieur au niveau du groupe : ${strong.join(', ')}. Un seul coup peut mettre un héros à terre.`,
        list.length && total() > 2 * list.length && tr('Plus de deux créatures par héros : la chance compte davantage. Préférez des créatures fragiles.'),
        draft.chosen.length > 3 && tr('Plus de trois créatures différentes : beaucoup de fiches à suivre.')
      ].filter(Boolean).map(hint => el('li', hint)));
      place.disabled = save.disabled = !draft.chosen.length;
    }

    // --- Poser et garder ---
    const secret = el('label', null, 'check'), box = el('input'), name = field(tr('Nom de la rencontre'));
    box.type = 'checkbox';
    box.checked = hidden;
    box.addEventListener('change', () => { hidden = box.checked; });
    secret.append(box, el('span', tr('Poser cachée aux joueurs')));
    const place = button(tr('Poser sur la carte'), run(d.status, async () => {
      place.disabled = true;
      try {
        const { tokens } = await emit('encounter:place', { creatures: draft.chosen, hidden, language: LANGUAGE, ...viewCenter() });
        d.status.textContent = `${tr.count(tokens.length, 'pion')} ${hidden ? tr('au centre de la carte, invisibles pour les joueurs. Pour les montrer, sélectionnez le groupe.') : tr('au centre de la carte.')}`;
      } finally { place.disabled = !draft.chosen.length; }
    }));
    place.classList.add('btn-primary');
    name.control.maxLength = 200;
    const save = button(tr('Garder'), run(d.status, async () => {
      const title = name.control.value.trim();
      if (!title) { name.control.focus(); throw new Error(tr('Donnez un nom à la rencontre.')); }
      const { result } = draft.id ? await emit('library:update', { id: draft.id, fields: { name: title, creatures: draft.chosen } }) : await emit('library:create', { type: 'plan', name: title, data: { creatures: draft.chosen } });
      Object.assign(draft, { id: result.id, name: title });
      await drawKept();
      d.status.textContent = tr`« ${title} » est gardée, pour toutes vos campagnes.`;
    }));
    const line = el('div', null, 'line-form'), actions = el('div', null, 'actions');
    line.append(name.wrapper, save);
    actions.append(place, secret);
    foot.append(actions, line);
    chosen.append(heading('chosen', tr('La rencontre')), rows, verdict, meter, hints, foot);

    // --- Rencontres gardées ---
    const load = entry => { draft = entry ? { id: entry.id, name: entry.name, chosen: structuredClone(entry.creatures) } : { id: null, name: '', chosen: [] }; name.control.value = draft.name; d.status.textContent = ''; drawChosen(); drawKept(false); };
    let plans = [];
    async function drawKept(ask = true) {
      if (ask) plans = (await emit('library:list')).result.entries.filter(entry => entry.type === 'plan').sort((a, b) => a.name.localeCompare(b.name, LANGUAGE));
      const list = el('ul', null, 'dialog-list'), set = el('details', null, 'library-add');
      set.open = kept.querySelector('details')?.open || false;
      list.append(...plans.map(entry => {
        const item = el('li', null, 'dialog-row'), text = el('span');
        text.append(el('b', entry.name), el('small', `${tr.count(entry.creatures.reduce((sum, one) => sum + one.count, 0), 'pion')}${entry.id === draft.id ? tr(', ouverte') : ''}`));
        const open = button(tr('Ouvrir'), () => { load(entry); chosen.scrollIntoView({ block: 'nearest' }); });
        const remove = button(tr('Supprimer'), run(d.status, async () => {
          if (!confirm(tr`Supprimer « ${entry.name} », pour toutes vos campagnes ?`)) return;
          await emit('library:delete', { id: entry.id });
          if (draft.id === entry.id) draft.id = null;
          await drawKept();
        }));
        remove.classList.add('btn-danger');
        for (const node of [open, remove]) node.setAttribute('aria-label', tr`${node.textContent} : ${entry.name}`);
        item.append(text, open, remove);
        return item;
      }));
      set.append(el('summary', tr`Rencontres gardées (${plans.length})`), list);
      kept.replaceChildren(...(plans.length ? [set] : []), ...(draft.id ? [button(tr('Nouvelle rencontre'), () => load(null))] : []));
    }

    const left = el('div', null, 'stack encounter-plan');
    left.append(kept, party, chosen);
    const split = el('div', null, 'encounter-split');
    split.append(left, book);
    d.body.append(split);
    name.control.value = draft.name;
    book.append(heading('book', tr('Créatures 5E')), el('p', tr('Chargement…'), 'hint'));
    drawChosen();
    run(d.status, async () => {
      const [picker] = await Promise.all([window.srdCreatures(entry => run(d.status, () => { add(entry.id); d.status.textContent = tr`Ajout : ${entry.name}. ${tr.count(total(), 'pion')} en tout.`; drawChosen(); })()), drawKept()]);
      ({ byId } = picker);
      book.lastChild.replaceWith(picker.node);
      drawChosen();
    })();
  };

  const book = [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Contenu 5E'));
  const entry = button(tr('Préparer une rencontre'), () => window.encounterUI());
  entry.className = 'menu-item';
  book.after(entry);
})();
