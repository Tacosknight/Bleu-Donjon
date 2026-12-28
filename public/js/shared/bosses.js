'use strict';

// Boss : catalogue, zones au sol et garde. Partagé par le serveur, qui décide, et le navigateur du MJ, qui prévisualise.
// Une case s'écrit [colonne, ligne]. Les portées se comptent depuis le bord du pion, de centre de case à centre de case.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./grid'));
  else root.Bosses = factory(root.Grid);
})(typeof self !== 'undefined' ? self : this, Grid => {
  const { CELL } = Grid;
  // `kind` : strike (immédiate, contre la CA), major (annoncée un tour avant), legendary (après le tour d'un héros).
  // `cover` : murs et refuges protègent. `turns` : elle oriente la garde. `rest` : tours avant de resservir.
  // `seeds` : elle sème des bourgeons, dont l'éclosion porte ses dégâts. `echo` : ses cases frappent encore au tour suivant.
  // `charge` : ce couloir s'arrête au premier mur ou au premier poteau. `head` : la tête sans laquelle elle est impossible.
  // `discs` : autant de cercles que de têtes vivantes, au plus.
  // `after` d'une légendaire : near (héros proche), guarded (frappe sur la garde), cut (bourgeon ou sablier détruit).
  const ECHO = { damage: '2d6', type: 'force', save: 'DEX' };
  const BOSSES = {
    brasecime: {
      name: 'Brasecime', title: 'Le dragon des remparts', icon: 'dragon', color: '#b4532a', size: 140, hp: 140, ac: 16, bonus: 7, dc: 15,
      rule: 'Son souffle s’arrête aux murs. Contre la fournaise, il faut atteindre un refuge.',
      map: { name: 'La cour des remparts', about: 'Une cour en ruine de 18 cases sur 18, avec trois abris.' },
      attacks: [
        { id: 'dragon_claw', name: 'Griffe', kind: 'strike', phases: [1, 2], shape: 'single', range: 2, damage: '2d6+3', type: 'piercing' },
        { id: 'dragon_breath', name: 'Souffle des braises', kind: 'major', phases: [1, 2], shape: 'cone', range: 8, arc: 90, save: 'DEX', damage: '3d6', type: 'fire', cover: true },
        { id: 'dragon_tail', name: 'Revers de queue', kind: 'legendary', phases: [1, 2], shape: 'cone', range: 3, arc: 140, save: 'DEX', damage: '1d6+2', type: 'bludgeoning', after: 'near', reach: 1 },
        { id: 'dragon_dive', name: 'Passage rasant', kind: 'major', phases: [2], shape: 'line', range: 12, width: 3, save: 'DEX', damage: '3d6+2', type: 'bludgeoning' },
        { id: 'dragon_inferno', name: 'Fournaise des remparts', kind: 'major', phases: [2], shape: 'arena', save: 'DEX', damage: '4d6', type: 'fire', refuge: true, rest: 3 }
      ]
    },
    basalte: {
      name: 'Gardien de Basalte', title: 'Le colosse aux runes', icon: 'statue', color: '#3f4a52', size: 140, hp: 155, ac: 16, bonus: 7, dc: 15, guard: true,
      rule: 'Sa cuirasse réduit de moitié les coups venus de l’avant, puis aussi de l’arrière. Frappez ses flancs.',
      map: { name: 'Le temple de basalte', about: 'Une salle de temple de 15 cases sur 15, avec quatre piliers.' },
      attacks: [
        { id: 'golem_fist', name: 'Poing de pierre', kind: 'strike', phases: [1, 2], shape: 'single', range: 2, damage: '2d8+3', type: 'bludgeoning' },
        { id: 'golem_slam', name: 'Fracas du rempart', kind: 'major', phases: [1, 2], shape: 'cone', range: 6, arc: 90, save: 'DEX', damage: '3d6+2', type: 'bludgeoning', turns: true },
        { id: 'golem_rebuttal', name: 'Rebond runique', kind: 'legendary', phases: [1, 2], shape: 'single', range: 3, damage: '1d6+2', type: 'force', after: 'guarded', reach: 3 },
        { id: 'golem_cross', name: 'Croix de fractures', kind: 'major', phases: [2], shape: 'cross', range: 6, arm: 5, save: 'DEX', damage: '3d6', type: 'bludgeoning', turns: true },
        { id: 'golem_ring', name: 'Couronne de séisme', kind: 'major', phases: [2], shape: 'ring', inner: 2, range: 6, save: 'DEX', damage: '4d6', type: 'bludgeoning' }
      ]
    },
    roncevieille: {
      name: 'Roncevieille', title: 'La sorcière du verger noir', icon: 'witch', color: '#4c5a2e', size: 100, hp: 120, ac: 15, bonus: 6, dc: 14, hedge: true,
      rule: 'Elle sème des bourgeons qui éclatent au tour suivant. Un héros voisin en coupe un sans jet, avec son action.',
      map: { name: 'Le verger noir', about: 'Une clairière de 16 cases sur 16, avec des arbres et des chemins.' },
      attacks: [
        { id: 'plant_whip', name: 'Fouet de ronces', kind: 'strike', phases: [1, 2], shape: 'single', range: 4, damage: '2d6+2', type: 'piercing' },
        { id: 'plant_seed', name: 'Semailles funestes', kind: 'strike', phases: [1, 2], shape: 'seeds', count: 2, radius: 2, range: 7, save: 'CON', damage: '2d6+2', type: 'poison', later: 'Éclosion venimeuse' },
        { id: 'plant_thorns', name: 'Sillon d’épines', kind: 'major', phases: [1, 2], shape: 'line', range: 8, width: 3, save: 'DEX', damage: '3d6', type: 'piercing', cover: true },
        { id: 'plant_hedge', name: 'Haie qui dévore', kind: 'major', phases: [2], shape: 'ring', inner: 2, range: 6, save: 'DEX', damage: '3d6+2', type: 'piercing' },
        { id: 'plant_reaction', name: 'Griffe de racine', kind: 'legendary', phases: [2], shape: 'single', range: 3, damage: '1d6+2', type: 'piercing', after: 'cut', reach: 3 }
      ]
    },
    liche: {
      name: 'Liche du Sablier', title: 'La gardienne du temps brisé', icon: 'lich', color: '#5b4a86', size: 100, hp: 125, ac: 15, bonus: 7, dc: 15,
      rule: 'Ses grandes attaques frappent deux fois les mêmes cases. Un héros voisin brise le petit sablier sans jet, avec son action.',
      map: { name: 'La bibliothèque funéraire', about: 'Une salle de 16 cases sur 16, avec des rayonnages et plusieurs chemins.' },
      attacks: [
        { id: 'lich_bolt', name: 'Aiguille funèbre', kind: 'strike', phases: [1, 2], shape: 'single', range: 8, damage: '2d6+3', type: 'necrotic' },
        { id: 'lich_clock', name: 'Cadran noir', kind: 'major', phases: [1, 2], shape: 'disc', radius: 2, range: 8, save: 'DEX', damage: '3d6', type: 'necrotic', cover: true, echo: ECHO, later: 'Écho du passé' },
        { id: 'lich_arc', name: 'Aiguilles croisées', kind: 'major', phases: [2], shape: 'cross', arm: 5, range: 7, save: 'DEX', damage: '3d6+2', type: 'force', echo: ECHO, later: 'Écho du passé' },
        { id: 'lich_collapse', name: 'Cercle du dernier instant', kind: 'major', phases: [2], shape: 'ring', inner: 2, range: 5, save: 'CON', damage: '3d6+2', type: 'necrotic', echo: ECHO, later: 'Écho du passé' },
        { id: 'lich_reaction', name: 'Revers du temps', kind: 'legendary', phases: [2], shape: 'single', range: 5, damage: '1d6+2', type: 'force', after: 'near', reach: 5 }
      ]
    },
    brisefer: {
      name: 'Brise-Fer', title: 'Le minotaure de l’arène', icon: 'minotaur', color: '#7a4a2b', size: 120, hp: 145, ac: 16, bonus: 7, dc: 14, posts: true,
      rule: 'Attirez sa charge sur un poteau : il est déstabilisé, et le prochain coup lui fait moitié plus de dégâts.',
      map: { name: 'La cour de duel', about: 'Une cour de 18 cases sur 14, avec trois poteaux.' },
      attacks: [
        { id: 'minotaur_axe', name: 'Hache de guerre', kind: 'strike', phases: [1, 2], shape: 'single', range: 2, damage: '2d8+2', type: 'slashing' },
        { id: 'minotaur_charge', name: 'Charge furieuse', kind: 'major', phases: [1, 2], shape: 'line', range: 10, width: 3, save: 'DEX', damage: '3d6+2', type: 'bludgeoning', charge: true },
        { id: 'minotaur_rebuff', name: 'Coup de corne', kind: 'legendary', phases: [1, 2], shape: 'single', range: 2, damage: '1d6+2', type: 'piercing', after: 'near', reach: 1 },
        { id: 'minotaur_sweep', name: 'Balayage de rage', kind: 'major', phases: [2], shape: 'cone', range: 4, arc: 150, save: 'DEX', damage: '3d6', type: 'slashing' },
        { id: 'minotaur_crack', name: 'Fissure de l’arène', kind: 'major', phases: [2], shape: 'line', range: 8, width: 1, save: 'DEX', damage: '4d6', type: 'bludgeoning' }
      ]
    },
    hydre: {
      name: 'Hydre des Eaux mortes', title: 'Le monstre des marais', icon: 'hydra', color: '#2f5d57', size: 140, hp: 135, ac: 15, bonus: 7, dc: 15, heads: true,
      rule: 'Trois têtes de 12 PV, à part du corps. En couper une retire son attaque. Un héros voisin neutralise le moignon, sinon elle repousse une fois.',
      map: { name: 'Le bassin en ruine', about: 'Un bassin de 16 cases sur 16, accessible tout autour.' },
      attacks: [
        { id: 'hydra_body', name: 'Coup de masse', kind: 'strike', phases: [1, 2], shape: 'single', range: 2, damage: '2d6+3', type: 'bludgeoning' },
        { id: 'hydra_bite', name: 'Morsure du Croc', kind: 'strike', phases: [1, 2], shape: 'single', range: 3, damage: '2d8+2', type: 'piercing', head: 'fang' },
        { id: 'hydra_venom', name: 'Jet venimeux', kind: 'major', phases: [1, 2], shape: 'cone', range: 6, arc: 70, save: 'CON', damage: '3d6', type: 'poison', cover: true, head: 'venom' },
        { id: 'hydra_sweep', name: 'Revers de la Corne', kind: 'legendary', phases: [1, 2], shape: 'cone', range: 3, arc: 120, save: 'DEX', damage: '1d6+2', type: 'bludgeoning', after: 'near', reach: 1, head: 'horn' },
        { id: 'hydra_triple', name: 'Assaut des têtes', kind: 'major', phases: [2], shape: 'discs', radius: 1, range: 6, save: 'DEX', damage: '3d6+2', type: 'piercing' },
        { id: 'hydra_flood', name: 'Onde des marais', kind: 'major', phases: [2], shape: 'ring', inner: 1, range: 5, save: 'DEX', damage: '3d6', type: 'bludgeoning' }
      ]
    }
  };
  /** Part des PV, et actions légendaires permises. */
  const LEVELS = { discovery: { name: 'Découverte', hp: 0.75, legendary: false }, standard: { name: 'Standard', hp: 1, legendary: true }, hard: { name: 'Difficile', hp: 1.2, legendary: true } };
  const ARENA = 18; // cases de côté
  /** Têtes de l'hydre, de gauche à droite, et leurs PV. */
  const HEADS = { fang: 'Croc', venom: 'Venin', horn: 'Corne' }, HEAD_HP = 12, REGROW = 2;

  /** Clé d'un boss composé par le MJ : sa définition voyage avec son combat, dans `own`. */
  const OWN = 'own';
  /** Définition d'un boss, depuis sa clé ou son combat. Un joueur n'a pas celle d'un boss composé par le MJ. */
  const baseOf = boss => (typeof boss === 'string' ? BOSSES[boss] : boss?.own || BOSSES[boss?.key]);
  const phasesOf = boss => baseOf(boss)?.phases || 2;
  const LATER = '-later';
  /** Ce qu'une attaque laisse pour plus tard : l'éclosion de ses bourgeons, ou l'écho de sa zone. Un écho n'en laisse pas d'autre. */
  function laterOf(attack) {
    const { id, name, later, type, damage, effect, save, half, echo } = attack || {}, shared = { id: id + LATER, name: later || name };
    if (attack?.shape === 'seeds') return { ...shared, act: 'plant_bloom', shape: 'bloom', range: 0, damage, type, save, ...(effect && { effect }), ...(half === false && { half }) };
    return echo ? { ...shared, act: 'lich_echo', shape: 'echo', range: 0, ...echo } : null;
  }
  const attackOf = (boss, id) => {
    const find = key => baseOf(boss)?.attacks.find(attack => attack.id === key) || null;
    return find(id) || (typeof id === 'string' && id.endsWith(LATER) ? laterOf(find(id.slice(0, -LATER.length))) : null);
  };
  const centerOf = ([cx, cy]) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
  const cellAt = ({ x, y }) => [Math.floor(x / CELL), Math.floor(y / CELL)];
  const keyOf = ([cx, cy]) => `${cx},${cy}`;
  const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
  /** Cases couvertes par un pion : au moins celle de son centre. */
  function cellsOf({ x, y, size }) {
    const half = Math.max(CELL / 2, (Number(size) || 40) / 2), cells = [], [cx, cy] = cellAt({ x, y }), reach = Math.ceil(half / CELL) + 1;
    for (let i = cx - reach; i <= cx + reach; i++) for (let j = cy - reach; j <= cy + reach; j++) {
      const at = centerOf([i, j]);
      if ((i === cx && j === cy) || (Math.abs(at.x - x) < half && Math.abs(at.y - y) < half)) cells.push([i, j]);
    }
    return cells;
  }
  const edgeOf = boss => (Number(boss.size) || 40) / 2;
  /** Cases entre le bord du boss et un pion : la plus proche. */
  const gap = (boss, token) => Math.min(...cellsOf(token).map(cell => { const at = centerOf(cell); return (Math.hypot(at.x - boss.x, at.y - boss.y) - edgeOf(boss)) / CELL; }));
  /** Cases entre deux pions, d'un bord à l'autre, diagonales comprises : 1 s'ils se touchent presque. Pour les monstres. */
  const reachTo = (from, to) => Math.max(0, Math.floor((Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) - edgeOf(from) - edgeOf(to)) / CELL) + 1);
  const within = (boss, token, range) => gap(boss, token) <= range + 1e-6;

  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  /** Un mur fermé coupe-t-il ce trajet ? */
  const blocked = (from, to, walls) => walls.some(({ x1, y1, x2, y2, blocksLight }) => {
    if (blocksLight === false) return false;
    const a = { x: x1, y: y1 }, b = { x: x2, y: y2 };
    return side(from, to, a) * side(from, to, b) <= 0 && side(a, b, from) * side(a, b, to) < 0;
  });
  const arenaAround = ({ x, y }) => { const [cx, cy] = cellAt({ x, y }); return [Math.max(0, cx - ARENA / 2), Math.max(0, cy - ARENA / 2)]; };

  /**
   * Zone d'une attaque : { cells, safe }. `boss` : son pion. `aim` : point visé. `safe` : cases protégées de cette zone.
   * Le tri est toujours le même : deux calculs se comparent directement.
   */
  function zone(attack, { boss, aim, aims = [], arena, refuges = [], walls = [], posts = [] }) {
    if (attack.shape === 'discs') return { cells: union(aims.map(at => zone({ ...attack, shape: 'disc' }, { boss, aim: at, walls }))), safe: [] };
    const limit = attack.charge && aim ? laneOf(attack, { boss, angle: angleTo(boss, aim), walls, posts }).limit : attack.range;
    const cells = [], safe = [], shelter = new Set(refuges.map(keyOf)), body = new Set(cellsOf(boss).map(keyOf)), angle = aim ? angleTo(boss, aim) : 0, edge = edgeOf(boss);
    const add = (cell, needsLine, from = boss) => {
      if (cell[0] < 0 || cell[1] < 0 || body.has(keyOf(cell))) return;
      const sheltered = (attack.cover || attack.refuge) && shelter.has(keyOf(cell));
      (sheltered || (needsLine && blocked(from, centerOf(cell), walls)) ? safe : cells).push(cell);
    };
    if (attack.shape === 'arena') {
      for (let j = 0; j < ARENA; j++) for (let i = 0; i < ARENA; i++) add([arena[0] + i, arena[1] + j]);
    } else if (attack.shape === 'cross') {
      const [cx, cy] = cellAt(aim);
      for (let j = -attack.arm; j <= attack.arm; j++) for (let i = -attack.arm; i <= attack.arm; i++) if (!i || !j) add([cx + i, cy + j]);
    } else if (attack.shape === 'disc') {
      // Autour du point visé : ce qui est derrière un mur, vu de ce point, est à l'abri.
      const [cx, cy] = cellAt(aim), from = centerOf([cx, cy]), wide = Math.ceil(attack.radius);
      for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) if (Math.hypot(i, j) <= attack.radius + 1e-6) add([cx + i, cy + j], attack.cover, from);
    } else {
      const reach = Math.ceil((edge + (attack.range + 1) * CELL) / CELL), [cx, cy] = cellAt(boss);
      for (let j = cy - reach; j <= cy + reach; j++) for (let i = cx - reach; i <= cx + reach; i++) {
        const at = centerOf([i, j]), dx = at.x - boss.x, dy = at.y - boss.y, far = (Math.hypot(dx, dy) - edge) / CELL;
        if (attack.shape === 'line') {
          const along = (dx * Math.cos(angle) + dy * Math.sin(angle) - edge) / CELL, across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) / CELL;
          if (along > 0 && along <= limit + 1e-6 && across < attack.width / 2 + 1e-6) add([i, j], attack.cover);
        } else if (far <= attack.range + 1e-6 && far > (attack.inner ?? -Infinity) + 1e-6 && (attack.shape === 'ring' || Math.abs(wrap(Math.atan2(dy, dx) - angle)) <= attack.arc * Math.PI / 360 + 1e-6)) add([i, j], attack.cover);
      }
    }
    return { cells, safe };
  }
  /** Où s'arrête une charge : { limit, post }. Le premier mur sur l'axe, ou le premier poteau debout dans le couloir. */
  function laneOf(attack, { boss, angle, walls = [], posts = [] }) {
    const edge = edgeOf(boss), [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    let limit = attack.range, post = null;
    for (const { x1, y1, x2, y2, blocksLight } of walls) {
      if (blocksLight === false) continue;
      const wx = x2 - x1, wy = y2 - y1, cross = dx * wy - dy * wx;
      if (Math.abs(cross) < 1e-9) continue;
      const far = ((x1 - boss.x) * wy - (y1 - boss.y) * wx) / cross, along = ((x1 - boss.x) * dy - (y1 - boss.y) * dx) / cross;
      if (far >= 0 && along >= 0 && along <= 1) limit = Math.min(limit, Math.max(0, (far - edge) / CELL));
    }
    for (const { cell, used } of posts) {
      const at = centerOf(cell), px = at.x - boss.x, py = at.y - boss.y, along = (px * dx + py * dy - edge) / CELL, across = Math.abs(py * dx - px * dy) / CELL;
      if (!used && along > 0 && across < attack.width / 2 + 1e-6 && along - 0.5 <= limit) { limit = Math.max(0, along - 0.5); post = cell; }
    }
    return { limit, post };
  }
  /** Dernière place libre au bout de sa charge, ou null s'il ne peut pas avancer. `tokens` : les autres pions. */
  function stopOf(boss, { angle, limit, walls = [], posts = [], tokens = [] }) {
    const busy = new Set([...tokens.flatMap(cellsOf), ...posts.filter(({ used }) => !used).map(({ cell }) => cell)].map(keyOf)), home = keyOf(cellAt(boss));
    for (let far = limit; far > 0; far -= 0.25) {
      const cell = cellAt({ x: boss.x + Math.cos(angle) * far * CELL, y: boss.y + Math.sin(angle) * far * CELL }), at = centerOf(cell);
      if (keyOf(cell) === home) return null;
      if (cell[0] >= 0 && cell[1] >= 0 && !blocked(boss, at, walls) && !cellsOf({ ...at, size: boss.size }).some(item => busy.has(keyOf(item)) || blocked(at, centerOf(item), walls))) return at;
    }
    return null;
  }
  /** Pions pris dans ces cases. Un grand pion ne compte qu'une fois. */
  function caught(cells, tokens) { const danger = new Set(cells.map(keyOf)); return tokens.filter(token => cellsOf(token).some(cell => danger.has(keyOf(cell)))); }
  /** Ce coup vient-il d'un secteur protégé ? L'avant toujours, l'arrière dès la phase 2. Au bord exact, le secteur protège. */
  function guarded({ facing, phase }, boss, attacker) {
    if (!Number.isFinite(facing) || !attacker) return false;
    const off = Math.abs(wrap(angleTo(boss, attacker) - facing)), quarter = Math.PI / 4 + 1e-6;
    return off <= quarter || (phase >= 2 && Math.PI - off <= quarter);
  }

  // --- Bourgeons et échos ------------------------------------------------------------------------
  // `boss.marks` : [{ id, kind: 'seed' | 'echo', attack, cell, cells, ready, played }]. `cell` : la case du bourgeon ou du petit sablier.
  const markCap = (boss, kind) => (kind === 'seed' ? (boss.phase >= 2 ? 4 : 3) : boss.phase >= 2 ? 2 : 1);
  const marksOf = (boss, kind) => (boss.marks || []).filter(mark => mark.kind === kind);
  /** Ce qui peut se déclencher maintenant : tous les bourgeons mûrs ensemble, mais un seul écho, le plus ancien. */
  const dueMarks = (boss, kind) => { const ripe = marksOf(boss, kind).filter(({ ready }) => ready); return kind === 'echo' ? (boss.echoed ? [] : ripe.slice(0, 1)) : ripe; };
  /** Cases d'un bourgeon : un cercle, arrêté par les murs. */
  const seedCells = (attack, cell, { boss, walls }) => zone({ shape: 'disc', radius: attack.radius, cover: true }, { boss, aim: centerOf(cell), walls }).cells;
  /** Cases d'un ensemble de bourgeons ou d'échos, chacune une seule fois. */
  const union = marks => [...new Map(marks.flatMap(({ cells }) => cells).map(cell => [keyOf(cell), cell])).values()];
  /** Pourquoi rien ne peut pousser sur cette case, ou null. `taken` : cases déjà choisies pour ce lancer. */
  function noSeed(scene, boss, attack, cell, taken = []) {
    const token = tokenOf(scene, boss), at = centerOf(cell), key = keyOf(cell);
    if (cell[0] < 0 || cell[1] < 0) return 'Visez une case de la carte.';
    if ([...taken, ...(boss.marks || []).map(mark => mark.cell)].some(item => keyOf(item) === key)) return 'Il y a déjà un objet sur cette case.';
    if ((scene.tokens || []).some(item => cellsOf(item).some(other => keyOf(other) === key))) return 'Cette case est occupée.';
    if (!within(token, { ...at, size: 1 }, attack.range)) return 'Cette case est hors de portée.';
    return blocked(token, at, scene.walls || []) ? 'Un mur empêche de semer ici.' : null;
  }
  // --- Têtes ---------------------------------------------------------------------------------------
  // `boss.heads` : [{ id, hp, state: 'up' | 'cut' | 'sealed', wait, grown }]. Coupée, elle repousse une fois ; neutralisée, jamais.
  const newHeads = () => Object.keys(HEADS).map(id => ({ id, hp: HEAD_HP, state: 'up', wait: 0, grown: false }));
  const headOf = (boss, id) => (boss.heads || []).find(head => head.id === id) || null;
  const headsUp = boss => (boss.heads || []).filter(({ state }) => state === 'up').length;
  /** Il manque une tête à cette attaque, ou elle vise plus de points qu'il n'en reste. */
  const headless = (boss, attack, points = 1) => Boolean(boss.heads) && (attack?.head ? headOf(boss, attack.head)?.state !== 'up' : attack?.shape === 'discs' && headsUp(boss) < points);
  /** Place d'une tête autour du pion : en éventail, au-dessus de lui. */
  function headAt(token, id) {
    const at = Object.keys(HEADS).indexOf(id), angle = -Math.PI / 2 + (at - 1) * 0.95, far = edgeOf(token) + 14;
    return { x: token.x + Math.cos(angle) * far, y: token.y + Math.sin(angle) * far };
  }
  /** Est-ce le tour de ce héros ? */
  const isTurnOf = ({ currentTurn: turn }, hero) => Boolean(turn) && turn.type !== 'monster' && turn.slot === hero.slot;
  /** Pourquoi ce héros ne peut pas détruire cet objet, ou null. */
  const noCut = (scene, mark, hero) => noTouch(scene, { ...centerOf(mark.cell), size: CELL }, hero);
  /** Pourquoi ce héros ne peut pas agir sur ce qui est à cette place, ou null : un objet, ou le moignon d'une tête. */
  function noTouch(scene, at, hero) {
    if (isDown(hero) && hero.maxHp > 0) return 'Ce héros est à terre.';
    if (!isTurnOf(scene, hero)) return 'Attendez le tour de ce héros.';
    return reachTo(hero, at) > 1 || blocked(hero, at, scene.walls || []) ? 'Approchez ce héros : il doit être à côté.' : null;
  }
  const hpFor = (boss, level) => Math.floor(baseOf(boss).hp * LEVELS[level].hp);
  /** PV où finit cette phase : les phases se partagent les PV à parts égales. */
  const limitOf = (token, phase = 1, phases = 2) => Math.floor((Number(token?.maxHp) || 0) * (phases - phase) / phases);

  // --- État d'un combat, lu dans la scène -------------------------------------------------------
  const tokenOf = (scene, boss) => (scene.tokens || []).find(token => token.id === boss.tokenId);
  const hpOf = token => Number(token?.hp) || 0;
  /** Un boss métamorphosé encaisse avec les PV de sa forme. */
  const isDown = token => hpOf(token) <= 0 && !(token?.form?.maxHp > 0);
  const asleep = token => (token?.conditions || []).some(item => (item?.id ?? item) === 'asleep');
  /** Part restante de chaque phase, de 0 à 1. */
  function bars(boss, token) {
    const phases = phasesOf(boss), hp = hpOf(token), share = (part, whole) => (whole > 0 ? Math.max(0, Math.min(1, part / whole)) : 0);
    return Array.from({ length: phases }, (_, i) => {
      const from = limitOf(token, i, phases), to = limitOf(token, i + 1, phases);
      return i + 1 < boss.phase ? 0 : i + 1 > boss.phase ? 1 : share(hp - to, from - to);
    });
  }
  /** Pourquoi cette attaque est impossible maintenant, ou null. */
  function barred(scene, boss, attack) {
    const token = tokenOf(scene, boss), turn = scene.currentTurn, mine = turn?.tokenId === boss.tokenId;
    if (!token || isDown(token)) return 'Le boss est vaincu.';
    if (asleep(token)) return 'Le boss est endormi.';
    if (!attack.phases.includes(boss.phase)) return attack.phases[0] > boss.phase ? `Attaque de la phase ${attack.phases[0]}.` : 'Attaque d’une phase passée.';
    if ((scene.blows || []).some(blow => blow.tokenId === boss.tokenId && blow.slot === undefined)) return 'Réglez d’abord l’attaque en cours.';
    if (attack.kind === 'legendary') {
      if (!LEVELS[boss.level].legendary) return 'Pas d’action légendaire en découverte.';
      if (boss.shaken) return 'Déstabilisé : pas d’action légendaire avant le prochain coup reçu.';
      if (headless(boss, attack)) return 'Cette tête est coupée.';
      if (boss.legend) return 'Action légendaire déjà utilisée.';
      const hero = boss.window && (scene.tokens || []).find(item => item.type === 'player' && item.slot === boss.window.slot);
      if (!hero) return 'Seulement après le tour d’un héros.';
      if (attack.after === 'guarded' && !boss.window.guarded) return 'Seulement après une frappe sur sa garde.';
      if (attack.after === 'cut' && !boss.window.cut) return 'Seulement après la destruction d’un objet.';
      return within(token, hero, attack.reach) ? null : 'Ce héros est trop loin.';
    }
    if (headless(boss, attack)) return attack.head ? 'Cette tête est coupée.' : 'Toutes les têtes sont coupées.';
    if (boss.pending) return boss.pending.ready ? 'Résolvez d’abord l’attaque annoncée.' : 'Une attaque est déjà annoncée.';
    if (turn && !mine) return 'Ce n’est pas le tour du boss.';
    if (turn && boss.acted) return 'Le boss a déjà agi ce tour-ci.';
    if ((attack.kind === 'major' || attack.shape === 'seeds') && !turn) return 'Lancez d’abord l’initiative.';
    if (attack.shape === 'seeds' && marksOf(boss, 'seed').length >= markCap(boss, 'seed')) return 'Déjà trop de bourgeons au sol.';
    const left = attack.rest && boss.cool[attack.id] !== undefined ? attack.rest - (boss.turn - boss.cool[attack.id]) : 0;
    if (left > 0) return left > 1 ? `De nouveau possible dans ${left} tours.` : 'De nouveau possible au prochain tour.';
    if (attack.refuge && !openRefuges(boss, token).length) return 'Posez au moins un refuge dans l’arène.';
    return null;
  }
  /** Refuges de l'arène où un héros peut se tenir. */
  function openRefuges(boss, token) {
    const body = new Set(cellsOf(token).map(keyOf)), [ax, ay] = boss.arena;
    return boss.refuges.filter(cell => !body.has(keyOf(cell)) && cell[0] >= ax && cell[1] >= ay && cell[0] < ax + ARENA && cell[1] < ay + ARENA);
  }

  return { HEADS, HEAD_HP, REGROW, newHeads, headOf, headsUp, headless, headAt, laneOf, stopOf, noTouch, laterOf, markCap, marksOf, dueMarks, seedCells, union, noSeed, noCut, isTurnOf, tokenOf, hpOf, isDown, asleep, bars, barred, openRefuges, BOSSES, LEVELS, ARENA, OWN, baseOf, phasesOf, attackOf, centerOf, cellAt, keyOf, cellsOf, gap, reachTo, within, blocked, arenaAround, zone, caught, guarded, hpFor, limitOf, angleTo };
});
