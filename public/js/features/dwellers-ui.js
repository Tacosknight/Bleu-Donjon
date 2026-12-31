'use strict';

// Lieux peuplés : habitants d'une salle au plateau, butin des coffres, et les gestes du MJ sur une salle de la carte.
(() => {
  const { el, button, field, emit, run } = window.VttUI;
  const { MAX_ROOM, MAX_LINES, MAX_COINS, MAX_QTY, MAX_NAME } = Dwellers;
  const LEVELS = Encounters.LEVELS, SHORT = { low: tr('Faible'), moderate: tr('Modérée'), high: tr('Élevée'), beyond: tr('Au-delà') };
  const points = number => number.toLocaleString(LANGUAGE), total = creatures => creatures.reduce((sum, { count }) => sum + count, 0);
  const icon = (name, label, action) => { const node = button('', action); node.innerHTML = Icons.html(name); node.classList.add('btn-icon'); node.setAttribute('aria-label', label); return node; };
  const small = (text, label, action) => { const node = button(text, action); node.classList.add('btn-icon'); node.setAttribute('aria-label', label); return node; };
  let known = null;
  const load = async () => (known ||= await window.srdIndex());

  let lists = 0;
  /** Champ qui propose des noms du SRD. `add(texte, fiche)` reçoit ce qui est écrit et l'entrée reconnue, s'il y en a une. */
  function finder(label, entries, status, add) {
    const box = el('form', null, 'line-form'), input = field(label, 'text'), names = el('datalist');
    names.id = `dwellers-names-${++lists}`;
    names.append(...[...entries.values()].sort((a, b) => a.name.localeCompare(b.name, LANGUAGE)).map(entry => { const option = el('option'); option.value = entry.name; return option; }));
    Object.assign(input.control, { maxLength: MAX_NAME, autocomplete: 'off' });
    input.control.setAttribute('list', names.id);
    const send = button(tr('Ajouter'), () => {});
    send.type = 'submit';
    box.addEventListener('submit', event => {
      event.preventDefault();
      run(status, () => {
        const text = input.control.value.trim(), wanted = known.simple(text);
        status.textContent = '';
        if (!text) return input.control.focus();
        add(text, [...entries.values()].find(entry => known.simple(entry.name) === wanted));
        input.control.value = '';
      })();
    });
    box.append(input.wrapper, send, names);
    return { node: box, input: input.control };
  }

  /** Nombre de monstres et difficulté d'une salle posée, ou null. */
  function sum(room) {
    if (!room?.dwellers || !known) return room?.dwellers ? { count: total(room.dwellers.creatures), rate: null, xp: 0 } : null;
    const xp = Dwellers.xpOf(room.dwellers.creatures, known.creatures);
    return { count: total(room.dwellers.creatures), xp, rate: Encounters.rate(xp, window.partyLevels()) };
  }
  const drawFor = (shape, difficulty) => Dwellers.draw({ room: shape, catalogue: known.creatures, levels: window.partyLevels(), difficulty, fits: spans => Rooms.fits(shape, spans) });

  /**
   * Bloc « Habitants » de la salle choisie. `get()` rend la salle posée, `set(dwellers)` la change, `shape()` rend son dessin.
   * L'embuscade est imposée quand la vision des joueurs est coupée : rien d'autre ne cacherait les monstres.
   */
  function housing({ get, set, shape, status }) {
    const node = el('section', null, 'dwellers'), levels = el('div', null, 'segments'), rows = el('ul', null, 'dialog-list'), verdict = el('p', null, 'dwellers-verdict'), tools = el('div', null, 'actions'), more = el('div', null, 'stack');
    node.setAttribute('aria-label', tr('Habitants de la salle'));
    levels.setAttribute('role', 'group');
    levels.setAttribute('aria-label', tr('Difficulté'));
    verdict.setAttribute('role', 'status');
    const now = () => get()?.dwellers || { creatures: [] };
    const change = creatures => { set(creatures.length ? { ...now(), creatures } : null); draw(); };
    const roll = difficulty => run(status, async () => {
      await load();
      status.textContent = '';
      const before = JSON.stringify(now().creatures);
      let group = null;
      for (let tries = 0; tries < 6 && (!group || JSON.stringify(group) === before); tries++) group = drawFor(shape(), difficulty);
      if (!group) throw new Error(window.partyLevels().length ? tr('Aucune créature ne convient à cette salle.') : tr('Ajoutez au moins un héros pour estimer la difficulté.'));
      wanted = difficulty;
      change(group);
    })();
    let wanted = null;
    const buttons = [['', tr('Vide')], ...LEVELS.map(key => [key, SHORT[key]])].map(([key, name]) => { const choice = button(name, () => (key ? roll(key) : (wanted = null, change([])))); choice.dataset.key = key; levels.append(choice); return choice; });
    const again = button(tr('Tirer d’autres'), () => roll(wanted || (LEVELS.includes(sum(get())?.rate) ? sum(get()).rate : 'high')));
    const label = el('label', null, 'check'), ambush = el('input'), words = el('span');
    ambush.type = 'checkbox';
    ambush.addEventListener('change', () => { const { ambush: _old, ...rest } = now(); set({ ...rest, ...(ambush.checked && { ambush: true }) }); });
    label.append(ambush, words);
    tools.append(again);
    let search = null;
    /** Ajoute `step` à une créature, si la salle a la place. */
    function add(id, step) {
      const { creatures } = now(), here = creatures.find(item => item.id === id), next = (here?.count || 0) + step;
      const list = next < 1 ? creatures.filter(item => item !== here) : here ? creatures.map(item => (item === here ? { id, count: next } : item)) : [...creatures, { id, count: next }];
      if (step > 0) {
        if (total(list) > MAX_ROOM) throw new Error(tr`${MAX_ROOM} monstres maximum par salle.`);
        if (!Rooms.fits(shape(), Dwellers.sizesOf(list, known.creatures))) throw new Error(tr('Cette salle n’a plus de place pour ce monstre.'));
      }
      change(list);
    }
    function draw(focus) {
      const { creatures, ambush: hides } = now(), all = sum(get()), open = campaignSettings.vision !== false;
      const level = creatures.length ? all.rate : '';
      for (const choice of buttons) { const on = choice.dataset.key === level; choice.setAttribute('aria-pressed', String(on)); choice.classList.toggle('is-active', on); }
      rows.replaceChildren(...creatures.map(({ id, count }) => {
        const entry = known?.creatures.get(id), name = entry?.name || id, line = el('li', null, 'dialog-row'), text = el('span'), number = el('output', String(count));
        const step = delta => run(status, () => { status.textContent = ''; add(id, delta); draw([id, delta]); })();
        text.append(el('b', name), ...(entry ? [el('small', tr`FP ${entry.cr}`)] : []));
        number.setAttribute('aria-live', 'off');
        line.dataset.id = id;
        line.append(text, small('−', count > 1 ? tr`${name} : une de moins` : tr`Retirer ${name}`, () => step(-1)), number, small('+', tr`${name} : une de plus`, () => step(1)));
        return line;
      }));
      rows.hidden = tools.hidden = label.hidden = !creatures.length;
      verdict.textContent = !creatures.length ? '' : !all.rate ? tr.count(all.count, 'monstre') : `${tr.count(all.count, 'monstre')}, ${window.DIFFICULTY_NAMES[all.rate].toLocaleLowerCase(LANGUAGE)} (${tr`${points(all.xp)} PX`}).`;
      verdict.hidden = !creatures.length;
      ambush.checked = hides || !open;
      ambush.disabled = !open;
      words.textContent = open ? tr('Embuscade : cachés jusqu’à ce que vous les révéliez') : tr('Embuscade obligatoire : la vision des joueurs est désactivée à cette table');
      if (focus) (rows.querySelector(`[data-id="${focus[0]}"]`)?.querySelectorAll('button')[focus[1] > 0 ? 1 : 0] || search?.input)?.focus();
    }
    node.append(el('h4', tr('Habitants')), levels, verdict, rows, tools, label, more);
    draw();
    load().then(() => {
      search = finder(tr('Ajouter une créature 5E'), known.creatures, status, (text, entry) => {
        if (!entry) throw new Error(tr`Aucune créature 5E ne s’appelle « ${text} ». Choisissez un nom de la liste.`);
        add(entry.id, 1);
      });
      more.replaceChildren(search.node);
      draw();
    }).catch(error => { status.textContent = error.message; });
    return { node, draw };
  }

  const nameOf = item => item.name || known?.items.get(item.id)?.name || item.id;
  /** Liste d'un coffre à remplir. `get()` et `set(loot)` : { coins, items: [{ id | name, qty }] } ou null. */
  function goods({ get, set, status }) {
    const node = el('div', null, 'loot'), coins = field(tr('Pièces d’or'), 'number'), rows = el('ul', null, 'dialog-list'), more = el('div', null, 'stack');
    Object.assign(coins.control, { min: 0, max: MAX_COINS, inputMode: 'numeric' });
    const now = () => get() || { coins: 0, items: [] }, change = next => { set(next.coins || next.items.length ? next : null); draw(); };
    coins.control.addEventListener('input', () => { const value = Number(coins.control.value); if (Number.isInteger(value) && value >= 0 && value <= MAX_COINS) set(value || now().items.length ? { ...now(), coins: value } : null); });
    coins.control.addEventListener('change', () => { coins.control.value = now().coins || ''; });
    const roll = button(tr('Remplir au hasard'), run(status, async () => { await load(); status.textContent = ''; change(Dwellers.drawLoot({ catalogue: known.items, levels: window.partyLevels() })); }));
    let search = null;
    function draw(focus) {
      const { coins: gold, items } = now();
      if (document.activeElement !== coins.control) coins.control.value = gold || '';
      rows.replaceChildren(...items.map((item, at) => {
        const name = nameOf(item), line = el('li', null, 'dialog-row'), text = el('span'), entry = known?.items.get(item.id);
        const step = delta => () => {
          const qty = item.qty + delta;
          change({ ...now(), items: qty < 1 ? items.filter(other => other !== item) : items.map(other => (other === item ? { ...item, qty: Math.min(MAX_QTY, qty) } : other)) });
          draw([at, delta]);
        };
        text.append(el('b', name), ...(entry?.rarity ? [el('small', entry.type)] : []));
        line.append(text, small('−', item.qty > 1 ? tr`${name} : un de moins` : tr`Retirer ${name}`, step(-1)), el('output', String(item.qty)), small('+', tr`${name} : un de plus`, step(1)));
        return line;
      }));
      rows.hidden = !items.length;
      if (focus) (rows.children[focus[0]]?.querySelectorAll('button')[focus[1] > 0 ? 1 : 0] || search?.input)?.focus();
    }
    node.append(coins.wrapper, rows, more, roll);
    draw();
    load().then(() => {
      search = finder(tr('Ajouter un objet, 5E ou à vous'), known.items, status, (text, entry) => {
        const { items } = now(), here = items.find(item => (entry ? item.id === entry.id : item.name === text));
        if (!here && items.length >= MAX_LINES) throw new Error(tr`${MAX_LINES} objets différents maximum par coffre.`);
        change({ ...now(), items: here ? items.map(item => (item === here ? { ...item, qty: Math.min(MAX_QTY, item.qty + 1) } : item)) : [...items, entry ? { id: entry.id, qty: 1 } : { name: text, qty: 1 }] });
      });
      more.replaceChildren(search.node);
      draw();
    }).catch(error => { status.textContent = error.message; });
    return { node, draw };
  }

  /** Peuple les salles vides d'un plateau et remplit ses coffres vides. Rend { board, rooms, chests }. */
  async function populate(board) {
    await load();
    const isFirst = room => board.rooms.length > 1 && Object.keys(Rooms.SIDES).some(side => !Rooms.beside(board, room, side) && Rooms.gateOf(board, room, side) !== 'closed');
    const free = board.rooms.filter(room => !room.dwellers), inner = free.filter(room => !isFirst(room)), settled = board.rooms.some(room => room.dwellers), open = inner.length || settled ? inner : free;
    let some = open.filter(() => Math.random() < 2 / 3);
    // Un petit lieu pourrait sortir entièrement vide du tirage : une salle au moins reçoit des monstres.
    if (!some.length && open.length) some = [open[Math.floor(Math.random() * open.length)]];
    let rooms = 0, chests = 0;
    const next = board.rooms.map(room => {
      const shape = Rooms.roomOf(board, room.id), made = { ...room }, luck = Math.random();
      if (some.includes(room)) {
        const creatures = drawFor(shape, luck < 0.4 ? 'low' : luck < 0.8 ? 'moderate' : 'high');
        if (creatures) { made.dwellers = { creatures }; rooms++; }
      }
      for (const key of Rooms.devicesOf(shape).keys()) {
        const set = made.devices?.[key];
        if (Rooms.deviceOf(key) !== 'chest' || set?.text?.trim() || set?.loot) continue;
        made.devices = { ...made.devices, [key]: { ...set, loot: Dwellers.drawLoot({ catalogue: known.items, levels: window.partyLevels() }) } };
        chests++;
      }
      return made;
    });
    return { board: { ...board, rooms: next }, rooms, chests };
  }

  // --- Sur la carte ----------------------------------------------------------------------------------
  /** Gestes sur toute la salle d'un monstre, pour l'éditeur du pion et la fiche du téléphone. */
  function squadTools(tokenId, status, done) {
    const squadOf = () => { const { tokens = [] } = tacticalMapState, token = tokens.find(item => item.id === tokenId); return token?.squad ? tokens.filter(item => item.squad === token.squad) : []; };
    const group = squadOf(), hidden = list => list.filter(token => Array.isArray(token.visibleTo) && !token.visibleTo.length), node = el('div', null, 'actions squad-tools');
    if (!group.length) return null;
    const reveal = async () => { const ids = hidden(squadOf()).map(token => token.id); if (ids.length) await emit('group:hide', { tokenIds: ids, hidden: false }); };
    const inFight = new Set((tacticalMapState.turnSystem?.turnOrder || []).map(entry => entry.tokenId)), alive = group.filter(token => !(token.maxHp > 0 && token.hp <= 0));
    if (hidden(group).length) node.append(button(tr`Révéler la salle (${hidden(group).length})`, run(status, async () => { await reveal(); done(); })));
    if (!tacticalMapState.currentTurn || alive.some(token => !inFight.has(token.id))) node.append(button(tr('Combat avec la salle'), run(status, async () => { await reveal(); await emit('turn:engage', { squad: group[0].squad }); done(); })));
    return node.children.length ? node : null;
  }
  /** Butin à prendre, avec un bouton par ligne. `from` : { propId } ou { tokenId } ; `rest(héros)` : ce qu'on dit d'un sac plein. */
  function listOf({ loot: { coins, items }, from, title, empty, rest }, status) {
    const node = el('div', null, 'loot-open'), list = el('ul', null, 'dialog-list'), gm = CURRENT_ROLE === 'mj', can = gm || CURRENT_ROLE === 'player';
    const lines = [...(coins ? [{ key: 'coins', name: tr('Pièces d’or'), qty: coins, icon: 'coin' }] : []), ...items];
    const take = (key, name) => run(status, async () => {
      try {
        const { taken } = await window.VttUI.ask('prop:take', { ...from, key, language: LANGUAGE });
        notify(taken.left ? rest(taken.hero) : key === 'all' ? tr`Tout est dans le sac de ${taken.hero}.` : tr`${name} : dans le sac de ${taken.hero}.`);
      } catch (error) { if (!error.response?.pending) throw error; notify(tr.server(error.message)); }
    });
    node.append(el('h4', title));
    if (!lines.length) { node.append(el('p', empty)); return node; }
    list.append(...lines.map(({ key, name, desc, qty, icon: art }) => {
      const line = el('li', null, 'dialog-row'), text = el('span'), grab = button(tr('Prendre'), take(key, name));
      line.insertAdjacentHTML('afterbegin', Icons.html(art || 'bag'));
      text.append(el('b', qty > 1 ? `${name} × ${qty}` : name), ...(desc ? [el('small', desc.length > 140 ? `${desc.slice(0, 139).replace(/\s+\S*$/, '')}…` : desc)] : []));
      grab.setAttribute('aria-label', tr`Prendre : ${name}`);
      line.append(text, ...(can ? [grab] : []));
      return line;
    }));
    node.append(list);
    if (can && lines.length > 1) node.append(button(tr('Tout prendre'), take('all')));
    if (gm) node.append(el('p', tr('Va dans le sac du héros le plus proche.'), 'hint'));
    return node;
  }
  const openedChest = (prop, status) => listOf({ loot: prop.loot, from: { propId: prop.id }, title: tr('Dans le coffre'), empty: tr('Le coffre est vide.'), rest: hero => tr`Le sac de ${hero} est plein : le reste attend dans le coffre.` }, status);
  /** Liste d'un coffre, dans la forme que lit `goods`. */
  const lootDraft = loot => (loot && (loot.coins || loot.items.length) ? { coins: loot.coins, items: loot.items.map(({ srd, name, qty }) => (srd ? { id: srd, qty } : { name, qty })) } : null);
  window.dwellersUI = { finder, housing, goods, populate, sum, SHORT, load, squadTools, listOf, nameOf, openedChest, lootDraft };
})();
