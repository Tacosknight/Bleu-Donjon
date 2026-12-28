'use strict';

// Métamorphose : choisir une forme, la permettre à un héros, la prendre et la quitter.
// `target` : { slot } pour un héros, { tokenId } pour une créature, comme pour le serveur.
(() => {
  const { el, button, field, selectField, dialog, ask, emit, run, imageField, TOKEN_SIZES } = window.VttUI;
  const ICONS = [['wolf', tr('Bête')], ['bat', tr('Chauve-souris')], ['spider', tr('Araignée')], ['dragon', tr('Dragon')], ['troll', tr('Troll')], ['imp', tr('Démon')], ['ghost', tr('Spectre')], ['skeleton', tr('Squelette')], ['elf', tr('Fée')], ['person', tr('Humanoïde')], ['statue', tr('Statue')], ['fire', tr('Flamme')], ['cloud', tr('Nuage')], ['pawn', tr('Pion')]];
  const tokenOf = target => (tacticalMapState.tokens || []).find(token => (target.tokenId === undefined ? token.type === 'player' && token.slot === target.slot : token.id === target.tokenId));
  const heroOf = target => (target.tokenId === undefined ? charactersCache.get(Number(target.slot)) : null);
  const formOf = target => (heroOf(target) || tokenOf(target))?.form || null;
  const lifeOf = form => (form.maxHp > 0 ? tr`${form.hp} / ${form.maxHp} PV` : tr('Apparence seule'));

  /** Fenêtre du MJ. `allow` : la forme se range sur la fiche du héros au lieu d'être prise. */
  window.openForms = (target, { allow = false } = {}) => {
    const hero = heroOf(target), name = hero?.name || tokenOf(target)?.name;
    if (CURRENT_ROLE !== 'mj' || !name) return;
    const d = dialog(allow ? tr`Permettre une forme à ${name}` : tr`Métamorphose de ${name}`);
    d.box.classList.add('dialog-wide', 'encounter', 'forms');
    const left = el('div', null, 'stack encounter-plan'), right = el('div', null, 'stack'), split = el('div', null, 'encounter-split');
    const label = field(tr('Nom de la forme')), hp = field(tr('PV de la forme'), 'number'), size = selectField(tr('Taille'), TOKEN_SIZES), icon = selectField(tr('Symbole'), ICONS), color = field(tr('Couleur'), 'color'), picture = imageField(tr('Illustration (facultatif)'));
    label.control.maxLength = 60;
    Object.assign(hp.control, { min: 0, max: 9999, value: 0 });
    size.control.value = 40;
    color.control.value = '#7c4a1e';
    let imageUrl = null;
    const seen = el('img', null, 'form-picture hidden'), drop = button(tr('Retirer l’image'), () => { imageUrl = null; picture.control.value = ''; show(); });
    seen.alt = tr('Illustration de la forme');
    const show = () => { seen.classList.toggle('hidden', !imageUrl); drop.classList.toggle('hidden', !imageUrl); if (imageUrl) seen.src = imageUrl; };
    picture.control.addEventListener('change', run(d.status, async () => {
      if (!picture.control.files[0]) return;
      d.status.textContent = tr('Envoi de l’image');
      imageUrl = await window.uploadImage(picture.control.files[0]);
      d.status.textContent = '';
      show();
    }));
    /** Une valeur absente de la liste (taille ou symbole d'un PNJ) y est ajoutée. */
    const choose = ({ control }, value, text) => { if (![...control.options].some(option => option.value === String(value))) { const option = el('option', text); option.value = value; control.append(option); } control.value = value; };
    const fill = (source, id) => run(d.status, async () => {
      const { form } = await emit('form:get', { source, id, language: LANGUAGE });
      label.control.value = form.name.slice(0, 60);
      hp.control.value = Math.min(9999, form.maxHp);
      choose(size, form.size, tr`Actuelle (${form.size} px)`);
      choose(icon, form.icon, tr('Celui de la créature'));
      color.control.value = form.color;
      imageUrl = form.imageUrl;
      show();
      d.status.textContent = tr`${form.name} : vérifiez, puis validez.`;
      submit.scrollIntoView({ block: 'nearest' });
    })();
    const secret = el('input'), hide = el('label', null, 'check');
    secret.type = 'checkbox';
    hide.append(secret, el('span', tr('Cacher sa vraie identité aux joueurs')));
    const submit = button(allow ? tr('Permettre cette forme') : tr('Transformer'), run(d.status, async () => {
      if (!label.control.value.trim()) { label.control.focus(); throw new Error(tr('Donnez un nom à la forme.')); }
      const life = Number(hp.control.value);
      if (hp.control.value === '' || !Number.isInteger(life)) { hp.control.focus(); throw new Error(tr('PV de la forme : indiquez un nombre entier.')); }
      const form = { name: label.control.value.trim(), icon: icon.control.value, color: color.control.value, size: Number(size.control.value), maxHp: life, imageUrl };
      await emit(allow ? 'form:allow' : 'form:take', { target, form, ...(!allow && { secret: secret.checked }) });
      d.box.close();
    }));
    submit.classList.add('btn-primary');
    const pair = (...fields) => { const row = el('div', null, 'cols'); row.append(...fields.map(item => item.wrapper)); return row; };
    left.append(label.wrapper, pair(hp, size), el('p', tr('Les dégâts touchent d’abord les PV de la forme. À 0, elle prend fin. Laissez 0 pour ne changer que l’apparence.'), 'hint'), pair(icon, color), picture.wrapper, seen, drop, ...(allow || hero ? [] : [hide]), submit);
    show();

    // Trois sources : les créatures 5E, le recueil, ou la forme écrite à la main à gauche.
    const tabs = el('div', null, 'segments'), shelf = el('div', null, 'stack'), npcs = window.sheetState().npcs;
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', tr('Partir d’une créature'));
    const shelves = { creatures: null, npcs: null };
    const open = key => {
      for (const tab of tabs.children) { const on = tab.dataset.shelf === key; tab.classList.toggle('is-active', on); tab.setAttribute('aria-pressed', String(on)); }
      if (shelves[key]) return shelf.replaceChildren(shelves[key]);
      if (key === 'npcs') {
        const list = el('ul', null, 'dialog-list');
        list.append(...npcs.map(npc => { const item = el('li', null, 'dialog-row'), pick = button(tr('Choisir'), () => fill('npc', npc.id)); pick.setAttribute('aria-label', tr`Choisir ${npc.name}`); item.append(el('span', npc.name), pick); return item; }));
        return shelf.replaceChildren(shelves.npcs = npcs.length ? list : el('p', tr('Le recueil est vide.'), 'hint'));
      }
      shelf.replaceChildren(el('p', tr('Chargement…'), 'hint'));
      run(d.status, async () => {
        shelves.creatures = (await window.srdCreatures(entry => fill('creature', entry.id), tr('Choisir'), name => tr`Choisir ${name}`)).node;
        if (tabs.querySelector('.is-active').dataset.shelf === 'creatures') shelf.replaceChildren(shelves.creatures);
      })();
    };
    for (const [key, text] of [['creatures', tr('Créatures 5E')], ['npcs', tr('Recueil')]]) { const tab = button(text, () => open(key)); tab.dataset.shelf = key; tabs.append(tab); }
    right.append(el('h3', tr('Partir d’une créature')), tabs, shelf);
    split.append(left, right);
    d.body.append(split);
    open('creatures');
    label.control.focus();
  };

  /** Rubrique d'une fiche ou d'un pion : forme en cours, formes permises, et ce que chacun peut faire. */
  window.formSection = (target, status, changed = () => {}) => {
    const gm = CURRENT_ROLE === 'mj', node = el('section', null, 'sheet-section form-section'), now = el('div', null, 'stack'), list = el('ul', null, 'dialog-list'), foot = el('div', null, 'actions');
    const life = field(tr('PV de la forme'), 'number');
    life.control.min = 0;
    life.control.addEventListener('change', run(status, async () => {
      const value = Number(life.control.value);
      if (life.control.value === '' || !Number.isInteger(value)) throw new Error(tr('PV de la forme : indiquez un nombre entier.'));
      await emit('form:hp', { target, hp: value });
    }));
    const state = el('p'), back = button(tr('Reprendre sa forme'), run(status, () => ask('form:leave', { target })));
    state.setAttribute('role', 'status');
    now.append(state, ...(gm ? [life.wrapper] : []), back);
    if (gm) {
      foot.append(button(tr('Métamorphose'), () => window.openForms(target)));
      if (heroOf(target)) foot.append(button(tr('Permettre une forme'), () => window.openForms(target, { allow: true })));
    }
    const title = el('h3', tr('Métamorphose')), none = el('p', tr('Aucune forme permise. Ajoutez celles que ce joueur peut prendre seul.'), 'hint');
    node.append(title, now, none, list, foot);
    let drawn = null, was;
    const sync = () => {
      if (was !== undefined && !node.isConnected) return window.removeEventListener('tokens', sync);
      const form = formOf(target), hero = heroOf(target), forms = hero?.forms || [], signature = JSON.stringify([form, forms]);
      if (signature === drawn) return;
      drawn = signature;
      if (was !== undefined && was !== Boolean(form)) changed();
      was = Boolean(form);
      node.classList.toggle('hidden', !gm && !form && !forms.length);
      now.classList.toggle('hidden', !form);
      none.classList.toggle('hidden', !gm || !hero || forms.length > 0);
      if (form) {
        const real = tokenOf(target)?.before?.name;
        state.textContent = tr`En forme de ${form.name}. ${lifeOf(form)}.`;
        if (form.secret && real) state.append(` ${tr`Vraie identité, cachée aux joueurs : ${real}.`}`);
        life.wrapper.classList.toggle('hidden', !(form.maxHp > 0));
        life.control.max = form.maxHp;
        if (document.activeElement !== life.control) life.control.value = form.hp;
      }
      list.replaceChildren(...forms.map(item => {
        const row = el('li', null, 'dialog-row'), text = el('span', item.name), take = button(tr('Prendre'), run(status, () => ask('form:take', { target, formId: item.id })));
        text.append(el('small', item.maxHp > 0 ? tr`${item.maxHp} PV` : tr('Apparence seule')));
        take.setAttribute('aria-label', tr`Prendre la forme ${item.name}`);
        row.append(text, take);
        if (gm) { const remove = button(tr('Retirer'), run(status, () => emit('form:forbid', { target, formId: item.id }))); remove.setAttribute('aria-label', tr`Retirer la forme ${item.name}`); row.append(remove); }
        return row;
      }));
    };
    sync();
    window.addEventListener('tokens', sync);
    return { node, sync };
  };
})();
