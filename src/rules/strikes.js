'use strict';
// Attaque d'un monstre sur la carte : zone, dé du héros, charge qui attend le prochain tour. Les dés sont lancés ici,
// sans confirmation ; seuls les PV perdus attendent la décision du MJ (`blows`).
const { randomUUID } = require('node:crypto');
const Bosses = require('../../public/js/shared/bosses');
const Own = require('../../public/js/shared/own-attacks');
const Rules = require('../../public/js/shared/sheet-rules');
const { rollFormula } = require('./dice');
const { heroOfToken } = require('./party');
const { defenceOf } = require('./monsterAttacks');

const WIDE = 15;  // cases : au-delà, un cri atteint toute la carte et ne se dessine pas
const CHASE = 3;  // cases dont le monstre se rapproche en lâchant un coup chargé
const MAX_CHARGES = 60, MAX_BLOWS = 20, MAX_CELLS = 900;
const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
const isPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y) && Math.abs(point.x) <= 100000 && Math.abs(point.y) <= 100000;
const wide = attack => attack.shape === 'ring' && attack.range > WIDE;
const isZone = attack => attack.shape !== 'single';
/** Une zone qui part du monstre suit une direction ; un cri n'en a pas. */
const isAimed = attack => ['cone', 'line', 'disc'].includes(attack.shape);
const tokenAt = (map, id) => (map.tokens || []).find(token => token.id === id);
const heroesOn = map => (map.tokens || []).filter(token => token.type === 'player');
const has = (token, ...ids) => (token?.conditions || []).some(item => ids.includes(item?.id ?? item));

/** Cases touchées, et héros pris dedans. Les murs arrêtent tout. */
function zoneOf(map, token, attack, aim) {
  const heroes = heroesOn(map);
  if (wide(attack)) return { cells: [], targets: heroes.filter(hero => Bosses.reachTo(token, hero) <= attack.range) };
  const { cells } = Bosses.zone({ ...attack, cover: true }, { boss: token, aim, walls: map.walls || [] });
  return { cells: cells.slice(0, MAX_CELLS), targets: Bosses.caught(cells, heroes) };
}
/** Pourquoi cette cible unique ne peut pas être atteinte, ou null. */
function outOf(map, token, hero, attack, more = 0) {
  if (Bosses.reachTo(token, hero) > (attack.far || attack.range) + more) return 'far';
  return Bosses.blocked(token, hero, map.walls || []) ? 'wall' : null;
}

/** Le héros lance pour s'en sortir. `out` : safe, half ou hit. */
function defend(room, target, attack) {
  const hero = heroOfToken(room, target), { die, bonus, dc } = defenceOf(attack, Rules.templateFor(room.sheets?.templates, hero), hero), natural = rollFormula('1d20').total, total = natural + bonus;
  // Le 20 et le 1 décident seuls contre un jet d'attaque, comme le 1 et le 20 du monstre dans les règles.
  const safe = attack.kind === 'hit' && (natural === 20 || natural === 1) ? natural === 20 : total >= dc;
  return { tokenId: target.id, die, natural, total, dc, out: !safe ? 'hit' : attack.half && attack.damage ? 'half' : 'safe', ...(attack.kind === 'hit' && natural === 1 && { critical: true }) };
}
const doubled = formula => formula.replace(/(\d+)d(\d+)/g, (_all, count, sides) => `${Number(count) * 2}d${sides}`);
/**
 * L'attaque part. Rend ce que la table doit voir ; ce que le MJ doit régler entre dans `map.blows`.
 * `targets` : pions touchés ; `reach` : l'attaque partie dans le vide dit pourquoi.
 */
