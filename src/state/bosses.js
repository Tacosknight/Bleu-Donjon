'use strict';
const { randomUUID } = require('node:crypto');
const Bosses = require('../../public/js/shared/bosses');
const { barred, tokenOf, isDown } = Bosses;
const { CREATURE } = require('../../public/js/shared/sheet-rules');
const { readBoss } = require('../../public/js/shared/own-attacks');
const Strikes = require('../rules/strikes');
const { heroOfToken } = require('../rules/party');
const { MAX_REFUGES, lookOf } = require('../rules/bosses');
const { buildWall } = require('./sceneSetup');
// Les lire ici évite qu'un nom de fichier vienne d'une demande.
const ARENAS = { brasecime: require('../data/bosses/brasecime.json'), basalte: require('../data/bosses/basalte.json') };

const number = (value, min, max, label) => { if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`); return value; };
const isPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y) && Math.abs(point.x) <= 100000 && Math.abs(point.y) <= 100000;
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
      arena: Bosses.arenaAround(token), refuges: [], cool: {}, turn: room.map.currentTurn?.tokenId === token.id ? 1 : 0, acted: false, legend: false, window: null, struck: null, pending: null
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
      Object.assign(boss, { arena: [...plan.corner], refuges: plan.refuges.map(cell => [...cell]) });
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
  centerArena(roomId, bossId, at) {
    const { room, boss, token } = this._boss(roomId, bossId);
    if (boss.pending) throw new Error('La zone annoncée ne change plus : annulez-la d’abord.');
    if (at !== undefined && !isPoint(at)) throw new Error('Visez un point de la carte.');
    boss.arena = Bosses.arenaAround(at || token);
    this._touch(room);
  },
  /** Vérifie une attaque et calcule sa zone. */
  _attack(roomId, { bossId, attackId, aim, targetId }) {
    const context = this._boss(roomId, bossId), { room, boss, token, heroes } = context, attack = Bosses.attackOf(boss, attackId);
    if (!attack) throw new Error('Attaque inconnue.');
    const why = barred(room.map, boss, attack);
    if (why) throw new Error(why);
    if (attack.shape === 'single') {
      const target = heroes.find(item => item.id === (attack.kind === 'legendary' ? heroes.find(hero => hero.slot === boss.window.slot)?.id : targetId));
      if (!target) throw new Error('Choisissez un héros à portée.');
      if (!Bosses.within(token, target, attack.range)) throw new Error('Ce héros est hors de portée.');
      return { ...context, attack, targets: [target], cells: Bosses.cellsOf(target), safe: [], aim: { x: target.x, y: target.y } };
    }
    const aimed = !['arena', 'ring'].includes(attack.shape);
    if (aimed && !isPoint(aim)) throw new Error('Visez un point de la carte.');
    if (['cross', 'disc'].includes(attack.shape) && Bosses.gap(token, { ...aim, size: 1 }) > attack.range) throw new Error('Le centre est hors de portée.');
    const spot = aimed ? { x: Math.round(aim.x), y: Math.round(aim.y) } : null;
    if (spot && !['cross', 'disc'].includes(attack.shape) && spot.x === token.x && spot.y === token.y) throw new Error('Visez une direction.');
    const zone = Bosses.zone(attack, { boss: token, aim: spot, arena: boss.arena, refuges: boss.refuges, walls: room.map.walls });
    return { ...context, attack, ...zone, targets: Bosses.caught(zone.cells, heroes), aim: spot };
  },
  /** Attaque majeure : la zone est fixée maintenant et tombera au prochain tour du boss. */
  announceBoss(roomId, input) {
    const { room, boss, token, attack, cells, safe, aim } = this._attack(roomId, input);
    if (attack.kind !== 'major') throw new Error('Cette attaque ne s’annonce pas.');
    if (!cells.length) throw new Error('Cette attaque ne toucherait aucune case.');
    const angle = aim ? Bosses.angleTo(token, aim) : 0;
    if (attack.turns) boss.facing = angle;
    boss.acted = true;
    boss.pending = { attack: attack.id, cells, safe, x: token.x, y: token.y, angle, aim, ready: false, played: [] };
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
    let blow;
    if (input.attackId === undefined || pending?.attack === input.attackId) {
      if (!pending) throw new Error('Aucune attaque annoncée.');
      if (!pending.ready) throw new Error('Cette attaque tombera au prochain tour du boss.');
      if (room.map.currentTurn?.tokenId !== boss.tokenId) throw new Error('Ce n’est pas le tour du boss.');
      const attack = Bosses.attackOf(boss, pending.attack);
      blow = { attack, cells: pending.cells, safe: pending.safe, aim: pending.aim, angle: pending.angle, targets: Bosses.caught(pending.cells, heroes) };
      if (attack.rest) boss.cool[attack.id] = boss.turn;
      boss.pending = null;
      boss.acted = true;
    } else {
      blow = this._attack(roomId, input);
      if (blow.attack.kind === 'major') throw new Error('Une attaque majeure s’annonce un tour avant.');
      blow.angle = blow.aim ? Bosses.angleTo(token, blow.aim) : 0;
      if (blow.attack.kind === 'legendary') boss.legend = true; else boss.acted = true;
    }
    const { attack, targets, cells, aim, angle } = blow, strike = Strikes.launch(room, token, strikeOf(boss, attack), { targets, cells, aim, angle });
    this._touch(room);
    return { boss, token, ...blow, rolls: strike.targets };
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
  /** Dégâts reçus par le boss. `from` : pion de l'attaquant, ou rien pour une zone. */
  hurtBoss(roomId, { bossId, amount: raw, from = null }) {
    const { room, boss, token } = this._boss(roomId, bossId), lost = number(raw, 1, 9999, 'Dégâts');
    if (isDown(token)) throw new Error('Le boss est vaincu.');
    const attacker = from === null ? null : room.map.tokens.find(item => item.id === from && item !== token);
    if (from !== null && !attacker) throw new Error('Attaquant introuvable.');
    const guarded = Bosses.guarded(boss, token, attacker), dealt = guarded ? Math.floor(lost / 2) : lost;
    if (guarded && attacker.type === 'player' && room.map.currentTurn?.slot === attacker.slot) boss.struck = attacker.slot;
    if (dealt) this.adjustCreature(roomId, token.id, -dealt);
    this._touch(room);
    return { dealt, guarded };
  }
};
module.exports = { bossMethods };
