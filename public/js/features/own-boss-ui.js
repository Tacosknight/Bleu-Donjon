'use strict';

// Boss composés par le MJ : son identité, ses phases et ses attaques. Il se range dans la bibliothèque,
// puis se pose depuis « Combat de boss ». Le serveur contrôle tout avant de l'enregistrer.
(() => {
  const { el, button, field, selectField, dialog, emit, run, imageField, TOKEN_SIZES, checkbox } = window.VttUI;
  const ICONS = [['dragon', tr('Dragon')], ['statue', tr('Statue')], ['skeleton', tr('Squelette')], ['ghost', tr('Spectre')], ['imp', tr('Démon')], ['witch', tr('Sorcière')], ['lich', tr('Liche')], ['minotaur', tr('Minotaure')], ['hydra', tr('Hydre')], ['troll', tr('Troll')], ['wolf', tr('Bête')], ['spider', tr('Araignée')], ['bat', tr('Chauve-souris')], ['fire', tr('Flamme')], ['person', tr('Humanoïde')], ['cloud', tr('Nuage')]];
  const KINDS = { strike: tr('Attaque'), major: tr('Annoncée un tour avant'), legendary: tr('Légendaire') };
  const START = { name: '', title: '', icon: 'dragon', color: '#7a2f3a', size: 140, hp: 140, ac: 16, bonus: 7, dc: 15, phases: 2, attacks: [] };
  const phasesText = phases => (phases.length > 1 ? tr`phases ${new Intl.ListFormat(LANGUAGE, { type: 'conjunction' }).format(phases.map(String))}` : tr`phase ${phases[0]}`);
  /** Force d'un boss, d'où viennent les dégâts proposés : Brasecime, +7, fait environ 11 dégâts par coup. */
  const forceOf = ({ bonus }) => ({ damage: Math.max(4, bonus * 1.6), flat: Math.max(0, Math.min(6, Math.round(bonus / 2))) });

  /** `id` : boss de la bibliothèque à modifier. `boss` seul : point de départ d'un nouveau. */
  /** `note` : ce que la copie d'un boss fourni ne garde pas. */
  window.editBoss = ({ id = null, boss = null, note = '' }) => {
    if (CURRENT_ROLE !== 'mj') return;
    const draft = structuredClone({ ...START, ...boss }), d = dialog(id ? tr`Modifier ${draft.name}` : tr('Composer un boss')), form = el('div', null, 'stack own-boss');
    d.box.classList.add('dialog-wide');
    const name = field(tr('Nom')), title = field(tr('Surnom (facultatif)')), size = selectField(tr('Taille'), TOKEN_SIZES.filter(([value]) => value >= 40)), icon = selectField(tr('Symbole'), ICONS), color = field(tr('Couleur'), 'color'), picture = imageField(tr('Illustration (facultatif)'));
    Object.assign(name.control, { maxLength: 60, value: draft.name });
    Object.assign(title.control, { maxLength: 80, value: draft.title || '' });
    size.control.value = draft.size;
    icon.control.value = draft.icon;
    color.control.value = draft.color;
    const seen = el('img', null, 'form-picture hidden'), drop = button(tr('Retirer l’image'), () => { draft.imageUrl = null; picture.control.value = ''; showPicture(); });
    seen.alt = tr('Illustration du boss');
    const showPicture = () => { for (const node of [seen, drop]) node.classList.toggle('hidden', !draft.imageUrl); if (draft.imageUrl) seen.src = draft.imageUrl; };
    picture.control.addEventListener('change', run(d.status, async () => {
      if (!picture.control.files[0]) return;
      d.status.textContent = tr('Envoi de l’image');
      draft.imageUrl = await window.uploadImage(picture.control.files[0]);
      d.status.textContent = '';
      showPicture();
    }));
    const numbers = Object.fromEntries([['hp', tr('PV'), 2, 9999], ['ac', tr('CA'), 0, 99], ['bonus', tr('Bonus d’attaque'), -20, 40], ['dc', tr('DD des sauvegardes'), 0, 60]].map(([key, label, min, max]) => {
      const view = field(label, 'number');
      Object.assign(view.control, { min, max, value: draft[key], inputMode: 'numeric' });
      return [key, view];
    }));
    const phases = selectField(tr('Phases'), [[1, tr('Une seule')], [2, tr('Deux, la seconde à la moitié des PV')], [3, tr('Trois, à chaque tiers des PV')]]), guard = checkbox(tr('Garde : moitié des dégâts de face, puis aussi de dos dès la phase 2'), draft.guard === true);
    phases.control.value = draft.phases;
    const list = el('ul', null, 'boss-attacks'), idle = el('p', null, 'boss-warning'), add = button(tr('Ajouter une attaque'), () => compose(null));
    idle.setAttribute('role', 'status');

    /** Les réglages lus à l'écran, avec les attaques déjà composées. */
    const now = () => ({ ...draft, name: name.control.value, title: title.control.value, size: Number(size.control.value), icon: icon.control.value, color: color.control.value, guard: guard.control.checked, phases: Number(phases.control.value),
      ...Object.fromEntries(Object.entries(numbers).map(([key, { control }]) => [key, control.value === '' ? NaN : Number(control.value)])) });
    function draw() {
      d.status.textContent = '';
      const boss = now();
      list.replaceChildren(...draft.attacks.map((attack, i) => {
        const item = el('li'), text = el('div');
        text.append(el('strong', attack.name), el('small', `${KINDS[attack.kind]}, ${phasesText(attack.phases)}. ${window.StrikeWords.facts({ ...attack, kind: attack.save ? 'save' : 'hit', bonus: boss.bonus, dc: boss.dc })}.`));
        const link = (label, action) => { const node = el('button', label, 'link'); node.type = 'button'; node.setAttribute('aria-label', `${label} ${attack.name}`); node.addEventListener('click', action); return node; };
        item.append(text, link(tr('Modifier'), () => compose(i)), link(tr('Retirer'), () => { draft.attacks.splice(i, 1); draw(); add.focus(); }));
        return item;
      }));
      const missing = draft.attacks.length ? OwnAttacks.idlePhase(boss) : null;
      idle.textContent = !draft.attacks.length ? tr('Ajoutez au moins une attaque.') : missing ? tr`Phase ${missing} : ajoutez une attaque immédiate ou annoncée.` : '';
      idle.classList.toggle('hidden', !idle.textContent);
      add.disabled = draft.attacks.length >= OwnAttacks.MAX_BOSS;
    }
    /** Fenêtre d'une attaque. `at` : son rang, ou rien pour une nouvelle. */
    function compose(at) {
      const boss = now(), attack = at === null ? null : draft.attacks[at], inner = dialog(attack ? tr`Modifier : ${attack.name}` : tr('Une attaque de boss'));
      inner.box.classList.add('dialog-wide');
      const sheet = window.attackForm({ attack, boss, force: forceOf(boss), look: { size: boss.size, color: boss.color } }), actions = el('div', null, 'actions');
      const keep = button(tr('Garder cette attaque'), run(inner.status, () => { const ready = sheet.read(); if (at === null) draft.attacks.push(ready); else draft.attacks[at] = ready; inner.box.close(); draw(); }));
      keep.classList.add('btn-primary');
      actions.append(keep);
      inner.body.append(sheet.node, actions);
      inner.box.addEventListener('close', () => { sheet.stop(); add.focus(); });
      sheet.name.focus();
    }
    // Moins de phases : une attaque qui n'en a plus sert dans la dernière.
    phases.control.addEventListener('change', () => {
      const count = Number(phases.control.value), before = draft.phases;
      draft.phases = count;
      for (const attack of draft.attacks) {
        attack.phases = attack.phases.filter(phase => phase <= count);
        if (!attack.phases.length) attack.phases = [count];
        // Une attaque de la dernière phase sert encore dans celle qu'on ajoute.
        if (count > before && attack.phases.includes(before)) attack.phases.push(...Array.from({ length: count - before }, (_, i) => before + 1 + i));
      }
      draw();
    });
    for (const key of ['bonus', 'dc']) numbers[key].control.addEventListener('input', draw);

    const save = button(tr('Enregistrer ce boss'), run(d.status, async () => {
      let ready;
      try { ready = OwnAttacks.readBoss(now()); }
      catch (error) { throw error.attack === undefined ? error : new Error(`${draft.attacks[error.attack].name} : ${tr.server(error.message)}`); }
      const { result } = id ? await emit('library:update', { id, fields: { boss: ready } }) : await emit('library:create', { type: 'boss', name: ready.name, data: ready });
      d.box.close();
      window.bossUI(result.id);
    }));
    save.classList.add('btn-primary');
    const cols = (...views) => { const box = el('div', null, 'cols'); box.append(...views.map(({ wrapper }) => wrapper)); return box; }, cells = el('div', null, 'boss-numbers'), actions = el('div', null, 'actions');
    cells.append(...Object.values(numbers).map(({ wrapper }) => wrapper));
    actions.append(save, button(tr('Annuler'), () => { d.box.close(); window.bossUI(id); }));
    form.append(cols(name, title), cols(size, icon), cols(color, picture), seen, drop, cells, phases.wrapper, guard.wrapper, el('h3', tr('Ses attaques')), list, idle, add, actions);
    if (note) d.body.append(el('p', note, 'hint'));
    d.body.append(form);
    showPicture();
    draw();
    name.control.focus();
  };
})();