function launch(room, token, attack, { targets, cells = [], aim = null, angle = 0, missed = null }, collect = null) {
  const { map } = room, rows = targets.map(target => defend(room, target, attack)), struck = rows.filter(row => row.out !== 'safe'), damage = attack.damage ? Math.max(0, rollFormula(attack.damage).total) : 0;
  const crit = struck.some(row => row.critical) && attack.damage ? Math.max(damage, rollFormula(doubled(attack.damage)).total) : damage;
  // `collect` : une attaque d'une suite ; ses coups se règlent avec les autres.
  const blow = struck.length && (attack.damage || attack.effect) && {
    id: randomUUID(), tokenId: token.id, name: attack.name, formula: attack.damage, type: attack.type, ...(attack.effect && { effect: attack.effect }),
    rows: struck.map(({ tokenId, out, critical, die, total }) => ({ tokenId, out, die, total, lost: out === 'half' ? Math.floor(damage / 2) : critical ? crit : damage, ...(critical && { critical }) }))
  };
  if (collect) collect.push({ name: attack.name, effect: attack.effect, rows: rows.map(row => ({ tokenId: row.tokenId, out: row.out, lost: blow && blow.rows.find(item => item.tokenId === row.tokenId)?.lost || 0 })) });
  else if (blow) map.blows = [...map.blows || [], blow].slice(-MAX_BLOWS);
  if (attack.recharge) token.spent = { ...token.spent, [attack.id]: attack.recharge };
  const at = id => { const { x, y, size } = tokenAt(map, id); return { x, y, size }; };
  return {
    type: 'strike', tokenId: token.id, act: attack.act, matter: attack.type, shape: attack.shape, name: attack.name, charged: Boolean(attack.charged), wide: wide(attack), radius: attack.radius, range: attack.range,
    from: { x: token.x, y: token.y, size: Number(token.size) || 40 }, aim, angle, cells, ...(missed && { missed }), targets: rows.map(row => ({ ...row, ...at(row.tokenId) }))
  };
}

/** PV qu'il reste à ce héros avant de tomber, forme comprise. */
function lifeOf(room, target) {
  const vitals = heroOfToken(room, target) || target, { hp, maxHp, form } = vitals;
  return Number(maxHp) > 0 && Number.isFinite(Number(hp)) ? Math.max(0, Number(hp)) + Math.max(0, Number(form?.maxHp > 0 && form.hp) || 0) : Infinity;
}
/**
 * Attaques multiples : tout part sur le même héros, l'une après l'autre, et se règle en une fois (`blow.series`).
 * Si les dégâts proposés le mettent à terre, le reste attend une autre cible. `spend` : compte un usage du jour.
 * Rend { note, left, out, blowId } ; `left` et `out` : identifiants des attaques en attente, et hors d'atteinte.
 */
function series(room, token, { plan, attacks, groups, targetId, blowId = null }, { ready, spend }) {
  const { map } = room, target = heroesOn(map).find(hero => hero.id === targetId);
  if (!target) throw new Error('Touchez un héros de la carte.');
  const whys = [], { go, out } = Own.resolvePlan(plan, attacks, groups, token.used, attack => { const why = outOf(map, token, target, attack); if (why) whys.push(why); return !why; });
  if (!go.length) throw Object.assign(new Error(whys.includes('far') ? 'Ce héros est hors de portée.' : whys.length ? 'Un mur protège ce héros.' : 'Aucune de ces attaques n’est prête.'), { why: whys[0] });
  const open = (map.blows || []).find(blow => blow.id === blowId && blow.series && blow.tokenId === token.id), before = open?.rows.find(row => row.tokenId === target.id)?.lost || 0;
  const life = lifeOf(room, target), hits = [], notes = [], left = [];
  let lost = before;
  for (const id of go) {
    if (lost >= life && life > 0) { left.push(id); continue; }
    const attack = attacks.find(item => item.id === id);
    notes.push(launch(room, token, ready(attack), readAim(map, token, attack, { targetId, force: true }), hits));
    spend(attack);
    lost += hits.at(-1).rows[0].lost;
  }
  const steps = hits.map(({ name, effect, rows: [{ out: result, lost: amount }] }) => ({ name, out: result, lost: amount, ...(effect && result === 'hit' && { effect }) }));
  let blow = open;
  if (steps.some(step => step.lost || step.effect)) {
    if (!blow) { blow = { id: randomUUID(), tokenId: token.id, series: true, name: '', formula: '', type: null, rows: [] }; map.blows = [...map.blows || [], blow].slice(-MAX_BLOWS); }
    const known = blow.rows.find(row => row.tokenId === target.id), row = { tokenId: target.id, out: 'hit', die: null, total: null, lost: Math.min(9999, lost), steps: [...known?.steps || [], ...steps].slice(-20) };
    blow.rows = known ? blow.rows.map(item => (item === known ? row : item)) : [...blow.rows, row];
  }
  return { note: { type: 'series', tokenId: token.id, notes }, left, out, blowId: blow?.id || null };
}

