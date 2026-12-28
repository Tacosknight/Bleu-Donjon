'use strict';
const { randomUUID } = require('node:crypto');
const Bosses = require('../../public/js/shared/bosses');
const { barred, tokenOf, isDown } = Bosses;
const { CREATURE } = require('../../public/js/shared/sheet-rules');
const { readBoss } = require('../../public/js/shared/own-attacks');
const Strikes = require('../rules/strikes');
const { heroOfToken } = require('../rules/party');
const { MAX_REFUGES, MAX_POSTS, lookOf } = require('../rules/bosses');
const { buildWall } = require('./sceneSetup');
// Les lire ici évite qu'un nom de fichier vienne d'une demande.
const ARENAS = { brasecime: require('../data/bosses/brasecime.json'), basalte: require('../data/bosses/basalte.json'), roncevieille: require('../data/bosses/roncevieille.json'), liche: require('../data/bosses/liche.json'), brisefer: require('../data/bosses/brisefer.json'), hydre: require('../data/bosses/hydre.json') };

const number = (value, min, max, label) => { if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`); return value; };
const isPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y) && Math.abs(point.x) <= 100000 && Math.abs(point.y) <= 100000;
const isCell = cell => Array.isArray(cell) && cell.length === 2 && cell.every(n => Number.isInteger(n) && n >= 0 && n <= 4000);
/** Cases où un sablier ne tient pas : un pion, ou un autre objet. */
const busyCells = (map, boss, but = null) => new Set([...(map.tokens || []).flatMap(Bosses.cellsOf), ...boss.marks.filter(mark => mark !== but).map(({ cell }) => cell)].map(Bosses.keyOf));
/**
 * Case du sablier d'un écho : libre, au bord de l'empreinte, et la plus courte à rejoindre à pied pour un héros.
 * Sans chemin trouvé, une case libre de l'empreinte. Le MJ peut toujours le déplacer.
 */
function anchorFor(map, cells, token) {
  const zone = new Set(cells.map(Bosses.keyOf)), busy = busyCells(map, { marks: map.bosses[0].marks }), walls = map.walls || [], heroes = map.tokens.filter(item => item.type === 'player');
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]], xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y), wide = 12;
  const box = [Math.max(0, Math.min(...xs) - wide), Math.max(0, Math.min(...ys) - wide), Math.max(...xs) + wide, Math.max(...ys) + wide], open = ([x, y]) => x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3];
  const body = new Set(Bosses.cellsOf(token).map(Bosses.keyOf)), start = heroes.map(hero => Bosses.cellAt(hero)).filter(open), seen = new Set(start.map(Bosses.keyOf));
  let inside = null;
  for (const queue = [...start]; queue.length;) {
    const cell = queue.shift(), key = Bosses.keyOf(cell), at = Bosses.centerOf(cell);
    if (!busy.has(key)) {
      if (!zone.has(key) && beside.some(([dx, dy]) => zone.has(`${cell[0] + dx},${cell[1] + dy}`) && !Bosses.blocked(at, Bosses.centerOf([cell[0] + dx, cell[1] + dy]), walls))) return cell;
      if (zone.has(key)) inside ||= cell;
    }
    for (const [dx, dy] of beside) {
      const next = [cell[0] + dx, cell[1] + dy], name = Bosses.keyOf(next);
      if (seen.has(name) || body.has(name) || !open(next) || Bosses.blocked(at, Bosses.centerOf(next), walls)) continue;
      seen.add(name);
      queue.push(next);
    }
  }
  return [...inside || cells.find(cell => !busy.has(Bosses.keyOf(cell))) || cells[0]];
}
/** Une attaque de boss, dans les termes de celles des monstres : le héros lance son dé, puis le MJ choisit les PV perdus. */
const strikeOf = (boss, { id, name, act = id, shape, range, damage, type, effect, save, half = true }) => ({
  id, name, act, shape, range, damage, type, ...(effect && { effect }), ...(save ? { kind: 'save', save, dc: boss.dc, half } : { kind: 'hit', bonus: boss.bonus })
});

/** Combat de boss, mené par le MJ. Le serveur fixe la zone et lance les dés ; le MJ choisit les PV perdus. */
const bossMethods = {
  _boss(roomId, bossId) {
    const room = this.getRoom(roomId), boss = (room.map.bosses || []).find(item => item.id === bossId), token = boss && tokenOf(room.map, boss);
    if (!token) throw new Error('Ce combat de boss est terminé.');
    return { room, boss, token, heroes: (room.map.tokens || []).filter(item => item.type === 'player') };
  },
  /** `own` : boss composé par le MJ. Le combat garde sa copie : modifier le modèle ne change rien à la partie en cours. */
  placeBoss(roomId, { key, level = 'standard', hp, ac, bonus, dc, x, y, name, own }) {
    const room = this.getRoom(roomId), made = key === Bosses.OWN ? readBoss(own) : null, base = made || (Object.hasOwn(Bosses.BOSSES, key) ? Bosses.BOSSES[key] : null);
    if (!base) throw new Error('Boss inconnu.');
    if (!Object.hasOwn(Bosses.LEVELS, level)) throw new Error('Difficulté inconnue.');
    if (room.map.bosses?.length) throw new Error('Un combat de boss est déjà en place sur cette scène.');
    if (!isPoint({ x, y })) throw new Error('Position invalide.');
    const stats = { hp: number(hp ?? Bosses.hpFor(made ? { own: made } : key, level), 2, 9999, 'PV'), ac: number(ac ?? base.ac, 0, 99, 'CA'), bonus: number(bonus ?? base.bonus, -20, 40, 'Bonus d’attaque'), dc: number(dc ?? base.dc, 0, 60, 'DD') };
    const label = typeof name === 'string' && name.trim() && name.length <= 60 ? name.trim() : base.name;
    const { npc } = this.recruitNpc(roomId, { name: label, folder: '', templateId: CREATURE, icon: base.icon, color: base.color, size: base.size, portraitUrl: made?.imageUrl, hp: stats.hp, maxHp: stats.hp, attributes: { force: 20, dexterite: 10, intelligence: 10, charisme: 10 }, values: { ca: stats.ac } });
    // Un PNJ du même nom existe déjà : il prend l'apparence du boss d'aujourd'hui.
    if (made) Object.assign(npc, { icon: base.icon, color: base.color, size: base.size, portraitUrl: made.imageUrl || null });
    const [token] = this.placeNpcNear(roomId, npc.id, { x, y });
    Object.assign(token, { hp: stats.hp, maxHp: stats.hp });
    const heroes = room.map.tokens.filter(item => item.type === 'player'), near = heroes.toSorted((a, b) => Bosses.gap(token, a) - Bosses.gap(token, b))[0];
    const boss = {
      id: randomUUID(), key, ...(made && { own: made }), tokenId: token.id, level, ac: stats.ac, bonus: stats.bonus, dc: stats.dc, phase: 1, facing: base.guard ? (near ? Bosses.angleTo(token, near) : Math.PI / 2) : null,
      arena: Bosses.arenaAround(token), refuges: [], cool: {}, turn: room.map.currentTurn?.tokenId === token.id ? 1 : 0, acted: false, legend: false, window: null, struck: null, cut: null, echoed: false, marks: [], pending: null,
      ...(base.posts && { posts: [], shaken: false, stop: null }), ...(base.heads && { heads: Bosses.newHeads(), aims: {} })
    };
    room.map.bosses = [boss];
    this._touch(room);
    return { boss, token };
  },
  /** Arène prête à jouer : une nouvelle scène, sans toucher à celle qui est en cours. Tout, ou rien. */
  addBossScene(roomId, data, { name, backgroundUrl }) {
    const room = this.getRoom(roomId), plan = Object.hasOwn(ARENAS, data.arena ?? data.key) ? ARENAS[data.arena ?? data.key] : null, open = { map: room.map, activeSceneId: room.activeSceneId };
    if (!plan) throw new Error('Boss inconnu.');
    const scene = this.createScene(roomId, { name, backgroundUrl });
    Object.assign(scene, { walls: plan.walls.map(([x1, y1, x2, y2]) => buildWall({ x1, y1, x2, y2 })), showWalls: false, start: { ...plan.entry, zoom: 0.5 } });
    scene.grid = { ...scene.grid, snap: true };
    // Le temps de poser le boss, sans attente : personne ne voit cette scène devenir la scène en cours.
    Object.assign(room, { map: scene, activeSceneId: scene.id });
    try {
      const { boss } = this.placeBoss(roomId, { ...data, ...plan.boss });
      Object.assign(boss, { arena: [...plan.corner], refuges: plan.refuges.map(cell => [...cell]), ...(boss.posts && plan.posts && { posts: plan.posts.map(cell => ({ cell: [...cell], used: false })) }) });
    } catch (error) { room.scenes = room.scenes.filter(item => item !== scene); throw error; }
    finally { Object.assign(room, open); }
    this._touch(room);
    return scene;
  },
  endBoss(roomId, bossId) { const { room } = this._boss(roomId, bossId); room.map.bosses = []; this._touch(room); },
  /** Refuges : une case à la fois. `clear` : tous. */
  setRefuge(roomId, bossId, { cell, clear = false }) {
    const { room, boss } = this._boss(roomId, bossId);
    if (boss.pending) throw new Error('La zone annoncée ne change plus : annulez-la d’abord.');
    if (clear) boss.refuges = [];
    else {
      if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(n => Number.isInteger(n) && n >= 0 && n <= 4000)) throw new Error('Visez une case de la carte.');
      const key = Bosses.keyOf(cell), known = boss.refuges.some(item => Bosses.keyOf(item) === key);
      if (!known && boss.refuges.length >= MAX_REFUGES) throw new Error(`${MAX_REFUGES} cases de refuge maximum.`);
      boss.refuges = known ? boss.refuges.filter(item => Bosses.keyOf(item) !== key) : [...boss.refuges, [...cell]];
    }
    this._touch(room);
  },
  /** Poteau : une case à la fois. Un poteau brisé se relève, puis s'enlève. `clear` : tous. */
  setPost(roomId, bossId, { cell, clear = false }) {
    const { room, boss } = this._boss(roomId, bossId);
    if (!boss.posts) throw new Error('Ce boss n’a pas de poteaux.');
    if (boss.pending) throw new Error('La zone annoncée ne change plus : annulez-la d’abord.');
    if (clear) boss.posts = [];
    else {
      if (!isCell(cell)) throw new Error('Visez une case de la carte.');
      const key = Bosses.keyOf(cell), known = boss.posts.find(post => Bosses.keyOf(post.cell) === key);
      if (known?.used) known.used = false;
      else if (known) boss.posts = boss.posts.filter(post => post !== known);
      else {
        if (boss.posts.length >= MAX_POSTS) throw new Error(`${MAX_POSTS} poteaux maximum.`);
        if (room.map.tokens.some(token => Bosses.cellsOf(token).some(item => Bosses.keyOf(item) === key))) throw new Error('Cette case est occupée.');
        boss.posts.push({ cell: [...cell], used: false });
      }
    }
    this._touch(room);
  },
  /** Le MJ enlève l'état « déstabilisé ». */
  steadyBoss(roomId, bossId) {
    const { room, boss } = this._boss(roomId, bossId);
    if (!boss.shaken) throw new Error('Ce boss n’est pas déstabilisé.');
    boss.shaken = false;
    this._touch(room);
  },
  /** Moignon neutralisé : la tête ne repoussera pas. `slot` : le héros qui y passe son action ; `null` : le MJ. */
  sealHead(roomId, { bossId, head: id }, slot = null) {
    const { room, boss, token, heroes } = this._boss(roomId, bossId), head = Bosses.headOf(boss, id), hero = heroes.find(item => (slot === null ? Bosses.isTurnOf(room.map, item) : item.slot === slot));
    if (head?.state !== 'cut') throw new Error('Il n’y a pas de moignon ici.');
    if (slot !== null) {
      if (!hero) throw new Error('Ce héros n’est pas sur la carte.');
      if (boss.cut === slot) throw new Error('Ce héros a déjà détruit un objet ce tour-ci.');
      const why = Bosses.noTouch(room.map, token, hero);
      if (why) throw new Error(why);
    }
    Object.assign(head, { state: 'sealed', wait: 0 });
    if (hero) boss.cut = hero.slot;
    this._touch(room);
    return { boss, hero: hero || null };
  },
  /** Partie que vise un héros avant son jet : une tête, ou le corps (`null`). Le MJ garde le dernier mot. */
  aimHead(roomId, { bossId, slot, head = null }) {
    const { room, boss, heroes } = this._boss(roomId, bossId);
    if (!boss.heads) throw new Error('Ce boss n’a pas de têtes à viser.');
    if (!heroes.some(hero => hero.slot === slot)) throw new Error('Ce héros n’est pas sur la carte.');
    if (head !== null && Bosses.headOf(boss, head)?.state !== 'up') throw new Error('Cette tête est coupée.');
    const { [slot]: _old, ...others } = boss.aims;
    boss.aims = head === null ? others : { ...others, [slot]: head };
    this._touch(room);
  },
  centerArena(roomId, bossId, at) {
    const { room, boss, token } = this._boss(roomId, bossId);
    if (boss.pending) throw new Error('La zone annoncée ne change plus : annulez-la d’abord.');
    if (at !== undefined && !isPoint(at)) throw new Error('Visez un point de la carte.');
    boss.arena = Bosses.arenaAround(at || token);
    this._touch(room);
  },
  /** Vérifie une attaque et calcule sa zone. */
  _attack(roomId, { bossId, attackId, aim, aims, targetId }) {
    const context = this._boss(roomId, bossId), { room, boss, token, heroes } = context, attack = Bosses.attackOf(boss, attackId);
    if (!attack?.kind) throw new Error('Attaque inconnue.');
    const why = barred(room.map, boss, attack);
    if (why) throw new Error(why);
    if (attack.shape === 'seeds') throw new Error('Choisissez les cases des bourgeons.');
    if (attack.shape === 'single') {
      const target = heroes.find(item => item.id === (attack.kind === 'legendary' ? heroes.find(hero => hero.slot === boss.window.slot)?.id : targetId));
      if (!target) throw new Error('Choisissez un héros à portée.');
      if (!Bosses.within(token, target, attack.range)) throw new Error('Ce héros est hors de portée.');
      return { ...context, attack, targets: [target], cells: Bosses.cellsOf(target), safe: [], aim: { x: target.x, y: target.y } };
    }
    if (attack.shape === 'discs') {
      const most = Bosses.headsUp(boss), points = Array.isArray(aims) ? aims : [];
      if (!points.length || !points.every(isPoint)) throw new Error('Visez un point de la carte.');
      if (points.length > most) throw new Error(most > 1 ? `${most} cercles au plus : un par tête vivante.` : 'Un seul cercle : une seule tête est vivante.');
      const spots = points.map(point => Bosses.centerOf(Bosses.cellAt(point)));
      if (new Set(spots.map(({ x, y }) => `${x},${y}`)).size < spots.length) throw new Error('Choisissez des cases différentes.');
      if (spots.some(spot => Bosses.gap(token, { ...spot, size: 1 }) > attack.range)) throw new Error('Le centre est hors de portée.');
      const { cells } = Bosses.zone(attack, { boss: token, aims: spots, walls: room.map.walls });
      return { ...context, attack, cells, safe: [], targets: Bosses.caught(cells, heroes), aim: spots[0], aims: spots };
    }
    const aimed = !['arena', 'ring'].includes(attack.shape);
    if (aimed && !isPoint(aim)) throw new Error('Visez un point de la carte.');
    if (['cross', 'disc'].includes(attack.shape) && Bosses.gap(token, { ...aim, size: 1 }) > attack.range) throw new Error('Le centre est hors de portée.');
    const spot = aimed ? { x: Math.round(aim.x), y: Math.round(aim.y) } : null;
    if (spot && !['cross', 'disc'].includes(attack.shape) && spot.x === token.x && spot.y === token.y) throw new Error('Visez une direction.');
    const zone = Bosses.zone(attack, { boss: token, aim: spot, arena: boss.arena, refuges: boss.refuges, walls: room.map.walls, posts: boss.posts });
    return { ...context, ...(attack.charge && { lane: Bosses.laneOf(attack, { boss: token, angle: Bosses.angleTo(token, spot), walls: room.map.walls, posts: boss.posts }) }), attack, ...zone, targets: Bosses.caught(zone.cells, heroes), aim: spot };
  },
  /** Attaque majeure : la zone est fixée maintenant et tombera au prochain tour du boss. */
  announceBoss(roomId, input) {
    const { room, boss, token, attack, cells, safe, aim, aims, lane } = this._attack(roomId, input);
    if (attack.kind !== 'major') throw new Error('Cette attaque ne s’annonce pas.');
    if (!cells.length) throw new Error('Cette attaque ne toucherait aucune case.');
    const angle = aim ? Bosses.angleTo(token, aim) : 0;
    if (attack.turns) boss.facing = angle;
    boss.acted = true;
    if (boss.stop) boss.stop = null;
    boss.pending = { attack: attack.id, cells, safe, x: token.x, y: token.y, angle, aim, ready: false, played: [], ...(aims && { aims }), ...lane };
    this._touch(room);
    return { boss, attack };
  },
  cancelBoss(roomId, bossId) {
    const { room, boss } = this._boss(roomId, bossId), { pending } = boss;
    if (!pending) throw new Error('Rien à annuler.');
    boss.pending = null;
    this._touch(room);
    return { boss, ...lookOf(boss, pending.attack), attack: pending.attack, cells: pending.cells };
  },
  /** L'attaque part : immédiate, légendaire, ou annoncée au tour d'avant. Le serveur lance les dés ; rien n'est encore retiré. */
  strikeBoss(roomId, input) {
    const { room, boss, token, heroes } = this._boss(roomId, input.bossId), { pending } = boss;
    let blow, kept = null, post = null;
    if (input.attackId === undefined || pending?.attack === input.attackId) {
      if (!pending) throw new Error('Aucune attaque annoncée.');
      if (!pending.ready) throw new Error('Cette attaque tombera au prochain tour du boss.');
      if (room.map.currentTurn?.tokenId !== boss.tokenId) throw new Error('Ce n’est pas le tour du boss.');
      const attack = Bosses.attackOf(boss, pending.attack);
      blow = { attack, cells: pending.cells, safe: pending.safe, aim: pending.aim, angle: pending.angle, targets: Bosses.caught(pending.cells, heroes), ...(pending.aims && { spots: pending.aims.map(Bosses.cellAt) }) };
      if (attack.rest) boss.cool[attack.id] = boss.turn;
      boss.pending = null;
      boss.acted = true;
      if (attack.charge) {
        // Le poteau cède et le boss vacille. Le pion attend que le MJ le déplace.
        const hit = pending.post && boss.posts.find(item => !item.used && Bosses.keyOf(item.cell) === Bosses.keyOf(pending.post)), stop = Bosses.stopOf(token, { angle: pending.angle, limit: pending.limit ?? attack.range, walls: room.map.walls || [], posts: boss.posts, tokens: room.map.tokens.filter(item => item !== token) });
        if (hit) { hit.used = boss.shaken = true; post = hit.cell; }
        boss.stop = stop && { ...stop, from: { x: token.x, y: token.y } };
      }
      // Son empreinte reste : elle frappera encore. À la limite, les plus anciennes gardent leur place.
      if (attack.echo) {
        kept = Bosses.marksOf(boss, 'echo').length < Bosses.markCap(boss, 'echo');
        if (kept) boss.marks.push({ id: randomUUID(), kind: 'echo', attack: attack.id, cell: anchorFor(room.map, pending.cells, token), cells: pending.cells, ready: false, played: [] });
      }
    } else {
      blow = this._attack(roomId, input);
      if (blow.attack.kind === 'major') throw new Error('Une attaque majeure s’annonce un tour avant.');
      blow.angle = blow.aim ? Bosses.angleTo(token, blow.aim) : 0;
      if (blow.attack.kind === 'legendary') boss.legend = true; else boss.acted = true;
    }
    const { attack, targets, cells, aim, angle } = blow, strike = Strikes.launch(room, token, strikeOf(boss, attack), { targets, cells, aim, angle });
    this._touch(room);
    return { boss, token, ...blow, rolls: strike.targets, echo: kept, post };
  },
  /** Bourgeons : posés maintenant, mûrs au prochain tour du boss. */
  sowBoss(roomId, { bossId, attackId, cells }) {
    const { room, boss, token } = this._boss(roomId, bossId), attack = Bosses.attackOf(boss, attackId);
    if (attack?.shape !== 'seeds') throw new Error('Attaque inconnue.');
    const why = barred(room.map, boss, attack), left = Math.min(attack.count, Bosses.markCap(boss, 'seed') - Bosses.marksOf(boss, 'seed').length);
    if (why) throw new Error(why);
    if (!Array.isArray(cells) || !cells.length || !cells.every(isCell)) throw new Error('Choisissez les cases des bourgeons.');
    if (cells.length > left) throw new Error(left > 1 ? `${left} bourgeons au plus cette fois.` : 'Un seul bourgeon cette fois.');
    const taken = [];
    for (const cell of cells) {
      const no = Bosses.noSeed(room.map, boss, attack, cell, taken);
      if (no) throw new Error(no);
      taken.push([...cell]);
    }
    for (const cell of taken) boss.marks.push({ id: randomUUID(), kind: 'seed', attack: attack.id, cell, cells: Bosses.seedCells(attack, cell, { boss: token, walls: room.map.walls || [] }), ready: false, played: [] });
    boss.acted = true;
    this._touch(room);
    return { boss, token, attack, cells: taken };
  },
  _due(roomId, { bossId, kind }) {
    const context = this._boss(roomId, bossId), { room, boss } = context, due = ['seed', 'echo'].includes(kind) ? Bosses.dueMarks(boss, kind) : [];
    if (!due.length) throw new Error(kind === 'echo' && boss.echoed ? 'Un seul écho par tour du boss.' : 'Rien à déclencher pour l’instant.');
    if (room.map.currentTurn?.tokenId !== boss.tokenId) throw new Error('Ce n’est pas le tour du boss.');
    return { ...context, due };
  },
  /** Les bourgeons mûrs éclatent ensemble, ou l'écho le plus ancien frappe. Un héros pris deux fois ne lance qu'un dé. */
  burstBoss(roomId, input) {
    const { room, boss, token, heroes, due } = this._due(roomId, input), attack = Bosses.laterOf(Bosses.attackOf(boss, due[0].attack));
    if ((room.map.blows || []).some(blow => blow.tokenId === boss.tokenId && blow.slot === undefined)) throw new Error('Réglez d’abord l’attaque en cours.');
    // Des bourgeons de deux attaques différentes : ceux de la plus ancienne d'abord.
    const now = due.filter(mark => mark.attack === due[0].attack), cells = Bosses.union(now), targets = Bosses.caught(cells, heroes);
    boss.marks = boss.marks.filter(mark => !now.includes(mark));
    if (input.kind === 'echo') boss.echoed = true;
    const strike = Strikes.launch(room, token, strikeOf(boss, attack), { targets, cells });
    this._touch(room);
    return { boss, token, attack, cells, targets, rolls: strike.targets, spots: now.map(({ cell }) => cell) };
  },
  /** Encore un tour d'attente. */
  deferBoss(roomId, input) {
    const { room, due } = this._due(roomId, input);
    for (const mark of due) Object.assign(mark, { ready: false, played: [] });
    this._touch(room);
  },
  /** Le petit sablier d'un écho, au bord de son empreinte. */
  anchorBoss(roomId, { bossId, markId, cell }) {
    const { room, boss } = this._boss(roomId, bossId), mark = boss.marks.find(item => item.id === markId && item.kind === 'echo');
    if (!mark) throw new Error('Cet objet n’est plus là.');
    if (!isCell(cell)) throw new Error('Visez une case de la carte.');
    if (!mark.cells.some(([x, y]) => Math.max(Math.abs(x - cell[0]), Math.abs(y - cell[1])) <= 1)) throw new Error('Le sablier reste au bord de l’empreinte.');
    if (busyCells(room.map, boss, mark).has(Bosses.keyOf(cell))) throw new Error('Cette case est occupée.');
    mark.cell = [...cell];
    this._touch(room);
  },
  /** Un objet détruit. `slot` : le héros qui y passe son action ; `null` : le MJ, quand il veut. */
  cutBoss(roomId, { bossId, markId, kind }, slot = null) {
    const { room, boss, heroes } = this._boss(roomId, bossId), gone = markId === undefined && slot === null ? Bosses.dueMarks(boss, kind) : boss.marks.filter(mark => mark.id === markId);
    if (!gone.length) throw new Error('Cet objet n’est plus là.');
    const hero = heroes.find(item => (slot === null ? Bosses.isTurnOf(room.map, item) : item.slot === slot));
    if (slot !== null) {
      if (!hero) throw new Error('Ce héros n’est pas sur la carte.');
      if (boss.cut === slot) throw new Error('Ce héros a déjà détruit un objet ce tour-ci.');
      const why = Bosses.noCut(room.map, gone[0], hero);
      if (why) throw new Error(why);
    }
    boss.marks = boss.marks.filter(mark => !gone.includes(mark));
    // À distance, le MJ le fait pour le héros dont c'est le tour : cela compte autant.
    if (hero) boss.cut = hero.slot;
    this._touch(room);
    return { boss, gone, hero: hero || null };
  },
  /** PV que le MJ a décidé de retirer : [{ token, lost }]. */
  woundHeroes(roomId, wounds) {
    const room = this.getRoom(roomId);
    for (const { token, lost } of wounds) {
      const hero = heroOfToken(room, token);
      if (!lost) continue;
      if (hero) this.updateCharacterVitals(roomId, hero.slot, { hpChange: -lost });
      else this.hurtToken(roomId, token, lost);
    }
  },
  /**
   * Dégâts reçus par le boss. `from` : pion de l'attaquant, ou rien pour une zone. `part` : une tête, qui a ses propres PV.
   * Une tête coupée une seconde fois ne repousse plus.
   */
  hurtBoss(roomId, { bossId, amount: raw, from = null, part = null }) {
    const { room, boss, token } = this._boss(roomId, bossId), lost = number(raw, 1, 9999, 'Dégâts');
    if (isDown(token)) throw new Error('Le boss est vaincu.');
    const attacker = from === null ? null : room.map.tokens.find(item => item.id === from && item !== token);
    if (from !== null && !attacker) throw new Error('Attaquant introuvable.');
    if (part !== null) {
      const head = Bosses.headOf(boss, part);
      if (head?.state !== 'up') throw new Error('Cette tête est coupée.');
      const dealt = Math.min(head.hp, lost);
      head.hp -= dealt;
      if (!head.hp) Object.assign(head, head.grown ? { state: 'sealed', wait: 0 } : { state: 'cut', wait: Bosses.REGROW });
      if (!head.hp) boss.aims = Object.fromEntries(Object.entries(boss.aims).filter(([, id]) => id !== part));
      this._touch(room);
      return { dealt, guarded: false, part, cut: !head.hp, boss };
    }
    const shaken = Boolean(boss.shaken), guarded = Bosses.guarded(boss, token, attacker), dealt = guarded ? Math.floor(lost / 2) : shaken ? Math.floor(lost * 3 / 2) : lost;
    if (shaken) boss.shaken = false;
    if (guarded && attacker.type === 'player' && room.map.currentTurn?.slot === attacker.slot) boss.struck = attacker.slot;
    if (dealt) this.adjustCreature(roomId, token.id, -dealt);
    this._touch(room);
    return { dealt, guarded, ...(shaken && { shaken }) };
  }
};
module.exports = { bossMethods };
