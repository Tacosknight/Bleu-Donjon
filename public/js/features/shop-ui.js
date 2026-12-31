'use strict';

// Marchands : la boutique d'un pion, où l'on achète et propose ses ventes, et son réglage par le MJ.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run, viewCenter } = window.VttUI;
  const { finder, load, nameOf } = window.dwellersUI;
  const REACH = 120;
  const master = () => CURRENT_ROLE === 'mj';
  const isDown = token => { const { hp, maxHp } = vitalsOf(token); return maxHp > 0 && hp <= 0; };
  const reachOf = token => REACH + Math.max(0, (token.size || 40) - 50) / 2;
  const tokenOf = id => (tacticalMapState.tokens || []).find(token => token.id === id) || null;
  /** Un marchand que ce navigateur connaît : { id, name, shop }, ou null. */
  const shopOf = id => { const token = tokenOf(id); return token?.shop ? token : (tacticalMapState.shops || []).find(item => item.id === id) || null; };
  const isOpen = token => Boolean(token?.shop) && token.shop.mode !== 'closed' && !isDown(token);
  /** Un montant en toutes lettres : « 1 500 po 5 pa ». */
  function money(amount) {
    const { coins, silver, copper } = Shop.split(amount), say = value => value.toLocaleString(LANGUAGE);
    return [(coins || !(silver || copper)) && tr`${say(coins)} po`, silver && tr`${silver} pa`, copper && tr`${copper} pc`].filter(Boolean).join(' ');
  }
  /** Le même, à écrire dans un champ : « 12,5 ». */
  const written = amount => (amount === null || amount === undefined ? '' : String(amount / 100).replace('.', LANGUAGE === 'fr' ? ',' : '.'));
  function priceField(label, amount) {
    const made = field(label);
    Object.assign(made.control, { inputMode: 'decimal', autocomplete: 'off', maxLength: 12, value: written(amount) });
    return { ...made, read() {
      const value = Shop.read(made.control.value);
      if (value === null) { made.control.focus(); throw new Error(tr('Écrivez un montant en pièces d’or, par exemple 12,5.')); }
      return value;
    } };
  }
  const amountField = (label, max, value = 1) => { const made = field(label, 'number'); Object.assign(made.control, { min: 1, max, inputMode: 'numeric', value }); return made; };
  const wide = (text, action) => { const node = button(text, action); node.classList.add('btn-primary'); return node; };
  const heroes = () => [...charactersCache.values()].filter(hero => hero?.created).sort((a, b) => a.slot - b.slot);
  const traders = () => heroes().filter(hero => master() || mySlots.includes(hero.slot));
  const MODES = [['near', tr('Ouverte à qui s’approche')], ['all', tr('Ouverte à toute la table')], ['closed', tr('Fermée')]];
  const TYPES = [['general', tr('Bazar')], ['smith', tr('Armes et armures')], ['alchemist', tr('Alchimiste')], ['temple', tr('Temple')], ['crafts', tr('Outils et métiers')], ['magic', tr('Objets magiques')]];

  // --- Fenêtre qui suit la partie --------------------------------------------------------------------
  let refresh = null;
  /** `sign()` : ce qui doit redessiner ; `draw()` rend faux quand la fenêtre n'a plus lieu d'être. Le clavier et les quantités restent où ils étaient. */
  function follow(d, sign, draw) {
    let shown = null;
    const sync = force => {
      const signature = JSON.stringify(sign());
      if (signature === shown && force !== true) return;
      shown = signature;
      const here = document.activeElement, focused = d.body.contains(here), mark = focused && here.dataset.mark, typed = new Map([...d.body.querySelectorAll('input[data-mark]')].map(input => [input.dataset.mark, input.value]));
      if (draw() === false) return d.box.close();
      for (const input of d.body.querySelectorAll('input[data-mark]')) if (typed.has(input.dataset.mark) && Number(typed.get(input.dataset.mark)) <= Number(input.max)) input.value = typed.get(input.dataset.mark);
      if (focused && !d.body.contains(document.activeElement)) ([...d.body.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark && !node.disabled) || d.body.querySelector('button:not(:disabled), select') || d.box.querySelector('button')).focus();
    };
    d.box.addEventListener('close', () => { if (refresh === sync) refresh = null; });
    refresh = sync;
    sync();
    return () => sync(true);
  }

  // --- Acheter et vendre -----------------------------------------------------------------------------
  let lastHero = null;
  function openShop(tokenId) {
    const first = shopOf(tokenId);
    if (!first) return;
    if (!traders().length && !master()) return notify(tr('Créez d’abord votre héros.'));
    const d = dialog(first.name), place = el('div', null, 'stack shop');
    d.box.classList.add('dialog-wide');
    d.body.prepend(place);
    let tab = 'buy', slot = traders().some(hero => hero.slot === lastHero) ? lastHero : traders()[0]?.slot;
    const current = () => traders().find(hero => hero.slot === slot) || traders()[0];
    const row = (art, item, qty, note, ...controls) => {
      const line = el('li', null, 'dialog-row'), text = el('span'), desc = item.desc ? tr.server(item.desc) : '';
      if (item.imgUrl) { const image = el('img'); Object.assign(image, { src: item.imgUrl, alt: '' }); line.append(image); } else line.insertAdjacentHTML('afterbegin', Icons.html(art || 'bag'));
      text.append(el('b', qty > 1 ? `${tr.given(item.name)} × ${qty}` : tr.given(item.name)), ...(desc ? [el('small', desc.length > 120 ? `${desc.slice(0, 119).replace(/\s+\S*$/, '')}…` : desc)] : []));
      line.append(text, note, ...controls);
      return line;
    };
    /** Quantité, puis bouton. Une seule pièce : pas de champ. */
    function deal(mark, max, labels, action, off) {
      const count = max > 1 && !off ? amountField(labels.count, max) : null, go = button(labels.text, () => {
        const qty = count ? Number(count.control.value) : 1;
        run(d.status, async () => {
          if (!Number.isInteger(qty) || qty < 1 || qty > max) { count.control.focus(); throw new Error(tr`Choisissez de 1 à ${max}.`); }
          // La liste peut se redessiner avant la réponse : elle reprend ce champ.
          if (count) count.control.value = 1;
          try { await action(qty); } catch (error) { if (count) count.control.value = qty; throw error; }
        })();
      });
      go.classList.add('btn-s');
      go.dataset.mark = `${mark}|go`;
      go.setAttribute('aria-label', labels.label);
      go.disabled = Boolean(off);
      if (count) { count.wrapper.classList.add('shop-count'); count.wrapper.querySelector('.label').classList.add('sr-only'); count.control.dataset.mark = `${mark}|qty`; }
      const box = el('div', null, 'shop-deal');
      box.append(...(count ? [count.wrapper] : []), go);
      return box;
    }
    function buying({ shop }, hero, purse) {
      if (!shop.items.length) return el('p', tr('Il n’y a plus rien à vendre.'), 'hint');
      const list = el('ul', null, 'dialog-list');
      list.append(...shop.items.map(item => {
        const poor = !hero || purse < item.price, name = tr.given(item.name), most = item.price ? Math.min(item.qty, Math.floor(purse / item.price)) : item.qty;
        return row(item.icon, item, item.qty, el('strong', money(item.price), `shop-price${poor ? ' is-dear' : ''}`), deal(`buy-${item.key}`, Math.max(1, most), { text: tr('Acheter'), label: tr`Acheter : ${name}, ${money(item.price)}`, count: tr`Combien : ${name}` }, async qty => {
          const { bought } = await ask('shop:buy', { tokenId, slot: hero.slot, key: item.key, qty, price: item.price, language: LANGUAGE });
          window.soundStrike('yes');
          notify(tr`${name} : dans le sac de ${hero.name}, pour ${money(bought.total)}.`);
        }, poor));
      }));
      return list;
    }
    function selling({ shop }, hero) {
      const goods = (hero?.inventory || []).filter(item => !Shop.coinOf(item));
      if (!goods.length) return el('p', tr('Il n’y a rien à vendre dans ce sac.'), 'hint');
      const list = el('ul', null, 'dialog-list'), part = el('div', null, 'stack');
      list.append(...goods.map(item => {
        const name = tr.given(item.name), worth = worthOf(shop, item), each = Shop.offerFor(worth, shop.rate), gmPrice = master() ? priceField(tr`Prix de ${name}, en po`, each) : null;
        if (gmPrice) { gmPrice.wrapper.classList.add('shop-count'); gmPrice.wrapper.querySelector('.label').classList.add('sr-only'); }
        const sell = async qty => {
          const data = { tokenId, slot: hero.slot, itemId: item.id, qty, language: LANGUAGE };
          if (gmPrice) { await emit('shop:sell', { ...data, price: gmPrice.read() * qty }); return; }
          try { await ask('shop:sell', data); } catch (error) { if (!error.response?.pending) throw error; notify(tr`Vente proposée au MJ : ${qty > 1 ? `${name} × ${qty}` : name}.`); }
        };
        return row(item.icon, item, Shop.countOf(item), gmPrice ? gmPrice.wrapper : el('strong', each === null ? tr('Prix au choix du MJ') : money(each), 'shop-price'), deal(`sell-${item.id}`, Shop.countOf(item), { text: master() ? tr('Vendre') : tr('Proposer'), label: master() ? tr`Vendre : ${name}` : tr`Proposer au marchand : ${name}`, count: tr`Combien : ${name}` }, sell));
      }));
      part.append(el('p', master() ? tr('Prix d’un exemplaire. Le marchand remet l’objet en vente.') : tr('Prix d’un exemplaire. Le MJ accepte la vente, et peut changer le prix.'), 'hint'), list);
      return part;
    }
    const redraw = follow(d, () => { const at = shopOf(tokenId); return [at && [at.name, at.shop, isDown(at)], traders().map(hero => [hero.slot, hero.name, hero.inventory])]; }, () => {
      const at = shopOf(tokenId);
      if (!at || (!master() && !isOpen(at))) { notify(tr`${first.name} : la boutique est fermée.`); return false; }
      const hero = current(), purse = Shop.purseOf(hero?.inventory), parts = [];
      if (tab === 'sell' && !at.shop.buys) tab = 'buy';
      if (master()) {
        const state = selectField(tr('Cette boutique est'), MODES), tools = el('div', null, 'actions');
        state.control.value = at.shop.mode;
        state.control.dataset.mark = 'mode';
        state.control.addEventListener('change', run(d.status, () => emit('shop:mode', { tokenId, mode: state.control.value })));
        tools.append(state.wrapper, button(tr('Changer le stock et les prix'), () => { d.box.close(); editShop(tokenId); }));
        parts.push(tools);
      }
      if (traders().length > 1) {
        const who = selectField(tr('Héros'), traders().map(one => [String(one.slot), one.name]));
        who.control.value = String(hero.slot);
        who.control.dataset.mark = 'hero';
        who.control.addEventListener('change', () => { slot = lastHero = Number(who.control.value); d.status.textContent = ''; redraw(); });
        parts.push(who.wrapper);
      }
      if (hero) {
        const line = el('div', null, 'shop-purse'), text = el('p');
        line.insertAdjacentHTML('afterbegin', Icons.html('coin'));
        text.append(tr`Bourse de ${hero.name} : `, el('strong', money(purse)));
        line.append(text);
        parts.push(line);
      }
      if (at.shop.buys && hero) {
        const tabs = el('div', null, 'segments');
        tabs.setAttribute('role', 'group');
        tabs.setAttribute('aria-label', tr('Que faire ?'));
        tabs.append(...[['buy', tr('Acheter')], ['sell', tr('Vendre')]].map(([key, text]) => {
          const choice = button(text, () => { tab = key; d.status.textContent = ''; redraw(); });
          choice.classList.toggle('is-active', tab === key);
          choice.setAttribute('aria-pressed', String(tab === key));
          choice.dataset.mark = `tab-${key}`;
          return choice;
        }));
        parts.push(tabs);
      }
      parts.push(tab === 'sell' ? selling(at, hero) : buying(at, hero, purse));
      place.replaceChildren(...parts);
    });
    // Les noms du SRD donnent un prix aux objets du sac ; la liste n'est lue que pour un marchand qui achète.
    if (first.shop.buys) load().then(known => { if (!names.size) for (const entry of known.items.values()) for (const name of [entry.name, entry.also]) if (name) names.set(plain(name), Shop.priceOf(entry)); if (d.box.open) redraw(); }).catch(() => {});
  }
  const names = new Map(), plain = text => String(text ?? '').trim().toLowerCase();
  const worthOf = (shop, item) => shop.items.find(line => plain(line.name) === plain(item.name))?.price ?? names.get(plain(item.name)) ?? null;

  /** Clic sur un marchand. Rend vrai si le geste était pour lui. */
  window.enterShop = token => {
    if (CURRENT_ROLE !== 'player' || !isOpen(token) || tacticalMapState.currentTurn) return false;
    const far = Math.min(...getMyPlayerTokens().map(hero => Math.hypot(hero.x - token.x, hero.y - token.y)));
    if (token.shop.mode !== 'all' && far > reachOf(token)) notify(Number.isFinite(far) ? tr`Trop loin de ${token.name} : ${formatDistance(far)}. Approchez-vous à moins de ${formatDistance(reachOf(token))}.` : tr('Approchez votre héros du marchand.'));
    else openShop(token.id);
    return true;
  };
  window.hasShop = isOpen;

  // --- Régler (MJ) -----------------------------------------------------------------------------------
  /** `tokenId` : le pion à régler ; sans lui, un marchand neuf est posé au centre de l'écran. */
  function editShop(tokenId = null) {
    if (!master()) return;
    const token = tokenId && tokenOf(tokenId), shop = token?.shop || null, fresh = !shop;
    if (tokenId && !token) return;
    const was = shop && shop.items.map(({ key, qty, price }) => [key, qty, price]);
    const d = dialog(token ? tr`Boutique de ${token.name}` : tr('Nouveau marchand')), place = el('div', null, 'stack shop');
    d.box.classList.add('dialog-wide');
    d.body.prepend(place);
    const name = field(tr('Nom du marchand')), type = selectField(tr('Type de boutique'), TYPES), mode = selectField(tr('Cette boutique est'), MODES), buys = el('label', null, 'check'), box = el('input'), rate = field(tr('Il paie, en % du prix'), 'number');
    Object.assign(name.control, { maxLength: 80, autocomplete: 'off' });
    Object.assign(box, { type: 'checkbox', checked: shop ? shop.buys : true });
    Object.assign(rate.control, { min: 0, max: 100, inputMode: 'numeric', value: shop ? shop.rate : Shop.RATE });
    mode.control.value = shop?.mode || 'near';
    buys.append(box, el('span', tr('Achète les objets des héros')));
    const syncRate = () => rate.wrapper.classList.toggle('hidden', !box.checked);
    box.addEventListener('change', syncRate);
    syncRate();
    let lines = (shop?.items || []).map(({ key, name: text, qty, price }) => ({ key, name: text, qty, price: written(price) })), touched = !fresh, inputs = [];
    const list = el('ul', null, 'dialog-list shop-stock'), count = el('p', null, 'hint'), more = el('div', null, 'stack');
    count.setAttribute('role', 'status');
    /** Ce qui est écrit à l'écran repasse dans `lines` avant tout changement. */
    const keep = () => { inputs.forEach(({ qty, price }, at) => { lines[at].qty = qty.value; lines[at].price = price.value; }); };
    function draw(focus) {
      inputs = [];
      list.replaceChildren(...lines.map((item, at) => {
        const title = tr.given(nameOf(item)), node = el('li', null, 'dialog-row'), qty = field(tr`Quantité : ${title}`, 'number'), price = field(tr`Prix en po : ${title}`), drop = button('', () => { keep(); touched = true; lines.splice(at, 1); draw(Math.min(at, lines.length - 1)); });
        Object.assign(qty.control, { min: 1, max: Shop.MAX_QTY, inputMode: 'numeric', value: item.qty });
        Object.assign(price.control, { inputMode: 'decimal', autocomplete: 'off', maxLength: 12, value: item.price });
        for (const one of [qty, price]) { one.wrapper.querySelector('.label').classList.add('sr-only'); one.control.addEventListener('input', () => { touched = true; }); }
        qty.wrapper.classList.add('shop-count');
        price.wrapper.classList.add('shop-count', 'is-price');
        price.wrapper.append(el('span', tr('po'), 'shop-unit'));
        drop.innerHTML = Icons.html('close');
        drop.classList.add('btn-icon');
        drop.setAttribute('aria-label', tr`Retirer ${title}`);
        inputs.push({ qty: qty.control, price: price.control });
        node.append(el('span', title), qty.wrapper, price.wrapper, drop);
        return node;
      }));
      count.textContent = lines.length ? tr`${lines.length} objets sur ${Shop.MAX_LINES}. Quantité, puis prix d’un exemplaire.` : tr('Aucun objet en vente.');
      if (focus !== undefined) (list.children[focus]?.querySelector('button') || type.control).focus();
    }
    const roll = run(d.status, async () => {
      const { items } = await load();
      lines = Shop.stock({ type: type.control.value, catalogue: items, levels: window.partyLevels(), cursed: Dwellers.CURSED }).map(({ id, qty, price }) => ({ id, qty, price: written(price) }));
      touched = false;
      draw();
    });
    type.control.addEventListener('change', () => { if (!touched) roll(); });
    const save = wide(token ? tr('Enregistrer') : tr('Poser le marchand'), run(d.status, async () => {
      keep();
      if (!token && !name.control.value.trim()) { name.control.focus(); throw new Error(tr('Donnez un nom au marchand.')); }
      const items = lines.map((item, at) => {
        const qty = Number(item.qty), price = Shop.read(item.price), title = tr.given(nameOf(item));
        if (!Number.isInteger(qty) || qty < 1 || qty > Shop.MAX_QTY) { inputs[at].qty.focus(); throw new Error(tr`${title} : de 1 à ${Shop.MAX_QTY} exemplaires.`); }
        if (price === null) { inputs[at].price.focus(); throw new Error(tr`${title} : écrivez un prix en pièces d’or, par exemple 12,5.`); }
        return { ...(item.key ? { key: item.key } : item.id ? { id: item.id } : { name: item.name }), qty, price };
      });
      const percent = Number(rate.control.value);
      if (rate.control.value === '' || !Number.isInteger(percent) || percent < 0 || percent > 100) { rate.control.focus(); throw new Error(tr('Indiquez de 0 à 100 %.')); }
      const next = { mode: mode.control.value, buys: box.checked, rate: percent, items };
      if (token) await emit('shop:set', { tokenId, shop: next, was, language: LANGUAGE });
      else await emit('shop:place', { name: name.control.value.trim(), ...viewCenter(), shop: next, language: LANGUAGE });
      d.box.close();
      notify(token ? tr('Boutique enregistrée.') : tr`${name.control.value.trim()} est sur la carte.`);
    })), foot = el('div', null, 'actions'), stock = el('div', null, 'actions'), rules = el('div', null, 'cols');
    stock.append(type.wrapper, button(tr('Tirer un stock'), () => { if (!touched || !lines.length || confirm(tr('Remplacer le stock actuel ?'))) roll(); }));
    rules.append(mode.wrapper, rate.wrapper);
    foot.append(save);
    if (shop) foot.append(button(tr('Retirer la boutique'), () => { if (confirm(tr('Retirer la boutique ? Le pion reste sur la carte.'))) run(d.status, async () => { await emit('shop:set', { tokenId, shop: null }); d.box.close(); })(); }));
    place.append(...(token ? [] : [name.wrapper]), rules, buys, stock, count, list, more, foot);
    draw();
    load().then(({ items }) => {
      more.append(finder(tr('Ajouter un objet, 5E ou à vous'), items, d.status, (text, entry) => {
        if (lines.length >= Shop.MAX_LINES) throw new Error(tr`${Shop.MAX_LINES} objets différents maximum par boutique.`);
        keep();
        touched = true;
        lines.push(entry ? { id: entry.id, qty: 1, price: written(Shop.priceOf(entry)) } : { name: text, qty: 1, price: '' });
        draw();
        inputs.at(-1).price.focus();
      }).node);
      if (fresh) roll(); else draw();
    }).catch(error => { d.status.textContent = error.message; });
  }
  /** Bouton « Boutique » d'un pion, pour son éditeur et sa fiche de téléphone. */
  window.shopButton = (token, before) => (token.type === 'player' || window.secretsAway() ? null : button(tr('Boutique'), () => { before(); if (tokenOf(token.id)?.shop) openShop(token.id); else editShop(token.id); }));

  /** Marchands de la scène, et de quoi en poser un. */
  function shopsUI() {
    if (!master()) return;
    const here = (tacticalMapState.tokens || []).filter(token => token.shop);
    if (!here.length) return editShop();
    const d = dialog(tr('Marchands')), list = el('ul', null, 'dialog-list');
    list.append(...here.map(token => {
      const row = el('li', null, 'dialog-row'), text = el('span'), see = button(tr('Ouvrir'), () => { d.box.close(); openShop(token.id); });
      see.setAttribute('aria-label', tr`Ouvrir la boutique de ${token.name}`);
      text.append(el('b', token.name), el('small', isDown(token) ? tr('À terre') : MODES.find(([key]) => key === token.shop.mode)[1]));
      row.append(text, see);
      return row;
    }));
    d.body.prepend(list, wide(tr('Nouveau marchand'), () => { d.box.close(); editShop(); }));
  }
  window.shopsUI = shopsUI;
  document.getElementById('btn-shops').addEventListener('click', shopsUI);

  // --- Donner des pièces -----------------------------------------------------------------------------
  window.giveCoinsUI = slot => {
    const from = charactersCache.get(Number(slot)), others = heroes().filter(hero => hero.slot !== Number(slot)), purse = Shop.purseOf(from?.inventory);
    if (!from) return;
    if (!others.length) return notify(tr('Il n’y a pas d’autre héros à cette table.'));
    if (!purse) return notify(tr`${from.name} n’a pas de pièces.`);
    const d = dialog(tr`${from.name} : donner des pièces`), who = selectField(tr('À qui'), others.map(hero => [String(hero.slot), hero.name])), amount = priceField(tr('Montant, en pièces d’or'), null);
    d.body.prepend(el('p', tr`Dans sa bourse : ${money(purse)}.`, 'hint'), who.wrapper, amount.wrapper, wide(tr('Donner'), run(d.status, async () => {
      const value = amount.read(), to = others.find(hero => String(hero.slot) === who.control.value);
      if (!value) { amount.control.focus(); throw new Error(tr('Écrivez un montant en pièces d’or, par exemple 12,5.')); }
      await ask('coins:give', { slot: from.slot, to: to.slot, amount: value, language: LANGUAGE });
      d.box.close();
      notify(tr`${money(value)} pour ${to.name}.`);
    })));
  };
  document.addEventListener('click', event => { const open = event.target.closest('button[data-action="give-coins"]'); if (open) window.giveCoinsUI(open.dataset.slot); });

  // --- Suivi : boutiques ouvertes à toute la table ---------------------------------------------------
  const board = el('section', null, 'requests shops hidden'), rows = el('ul');
  board.setAttribute('aria-label', tr('Boutiques ouvertes'));
  board.append(el('h3', tr('Boutiques ouvertes')), rows);
  document.querySelector('.dock .requests.progress').after(board);
  let known = null, table = null, drawn = '';
  window.followShops = () => {
    const open = CURRENT_ROLE === 'player' ? tacticalMapState.shops || [] : [], here = `${CURRENT_ROOM}|${CURRENT_EPOCH}`, signature = JSON.stringify(open.map(({ id, name }) => [id, name]));
    const fresh = known && table === here ? open.filter(({ id }) => !known.has(id)) : [];
    known = new Set(open.map(({ id }) => id));
    table = here;
    if (signature !== drawn) {
      drawn = signature;
      board.classList.toggle('hidden', !open.length);
      rows.replaceChildren(...open.map(({ id, name }) => {
        const node = el('li', null, 'request'), actions = el('div', null, 'actions'), enter = button(tr('Entrer'), () => { if (tacticalMapState.currentTurn) notify(tr('La boutique attend la fin du combat.')); else openShop(id); });
        enter.classList.add('btn-s', 'btn-primary');
        enter.setAttribute('aria-label', tr`Entrer chez ${name}`);
        actions.append(enter);
        node.append(el('strong', name), actions);
        return node;
      }));
    }
    refresh?.();
    if (fresh.length) notify(tr`Boutique ouverte : ${fresh.map(({ name }) => name).join(', ')}.`);
  };
  window.shopMoney = { money, priceField };
})();
