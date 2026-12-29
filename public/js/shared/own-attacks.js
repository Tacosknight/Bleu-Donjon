'use strict';

// Attaques et boss composés par le MJ : ce qui se règle, ses limites, et la lecture d'une saisie ou d'un fichier.
// Partagé par le serveur, qui contrôle, et le navigateur du MJ, qui propose.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bosses'));
  else root.OwnAttacks = factory(root.Bosses);
})(typeof self !== 'undefined' ? self : this, Bosses => {
  const MAX_OWN = 8, MAX_BOSS = 12, MAX_PHASES = 3;
  const TYPES = ['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'lightning', 'acid', 'poison', 'thunder', 'necrotic', 'radiant', 'psychic', 'force'];
  const EFFECTS = ['prone', 'restrained', 'poisoned', 'blinded', 'frightened', 'charmed', 'paralyzed', 'asleep', 'burning', 'cursed', 'confused'];
  const SAVES = ['DEX', 'STR', 'CON', 'WIS', 'INT', 'CHA', 'PER'];
  const GESTURES = ['bite', 'claw', 'slam', 'tail', 'charge', 'gore', 'stomp', 'sting', 'tentacle', 'grip', 'swallow', 'blade', 'thrust', 'shoot', 'throw', 'web', 'ray', 'bolt', 'gaze', 'touch', 'swarm'];
  // Une zone n'a que quelques gestes : un souffle devant soi, une onde ou un cri autour.
  const ACTS = { single: GESTURES, cone: ['breath'], line: ['breath'], ring: ['burst', 'roar'], disc: ['burst', 'roar'], cross: ['burst'], arena: ['burst', 'roar'], seeds: [] };
  // Les grandes animations des boss fournis, pour les vôtres.
  const GRAND = {
    single: ['dragon_claw', 'golem_fist', 'golem_rebuttal', 'plant_whip', 'plant_reaction', 'lich_bolt', 'lich_reaction', 'minotaur_axe', 'minotaur_rebuff', 'hydra_body', 'hydra_bite'],
    cone: ['dragon_breath', 'dragon_tail', 'golem_slam', 'minotaur_sweep', 'hydra_venom', 'hydra_sweep'], line: ['dragon_dive', 'plant_thorns', 'minotaur_charge', 'minotaur_crack'],
    ring: ['golem_ring', 'plant_hedge', 'lich_collapse', 'hydra_flood'], cross: ['golem_cross', 'lich_arc'], arena: ['dragon_inferno'], disc: ['lich_clock', 'hydra_triple'], seeds: ['plant_seed']
  };
  /** Zones qui peuvent laisser un écho : ni un seul héros, ni toute l'arène, où personne ne pourrait se tenir. */
  const ECHOES = ['cone', 'line', 'ring', 'disc', 'cross'];
  const KINDS = ['strike', 'major', 'legendary'], MONSTER_SHAPES = ['single', 'cone', 'line', 'ring', 'disc'];
  /** Réglages d'une zone, en cases ou en degrés : [champ, minimum, maximum, départ]. */
  const RULERS = {
    single: [['range', 1, 60, 1]], cone: [['range', 1, 20, 4], ['arc', 30, 180, 60]], line: [['range', 1, 30, 8], ['width', 1, 6, 1]], ring: [['range', 1, 15, 2]],
    disc: [['radius', 1, 10, 2], ['range', 1, 40, 8]], cross: [['arm', 1, 10, 4], ['range', 1, 30, 6]], arena: [],
    seeds: [['count', 1, 3, 2], ['radius', 1, 4, 2], ['range', 1, 15, 7]]
  };
  const FORMULA = /^\d{1,3}(d\d{1,3})?([+-]\d{1,3}(d\d{1,3})?){0,6}$/;

  const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
  const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const words = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
  const actsFor = (shape, boss = false) => [...(boss ? GRAND[shape] || [] : []), ...ACTS[shape] || []];

  /** Dégâts écrits par le MJ : « 2d6 + 3 » devient « 2d6+3 ». */
  function readDamage(value) {
    const text = String(value ?? '').toLowerCase().replace(/\s/g, '').replace(/−/g, '-').replace(/^(d\d)/, '1$1');
    if (!text) return '';
    const dice = [...text.matchAll(/(\d+)d(\d+)/g)];
    if (text.length > 40 || !FORMULA.test(text) || dice.some(([, count, sides]) => count < 1 || count > 100 || sides < 2 || sides > 100)) throw new Error('Écrivez les dégâts comme « 2d6+3 ».');
    return text;
  }
  /**
   * Une attaque, contrôlée. `boss` : elle suit alors le bonus et le DD du boss, et dit quand elle sert.
   * Ce qui ne va pas est dit au MJ ; rien d'autre que les réglages connus n'est gardé.
   */
  function readAttack(input, { boss = null } = {}) {
    if (!isObject(input)) throw new Error('Attaque illisible.');
    const name = words(input.name, 60), text = words(input.text, 300), { shape, save } = input, saved = save !== undefined && save !== null && save !== '';
    if (!name) throw new Error('Donnez un nom à cette attaque.');
    if (!Object.hasOwn(RULERS, shape) || (!boss && !MONSTER_SHAPES.includes(shape))) throw new Error('Choisissez une cible ou une zone.');
    if (!actsFor(shape, Boolean(boss)).includes(input.act)) throw new Error('Choisissez une animation faite pour cette zone.');
    if (saved && !SAVES.includes(save)) throw new Error('Choisissez le dé du héros.');
    const attack = { id: isId(input.id) ? input.id : 'own', name, ...(text && { text }), act: input.act, shape };
    for (const [key, min, max] of RULERS[shape]) { if (!whole(input[key], min, max)) throw new Error('Corrigez les mesures de la zone.'); attack[key] = input[key]; }
    attack.damage = readDamage(input.damage);
    if (attack.damage) { if (!TYPES.includes(input.type)) throw new Error('Choisissez le type de dégâts.'); attack.type = input.type; }
    if (input.effect) { if (!EFFECTS.includes(input.effect)) throw new Error('État inconnu.'); attack.effect = input.effect; }
    if (!attack.damage && !attack.effect) throw new Error('Une attaque fait des dégâts, ou donne un état.');
    if (saved) Object.assign(attack, { save, ...(attack.damage && input.half !== false && { half: true }) });
    if (!boss) {
      if (saved ? !whole(input.dc, 1, 40) : !whole(input.bonus, -5, 30)) throw new Error('Corrigez la difficulté de cette attaque.');
      Object.assign(attack, saved ? { kind: 'save', dc: input.dc } : { kind: 'hit', bonus: input.bonus }, input.charged === true && { charged: true });
      if (input.recharge) { if (!whole(input.recharge, 2, 6)) throw new Error('Recharge invalide.'); attack.recharge = input.recharge; }
      if (input.uses) { if (!whole(input.uses, 1, 9)) throw new Error('Usages par jour : de 1 à 9.'); attack.uses = input.uses; }
      return attack;
    }
    if (!KINDS.includes(input.kind)) throw new Error('Dites quand cette attaque sert.');
    if (shape === 'seeds' && input.kind !== 'strike') throw new Error('Des bourgeons se sèment au tour du boss : choisissez « Immédiate ».');
    if (shape === 'seeds' && !saved) throw new Error('Choisissez le dé du héros.');
    const phases = [...new Set(Array.isArray(input.phases) ? input.phases : [])].filter(phase => whole(phase, 1, boss.phases)).sort();
    if (!phases.length) throw new Error('Choisissez au moins une phase pour cette attaque.');
    Object.assign(attack, { kind: input.kind, phases });
    if (['cone', 'line', 'disc'].includes(shape) && input.cover !== false) attack.cover = true;
    if (shape === 'ring' && input.inner) { if (!whole(input.inner, 1, attack.range - 1)) throw new Error('Le centre sûr doit être plus petit que l’anneau.'); attack.inner = input.inner; }
    if (shape === 'arena') attack.refuge = true;
    if (boss.guard && attack.kind === 'major' && ['cone', 'line', 'cross'].includes(shape)) attack.turns = true;
    if (attack.kind === 'major' && ECHOES.includes(shape) && input.echo) {
      const { damage, type, save: dodge } = isObject(input.echo) ? input.echo : {}, again = readDamage(damage);
      if (!again) throw new Error('Écrivez les dégâts de l’écho.');
      if (!TYPES.includes(type)) throw new Error('Choisissez le type de dégâts.');
      attack.echo = { damage: again, type, save: SAVES.includes(dodge) ? dodge : attack.save || 'DEX' };
    }
    if ((attack.echo || shape === 'seeds') && words(input.later, 60)) attack.later = words(input.later, 60);
    if (attack.kind === 'major' && input.rest) { if (!whole(input.rest, 1, 6)) throw new Error('Repos invalide.'); attack.rest = input.rest; }
    if (attack.kind === 'legendary') {
      if (shape === 'arena') throw new Error('Une action légendaire ne couvre pas toute l’arène.');
      if (!whole(input.reach ?? 2, 1, 30)) throw new Error('Corrigez les mesures de la zone.');
      Object.assign(attack, { after: input.after === 'cut' || (boss.guard && input.after === 'guarded') ? input.after : 'near', reach: input.reach ?? 2 });
    }
    return attack;
  }
  /** Attaques gardées avec un monstre. Une entrée abîmée est écartée, jamais tout le monstre. */
  function readList(list) {
    const kept = [];
    for (const item of Array.isArray(list) ? list : []) {
      try { if (kept.length < MAX_OWN && isId(item?.id) && !kept.some(({ id }) => id === item.id)) kept.push(readAttack(item)); } catch { /* fichier retouché à la main */ }
    }
    return kept;
  }

  const number = (value, min, max, label) => { if (!whole(value, min, max)) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`); return value; };
  /** Première phase où ce boss ne pourrait rien faire à son tour, ou null. */
  const idlePhase = ({ phases, attacks }) => Array.from({ length: phases }, (_, i) => i + 1).find(phase => !attacks.some(attack => attack.kind !== 'legendary' && attack.phases?.includes(phase))) || null;
  /** Ce boss laisse-t-il au sol de quoi être détruit ? */
  const leavesMarks = ({ attacks }) => attacks.some(({ shape, echo }) => shape === 'seeds' || echo);
  /** Un boss, contrôlé. `imageUrl` est vérifiée par le serveur, qui connaît les images de la campagne. */
  function readBoss(input) {
    if (!isObject(input)) throw new Error('Boss illisible.');
    const name = words(input.name, 60), phases = number(input.phases, 1, MAX_PHASES, 'Phases');
    if (!name) throw new Error('Donnez un nom à ce boss.');
    if (!Array.isArray(input.attacks) || !input.attacks.length) throw new Error('Ajoutez au moins une attaque.');
    if (input.attacks.length > MAX_BOSS) throw new Error(`${MAX_BOSS} attaques maximum par boss.`);
    const boss = {
      name, title: words(input.title, 80), icon: isId(input.icon) ? input.icon.slice(0, 20) : 'dragon', color: /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : '#b4532a',
      size: number(input.size, 40, 400, 'Taille'), hp: number(input.hp, 2, 9999, 'PV'), ac: number(input.ac, 0, 99, 'CA'), bonus: number(input.bonus, -20, 40, 'Bonus d’attaque'), dc: number(input.dc, 0, 60, 'DD'),
      phases, ...(input.guard === true && { guard: true }), ...(typeof input.imageUrl === 'string' && input.imageUrl.length < 300 && { imageUrl: input.imageUrl })
    };
    boss.attacks = input.attacks.map((attack, i) => {
      try { return { ...readAttack(attack, { boss }), id: `own_${i + 1}` }; }
      catch (error) { throw Object.assign(error, { attack: i }); }
    });
    const late = boss.attacks.findIndex(attack => attack.after === 'cut'), idle = idlePhase(boss);
    if (late >= 0 && !leavesMarks(boss)) throw Object.assign(new Error('Elle suit une destruction : ajoutez d’abord une attaque à bourgeons ou à écho.'), { attack: late });
    if (idle) throw new Error(`Phase ${idle} : ajoutez une attaque immédiate ou annoncée.`);
    return boss;
  }
  /** Copie modifiable d'un boss fourni, dans les mots de `say`. Sans poteaux ni têtes : la charge devient un couloir simple, l'assaut un seul cercle. */
  function copyOf(key, say = text => text) {
    const { name, title, icon, color, size, hp, ac, bonus, dc, guard, attacks } = Bosses.BOSSES[key];
    return { name: say(name), title: say(title), icon, color, size, hp, ac, bonus, dc, phases: 2, ...(guard && { guard }), attacks: attacks.map(({ charge: _charge, head: _head, ...attack }) => ({ ...attack, ...(attack.shape === 'discs' && { shape: 'disc' }), name: say(attack.name), ...(attack.later && { later: say(attack.later) }), act: attack.id, phases: [...attack.phases] })) };
  }

  // --- Chiffres proposés --------------------------------------------------------------------------
  // --- Attaques multiples : une suite [{ id, count }] ----------------------------------------------------
  const MAX_CHAIN = 10;
  /** Seule une attaque sur une cible, qui part aussitôt, s'enchaîne. */
  const chains = ({ shape, charged, recharge, section = 'own' }) => shape === 'single' && !charged && !recharge && ['actions', 'own'].includes(section);
  /** Suite réduite aux attaques connues, dix coups au plus. */
  function readPlan(list, attacks) {
    const plan = [];
    let left = MAX_CHAIN;
    for (const item of Array.isArray(list) ? list : []) {
      const attack = attacks.find(({ id }) => id === item?.id);
      if (!attack || !chains(attack) || !whole(item.count, 1, MAX_CHAIN) || plan.some(({ id }) => id === attack.id) || !left) continue;
      const count = Math.min(item.count, left);
      plan.push({ id: attack.id, count });
      left -= count;
    }
    return plan;
  }
  /** Usages du jour qui restent, ou l'infini. */
  const usesLeft = (attack, used) => (attack.uses ? Math.max(0, attack.uses - (used?.[attack.id] || 0)) : Infinity);
  /**
   * Coups qui partent vraiment. `can` : cette attaque atteint-elle la cible ? Quand le bloc officiel laisse le choix (`groups`),
   * une attaque hors de portée est remplacée par une autre du même choix. Rend { go, out }, des identifiants, dans l'ordre.
   */
  function resolvePlan(plan, attacks, groups, used, can) {
    const spent = {}, go = [], out = [], attackOf = id => attacks.find(attack => attack.id === id);
    const ready = id => { const attack = attackOf(id); return Boolean(attack) && chains(attack) && usesLeft(attack, used) > (spent[id] || 0) && can(attack); };
    for (const { id, count } of plan) for (let i = 0; i < count; i++) {
      const pick = ready(id) ? id : (groups || []).find(({ any }) => any.includes(id))?.any.find(ready);
      if (pick) { go.push(pick); spent[pick] = (spent[pick] || 0) + 1; } else out.push(id);
    }
    return { go, out };
  }
  const average = formula => (formula.match(/[+-]?[^+-]+/g) || []).reduce((sum, part) => {
    const dice = /^([+-]?)(\d+)d(\d+)$/.exec(part);
    return sum + (dice ? (dice[1] === '-' ? -1 : 1) * dice[2] * (Number(dice[3]) + 1) / 2 : Number(part));
  }, 0);
  /** Dés dont la moyenne s'approche le plus de `target`, en gardant si possible ce bonus. */
  function diceFor(target, bonus) {
    if (target < 2) return '1';
    let best = null;
    for (let flat = Math.max(0, Math.min(bonus, Math.floor(target / 2))); flat >= 0 && !best; flat--) for (const die of [6, 8, 10, 4, 12]) {
      const count = Math.max(1, Math.round((target - flat) / ((die + 1) / 2))), off = Math.abs(count * (die + 1) / 2 + flat - target);
      if (count <= 12 && off <= 0.8 && (!best || off < best.off - 0.3)) best = { off, text: `${count}d${die}${flat ? `+${flat}` : ''}` };
    }
    return best?.text || `${Math.max(1, Math.round(target / 6.5))}d12`;
  }
  /** Force d'un ajout, mesurée sur l'attaque principale : un effet ou une distance l'affaiblit, une charge la renforce. */
  const strengthOf = ({ effect, range, zone, charged }) => (effect ? 0.75 : 1) * (range > 4 || zone ? 0.8 : 1) * (charged ? 1.6 : 1);
  /** Dégâts proposés pour ces réglages. `force` : { damage, flat } de ce monstre. */
  const suggest = ({ damage, flat }, { effect, range, shape, charged }) => diceFor(damage * strengthOf({ effect, range, zone: shape !== 'single', charged }), flat);

  return { MAX_CHAIN, chains, readPlan, usesLeft, resolvePlan, ECHOES, leavesMarks, MAX_OWN, MAX_BOSS, MAX_PHASES, TYPES, EFFECTS, SAVES, KINDS, MONSTER_SHAPES, SHAPES: Object.keys(RULERS), RULERS, GRAND, actsFor, readDamage, readAttack, readList, readBoss, idlePhase, copyOf, average, diceFor, strengthOf, suggest };
});
