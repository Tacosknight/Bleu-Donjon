'use strict';

// Énigmes des salles : dalles, balance, statues, rayon de lumière. Le joueur y touche ; le MJ voit et change la solution.
window.puzzles = (() => {
  const { el, button, selectField, dialog, ask, emit, run } = window.VttUI;
  const CELL = Grid.CELL, gm = () => CURRENT_ROLE === 'mj', capital = text => text.charAt(0).toUpperCase() + text.slice(1);
  const SIGN_NAMES = [tr('le triangle'), tr('la vague'), tr('la porte'), tr('l’arbre'), tr('le cercle'), tr('la tente')];
  const WAYS = [tr('le nord'), tr('l’est'), tr('le sud'), tr('l’ouest')], TILTS = [tr('penché à droite'), tr('couché'), tr('penché à gauche'), tr('debout')];
  const SPOTS = { N: tr('la statue du nord'), NE: tr('la statue du nord-est'), E: tr('la statue de l’est'), SE: tr('la statue du sud-est'), S: tr('la statue du sud'), SO: tr('la statue du sud-ouest'), O: tr('la statue de l’ouest'), NO: tr('la statue du nord-ouest') };
  const SIDES = [tr('à gauche'), tr('à droite'), tr('en haut'), tr('en bas')];
  // Les plateaux portent le nom de leur place à l'écran, quelle que soit la rotation de la salle.
  const [LEFT, RIGHT, TOP, BOTTOM] = [tr('plateau de gauche'), tr('plateau de droite'), tr('plateau du haut'), tr('plateau du bas')], PANS = [[LEFT, RIGHT], [TOP, BOTTOM], [RIGHT, LEFT], [BOTTOM, TOP]], SHORT = [[0, 1], [2, 3], [1, 0], [3, 2]];
  const puzzleOf = prop => (tacticalMapState.puzzles || []).find(({ id }) => id === prop.piece?.puzzle);

  /** Ce que cet écran sait d'une pièce. Le joueur le reçoit du serveur ; le MJ le tire de l'énigme. */
  function view(prop) {
    if (!prop.piece || !gm()) return prop.piece || null;
    const puzzle = puzzleOf(prop);
    if (!puzzle) return null;
    const { role } = prop.piece, moves = !['clue', 'source', 'crystal'].includes(role);
    return { ...Puzzles.stateOf(tacticalMapState, puzzle, prop.piece), can: moves && !puzzle.solved, clue: Puzzles.clueOf(tacticalMapState, puzzle, prop.piece) };
  }
  const scalesLook = prop => (view(prop)?.role === 'scales' ? prop : (tacticalMapState.props || []).find(item => item.piece && view(item)?.role === 'scales'))?.look;
  const pansOf = prop => PANS[scalesLook(prop)?.turn || 0];
  const statueName = ({ number, spot }) => (spot ? SPOTS[spot] : tr`la statue ${number}`);

  /** État d'une pièce, en quelques mots. */
  function state(prop) {
    const now = view(prop);
    if (!now) return '';
    const { role, solved } = now, end = solved && role !== 'clue' ? tr('résolue') : '';
    const words = {
      slab: () => [SIGN_NAMES[now.sign], now.on ? tr('allumée') : tr('éteinte')], statue: () => [statueName(now), tr`regarde ${WAYS[now.turn]}`], mirror: () => [tr`miroir ${now.number}`, TILTS[now.turn]],
      crystal: () => [now.on ? tr('allumé') : tr('éteint')], weight: () => [tr`poids : ${SIGN_NAMES[now.sign]}`, now.at ? tr`posé sur le ${pansOf(prop)[Number(now.at === 'right')]}` : tr('sur son socle')],
      scales: () => [now.tilt ? tr`penche vers le ${pansOf(prop)[Number(now.tilt > 0)]}` : tr('en équilibre')], source: () => [], clue: () => []
    }[role]();
    return [...words, end].filter(Boolean).join(', ');
  }
  /** Un indice, écrit par le MJ ou tiré de la solution. */
  function clueText(clue, prop) {
    if (!clue) return '';
    if (clue.text !== undefined) return clue.text;
    if (clue.type === 'slab') return tr`Signe numéro ${clue.rank} : ${SIGN_NAMES[clue.sign]}.`;
    if (clue.type === 'statue') return capital(tr`${statueName(clue)} doit regarder ${WAYS[clue.turn]}.`);
    if (clue.type === 'mirror') return tr`Miroir ${clue.number} : ${TILTS[clue.turn]}.`;
    if (clue.type === 'base') return tr`Le ${pansOf(prop)[0]} porte déjà un poids de ${clue.weight}.`;
    return tr`Ce poids pèse ${clue.weight}.`;
  }

  // --- Dessin ------------------------------------------------------------------------------------
  const spanOf = prop => RoomFurniture.spanOf(prop.look || { w: 1, h: 1 }).map(n => n * CELL);
  /** Demi-largeur et demi-hauteur où un clic touche la pièce. Une dalle laisse ses bords au déplacement de la carte. */
  const zone = prop => spanOf(prop).map(n => (view(prop)?.role === 'slab' ? Math.min(n / 2, 36) : n / 2 + 3));
  function sign(ctx, index, x, y, r, color, width = 3) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(new Path2D(RoomFurniture.SIGNS[index](x, y, r)));
  }
  const dot = (ctx, x, y, r, fill, line = MAP_THEME.ink, width = 2.5) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(); } };
  const frame = (ctx, prop, now, active) => { const [w, h] = spanOf(prop); if (active || now.role !== 'slab' && (now.can || now.clue)) window.drawCorners(ctx, { x: prop.x, y: prop.y, w, h, linked: Boolean(now.can || now.clue), active }); };
  const paint = {
    slab(ctx, prop, now) {
      if (!now.on) return;
      const [w] = spanOf(prop), side = w * 0.84;
      ctx.fillStyle = MAP_THEME.gm;
      ctx.fillRect(prop.x - side / 2, prop.y - side / 2, side, side);
      ctx.strokeStyle = MAP_THEME.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(prop.x - side / 2, prop.y - side / 2, side, side);
      sign(ctx, now.sign, prop.x, prop.y, w / 4, MAP_THEME.ink, 4);
    },
    weight(ctx, { x, y }, now) {
      ctx.fillStyle = MAP_THEME.line;
      ctx.fillRect(x - 19, y - 19, 38, 38);
      if (!now.at) return sign(ctx, now.sign, x, y, 13, MAP_THEME.ink, 3.5);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = MAP_THEME.ink;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 12, y - 12, 24, 24);
      ctx.setLineDash([]);
    },
    scales(ctx, prop, now) {
      const { w, h, turn } = prop.look, r = Math.min(w / 5, h / 2 - 0.15) * CELL, far = (w / 2) * CELL - r - 6, angle = turn * Math.PI / 2;
      [-1, 1].forEach((side, at) => {
        const x = prop.x + Math.cos(angle) * far * side, y = prop.y + Math.sin(angle) * far * side, low = now.tilt === side, even = now.tilt === 0;
        dot(ctx, x, y, r * (low ? 1.06 : even ? 1 : 0.92), even ? MAP_THEME.gm : MAP_THEME.line, MAP_THEME.ink, low ? 7 : 3);
        // Le poids imposé, puis ceux qu'on a posés.
        const held = [...(at ? [] : [null]), ...now.weights.filter(weight => weight.at === (at ? 'right' : 'left')).map(weight => weight.sign)], per = held.length > 4 ? 3 : 2, gap = Math.min(46, r * 0.62);
        held.forEach((mark, n) => {
          const row = Math.floor(n / per), inRow = Math.min(per, held.length - row * per), px = x + (n % per - (inRow - 1) / 2) * gap, py = y + (row - (Math.ceil(held.length / per) - 1) / 2) * gap, half = gap * 0.42;
          ctx.fillStyle = mark === null ? MAP_THEME.ink : MAP_THEME.line;
          ctx.fillRect(px - half, py - half, half * 2, half * 2);
          ctx.strokeStyle = MAP_THEME.ink;
          ctx.lineWidth = 2;
          ctx.strokeRect(px - half, py - half, half * 2, half * 2);
          if (mark !== null) sign(ctx, mark, px, py, half * 0.6, MAP_THEME.ink, 2);
        });
      });
    },
    statue(ctx, prop, now) {
      const [w] = spanOf(prop), angle = (now.turn - 1) * Math.PI / 2, image = window.furniturePicture({ ...prop.look, turn: now.turn });
      if (image.complete && image.naturalWidth) {
        ctx.fillStyle = MAP_THEME.line;
        ctx.fillRect(prop.x - w / 2 + 3, prop.y - w / 2 + 3, w - 6, w - 6);
        ctx.drawImage(image, prop.x - w / 2, prop.y - w / 2, w, w);
      }
      ctx.save();
      ctx.translate(prop.x, prop.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(w / 2 + 14, 0);
      ctx.lineTo(w / 2 - 12, -17);
      ctx.lineTo(w / 2 - 12, 17);
      ctx.closePath();
      ctx.fillStyle = now.solved ? MAP_THEME.gm : MAP_THEME.line;
      ctx.fill();
      ctx.strokeStyle = MAP_THEME.ink;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    },
    mirror(ctx, { x, y }, now) {
      dot(ctx, x, y, 22, MAP_THEME.line);
      const angle = [-Math.PI / 4, 0, Math.PI / 4, Math.PI / 2][now.turn], dx = Math.cos(angle) * 20, dy = Math.sin(angle) * 20;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.strokeStyle = MAP_THEME.ink;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
      dot(ctx, x + 19, y - 19, 9, MAP_THEME.ink, MAP_THEME.line, 1.5);
      ctx.fillStyle = MAP_THEME.line;
      ctx.font = '600 12px "Hanken Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(now.number), x + 19, y - 18.5);
    },
    crystal(ctx, { x, y }, now) {
      if (!now.on) return;
      dot(ctx, x, y, 24, MAP_THEME.gm);
      ctx.beginPath();
      for (const [n, [px, py]] of [[0, -18], [14, 0], [0, 18], [-14, 0]].entries()) ctx[n ? 'lineTo' : 'moveTo'](x + px, y + py);
      ctx.closePath();
      ctx.fillStyle = MAP_THEME.line;
      ctx.fill();
      ctx.stroke();
    }
  };
  const ABOVE = ['statue', 'mirror', 'crystal', 'source'];
  function draw(ctx, prop, active) {
    const now = view(prop);
    if (!now || ABOVE.includes(now.role)) return;
    paint[now.role]?.(ctx, prop, now);
    frame(ctx, prop, now, active);
  }
  /** Rayons, puis statues et miroirs, par-dessus le brouillard. */
  function drawAbove(ctx) {
    const pieces = (tacticalMapState.props || []).flatMap(prop => { const now = prop.piece && prop.look && view(prop); return now && ABOVE.includes(now.role) ? [[prop, now]] : []; });
    if (!pieces.length) return;
    const lines = new Map();
    for (const [prop, now] of pieces) {
      if (now.role === 'source' && gm()) { const { points } = Puzzles.beamOf(tacticalMapState, puzzleOf(prop)); points.slice(1).forEach((end, at) => lines.set(`${prop.id}${at}`, [points[at], end])); }
      for (const line of now.beam || []) lines.set(JSON.stringify(line), line);
    }
    ctx.save();
    ctx.lineCap = 'round';
    for (const [width, color] of [[12, 'rgba(227, 176, 33, 0.35)'], [6, MAP_THEME.gm], [2, MAP_THEME.line]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [a, b] of lines.values()) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      ctx.stroke();
    }
    ctx.restore();
    for (const [prop, now] of pieces) {
      ctx.save();
      paint[now.role]?.(ctx, prop, now);
      if (now.role !== 'source') frame(ctx, prop, now, hoveredProp?.id === prop.id);
      ctx.restore();
    }
  }

  // --- Fiche d'une pièce ------------------------------------------------------------------------------
  const detail = el('div', null, 'lock-detail puzzle-detail hidden');
  document.getElementById('prop-detail-doc-box').before(detail);
  const closeDetail = () => document.getElementById('btn-close-modal-prop-detail').click();
  let shown = null;
  const keyOf = prop => prop.piece && JSON.stringify([prop.id, view(prop)]);
  const signIcon = index => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'puzzle-sign'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', RoomFurniture.SIGNS[index](12, 12, 8)); svg.append(path); return svg; };
  function show(prop) {
    const now = view(prop), clue = now && clueText(now.clue, prop);
    shown = keyOf(prop);
    detail.replaceChildren();
    detail.classList.toggle('hidden', !now || (!now.can && !clue && !now.solved && !gm()));
    if (detail.classList.contains('hidden')) return;
    const status = el('p', null, 'form-status');
    status.setAttribute('role', 'status');
    const act = (label, data, close = false) => button(label, run(status, async () => {
      try {
        const { outcome } = await ask('puzzle:play', { propId: prop.id, ...data });
        if (outcome === 'wrong') notify(tr('Mauvaise dalle : la suite s’éteint.'));
        if (outcome === 'solved') notify(tr('Énigme résolue.'));
        if (close || outcome === 'solved') closeDetail();
      } catch (error) {
        if (!error.response?.pending) throw error;
        closeDetail();
        notify(tr.server(error.message));
      }
    }));
    if (clue) detail.append(el('p', clue, 'puzzle-clue'));
    if (now.solved) detail.append(el('p', tr('Cette énigme est résolue.')));
    else if (now.can) {
      const [left, right] = SHORT[scalesLook(prop)?.turn || 0].map(n => SIDES[n]), sides = (at, data) => [['left', tr`Poser ${left}`], ['right', tr`Poser ${right}`], [null, tr('Remettre sur son socle')]].filter(([to]) => to !== (at || null)).map(([to, label]) => act(label, { ...data, to }));
      if (now.role === 'slab') detail.append(act(tr('Toucher la dalle'), {}, true));
      if (now.role === 'statue') detail.append(act(tr('Tourner la statue'), {}));
      if (now.role === 'mirror') detail.append(act(tr('Tourner le miroir'), {}));
      if (now.role === 'weight') { const line = el('div', null, 'actions'); line.append(...sides(now.at, {})); detail.append(line); }
      if (now.role === 'scales') for (const weight of now.weights) {
        const line = el('div', null, 'actions puzzle-weight'), name = el('span');
        line.setAttribute('role', 'group');
        line.setAttribute('aria-label', tr`Poids : ${SIGN_NAMES[weight.sign]}`);
        name.append(signIcon(weight.sign), ' ', capital(SIGN_NAMES[weight.sign]));
        line.append(name, ...sides(weight.at, { weight: weight.index }));
        detail.append(line);
      }
      if (['slab', 'statue', 'mirror'].includes(now.role)) detail.querySelector('button').classList.add('btn-primary');
      if (now.ask) detail.append(el('p', tr('Le MJ doit accepter une fois ; ensuite, vous touchez librement à cette énigme.'), 'hint'));
    }
    if (gm()) detail.append(button(tr('Régler l’énigme'), () => { closeDetail(); edit(prop); }));
    detail.append(status);
  }
  const changed = prop => Boolean(prop.piece) && keyOf(prop) !== shown;
  /** Retient le bouton actif : après un geste, la fiche se redessine et le clavier y revient. */
  function focus() {
    const at = [...detail.querySelectorAll('button')].indexOf(document.activeElement);
    return at < 0 ? null : () => { const buttons = [...detail.querySelectorAll('button')]; (buttons[Math.min(at, buttons.length - 1)] || document.getElementById('btn-close-modal-prop-detail')).focus(); };
  }
  /** Ce qui fait du bruit quand cela change. */
  function mark(prop) {
    const now = prop.piece && view(prop);
    return now ? { solved: now.solved, state: JSON.stringify([now.on, now.turn, now.at]) } : null;
  }

  // --- Réglages du MJ -------------------------------------------------------------------------------
  /** `kept` : réglages en cours, quand la fenêtre revient d'un choix sur la carte. */
  function edit(prop, kept = null) {
    const puzzle = gm() && puzzleOf(prop);
    if (!puzzle) return;
    const map = tacticalMapState, { kind } = puzzle, of = role => Puzzles.piecesOf(map, puzzle, role), copy = value => structuredClone(value);
    const automatic = piece => clueText(Puzzles.clueOf(map, { ...puzzle, texts: {} }, piece), prop);
    const readers = of(kind === 'scales' ? 'weight' : 'clue');
    const draft = kept || { name: tr.given(puzzle.name), who: puzzle.who, solution: copy(puzzle.solution), effect: { actions: copy(puzzle.actions) }, wrong: { actions: copy(puzzle.wrong) }, clues: readers.map(({ piece }) => ({ index: piece.index, text: puzzle.texts[piece.index] ?? automatic(piece), on: puzzle.texts[piece.index] !== '' })) };
    const d = dialog(tr`Énigme : ${tr.given(puzzle.name)}`);
    const again = () => { const now = (tacticalMapState.props || []).find(item => item.id === prop.id); if (now) edit(now, draft); };
    const leave = async choose => { d.box.close(); await choose(); again(); };
    const input = (label, value, set, options = {}) => { const wrap = el('label', null, 'field'), control = el('input', null, 'input'); Object.assign(control, options, { value }); control.addEventListener('input', () => set(control.value)); wrap.append(el('span', label, 'label'), control); return wrap; };
    const choice = (label, options, value, set) => { const field = selectField(label, options); field.control.value = String(value); field.control.addEventListener('change', () => set(field.control.value)); return field.wrapper; };
    const group = title => { const box = el('fieldset', null, 'dialog-set'); box.append(el('legend', title)); return box; };

    const solution = group(tr('Solution')), grid = el('div', null, 'puzzle-grid');
    if (kind === 'slabs') {
      const signs = [...new Set(of('slab').map(({ piece }) => piece.sign))].sort();
      signs.forEach((_sign, at) => grid.append(choice(tr`Signe numéro ${at + 1}`, [...(at > 1 ? [['', tr('Aucun')]] : []), ...signs.map(index => [index, capital(SIGN_NAMES[index])])], draft.solution[at] ?? '', value => { draft.solution[at] = value === '' ? undefined : Number(value); })));
    } else if (kind === 'statues') of('statue').forEach((item, at) => grid.append(choice(capital(statueName(Puzzles.stateOf(map, puzzle, item.piece))), WAYS.map((way, n) => [n, tr`Regarde ${way}`]), draft.solution[at], value => { draft.solution[at] = Number(value); })));
    else if (kind === 'beam') of('mirror').forEach((_item, at) => grid.append(choice(tr`Miroir ${at + 1}`, [['', tr('Inutile, un leurre')], ...TILTS.map((tilt, n) => [n, capital(tilt)])], draft.solution[at] ?? '', value => { draft.solution[at] = value === '' ? null : Number(value); })));
    else {
      grid.append(input(tr`Poids imposé, ${pansOf(prop)[0]}`, draft.solution.base, value => { draft.solution.base = Number(value); }, { type: 'number', min: 1, max: 594 }));
      of('weight').forEach(({ piece }, at) => grid.append(input(tr`Poids : ${SIGN_NAMES[piece.sign]}`, draft.solution.weights[at], value => { draft.solution.weights[at] = Number(value); }, { type: 'number', min: 1, max: 99 })));
    }
    solution.append(grid);
    if (kind === 'scales') solution.append(el('p', tr('Toute position en équilibre convient.'), 'hint'));

    const clues = group(tr('Indices, lus de près'));
    if (!draft.clues.length) clues.append(el('p', tr('Cette salle n’a pas de socle gravé : donnez les indices vous-même.'), 'hint'));
    draft.clues.forEach((clue, at) => {
      const line = el('div', null, 'puzzle-line'), label = el('label', null, 'check'), box = el('input'), name = kind === 'scales' ? tr`Poids : ${SIGN_NAMES[readers[at]?.piece.sign]}` : tr`Socle ${at + 1}`;
      const text = input(name, clue.text, value => { clue.text = value; }, { type: 'text', maxLength: 500, placeholder: tr('Aucun indice') });
      Object.assign(box, { type: 'checkbox', checked: clue.on });
      box.setAttribute('aria-label', tr`Lisible, ${name}`);
      box.addEventListener('change', () => { clue.on = box.checked; });
      label.append(box, el('span', tr('Lisible')));
      line.append(text, label);
      clues.append(line);
    });

    const effect = group(tr('Une fois résolue')), types = { types: ['door', 'message', 'reveal'] }, done = window.actionList(draft.effect, leave, types);
    if (!draft.effect.actions.length) effect.append(el('p', tr('À relier : ajoutez une action, par exemple ouvrir une porte.'), 'hint'));
    effect.append(done.list, done.add);
    d.body.append(input(tr('Nom'), draft.name, value => { draft.name = value; }, { type: 'text', maxLength: 80 }), choice(tr('Qui touche aux pièces'), window.MECHANISM_WHO, draft.who, value => { draft.who = value; }), solution, clues, effect);
    if (kind === 'slabs') {
      const more = el('details'), wrong = window.actionList(draft.wrong, leave, types);
      more.open = draft.wrong.actions.length > 0;
      more.append(el('summary', tr('En cas de mauvaise dalle')), wrong.list, wrong.add);
      d.body.append(more);
    }
    const save = button(tr('Enregistrer'), run(d.status, async () => {
      const chosen = kind === 'slabs' ? draft.solution.filter(value => value !== undefined) : draft.solution, texts = {};
      draft.clues.forEach((clue, at) => { const text = clue.text.trim(), was = readers[at] ? automatic(readers[at].piece) : ''; if (!clue.on) texts[clue.index] = ''; else if (text && text !== was) texts[clue.index] = text; });
      await emit('puzzle:update', { puzzleId: puzzle.id, fields: { ...(draft.name.trim() !== tr.given(puzzle.name) && { name: draft.name }), who: draft.who, solution: chosen, texts, actions: draft.effect.actions, wrong: draft.wrong.actions } });
      d.box.close();
    }));
    save.classList.add('btn-primary');
    const after = (label, event, data) => button(label, run(d.status, async () => { await emit(event, { puzzleId: puzzle.id, ...data }); d.box.close(); }));
    const redraw = button(tr('Tirer une autre solution'), run(d.status, async () => { await emit('puzzle:reset', { puzzleId: puzzle.id, redraw: true }); d.box.close(); const now = (tacticalMapState.props || []).find(item => item.id === prop.id); if (now) edit(now); }));
    const foot = el('div', null, 'actions');
    foot.append(save, redraw, after(tr('Remettre au départ'), 'puzzle:reset'), ...(puzzle.solved ? [] : [after(tr('Résoudre maintenant'), 'puzzle:solve')]), button(tr('Nom, image et notes'), () => { d.box.close(); openPropEditModal(prop); }));
    d.body.append(foot);
  }
  return { view, state, zone, draw, drawAbove, show, changed, focus, mark, edit };
})();
