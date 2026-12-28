'use strict';

// Fiche d'un héros ou d'un PNJ : on la remplit, on lance ses jets, on la montre, on l'imprime.
(() => {
  const { el, button, field, selectField, dialog, ask, emit } = window.VttUI;
  let state = { templates: [], offered: [SheetRules.CLASSIC], npcs: [] };
  window.sheetState = () => state;
  window.allTemplates = () => [...SheetRules.BUILTIN, ...state.templates];
  const templateOf = actor => SheetRules.templateFor(state.templates, actor);
  const actorOf = target => (target.npcId ? state.npcs.find(npc => npc.id === target.npcId) : charactersCache.get(Number(target.slot))) || null;
  const isMine = target => CURRENT_ROLE === 'player' && target.npcId === undefined && mySlots.includes(Number(target.slot));
  const isClassic = actor => (actor.templateId || SheetRules.CLASSIC) === SheetRules.CLASSIC;
  const readable = (actor, target) => CURRENT_ROLE === 'mj' || isMine(target) || actor.sheetShared || target.npcId !== undefined;

  /** Jauges reliées au pion, avec le nom que leur donne la fiche. */
  window.heroVitals = char => ['hp', 'energy'].flatMap(type => {
    const linked = SheetRules.boundTo(templateOf(char), type);
    if (!linked) return [];
    const { value, max } = SheetRules.stored(linked, char);
    return [{ type, label: linked.label, value, max }];
  });
  /** Nombres à montrer en tête : ceux qui se lancent aux dés, sinon les premiers. Rien si la fiche est privée. */
  window.heroStats = char => {
    const template = templateOf(char), numbers = SheetRules.fieldsOf(template).filter(item => item.type === 'number');
    const chosen = (numbers.some(item => item.roll) ? numbers.filter(item => item.roll) : numbers).slice(0, 6);
    const open = readable(char, { slot: char.slot });
    return chosen.filter(item => open || SheetRules.BINDS[item.bind]?.attribute).map(item => ({ label: chosen.length > 3 ? item.label.slice(0, 3) : item.label, name: item.label, value: SheetRules.stored(item, char) }));
  };
  window.heroSubtitle = char => (isClassic(char) ? [char.race, char.class].filter(Boolean).map(tr.given).join(', ') : templateOf(char).name);
  window.canOpenSheet = char => readable(char, { slot: char.slot });

  // --- Jets --------------------------------------------------------------------------------
  const D20 = /(^|[+-])1?d20(?!\d)/;
  async function roll(target, label, formula, mode, status) {
    const actor = actorOf(target);
    try {
      let ready = SheetRules.expand(templateOf(actor), actor, formula);
      if (mode) ready = ready.replace(D20, `$12d20${mode === 'up' ? 'kh1' : 'kl1'}`);
      // Un PNJ dont la fiche est cachée ne donne pas son nom à la table.
      const who = target.npcId && !actor.sheetShared ? '' : `${actor.name}, `;
      const visibility = window.diceVisibility?.() || 'public', cast = await window.prepareThrow(ready, { secret: visibility !== 'public' });
      if (!cast) return;
      const { result } = await ask('dice:roll', { cast, formula: ready, label: `${who}${label}`.slice(0, 60), visibility });
      const text = result.blind ? tr`${label} : jet envoyé au MJ.` : tr`${label} : ${result.total} (${result.formula})`;
      window.afterDice(() => { status.textContent = text; });
    } catch (error) { status.textContent = error.message; }
    finally { window.throwDone(); }
  }
  const shownFormula = (actor, formula) => { try { return SheetRules.expand(templateOf(actor), actor, formula); } catch { return null; } };

  // --- Champs ------------------------------------------------------------------------------
  /** Un champ de la fiche : { node, sync }. `ctx` : fiche, droits, enregistrement et jets. */
  function fieldView(item, ctx) {
    const { target } = ctx, writable = ctx.editable && (CURRENT_ROLE === 'mj' || !item.gm);
    const box = el('div', null, `sheet-field is-${item.type}${item.multiline || item.type === 'list' ? ' is-wide' : ''}`);
    const id = `sheet-${item.key}-${++fieldView.count}`;
    const label = el('label', item.label);
    label.htmlFor = id;
    let shown = SheetRules.stored(item, actorOf(target));
    // Pendant l'enregistrement, l'état reçu date d'avant : il ne doit pas effacer ce qu'on vient de saisir.
    let saving = 0;
    const save = async (value, { exact = true } = {}) => {
      saving++;
      const result = await ctx.save({ [item.key]: value }, exact ? { [item.key]: shown } : undefined);
      saving--;
      const actor = actorOf(target);
      if (result && actor) SheetRules.keep(item, actor, result.changed[0].after);
      if (actor) shown = SheetRules.stored(item, actor);
      if (result) window.refreshSheets();
      return Boolean(result);
    };
    const formula = item.roll || (item.type === 'roll' && item.formula);
    const rollButton = formula && ctx.canRoll ? button('', () => ctx.roll(item.label, formula)) : null;
    if (rollButton) rollButton.classList.add('sheet-roll');
    const syncRoll = () => {
      if (!rollButton) return;
      const text = shownFormula(actorOf(target), formula);
      rollButton.innerHTML = Icons.html('dice');
      rollButton.append(text || tr('Lancer'));
      rollButton.setAttribute('aria-label', tr`Lancer ${item.label}${text ? tr` : ${text}` : ''}`);
    };
    const input = (type, value) => { const control = el('input', null, 'input'); Object.assign(control, { id, type, value }); return control; };
    const whole = control => (control.value.trim() === '' || !Number.isInteger(Number(control.value)) ? null : Number(control.value));
    const view = { node: box, sync() { syncRoll(); } };
    const update = draw => { view.sync = () => { if (!box.contains(document.activeElement) || document.activeElement.type === 'button') { shown = SheetRules.stored(item, actorOf(target)); draw(shown); } syncRoll(); }; };

    if (item.type === 'roll') { box.append(el('span', item.label, 'label')); if (rollButton) box.append(rollButton); }
    else if (item.type === 'portrait') {
      const picture = el('img'), none = el('p', tr('Aucun portrait'), 'hint');
      box.append(picture, none);
      if (writable) {
        label.textContent = tr('Changer le portrait');
        const file = input('file', '');
        file.accept = 'image/png,image/jpeg,image/webp';
        const remove = button(tr('Retirer'), () => save(null, { exact: false }));
        file.addEventListener('change', async () => {
          if (!file.files[0]) return;
          ctx.status.textContent = tr('Envoi du portrait');
          try { if (await save(await uploadImage(file.files[0], { maxSide: 1024 }), { exact: false })) ctx.status.textContent = tr('Portrait enregistré.'); }
          catch (error) { ctx.status.textContent = error.message; }
          file.value = '';
        });
        box.append(label, file, remove);
        update(url => remove.classList.toggle('hidden', !url));
      }
      const inner = view.sync;
      view.sync = () => {
        const { portraitUrl, name } = actorOf(target);
        if (portraitUrl) { if (picture.getAttribute('src') !== portraitUrl) picture.src = portraitUrl; picture.alt = tr`Portrait de ${name}`; }
        picture.classList.toggle('hidden', !portraitUrl);
        none.classList.toggle('hidden', Boolean(portraitUrl));
        inner();
      };
    } else if (item.type === 'calc') {
      const output = el('output');
      output.id = id;
      output.setAttribute('aria-live', 'off');
      box.append(label, output);
      view.sync = () => { let value = '—'; try { value = SheetRules.numberOf(templateOf(actorOf(target)), actorOf(target), item.key); } catch { /* champ caché ou calcul impossible */ } output.textContent = value; };
    } else if (item.type === 'check') {
      const control = input('checkbox', 'on');
      control.className = '';
      control.disabled = !writable;
      const line = el('label', null, 'check');
      line.append(control, el('span', item.label));
      control.addEventListener('change', async () => { if (!await save(control.checked, { exact: false })) control.checked = shown; });
      box.append(line);
      if (rollButton) box.append(rollButton);
      view.sync = () => { shown = SheetRules.stored(item, actorOf(target)); control.checked = shown; syncRoll(); };
    } else if (item.type === 'counter') {
      const value = input('number', ''), max = input('number', ''), row = el('div', null, 'sheet-counter');
      value.min = max.min = 0;
      max.setAttribute('aria-label', tr`${item.label}, maximum`);
      max.removeAttribute('id');
      value.disabled = max.disabled = !writable;
      const step = delta => { const b = button(delta < 0 ? '−' : '+', () => save({ delta }, { exact: false })); b.setAttribute('aria-label', tr`${item.label} : ${delta < 0 ? tr('un de moins') : tr('un de plus')}`); return b; };
      const change = (control, part) => control.addEventListener('change', async () => {
        const number = whole(control);
        if (number === null) ctx.status.textContent = tr`${item.label} : indiquez un nombre entier.`;
        else await save({ [part]: number }, { exact: false });
        control.value = shown[part];
      });
      change(value, 'value');
      change(max, 'max');
      row.append(...(writable ? [step(-1)] : []), value, el('span', '/'), max, ...(writable ? [step(1)] : []));
      box.append(label, row);
      if (rollButton) box.append(rollButton);
      update(now => { value.value = now.value; max.value = now.max; });
    } else if (item.type === 'list') {
      const rows = el('div', null, 'sheet-rows');
      label.removeAttribute('for');
      const read = () => [...rows.children].map(row => {
        const [name, note, third, worn] = row.querySelectorAll('input'), { spell, level, up } = row.source || {};
        const more = item.armor ? { kind: row.querySelector('select').value, ac: whole(third) ?? 0, worn: worn.checked } : item.rolls ? { roll: third.value, ...(level && { spell, level, ...(up && { up }) }) } : {};
        return { name: name.value, note: note.value, ...more };
      });
      let casts = [];
      const commit = () => save(read());
      const line = (row, index) => {
        const node = el('div', null, 'sheet-row');
        node.source = row;
        const cell = (value, text, max) => { const control = el('input', null, 'input'); Object.assign(control, { value: value || '', maxLength: max, placeholder: text, disabled: !writable }); control.setAttribute('aria-label', tr`${item.label}, ligne ${index + 1} : ${text.toLowerCase()}`); control.addEventListener('change', commit); return control; };
        node.append(cell(row.name, tr('Nom'), 120), cell(row.note, tr('Note'), 600));
        if (item.armor) {
          const kind = el('select', null, 'input'), value = cell(String(row.ac ?? 0), tr('Valeur d’armure'), 3), worn = el('input'), check = el('label', null, 'check');
          kind.append(...Object.entries(SheetRules.WORN).map(([id, text]) => { const option = el('option', text); option.value = id; return option; }));
          kind.value = row.kind || 'other';
          kind.disabled = worn.disabled = !writable;
          kind.setAttribute('aria-label', tr`${item.label}, ligne ${index + 1} : ${tr('Type').toLowerCase()}`);
          Object.assign(value, { type: 'number', min: -20, max: 40 });
          value.classList.add('sheet-ac');
          worn.type = 'checkbox';
          worn.checked = row.worn === true;
          worn.setAttribute('aria-label', tr`${row.name || tr`la ligne ${index + 1}`} : porté`);
          kind.addEventListener('change', commit);
          worn.addEventListener('change', commit);
          check.append(worn, el('span', tr('Porté')));
          node.append(kind, value, check);
        }
        if (item.rolls) {
          const dice = cell(row.roll, tr('Jet, ex. 1d20+@…'), 200);
          node.append(dice);
          if (ctx.canRoll) { const go = button('', () => (dice.value.trim() ? ctx.roll(...ctx.raised(row, node.querySelector('input').value || item.label, dice.value)) : (ctx.status.textContent = tr('Écrivez d’abord un jet, par exemple 1d6+2.')))); go.innerHTML = Icons.html('dice'); go.classList.add('btn-icon'); go.setAttribute('aria-label', tr`Lancer ${row.name || tr`la ligne ${index + 1}`}`); node.append(go); }
        }
        if (writable) { const remove = button('', async () => { node.remove(); await commit(); rows.replaceChildren(...shown.map(line)); }); remove.innerHTML = Icons.html('close'); remove.classList.add('btn-icon'); remove.setAttribute('aria-label', tr`Retirer ${row.name || tr`la ligne ${index + 1}`}`); node.append(remove); }
        // Un sort attaque puis blesse : son emplacement se choisit une fois, sous sa première ligne.
        if (item.rolls && row.level && ctx.editable && shown[index - 1]?.spell !== row.spell) { const cast = castLine(row, ctx); casts.push(cast); node.append(cast.node); }
        return node;
      };
      box.append(label, rows);
      if (writable) box.append(button(tr('Ajouter une ligne'), () => { rows.append(line({}, rows.children.length)); rows.lastElementChild.querySelector('input').focus(); }));
      let drawn = null;
      update(now => { const signature = JSON.stringify(now); if (signature === drawn && rows.children.length === now.length) return; drawn = signature; casts = []; rows.replaceChildren(...now.map(line)); });
      const plain = view.sync;
      view.sync = () => { plain(); casts = casts.filter(cast => cast.node.isConnected || !rows.isConnected); for (const cast of casts) cast.sync(); };
      if (!writable) { const inner = view.sync; view.sync = () => { inner(); if (!shown.length) rows.replaceChildren(el('p', tr('Rien pour l’instant.'), 'hint')); }; }
    } else {
      let control;
      if (item.type === 'choice') { control = el('select', null, 'input'); control.id = id; control.append(...item.options.map(option => { const node = el('option', item.key === 'lanceur' ? tr.given(option) : option); node.value = option; return node; })); }
      else if (item.multiline) { control = el('textarea', null, 'input'); Object.assign(control, { id, rows: 5, maxLength: 10000 }); }
      else { control = input(item.type === 'number' ? 'number' : 'text', ''); if (item.type === 'number') for (const limit of ['min', 'max']) if (item[limit] !== undefined) control[limit] = item[limit]; if (item.type === 'text') control.maxLength = 300; }
      control.disabled = !writable;
      control.addEventListener('change', async () => {
        const value = item.type === 'number' ? whole(control) : control.value;
        if (value === null) { ctx.status.textContent = tr`${item.label} : indiquez un nombre entier.`; control.value = shown; return; }
        // En cas de refus, un texte reste à l'écran pour ne pas être perdu.
        if (!await save(value) && item.type !== 'text') control.value = shown;
      });
      box.append(label, control);
      if (rollButton) box.append(rollButton);
      update(now => { control.value = now; });
    }
    if (item.gm || item.secret) box.append(el('small', item.secret ? tr('Caché aux joueurs') : tr('Modifié par le MJ'), 'sheet-mark'));
    const { sync } = view;
    view.sync = () => { if (!saving) sync(); };
    return view;
  }
  fieldView.count = 0;

  /** Emplacements de la fiche, du 1er au 9e niveau : ceux qui existent, avec ce qu'il en reste. */
  function slotsOf(actor) {
    const template = templateOf(actor);
    return SheetRules.SLOT_LEVELS.flatMap(level => {
      const item = SheetRules.fieldAt(template, SheetRules.slotKey(level));
      if (item?.type !== 'counter') return [];
      const { value, max } = SheetRules.stored(item, actor);
      return max > 0 ? [{ level, value, max }] : [];
    });
  }
  /** Niveau auquel un sort est lancé : celui choisi, sinon le premier emplacement qui reste. */
  function castAt(ctx, { spell, level }) {
    const slots = slotsOf(actorOf(ctx.target)).filter(slot => slot.level >= level), chosen = ctx.levels.get(spell);
    if (chosen >= level && (!slots.length || chosen === level || slots.some(slot => slot.level === chosen))) return chosen;
    return (slots.find(slot => slot.value > 0) || slots[0])?.level || level;
  }
  /** Sous un sort : à quel niveau le lancer, et l'emplacement à dépenser. */
  function castLine(row, ctx) {
    const node = el('div', null, 'sheet-cast'), label = el('label', tr('Lancer au niveau')), choice = el('select', null, 'input');
    choice.id = `sheet-cast-${++fieldView.count}`;
    label.htmlFor = choice.id;
    choice.setAttribute('aria-label', tr`${row.name} : lancer au niveau`);
    const spend = button(tr('Dépenser l’emplacement'), async () => {
      const level = castAt(ctx, row), slot = slotsOf(actorOf(ctx.target)).find(item => item.level === level);
      if (!slot?.value) return;
      if (await ctx.save({ [SheetRules.slotKey(level)]: { delta: -1 } })) ctx.status.textContent = tr`Emplacement de niveau ${level} dépensé, reste ${slot.value - 1}.`;
    });
    spend.setAttribute('aria-label', tr`${row.name} : dépenser l’emplacement`);
    node.append(label, choice, spend);
    choice.addEventListener('change', () => { ctx.levels.set(row.spell, Number(choice.value)); sync(); });
    let drawn = null;
    function sync() {
      const slots = slotsOf(actorOf(ctx.target)).filter(slot => slot.level >= row.level), level = castAt(ctx, row);
      const levels = slots.length ? [...new Set([row.level, ...slots.map(slot => slot.level)])] : SheetRules.SLOT_LEVELS.filter(at => at >= row.level);
      const names = levels.map(at => { const slot = slots.find(item => item.level === at); return slot ? tr`${at} (reste ${slot.value})` : String(at); }), signature = names.join();
      if (signature !== drawn) { drawn = signature; choice.replaceChildren(...names.map((text, at) => { const option = el('option', text); option.value = levels[at]; return option; })); }
      choice.value = level;
      // Un bouton désactivé perdrait le focus au clavier : il reste là, sans effet.
      spend.classList.toggle('hidden', !slots.length);
      spend.setAttribute('aria-disabled', String(!slots.find(item => item.level === level)?.value));
    }
    sync();
    return { node, sync };
  }
  /** Rubrique des emplacements : seuls les niveaux du héros se montrent, et un repos les rend tous. */
  function restLine(ctx) {
    const node = el('div', null, 'actions sheet-rest');
    node.append(button(tr('Récupérer les emplacements'), async () => {
      const spent = slotsOf(actorOf(ctx.target)).filter(slot => slot.value < slot.max);
      if (!spent.length) { ctx.status.textContent = tr('Aucun emplacement dépensé.'); return; }
      if (await ctx.save(Object.fromEntries(spent.map(({ level, max }) => [SheetRules.slotKey(level), { value: max }])))) ctx.status.textContent = tr('Emplacements récupérés.');
    }));
    return { node, sync() { node.classList.toggle('hidden', !slotsOf(actorOf(ctx.target)).length); } };
  }
  const SLOT_KEYS = SheetRules.SLOT_LEVELS.map(SheetRules.slotKey);
  const slotShown = (actor, item) => {
    if (!SLOT_KEYS.includes(item.key) || item.type !== 'counter') return true;
    const caster = SheetRules.fieldAt(templateOf(actor), 'lanceur');
    return caster?.type !== 'choice' || SheetRules.stored(caster, actor) === SheetRules.BY_HAND || SheetRules.stored(item, actor).max > 0;
  };

  /** Un sort ajouté a besoin du DD des sorts : tant qu'il manque, on propose de le calculer. */
  function castingNotice(ctx) {
    const node = el('div', null, 'sheet-notice hidden'), row = el('div', null, 'actions');
    const number = key => { const actor = actorOf(ctx.target); try { return SheetRules.numberOf(templateOf(actor), actor, key); } catch { return null; } };
    const abilities = [['int', tr('Intelligence')], ['sag', tr('Sagesse')], ['cha', tr('Charisme')]];
    const choice = selectField(tr('Caractéristique d’incantation'), abilities);
    let chosen = false;
    choice.control.addEventListener('change', () => { chosen = true; });
    const fill = button(tr('Remplir le DD des sorts'), async () => {
      const value = 8 + number('maitrise') + number(`mod_${choice.control.value}`);
      if (await ctx.save({ dd_sorts: value })) ctx.status.textContent = tr`DD des sorts réglé sur ${value}.`;
    });
    row.append(choice.wrapper, fill);
    node.append(el('p', tr('Les jets de vos sorts utilisent le DD des sorts, encore à 0. Choisissez votre caractéristique d’incantation pour le remplir.')), row);
    return { node, sync() {
      const actor = actorOf(ctx.target), template = templateOf(actor), known = abilities.every(([key]) => number(`mod_${key}`) !== null) && number('maitrise') !== null;
      const list = SheetRules.fieldAt(template, 'sorts'), waiting = list?.type === 'list' && SheetRules.stored(list, actor).some(spell => spell.roll?.includes('@dd_sorts'));
      const need = ctx.editable && known && waiting && number('dd_sorts') === 0;
      if (need && !chosen) choice.control.value = abilities.map(([key]) => key).sort((a, b) => number(`mod_${b}`) - number(`mod_${a}`))[0];
      node.classList.toggle('hidden', !need);
    } };
  }

  // --- Fenêtre -------------------------------------------------------------------------------
  const open = new Set();
  let awaited = null;
  window.refreshSheets = () => {
    window.dispatchEvent(new Event('spells'));
    if (awaited && actorOf(awaited) && readable(actorOf(awaited), awaited)) { const target = awaited; awaited = null; window.openSheet(target); }
    for (const sheet of [...open]) sheet();
  };
  /** Fiche tout juste créée : l'état de la table peut arriver un instant après la réponse. */
  window.openNewSheet = target => { awaited = target; window.refreshSheets(); };
  window.openSheet = target => {
    const first = actorOf(target);
    if (!first) return notify(tr('Cette fiche n’est plus disponible.'));
    if (!readable(first, target)) return notify(tr('Cette fiche n’est pas montrée à la table.'));
    const gm = CURRENT_ROLE === 'mj', editable = gm || isMine(target), d = dialog(first.name);
    d.box.classList.add('dialog-wide', 'sheet');
    const heading = d.box.querySelector('h2'), tools = el('div', null, 'sheet-tools'), content = el('div', null, 'sheet-body');
    const mode = selectField(tr('Dé de 20'), [['', tr('Normal')], ['up', tr('Avantage')], ['down', tr('Désavantage')]]);
    let queue = Promise.resolve();
    const ctx = {
      target, editable, canRoll: editable, status: d.status, levels: new Map(),
      // Un sort lancé plus haut : son nom le dit, ses dés suivent.
      raised: (row, name, formula) => { const steps = row.level ? castAt(ctx, row) - row.level : 0; return steps > 0 ? [tr`${name} (niveau ${row.level + steps})`, SheetRules.raise(formula.trim(), row.up, steps)] : [name, formula]; },
      // L'une après l'autre : deux champs quittés coup sur coup ne se gênent pas.
      save: (changes, expect) => (queue = queue.then(async () => {
        try { const result = await ask('sheet:set', { target, changes, expect }); if (!d.status.textContent.includes(' : ')) d.status.textContent = ''; return result; }
        catch (error) { d.status.textContent = error.message; return null; }
      })),
      roll: async (label, formula) => { await queue; await roll(target, label, formula, mode.control.value, d.status); }
    };
    if (editable) {
      const name = field(tr('Nom'));
      name.control.maxLength = target.npcId ? 80 : 30;
      name.control.value = first.name;
      name.control.addEventListener('change', async () => {
        try {
          const value = name.control.value.trim();
          if (target.npcId) await emit('npc:save', { npcId: target.npcId, fields: { name: value } });
          else if (gm) await emit('char:update_full', { slot: target.slot, fields: { name: value } });
          else await ask('char:rename', { slot: target.slot, name: value });
        } catch (error) { d.status.textContent = error.message; name.control.value = actorOf(target)?.name || ''; }
      });
      tools.append(name.wrapper);
      mode.wrapper.classList.add('sheet-mode');
      tools.append(mode.wrapper);
    }
    const model = selectField(tr('Modèle de fiche'), []);
    if (gm) {
      model.control.addEventListener('change', async () => { try { await emit('sheet:assign', { target, templateId: model.control.value }); } catch (error) { d.status.textContent = error.message; } });
      tools.append(model.wrapper);
    }
    const actions = el('div', null, 'actions'), shared = el('input');
    shared.type = 'checkbox';
    if (editable) {
      const line = el('label', null, 'check');
      line.append(shared, el('span', tr('Montrer cette fiche à la table')));
      shared.addEventListener('change', async () => { try { await ask('sheet:share', { target, shared: shared.checked }); } catch (error) { d.status.textContent = error.message; shared.checked = !shared.checked; } });
      actions.append(line);
    }
    actions.append(button(tr('Imprimer'), () => printSheet(target)));
    const strikes = target.npcId && CURRENT_ROLE === 'mj' && !window.secretsAway() && (tacticalMapState.tokens || []).find(token => token.npcId === target.npcId && !(tacticalMapState.bosses || []).some(boss => boss.tokenId === token.id));
    if (strikes) actions.append(button(tr('Attaques'), () => { d.box.close(); window.openMonster(strikes.id); }));
    d.status.classList.add('sheet-status');
    d.body.append(tools, actions);
    if (gm && target.npcId) d.body.append(npcSettings(target, d));
    const split = el('div', null, 'sheet-split'), notice = castingNotice(ctx);
    split.append(content);
    d.body.append(split);
    // Volet des sorts et objets 5E : pour un héros dont la fiche a les listes qui les reçoivent.
    let panel = null, fresh = null;
    const book = button(tr('Sorts et objets 5E'), () => {
      if (panel) { panel.remove(); panel = null; }
      else split.prepend(panel = window.srdPanel({ slot: target.slot, kinds: accepted(), box: d.box, zone: content, status: d.status, added: name => { fresh = name; refresh(); } }));
      d.box.classList.toggle('has-panel', Boolean(panel));
      book.setAttribute('aria-expanded', String(Boolean(panel)));
    });
    const accepted = () => [['spells', 'sorts'], ['items', 'attaques']].filter(([, key]) => { const list = SheetRules.fieldAt(templateOf(actorOf(target)), key); return list?.type === 'list' && list.rolls; }).map(([kind]) => kind);
    book.setAttribute('aria-expanded', 'false');
    if (editable && target.npcId === undefined) actions.append(book);
    const lock = editable && target.npcId === undefined && window.sheetLock(Number(target.slot), d.status);
    if (lock) { actions.after(lock.node); d.box.addEventListener('close', lock.drop); }
    const spells = editable && window.spellList(target, d.status);
    if (spells) d.body.append(spells.node);
    const forms = editable && target.npcId === undefined && window.formSection({ slot: Number(target.slot) }, d.status);
    if (forms) d.body.append(forms.node);

    let drawn = null, views = [];
    const refresh = () => {
      const actor = actorOf(target);
      if (!actor || !readable(actor, target) || (editable && CURRENT_ROLE !== 'mj' && !isMine(target))) return d.box.close();
      const template = templateOf(actor);
      heading.textContent = actor.name;
      shared.checked = Boolean(actor.sheetShared);
      const choices = JSON.stringify(window.allTemplates().map(t => [t.id, t.name]));
      if (gm && model.drawn !== choices) { model.drawn = choices; model.control.replaceChildren(...window.allTemplates().map(t => { const option = el('option', t.name); option.value = t.id; return option; })); }
      model.control.value = template.id;
      const signature = JSON.stringify([template, window.secretsAway?.()]);
      if (signature !== drawn) {
        drawn = signature;
        views = [];
        content.replaceChildren(...template.sections.map(section => {
          const part = el('section', null, 'sheet-section'), grid = el('div', null, 'sheet-fields');
          const made = section.fields.filter(item => !item.secret || !window.secretsAway?.()).map(item => fieldView(item, ctx));
          views.push(...made);
          const fields = section.fields.filter(item => !item.secret || !window.secretsAway?.()), slotted = fields.some(item => SLOT_KEYS.includes(item.key));
          if (slotted) views.push({ sync: () => fields.forEach((item, at) => made[at].node.classList.toggle('hidden', !slotShown(actorOf(target), item))) });
          grid.append(...made.map(view => view.node));
          const spellsAt = section.fields.filter(item => !item.secret || !window.secretsAway?.()).findIndex(item => item.key === 'sorts');
          if (spellsAt >= 0) made[spellsAt].node.before(notice.node);
          if (section.name) part.append(el('h3', section.name));
          part.append(grid);
          if (slotted && editable) { const rest = restLine(ctx); part.append(rest.node); views.push(rest); }
          return part;
        }));
        mode.wrapper.classList.toggle('hidden', !JSON.stringify(template).includes('d20') && !JSON.stringify(actor.values || {}).includes('d20'));
      }
      for (const view of views) view.sync();
      notice.sync();
      book.classList.toggle('hidden', !accepted().length);
      if (panel && !accepted().length) book.click();
      // La ligne tout juste ajoutée se montre, dès que la fiche la reçoit.
      const row = fresh && [...content.querySelectorAll('.sheet-row')].find(node => node.querySelector('input').value === fresh);
      if (row) { fresh = null; row.classList.add('is-new'); if (matchMedia('(min-width: 900px)').matches) row.scrollIntoView({ block: 'center' }); }
      if (spells) spells.sync();
      if (lock) lock.sync();
    };
    open.add(refresh);
    d.box.addEventListener('close', () => open.delete(refresh));
    refresh();
  };

  /** Ce qui concerne le pion et le rangement d'un PNJ. */
  function npcSettings(target, d) {
    const npc = actorOf(target), box = el('details', null, 'dialog-set'), parts = el('div', null, 'cols');
    const folder = field(tr('Dossier')), size = selectField(tr('Taille du pion'), window.VttUI.TOKEN_SIZES), color = field(tr('Couleur du pion'), 'color'), icon = field(tr('Symbole sans portrait'));
    folder.control.value = npc.folder;
    folder.control.maxLength = 60;
    size.control.value = npc.size;
    color.control.value = npc.color;
    icon.control.value = npc.icon;
    icon.control.maxLength = 8;
    const save = (control, key, read = value => value) => control.addEventListener('change', async () => { try { await emit('npc:save', { npcId: target.npcId, fields: { [key]: read(control.value) } }); } catch (error) { d.status.textContent = error.message; } });
    save(folder.control, 'folder');
    save(size.control, 'size', Number);
    save(color.control, 'color');
    save(icon.control, 'icon');
    parts.append(folder.wrapper, size.wrapper, icon.wrapper, color.wrapper);
    box.append(el('summary', tr('Pion et dossier')), el('p', tr('Chaque pion posé garde ses propres points de vie. Changer cette fiche ne modifie pas les pions déjà sur la carte.'), 'hint'), parts);
    return box;
  }

  // --- Impression ------------------------------------------------------------------------------
  function printSheet(target) {
    const actor = actorOf(target), template = templateOf(actor), page = el('article', null, 'print-sheet');
    page.append(el('h1', actor.name));
    const subtitle = target.npcId ? '' : [actor.title, isClassic(actor) && window.heroSubtitle(actor)].filter(Boolean).join(', ');
    if (subtitle) page.append(el('p', subtitle));
    const portrait = actor.portraitUrl && SheetRules.fieldsOf(template).some(item => item.type === 'portrait');
    if (portrait) { const picture = el('img'); picture.src = actor.portraitUrl; picture.alt = ''; page.append(picture); }
    const bonus = item => { const text = item.roll && shownFormula(actor, item.roll); return text ? ` (${text})` : ''; };
    // Une fiche imprimée circule autour de la table : les champs cachés n'y figurent pas.
    for (const section of template.sections) {
      const part = el('section'), short = el('dl');
      part.append(el('h2', section.name), short);
      for (const item of section.fields) {
        if (item.type === 'portrait' || item.secret || !slotShown(actor, item)) continue;
        const value = item.type === 'calc' || item.type === 'roll' ? null : SheetRules.stored(item, actor);
        if (item.type === 'list') {
          const table = el('table');
          table.append(el('caption', item.label), ...value.map(row => { const line = el('tr'); line.append(el('td', row.name), el('td', row.note), ...(item.rolls ? [el('td', shownFormula(actor, row.roll || '') || row.roll)] : []), ...(item.armor ? [el('td', `${SheetRules.WORN[row.kind] || ''} ${row.ac ?? 0}`), el('td', row.worn ? '☒' : '☐')] : [])); return line; }));
          if (value.length) part.append(table);
          continue;
        }
        if (item.multiline) { if (value) part.append(el('h3', item.label), el('p', value, 'print-text')); continue; }
        let text = value;
        if (item.type === 'calc') { try { text = SheetRules.numberOf(template, actor, item.key); } catch { text = '—'; } }
        if (item.type === 'roll') text = shownFormula(actor, item.formula) || '';
        if (item.type === 'counter') text = `${value.value} / ${value.max}`;
        if (item.type === 'check') text = value ? '☒' : '☐';
        const pair = el('div');
        pair.append(el('dt', item.label), el('dd', `${text}${bonus(item)}`));
        short.append(pair);
      }
      if (part.children.length > 2 || short.children.length) page.append(part);
    }
    if (actor.inventory?.length) {
      const part = el('section'), list = el('ul');
      list.append(...actor.inventory.map(thing => el('li', `${thing.name}${thing.qty > 1 ? ` × ${thing.qty}` : ''}${thing.desc ? tr` : ${thing.desc}` : ''}`)));
      part.append(el('h2', tr('Inventaire')), list);
      page.append(part);
    }
    document.body.append(page);
    document.body.classList.add('is-printing');
    const done = () => { page.remove(); document.body.classList.remove('is-printing'); };
    window.addEventListener('afterprint', done, { once: true });
    const picture = page.querySelector('img');
    Promise.resolve(picture?.decode()).catch(() => {}).then(() => window.print());
  }

  window.onSheets = next => {
    state = next;
    window.dispatchEvent(new Event('sheets'));
    if (charactersCache.size) updateCharactersGrid([...charactersCache.values()]);
    else window.refreshSheets();
    window.renderMyHero?.();
  };
  document.addEventListener('click', event => {
    const node = event.target.closest('button[data-action="open-sheet"]');
    if (node) window.openSheet({ slot: Number(node.dataset.slot) });
  });

  // --- Création d'un héros --------------------------------------------------------------------------
  const picker = document.getElementById('forge-template');
  let chosen = null;
  const choice = selectField(tr('Modèle de fiche'), []);
  picker.append(choice.wrapper);
  choice.control.addEventListener('change', () => { chosen = choice.control.value; window.syncForgeTemplate(); });
  /** Modèle choisi pour le héros à créer. Hors du modèle d'origine, seuls le nom et la couleur sont demandés. */
  window.syncForgeTemplate = () => {
    const offered = state.offered.map(id => SheetRules.templateOf(state.templates, id)).filter(Boolean);
    if (!offered.some(t => t.id === chosen)) chosen = offered[0]?.id || SheetRules.CLASSIC;
    choice.control.replaceChildren(...offered.map(t => { const option = el('option', t.name); option.value = t.id; return option; }));
    choice.control.value = chosen;
    picker.classList.toggle('hidden', offered.length < 2);
    document.querySelector('.create').classList.toggle('is-custom', chosen !== SheetRules.CLASSIC);
    return chosen;
  };
  window.addEventListener('sheets', () => window.syncForgeTemplate());
})();