/** Lecture d'une demande : une cible, ou un point, selon l'attaque. */
function readAim(map, token, attack, { targetId, aim, force = false }) {
  if (!isZone(attack)) {
    const target = heroesOn(map).find(hero => hero.id === targetId);
    if (!target) throw new Error('Touchez un héros de la carte.');
    const why = outOf(map, token, target, attack);
    if (why && force !== true) throw Object.assign(new Error(why === 'far' ? 'Ce héros est hors de portée.' : 'Un mur protège ce héros.'), { why });
    return { targets: [target], targetId: target.id, aim: { x: target.x, y: target.y }, angle: Bosses.angleTo(token, target), cells: [] };
  }
  if (isAimed(attack) && !isPoint(aim)) throw new Error('Visez un point de la carte.');
  const spot = isAimed(attack) ? { x: Math.round(aim.x), y: Math.round(aim.y) } : null;
  if (spot && attack.shape !== 'disc' && spot.x === token.x && spot.y === token.y) throw new Error('Visez une direction.');
  if (attack.shape === 'disc' && force !== true && Bosses.reachTo(token, { ...spot, size: 1 }) > attack.range) throw Object.assign(new Error('Ce point est hors de portée.'), { why: 'far' });
  return { ...zoneOf(map, token, attack, spot), aim: spot, angle: spot ? Bosses.angleTo(token, spot) : 0 };
}
/** Attaque chargée : elle attend au-dessus de la tête du monstre. */
function charge(room, token, attack, input) {
  const { map } = room;
  if ((map.charges || []).some(item => item.tokenId === token.id)) throw new Error('Ce monstre charge déjà une attaque.');
  if ((map.charges || []).length >= MAX_CHARGES) throw new Error('Trop d’attaques en charge.');
  const { targetId = null, aim, angle, cells } = readAim(map, token, attack, input);
  map.charges = [...map.charges || [], { id: randomUUID(), tokenId: token.id, attack, targetId, aim, angle, cells, x: token.x, y: token.y, turn: turnKey(map.currentTurn) }];
  return { type: 'charge', tokenId: token.id, act: attack.act, matter: attack.type, from: { x: token.x, y: token.y, size: Number(token.size) || 40 } };
}
/** La charge part, là où sont les héros maintenant. */
function release(room, pending) {
  const { map } = room, token = tokenAt(map, pending.tokenId), { attack } = pending;
  map.charges = map.charges.filter(item => item !== pending);
  if (isZone(attack)) return launch(room, token, attack, { ...zoneOf(map, token, attack, pending.aim), aim: pending.aim, angle: pending.angle });
  const target = tokenAt(map, pending.targetId);
  // Il s'élance : la cible n'y échappe qu'en s'éloignant vraiment, ou derrière un mur.
  const missed = !target ? 'gone' : outOf(map, token, target, attack, CHASE);
  return launch(room, token, attack, { targets: missed ? [] : [target], aim: target ? { x: target.x, y: target.y } : pending.aim, angle: target ? Bosses.angleTo(token, target) : pending.angle, missed });
}

// --- Entre deux commandes -----------------------------------------------------------------------
const turnKey = turn => (turn ? `${turn.id ?? turn.slot}|${turn.round}` : null);
const FORWARD = new Set(['turn:next', 'turn:finish', 'turn:set', 'turn:engage', 'turn:edit', 'turn:roll_initiative']);
const stops = token => (!token ? 'gone' : Number(token.maxHp) > 0 && Bosses.isDown(token) ? 'down' : has(token, 'asleep', 'paralyzed') ? 'asleep' : null);
const busy = map => Boolean(map?.charges?.length || map?.blows?.length || map?.tokens?.some(token => token.spent));
function before(room) { return busy(room?.map) ? { sceneId: room.activeSceneId, epoch: room.epoch, key: turnKey(room.map.currentTurn) } : null; }
/** Après une commande : charges interrompues, déplacées ou lâchées, recharges. Rend les annonces à faire, ou null si rien n'a bougé. */
function after(room, past, event = '') {
  const { map } = room, notes = [];
  if (!busy(map)) return null;
  let changed = false;
  const drop = (pending, why) => { map.charges = map.charges.filter(item => item !== pending); notes.push({ type: 'cancelled', tokenId: pending.tokenId, cells: pending.cells, why }); };
  for (const pending of [...map.charges || []]) { const why = stops(tokenAt(map, pending.tokenId)); if (why) drop(pending, why); }
  const present = new Set(map.tokens.map(token => token.id)), blows = (map.blows || []).map(blow => ({ ...blow, rows: blow.rows.filter(row => present.has(row.tokenId)) })).filter(blow => blow.rows.length);
  if (blows.length !== (map.blows || []).length) { map.blows = blows; changed = true; }
  // La zone part du monstre : elle se déplace avec lui, dans la même direction.
  for (const pending of map.charges || []) {
    const token = tokenAt(map, pending.tokenId);
    if (pending.x === token.x && pending.y === token.y) continue;
    if (isAimed(pending.attack) && pending.attack.shape !== 'disc') pending.aim = { x: Math.round(token.x + Math.cos(pending.angle) * 500), y: Math.round(token.y + Math.sin(pending.angle) * 500) };
    Object.assign(pending, { x: token.x, y: token.y, ...(isZone(pending.attack) && { cells: zoneOf(map, token, pending.attack, pending.aim).cells }) });
    changed = true;
  }
  const turn = map.currentTurn, key = turnKey(turn), same = past && past.sceneId === room.activeSceneId && past.epoch === room.epoch;
  if (same && event !== 'map:undo') {
    if (past.key && !turn) for (const pending of [...map.charges || []]) drop(pending, 'combat');
    else if (turn && key !== past.key && FORWARD.has(event)) {
      const token = tokenAt(map, turn.tokenId), pending = (map.charges || []).find(item => item.tokenId === turn.tokenId && item.turn !== key);
      // Les recharges d'abord : ce qu'il lâche maintenant ne revient pas dans le même tour.
      for (const [id, least] of Object.entries(token?.spent || {})) if (rollFormula('1d6').total >= least) {
        const { [id]: _back, ...left } = token.spent;
        if (Object.keys(left).length) token.spent = left; else delete token.spent;
        notes.push({ type: 'recharged', tokenId: token.id, attack: id });
        changed = true;
      }
      if (pending) notes.push(release(room, pending));
    }
  }
  return notes.length || changed ? notes : null;
}

