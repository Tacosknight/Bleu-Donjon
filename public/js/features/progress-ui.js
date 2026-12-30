'use strict';

// Fin de combat et repos : PX à partager, niveaux à donner, repos court et long. Tout part du MJ.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const inCombat = () => Boolean(tacticalMapState.currentTurn);
  const fallen = () => (CURRENT_ROLE === 'mj' && tacticalMapState.fallen) || [];
  const heroes = () => [...charactersCache.values()].filter(hero => hero?.created).sort((a, b) => a.slot - b.slot)
    .map(hero => ({ hero, state: Progress.read(SheetRules.templateFor(window.sheetState().templates, hero), hero) }));
  const onScene = ({ hero }) => (tacticalMapState.tokens || []).some(token => token.type === 'player' && token.slot === hero.slot);
  /** Héros à qui donner des PX : ceux de la scène, sinon tous ceux dont la fiche en a. */
  const earners = () => { const able = heroes().filter(({ state }) => state.xp !== null), here = able.filter(onScene); return here.length ? here : able; };
  const totalOf = list => Math.min(Progress.MAX_XP, list.reduce((sum, { xp }) => sum + xp, 0));
  /** « Bandit × 2, Loup », dans l'ordre des chutes. */
  const sayFoes = list => { const count = new Map(); for (const { name } of list) count.set(name, (count.get(name) || 0) + 1); return [...count].map(([name, times]) => (times > 1 ? `${name} × ${times}` : name)).join(', '); };
  const names = list => list.map(({ hero }) => hero.name).join(', ');
  const number = value => value.toLocaleString(LANGUAGE);
  const share = (total, list) => emit('xp:share', { total, slots: list.map(({ hero }) => hero.slot), ids: fallen().map(({ id }) => id) });

  // --- Panneau du MJ : bilan et niveaux atteints ----------------------------------------------------
  const boards = [], later = new Set();
  const lateKey = ({ hero, state }) => `${CURRENT_ROOM}|${hero.id ?? hero.slot}|${state.level}`;
  const due = () => (CURRENT_ROLE === 'mj' && !inCombat() ? heroes().filter(item => item.state.due && !later.has(lateKey(item))) : []);
  const tally = () => (!inCombat() && fallen().length && earners().length ? fallen() : []);
  const act = (text, label, action, look) => { const made = button(text, action); made.classList.add('btn-s', ...(look ? [look] : [])); if (label) made.setAttribute('aria-label', label); return made; };
  const entry = (title, text, ...buttons) => { const node = el('li', null, 'request'), actions = el('div', null, 'actions'); actions.append(...buttons); node.append(el('strong', title), el('p', text), actions); return node; };
  function tallyEntry(list, status) {
    const total = totalOf(list), able = earners(), each = Progress.share(total, able.length);
    const text = able.length === 1 && each ? tr`${number(total)} PX pour ${names(able)}.` : each ? tr`${number(total)} PX, soit ${number(each)} chacun pour ${names(able)}.` : tr('Leurs fiches n’indiquent pas assez de PX : écrivez le total.');
    const give = each ? [act(tr('Partager'), tr('Partager les PX du combat'), run(status, () => share(total, able)), 'btn-gm')] : [];
    return entry(sayFoes(list), text, ...give, act(tr('Changer'), tr('Changer le partage des PX'), () => restUI('xp'), each ? null : 'btn-gm'),
      act(tr('Refuser'), tr('Ne donner aucun PX'), run(status, () => emit('xp:drop', { ids: list.map(({ id }) => id) }))));
  }
  const levelEntry = item => entry(item.hero.name, tr`Niveau ${item.state.level + 1} atteint, avec ${number(item.state.xp)} PX.`,
    act(tr('Monter de niveau'), tr`Monter ${item.hero.name} au niveau ${item.state.level + 1}`, () => levelUI(item.hero.slot), 'btn-gm'),
    act(tr('Plus tard'), tr`Laisser ${item.hero.name} au niveau ${item.state.level} pour l’instant`, () => { later.add(lateKey(item)); window.followProgress(); }));
  function board() {
    const node = el('section', null, 'requests progress hidden'), title = el('h3'), list = el('ul'), status = el('p', null, 'form-status');
    node.setAttribute('aria-label', tr('Expérience à valider'));
    status.setAttribute('role', 'status');
    node.append(title, list, status);
    let drawn = '';
    boards.push(() => {
      const foes = tally(), levels = due(), signature = JSON.stringify([foes, foes.length && earners().map(({ hero }) => [hero.slot, hero.name]), levels.map(({ hero, state }) => [hero.slot, hero.name, state.level, state.xp])]);
      if (signature === drawn) return;
      drawn = signature;
      const focused = node.contains(document.activeElement);
      node.classList.toggle('hidden', !foes.length && !levels.length);
      title.textContent = tr`Expérience à valider (${levels.length + (foes.length ? 1 : 0)})`;
      list.replaceChildren(...(foes.length ? [tallyEntry(foes, status)] : []), ...levels.map(levelEntry));
      // Le bouton pressé vient de disparaître : le clavier passe à la ligne suivante.
      if (focused) (list.querySelector('button') || mapCanvas).focus({ preventScroll: true });
    });
    return node;
  }
  for (const loot of document.querySelectorAll('.requests.spoils')) loot.after(board());

  // --- Monter de niveau --------------------------------------------------------------------------------
  const signed = value => (value < 0 ? `− ${-value}` : `+ ${value}`);
  function levelUI(slot) {
    const found = heroes().find(({ hero }) => hero.slot === slot);
    if (!found || found.state.level === null || found.state.level >= Progress.MAX_LEVEL) return;
    const { hero, state } = found, next = state.level + 1, d = dialog(tr`${hero.name} : niveau ${next}`);
    const hp = field(tr('PV maximum gagnés'), 'number');
    Object.assign(hp.control, { min: 0, max: 100, inputMode: 'numeric', value: Progress.gain(state.die, state.con) });
    const go = button(tr`Monter au niveau ${next}`, run(d.status, async () => {
      const gained = Number(hp.control.value);
      if (hp.control.value === '' || !Number.isInteger(gained) || gained < 0 || gained > 100) { hp.control.focus(); throw new Error(tr('Indiquez de 0 à 100 PV.')); }
      await emit('hero:level', { slot, level: next, hp: gained });
      d.box.close();
    }));
    go.classList.add('btn-primary');
    d.body.prepend(hp.wrapper, el('p', tr`Moyenne d’un d${state.die}, Constitution ${signed(state.con)}.`, 'hint'),
      el('p', tr('Les dés de vie et les emplacements de sorts suivent. Les capacités de classe s’écrivent sur la fiche.'), 'hint'), go);
  }

  // --- Repos et partage ----------------------------------------------------------------------------------
  const check = (text, on = true) => { const label = el('label', null, 'check'), box = el('input'); box.type = 'checkbox'; box.checked = on; label.append(box, el('span', text)); return { label, box }; };
  const vitals = ({ hp, maxHp }) => tr`${hp} / ${maxHp} PV`;
  const heading = text => el('h3', text);
  function shortRest(place, d) {
    const rows = heroes().map(({ hero, state }) => {
      const row = el('div', null, 'rest-hero'), who = el('div'), many = Boolean(state.dice);
      who.append(el('strong', hero.name), el('small', many ? tr`${vitals(hero)}, dés de vie : ${state.dice.value} sur ${state.dice.max}` : vitals(hero)));
      const amount = field(many ? tr`Dés lancés pour ${hero.name}` : tr`PV rendus à ${hero.name}`, 'number');
      Object.assign(amount.control, { min: 0, max: many ? state.dice.value : 9999, inputMode: 'numeric', value: 0 });
      row.append(who, amount.wrapper);
      let die = null;
      if (many) {
        die = selectField(tr`Dé de vie de ${hero.name}`, Progress.DICE.map(sides => [String(sides), state.con ? `d${sides} ${signed(state.con)}` : `d${sides}`]));
        die.control.value = String(state.die);
        row.append(die.wrapper);
      }
      return { row, read: () => {
        const value = Number(amount.control.value);
        if (!Number.isInteger(value) || value < 0 || value > Number(amount.control.max)) { amount.control.focus(); throw new Error(many ? tr`${hero.name} a ${state.dice.value} dés de vie au plus.` : tr('Indiquez un nombre de PV.')); }
        return { slot: hero.slot, ...(many ? { dice: value, die: Number(die.control.value) } : { hp: value }) };
      } };
    });
    const go = button(tr('Terminer le repos court'), run(d.status, async () => { await emit('rest:short', { heroes: rows.map(({ read }) => read()) }); d.box.close(); }));
    go.classList.add('btn-primary');
    place.replaceChildren(el('p', tr('Choisissez combien de dés de vie chacun dépense. Chaque dé rend son résultat et la Constitution, 1 PV au moins.'), 'hint'), ...rows.map(({ row }) => row), go);
  }
  function longRest(place, d) {
    const rows = heroes().map(({ hero }) => ({ slot: hero.slot, ...check(`${hero.name}, ${vitals(hero)}`, !(hero.maxHp > 0 && hero.hp <= 0)) })), foes = check(tr('Rendre aussi aux monstres leurs attaques à usage limité'), false);
    const go = button(tr('Terminer le repos long'), run(d.status, async () => {
      const slots = rows.filter(({ box }) => box.checked).map(({ slot }) => slot);
      if (!slots.length) throw new Error(tr('Choisissez au moins un héros.'));
      await emit('rest:long', { slots, foes: foes.box.checked });
      d.box.close();
    }));
    go.classList.add('btn-primary');
    place.replaceChildren(el('p', tr('PV, énergie, dés de vie et emplacements de sorts reviennent au maximum. Un héros à 0 PV n’est pas coché d’avance.'), 'hint'), ...rows.map(({ label }) => label), heading(tr('Monstres')), foes.label, go);
  }
  function experience(place, d) {
    const all = heroes(), able = all.filter(({ state }) => state.xp !== null), chosen = new Set(earners().map(({ hero }) => hero.slot)), list = fallen();
    const parts = [];
    if (!able.length) parts.push(el('p', tr('Aucun héros n’a de champ « Expérience » sur sa fiche. La fiche « 5E minimal » en a un.'), 'hint'));
    else {
      const total = field(tr('PX à partager'), 'number'), foes = list.map(foe => ({ foe, ...check(tr`${foe.name}, ${number(foe.xp)} PX`) }));
      Object.assign(total.control, { min: 0, max: Progress.MAX_XP, inputMode: 'numeric', value: totalOf(list) });
      const rows = able.map(item => ({ item, ...check(item.state.next === null ? tr`${item.hero.name}, niveau ${item.state.level}` : tr`${item.hero.name}, niveau ${item.state.level}, ${number(item.state.xp)} PX sur ${number(item.state.next)}`, chosen.has(item.hero.slot)) }));
      const result = el('p', null, 'hint');
      result.setAttribute('role', 'status');
      const picked = () => rows.filter(({ box }) => box.checked).map(({ item }) => item);
      const say = () => { const each = Progress.share(Number(total.control.value), picked().length); result.textContent = each > 0 ? (picked().length > 1 ? tr`Soit ${number(each)} PX chacun.` : tr`Soit ${number(each)} PX.`) : tr('Personne ne reçoit de PX.'); };
      for (const { box } of foes) box.addEventListener('change', () => { total.control.value = totalOf(foes.filter(item => item.box.checked).map(({ foe }) => foe)); say(); });
      for (const { box } of rows) box.addEventListener('change', say);
      total.control.addEventListener('input', say);
      say();
      const go = button(tr('Partager les PX'), run(d.status, async () => {
        const value = Number(total.control.value), group = picked();
        if (!Number.isInteger(value) || Progress.share(value, group.length) < 1) throw new Error(tr('Écrivez un total et cochez au moins un héros.'));
        await emit('xp:share', { total: value, slots: group.map(({ hero }) => hero.slot), ids: list.map(({ id }) => id) });
        d.box.close();
      }));
      go.classList.add('btn-primary');
      parts.push(...(foes.length ? [heading(tr('Vaincus')), ...foes.map(({ label }) => label)] : []), total.wrapper, heading(tr('Héros')), ...rows.map(({ label }) => label), result, go);
    }
    // Monter de niveau reste possible sans PX, pour les tables qui suivent l'histoire.
    const levels = all.filter(({ state }) => state.level !== null && state.level < Progress.MAX_LEVEL);
    if (levels.length) {
      const actions = el('div', null, 'actions');
      actions.append(...levels.map(({ hero, state }) => button(tr`${hero.name} : niveau ${state.level + 1}`, () => { d.box.close(); levelUI(hero.slot); })));
      parts.push(heading(tr('Monter de niveau')), actions);
    }
    place.replaceChildren(...parts);
  }
  const TABS = [['short', tr('Repos court'), shortRest], ['long', tr('Repos long'), longRest], ['xp', tr('Expérience'), experience]];
  function restUI(first = 'short') {
    if (CURRENT_ROLE !== 'mj') return;
    if (!heroes().length) return notify(tr('Aucun héros dans cette campagne.'));
    const d = dialog(tr('Repos et expérience')), tabs = el('div', null, 'segments'), place = el('div', null, 'stack');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', tr('Que faire ?'));
    const show = key => {
      d.status.textContent = '';
      TABS.forEach(([name], at) => { tabs.children[at].classList.toggle('is-active', name === key); tabs.children[at].setAttribute('aria-pressed', String(name === key)); });
      TABS.find(([name]) => name === key)[2](place, d);
    };
    tabs.append(...TABS.filter(([key]) => key !== 'xp' || !window.secretsAway()).map(([key, text]) => button(text, () => show(key))));
    d.body.prepend(tabs, place);
    show(tabs.children.length < 3 && first === 'xp' ? 'short' : first);
  }
  window.restUI = restUI;
  document.getElementById('btn-rest').addEventListener('click', () => restUI());

  // --- Suivi -----------------------------------------------------------------------------------------
  let known = null, table = null;
  window.progressWaiting = () => due().length + (tally().length ? 1 : 0);
  window.followProgress = () => {
    const foes = tally(), levels = due(), now = new Set([...(foes.length ? ['combat'] : []), ...levels.map(lateKey)]), here = `${CURRENT_ROOM}|${CURRENT_EPOCH}|${tacticalMapState.id}`;
    const fresh = known && table === here ? [...now].filter(key => !known.has(key)) : [];
    known = now;
    table = here;
    for (const sync of boards) sync();
    window.drawRequestPill();
    if (!fresh.length) return;
    const raised = levels.find(item => fresh.includes(lateKey(item)));
    const text = raised ? tr`${raised.hero.name} peut passer au niveau ${raised.state.level + 1}.` : tr('Des PX attendent votre accord.');
    window.soundStrike('ask');
    if (document.body.classList.contains('dock-closed') || document.querySelector('dialog[open]')) notify(text); else window.announce(text);
  };
})();
