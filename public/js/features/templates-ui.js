'use strict';

// Modèles de fiche de la campagne : en choisir, en copier, en composer sans écrire de code.
(() => {
  const { el, button, field, selectField, dialog, emit, run } = window.VttUI;
  const { TYPES, BINDS, keyFor, fieldsOf } = SheetRules;
  const FORMAT = 'bleu-donjon-fiche';
  const checkbox = (text, checked, change) => {
    const label = el('label', null, 'check'), box = el('input');
    box.type = 'checkbox';
    box.checked = Boolean(checked);
    box.addEventListener('change', () => change(box.checked, box));
    label.append(box, el('span', text));
    return label;
  };
  function exportTemplate(template) {
    const { builtin, id, ...content } = template;
    const link = el('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ format: FORMAT, version: 1, template: content }, null, 2)], { type: 'application/json' }));
    link.download = `${keyFor(template.name)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  window.templatesUI = () => {
    const d = dialog(tr('Modèles de fiche'));
    d.box.classList.add('dialog-wide');
    const list = el('ul', null, 'dialog-list'), file = el('input', null, 'hidden'), foot = el('div', null, 'actions');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.setAttribute('aria-label', tr('Fichier de modèle'));
    file.addEventListener('change', run(d.status, async () => {
      const [chosen] = file.files;
      if (!chosen) return;
      if (chosen.size > 200000) throw new Error(tr('Ce fichier est trop volumineux pour un modèle de fiche.'));
      let data = null;
      try { data = JSON.parse(await chosen.text()); } catch { /* pas du JSON */ }
      file.value = '';
      if (data?.format !== FORMAT || !data.template) throw new Error(tr('Ce fichier n’est pas un modèle de fiche Bleu Donjon.'));
      if (data.version !== 1) throw new Error(tr('Ce modèle vient d’une version plus récente de Bleu Donjon.'));
      const { template } = await emit('sheet:save_template', { template: data.template, create: true });
      d.status.textContent = tr`« ${template.name} » est ajouté.`;
    }));
    const create = button(tr('Nouveau modèle'), () => templateEditor({ name: '', sections: [{ name: tr('Traits'), fields: [] }] }));
    create.classList.add('btn-primary');
    foot.append(create, button(tr('Importer un modèle'), () => file.click()), file);
    const line = template => {
      const item = el('li', null, 'dialog-row template-line'), { offered } = window.sheetState();
      const text = el('span'), count = fieldsOf(template).length;
      text.append(el('b', template.name), el('small', tr`${template.builtin ? tr('Fourni, ') : ''}${count} champ${count > 1 ? 's' : ''}`));
      const offer = checkbox(tr('Proposé aux joueurs'), offered.includes(template.id), async (on, box) => {
        d.status.textContent = '';
        try { await emit('sheet:offer', { templateIds: on ? [...offered, template.id] : offered.filter(id => id !== template.id) }); }
        catch (error) { d.status.textContent = error.message; box.checked = !on; }
      });
      const named = (node, name) => { node.setAttribute('aria-label', tr`${name} : ${template.name}`); return node; };
      const actions = el('div', null, 'actions');
      actions.append(template.builtin
        ? named(button(tr('Copier et modifier'), () => { const { id, builtin, ...content } = structuredClone(template); templateEditor({ ...content, name: tr`${template.name} (copie)` }); }), tr('Copier et modifier'))
        : named(button(tr('Modifier'), () => templateEditor(structuredClone(template))), tr('Modifier')));
      if (charactersCache.size) actions.append(named(button(tr('Donner aux héros'), run(d.status, async () => {
        const heroes = [...charactersCache.values()];
        if (!confirm(tr`Donner le modèle « ${template.name} » à ${heroes.length} héros ? Leurs PV, attributs et valeurs restent enregistrés.`)) return;
        for (const hero of heroes) await emit('sheet:assign', { target: { slot: hero.slot }, templateId: template.id });
        d.status.textContent = tr('Modèle donné aux héros.');
      })), tr('Donner aux héros')));
      actions.append(named(button(tr('Exporter'), () => exportTemplate(template)), tr('Exporter')));
      if (!template.builtin) {
        const remove = named(button(tr('Supprimer'), run(d.status, async () => { if (confirm(tr`Supprimer le modèle « ${template.name} » ?`)) await emit('sheet:delete_template', { templateId: template.id }); })), tr('Supprimer'));
        remove.classList.add('btn-danger');
        actions.append(remove);
      }
      item.append(text, offer, actions);
      return item;
    };
    const draw = () => list.replaceChildren(...window.allTemplates().map(line));
    window.addEventListener('sheets', draw);
    d.box.addEventListener('close', () => window.removeEventListener('sheets', draw));
    d.body.append(el('p', tr('Un modèle décrit les champs d’une fiche et les jets qui en partent. Plusieurs modèles peuvent servir dans la même campagne.'), 'hint'), list, foot);
    draw();
  };

  // --- Éditeur --------------------------------------------------------------------------------
  /** `draft` sans identifiant : nouveau modèle. */
  function templateEditor(draft) {
    const d = dialog(draft.id ? tr`Modifier « ${draft.name} »` : tr('Nouveau modèle de fiche'));
    d.box.classList.add('dialog-wide');
    const name = field(tr('Nom du modèle')), body = el('div', null, 'stack');
    name.control.maxLength = 60;
    name.control.value = draft.name;
    name.control.addEventListener('input', () => { draft.name = name.control.value; dirty = true; });
    let dirty = false, opened = null;
    d.box.addEventListener('cancel', event => { if (dirty && !confirm(tr('Fermer sans enregistrer ce modèle ?'))) event.preventDefault(); });
    const [close] = [...d.box.children].slice(-1);
    close.addEventListener('click', event => { if (dirty && !confirm(tr('Fermer sans enregistrer ce modèle ?'))) event.stopImmediatePropagation(); }, true);
    const keys = () => fieldsOf(draft).map(item => item.key);
    const change = () => { dirty = true; draw(); };
    const move = (list, index, step) => { const [item] = list.splice(index, 1); list.splice(index + step, 0, item); change(); };
    const tool = (icon, label, action, disabled = false) => { const node = button('', action); node.className = 'btn-icon'; node.innerHTML = Icons.html(icon); node.setAttribute('aria-label', label); node.title = label; node.disabled = disabled; return node; };

    /** Formule, avec de quoi y glisser la valeur d'un champ sans connaître son identifiant. */
    function formulaField(item, prop, label, hint) {
      const box = el('div', null, 'stack'), text = field(label), pick = selectField(tr('Insérer la valeur de'), []);
      const numeric = fieldsOf(draft).filter(other => other !== item && ['number', 'counter', 'check', 'choice', 'calc'].includes(other.type));
      if (prop === 'roll' && item.type !== 'choice') numeric.unshift(item);
      pick.control.append(new Option(tr('Choisir un champ'), ''), ...numeric.flatMap(other => [new Option(other.label, `@${other.key}`), ...(other.type === 'counter' ? [new Option(tr`${other.label}, maximum`, `@${other.key}.max`)] : [])]));
      text.control.maxLength = 200;
      text.control.value = item[prop] || '';
      const store = () => { item[prop] = text.control.value.trim(); dirty = true; };
      text.control.addEventListener('input', store);
      pick.control.addEventListener('change', () => {
        if (!pick.control.value) return;
        const at = text.control.selectionStart ?? text.control.value.length;
        text.control.setRangeText(pick.control.value, at, text.control.selectionEnd ?? at, 'end');
        pick.control.value = '';
        store();
        text.control.focus();
      });
      const row = el('div', null, 'cols');
      row.append(text.wrapper, pick.wrapper);
      box.append(row, el('p', hint, 'hint'));
      return box;
    }
    function details(item) {
      const box = el('div', null, 'stack template-details'), label = field(tr('Nom du champ')), type = selectField(tr('Type'), Object.entries(TYPES));
      label.control.maxLength = 60;
      label.control.value = item.label;
      label.control.addEventListener('input', () => { item.label = label.control.value; dirty = true; });
      type.control.value = item.type;
      type.control.addEventListener('change', () => {
        // Le nom et les droits restent ; le reste dépend du type.
        const { key, label: text, gm, secret } = item;
        for (const prop of Object.keys(item)) delete item[prop];
        Object.assign(item, { key, label: text, type: type.control.value, ...(gm && { gm }), ...(secret && { secret }) });
        if (item.type === 'choice') item.options = [tr('Premier choix'), tr('Second choix')];
        if (item.type === 'roll') item.formula = '1d20';
        if (item.type === 'calc') item.formula = '0';
        change();
      });
      const row = el('div', null, 'cols');
      row.append(label.wrapper, type.wrapper);
      box.append(row);
      const number = (prop, text) => {
        const input = field(text, 'number');
        input.control.value = item[prop] ?? '';
        input.control.addEventListener('input', () => { const value = Number(input.control.value); if (input.control.value === '') delete item[prop]; else item[prop] = Number.isInteger(value) ? value : input.control.value; dirty = true; });
        return input.wrapper;
      };
      if (item.type === 'number') { const limits = el('div', null, 'cols'); limits.append(number('default', tr('Valeur de départ')), number('min', tr('Minimum (facultatif)')), number('max', tr('Maximum (facultatif)'))); box.append(limits); }
      if (item.type === 'counter') { const limits = el('div', null, 'cols'); limits.append(number('default', tr('Valeur de départ')), number('defaultMax', tr('Maximum de départ, s’il est différent'))); box.append(limits); }
      if (item.type === 'text') box.append(checkbox(tr('Texte long, sur plusieurs lignes'), item.multiline, on => { item.multiline = on; dirty = true; }));
      if (item.type === 'list') box.append(checkbox(tr('Chaque ligne peut avoir son jet : attaques, sorts, compétences'), item.rolls, on => { item.rolls = on; dirty = true; }));
      if (item.type === 'choice') {
        const wrap = el('label', null, 'field'), text = el('textarea', null, 'input');
        text.rows = 4;
        text.value = item.options.join('\n');
        text.addEventListener('input', () => { item.options = text.value.split('\n').map(line => line.trim()).filter(Boolean); dirty = true; });
        wrap.append(el('span', tr('Choix, un par ligne'), 'label'), text);
        box.append(wrap);
      }
      if (item.type === 'calc') box.append(formulaField(item, 'formula', tr('Calcul'), tr('Nombres, champs, + − * / et parenthèses. Une division s’arrondit à l’inférieur : (@force-10)/2.')));
      if (item.type === 'roll') box.append(formulaField(item, 'formula', tr('Jet'), tr('Exemple : 2d6+@corps. Un calcul se met entre crochets : 1d20+[(@force-10)/2].')));
      if (['number', 'counter', 'check', 'choice'].includes(item.type)) box.append(formulaField(item, 'roll', tr('Jet associé (facultatif)'), item.type === 'check' ? tr('Une case cochée vaut 1, sinon 0 : 1d20+[@discretion*2].') : tr('Exemple : 1d20+@corps, ou [@corps]d6 pour une poignée de dés.')));
      const binds = Object.entries(BINDS).filter(([, bind]) => bind.types.includes(item.type));
      if (binds.length) {
        const link = selectField(tr('Relier à'), [['', tr('Rien')], ...binds.map(([id, bind]) => [id, bind.name])]);
        link.control.value = item.bind || '';
        link.control.addEventListener('change', () => { if (link.control.value) item.bind = link.control.value; else delete item.bind; dirty = true; });
        box.append(link.wrapper);
      }
      if (item.type !== 'calc' && item.type !== 'roll') {
        const who = selectField(tr('Le joueur le change'), [['free', tr('Librement')], ['ask', tr('Avec l’accord du MJ')], ['gm', tr('Jamais, seul le MJ')]]);
        who.control.value = SheetRules.accessOf(item);
        who.control.addEventListener('change', () => { item.gm = who.control.value === 'gm'; if (item.gm) delete item.access; else item.access = who.control.value; dirty = true; });
        box.append(who.wrapper);
      }
      if (item.type !== 'portrait') box.append(checkbox(tr('Caché aux joueurs, même sur leur propre fiche'), item.secret, on => { item.secret = on; dirty = true; }));
      return box;
    }
    function draw() {
      body.replaceChildren(...draft.sections.map((section, index) => {
        const part = el('fieldset', null, 'dialog-set'), title = field(tr('Nom de la rubrique')), head = el('div', null, 'template-section');
        part.append(el('legend', tr`Rubrique ${index + 1}`));
        title.control.maxLength = 60;
        title.control.value = section.name;
        title.control.addEventListener('input', () => { section.name = title.control.value; dirty = true; });
        head.append(title.wrapper, tool('up', tr`Monter la rubrique ${index + 1}`, () => move(draft.sections, index, -1), index === 0), tool('down', tr`Descendre la rubrique ${index + 1}`, () => move(draft.sections, index, 1), index === draft.sections.length - 1),
          tool('trash', tr`Supprimer la rubrique ${index + 1}`, () => { if (!section.fields.length || confirm(tr('Supprimer cette rubrique et ses champs ?'))) { draft.sections.splice(index, 1); change(); } }));
        part.append(head);
        section.fields.forEach((item, at) => {
          const box = el('div', null, 'template-field'), row = el('div', null, 'template-row'), open = opened === item.key;
          const toggle = button('', () => { opened = open ? null : item.key; draw(); body.querySelector(`[data-key="${item.key}"] button`).focus(); });
          toggle.className = 'template-name';
          toggle.setAttribute('aria-expanded', String(open));
          toggle.append(el('b', item.label || tr('Sans nom')), el('small', `${TYPES[item.type]}, @${item.key}`));
          box.dataset.key = item.key;
          row.append(toggle, tool('up', tr`Monter ${item.label}`, () => move(section.fields, at, -1), at === 0), tool('down', tr`Descendre ${item.label}`, () => move(section.fields, at, 1), at === section.fields.length - 1), tool('trash', tr`Supprimer ${item.label}`, () => { section.fields.splice(at, 1); change(); }));
          box.append(row);
          if (open) box.append(details(item));
          part.append(box);
        });
        const adding = el('div', null, 'template-add'), label = field(tr('Nouveau champ')), type = selectField(tr('Type'), Object.entries(TYPES));
        label.control.maxLength = 60;
        const add = () => {
          const text = label.control.value.trim();
          if (!text) { d.status.textContent = tr('Donnez un nom au champ.'); return label.control.focus(); }
          d.status.textContent = '';
          const item = { key: keyFor(text, keys()), label: text, type: type.control.value };
          if (item.type === 'choice') item.options = [tr('Premier choix'), tr('Second choix')];
          if (item.type === 'roll') item.formula = '1d20';
          if (item.type === 'calc') item.formula = '0';
          section.fields.push(item);
          opened = item.key;
          change();
          body.querySelector(`[data-key="${item.key}"]`).scrollIntoView({ block: 'nearest' });
          body.querySelectorAll('.template-add input')[index].focus({ preventScroll: true });
        };
        label.control.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); add(); } });
        adding.append(label.wrapper, type.wrapper, button(tr('Ajouter'), add));
        part.append(adding);
        return part;
      }));
    }
    const save = button(tr('Enregistrer le modèle'), run(d.status, async () => {
      if (!draft.name.trim()) { name.control.focus(); throw new Error(tr('Donnez un nom au modèle.')); }
      const { template } = await emit('sheet:save_template', { template: draft, create: !draft.id });
      dirty = false;
      d.box.close();
      notify(tr`Modèle « ${template.name} » enregistré.`);
    }));
    save.classList.add('btn-primary');
    const foot = el('div', null, 'actions');
    foot.append(button(tr('Ajouter une rubrique'), () => { draft.sections.push({ name: '', fields: [] }); change(); }), save);
    d.status.classList.add('sheet-status');
    d.body.append(name.wrapper, el('p', tr('L’identifiant qui suit @ sert dans les calculs et les jets. Il reste le même si vous renommez le champ.'), 'hint'), body, foot);
    draw();
  }
})();