// --- Lecture d'une partie enregistrée -----------------------------------------------------------
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const word = (value, max = 80) => typeof value === 'string' && value.length <= max;
const FORMULA = /^(\d{1,3}(d\d{1,3})?)([+-]\d{1,3}(d\d{1,3})?){0,6}$/;
function readAttack(input) {
  if (!input || !isId(input.id) || !word(input.name, 120) || !word(input.act, 20) || !['hit', 'save'].includes(input.kind) || !['single', 'cone', 'line', 'ring', 'disc'].includes(input.shape) || !whole(input.range, 1, 400)) return null;
  if (input.damage && !(word(input.damage, 60) && FORMULA.test(input.damage))) return null;
  if (input.kind === 'hit' ? !whole(input.bonus, -20, 60) : !whole(input.dc, 0, 60) || !/^(STR|DEX|CON|INT|WIS|CHA|PER)$/.test(input.save)) return null;
  if ((input.shape === 'cone' && !whole(input.arc, 10, 360)) || (input.shape === 'line' && !whole(input.width, 1, 20)) || (input.shape === 'disc' && !whole(input.radius, 1, 60))) return null;
  const kept = ['id', 'name', 'act', 'kind', 'shape', 'range', 'bonus', 'save', 'dc', 'arc', 'width', 'radius', 'half', 'charged'], { effect, type, recharge, far, damage } = input;
  return { ...Object.fromEntries(kept.filter(key => input[key] !== undefined).map(key => [key, input[key]])), damage: damage || '', type: word(type, 20) ? type : null, ...(isId(effect) && { effect }), ...(whole(recharge, 2, 6) && { recharge }), ...(whole(far, 1, 400) && { far }) };
}
const isCell = cell => Array.isArray(cell) && cell.length === 2 && cell.every(n => whole(n, -400, 4000));
const listed = (list, max) => (Array.isArray(list) ? list : []).filter(item => item && isId(item.id) && isId(item.tokenId)).slice(0, max);
function readCharges(list) {
  return listed(list, MAX_CHARGES).map(item => {
    const attack = readAttack(item.attack);
    if (!attack || !isPoint(item) || !Number.isFinite(item.angle) || (isAimed(attack) && !isPoint(item.aim)) || (!isZone(attack) && !isId(item.targetId))) return null;
    return { id: item.id, tokenId: item.tokenId, attack, targetId: isId(item.targetId) ? item.targetId : null, aim: isPoint(item.aim) ? { x: item.aim.x, y: item.aim.y } : null, angle: item.angle, cells: (Array.isArray(item.cells) ? item.cells : []).filter(isCell).slice(0, MAX_CELLS), x: item.x, y: item.y, turn: word(item.turn) ? item.turn : null };
  }).filter(Boolean);
}
const readSteps = list => (Array.isArray(list) ? list : []).filter(step => word(step?.name, 120) && ['hit', 'half', 'safe'].includes(step.out) && whole(step.lost, 0, 9999)).slice(0, 20).map(({ name, out, lost, effect }) => ({ name, out, lost, ...(isId(effect) && { effect }) }));
function readBlows(list) {
  return listed(list, MAX_BLOWS).map(({ id, tokenId, name, formula, type, effect, rows, slot, total, natural, cast, byHand, spellId, turn, series: chained }) => (whole(slot, 0, 999) ? {
    id, slot, tokenId, name: word(name, 120) ? name : '', formula: word(formula, 60) ? formula : '', type: null, ...(cast === true && { cast }), ...(byHand === true && { byHand }), ...(whole(total, -99, 9999) && { total, natural: whole(natural, 1, 20) ? natural : null }),
    rows: (Array.isArray(rows) ? rows : []).filter(row => isId(row?.tokenId) && whole(row.lost, 0, 9999)).slice(0, 64).map(row => ({ tokenId: row.tokenId, lost: row.lost, ...(whole(row.ac, 0, 99) && { ac: row.ac }) }))
  } : {
    id, tokenId, name: word(name, 120) ? name : '', formula: word(formula, 60) ? formula : '', type: word(type, 20) ? type : null, ...(isId(effect) && { effect }), ...(isId(spellId) && { spellId, turn: word(turn) ? turn : null }), ...(chained === true && { series: true }),
    rows: (Array.isArray(rows) ? rows : []).filter(row => isId(row?.tokenId) && ['hit', 'half'].includes(row.out) && whole(row.lost, 0, 9999)).slice(0, 64).map(row => ({ tokenId: row.tokenId, out: row.out, die: row.die === null ? null : word(row.die, 20) ? row.die : 'dodge', total: row.total === null ? null : whole(row.total, -99, 999) ? row.total : 0, lost: row.lost, ...(row.critical === true && { critical: true }), ...(chained === true && { steps: readSteps(row.steps) }) }))
  })).filter(blow => blow.rows.length);
}

// --- Ce que chacun reçoit -----------------------------------------------------------------------
/** Sans le nom de l'attaque, ses chiffres ni sa cible. */
const publicCharge = ({ id, tokenId, cells }) => ({ id, tokenId, cells });
/** Le « ! » pour qui voit le monstre, la zone pour qui voit ces cases. */
function chargeFor(pending, { tokens, sees }) {
  const seen = tokens.some(token => token.id === pending.tokenId), cells = pending.cells.filter(cell => sees(Bosses.centerOf(cell)));
  return seen || cells.length ? { id: pending.id, ...(seen && { tokenId: pending.tokenId }), cells } : null;
}
/** Une annonce, réduite à ce que ce participant voit. Qui ne voit pas le monstre n'apprend ni son nom, ni d'où vient le coup. */
function noteFor(note, viewer) {
  const { tokens, sees, veiled = false } = viewer;
  if (note.type === 'series') { const notes = note.notes.map(item => noteFor(item, viewer)).filter(Boolean); return notes.length ? { type: note.type, notes } : null; }
  if (note.type === 'recharged') return null;
  const token = tokens.find(item => item.id === note.tokenId), here = (note.cells || []).filter(cell => sees(Bosses.centerOf(cell)));
  if (note.type === 'cancelled') return token || here.length ? { type: note.type, ...(token && { tokenId: note.tokenId }), why: 'lost' } : null;
  if (note.type === 'charge') return token ? note : null;
  const targets = note.targets.filter(target => tokens.some(item => item.id === target.tokenId)).map(({ dc, ...target }) => target);
  if (!token && !here.length && !targets.length) return null;
  const { type, act, matter, shape, charged, radius, range } = note, shared = { type, act, matter, shape, charged, radius, range, wide: note.wide, cells: here, targets };
  if (!token) return { ...shared, from: null, aim: targets[0] ? { x: targets[0].x, y: targets[0].y } : null, angle: 0 };
  // Le nom de l'attaque s'affiche à qui voit le monstre. Sous une forme secrète, il trahirait la vraie.
  return { ...shared, ...(!veiled && note.name && { name: note.name }), tokenId: note.tokenId, from: note.from, angle: note.angle, aim: note.aim && sees(note.aim) ? note.aim : null, ...(note.missed && { missed: true }) };
}

module.exports = { readAim, series, charge, launch, release, before, after, readCharges, readBlows, readAttack, publicCharge, chargeFor, noteFor, tokenAt, stops, turnKey, isZone, CHASE, WIDE };
