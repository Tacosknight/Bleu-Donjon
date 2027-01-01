'use strict';

// Habitants d'une salle et butin d'un coffre : tirage, d'après le décor et le niveau du groupe, et lecture. Partagé par le serveur et le navigateur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./encounters'));
  else root.Dwellers = factory(root.Encounters);
})(typeof self !== 'undefined' ? self : this, Encounters => {
  const MAX_DRAWN = 8, MAX_ROOM = 12, MAX_LINES = 12, MAX_COINS = 9999, MAX_QTY = 99, MAX_NAME = 120;

  // --- Créatures par famille : identifiants du SRD. Une salle tire dans une seule famille à la fois.
  const words = text => text.trim().split(/\s+/);
  const FAMILIES = {
    undead: words('skeleton zombie warhorse-skeleton shadow ghoul specter ghast minotaur-skeleton ogre-zombie will-o-wisp mummy wight ghost vampire-spawn wraith vampire mummy-lord'),
    bandits: words('bandit scout tough spy pirate bandit-captain berserker warrior-veteran tough-boss gladiator pirate-captain mage assassin archmage'),
    guards: words('guard warrior-infantry mastiff priest-acolyte scout priest knight warrior-veteran guard-captain gladiator mage shield-guardian archmage'),
    goblins: words('kobold-warrior goblin-minion goblin-warrior hobgoblin-warrior gnoll-warrior worg goblin-boss bugbear-warrior ogre bugbear-stalker hobgoblin-captain ettin troll hill-giant oni frost-giant fire-giant'),
    cult: words('cultist priest-acolyte dretch imp quasit cultist-fanatic priest bearded-devil hell-hound night-hag barbed-devil mage vrock hezrou chain-devil bone-devil glabrezu horned-devil erinyes archmage nalfeshnee ice-devil marilith balor pit-fiend'),
    vermin: words('giant-rat stirge giant-centipede swarm-of-rats swarm-of-bats giant-bat giant-wolf-spider swarm-of-insects gray-ooze rust-monster giant-spider ochre-jelly gelatinous-cube mimic ettercap giant-scorpion phase-spider black-pudding otyugh drider'),
    beasts: words('blood-hawk giant-weasel giant-rat wolf boar panther giant-badger black-bear ape dire-wolf brown-bear lion tiger giant-hyena polar-bear giant-boar saber-toothed-tiger owlbear winter-wolf manticore bulette mammoth giant-ape'),
    cave: words('stirge grimlock giant-bat darkmantle swarm-of-bats giant-spider grick gibbering-mouther ettercap basilisk phase-spider roper bulette xorn drider stone-giant cloaker behir remorhaz purple-worm'),
    constructs: words('animated-flying-sword animated-armor animated-rug-of-smothering gargoyle flesh-golem shield-guardian clay-golem stone-golem iron-golem'),
    elementals: words('steam-mephit dust-mephit ice-mephit magma-mephit magmin azer-sentinel gargoyle earth-elemental air-elemental fire-elemental salamander xorn invisible-stalker efreeti djinni'),
    plants: words('violet-fungus sprite blink-dog satyr dryad awakened-tree green-hag shambling-mound treant'),
    water: words('giant-crab giant-frog constrictor-snake crocodile sahuagin-warrior giant-toad merrow giant-constrictor-snake sea-hag chuul giant-crocodile water-elemental hydra'),
    court: words('guard noble vampire-familiar spy knight doppelganger succubus incubus vampire-spawn mage assassin rakshasa vampire'),
    // Quand la famille du décor ne suffit plus au niveau du groupe.
    mighty: words('hill-giant stone-giant frost-giant fire-giant cloud-giant storm-giant behir remorhaz roc stone-golem iron-golem vampire mummy-lord adult-white-dragon adult-black-dragon adult-green-dragon adult-red-dragon purple-worm marilith balor')
  };
  const BY_CATEGORY = {
    A: ['goblins', 'vermin', 'undead'], B: ['bandits', 'guards', 'goblins'], C: ['vermin', 'goblins', 'bandits'], D: ['undead', 'constructs'], E: ['cult', 'constructs', 'undead'], F: ['cave', 'beasts'],
    G: ['constructs', 'elementals'], H: ['bandits', 'court'], I: ['beasts', 'bandits'], J: ['bandits', 'vermin', 'undead'], K: ['court', 'guards', 'constructs']
  };
  const BY_ROOM = {
    B02: ['constructs', 'guards'], C03: ['elementals', 'constructs'], C04: ['water', 'vermin'], C05: ['water', 'vermin'], D04: ['constructs', 'undead'], E01: ['cult', 'undead'], E02: ['cult'], E03: ['vermin', 'constructs', 'elementals'],
    E06: ['cult', 'elementals'], F02: ['plants', 'cave'], F03: ['water', 'cave'], F04: ['goblins', 'cave'], F06: ['beasts'], G06: ['water', 'constructs'], I02: ['beasts', 'plants'], I04: ['bandits', 'water'],
    I05: ['undead'], I06: ['bandits', 'water'], J05: ['constructs', 'undead'], K05: ['plants', 'beasts']
  };
  const familiesOf = ({ id, category }) => BY_ROOM[id] || BY_CATEGORY[category] || ['goblins', 'vermin', 'undead', 'bandits'];

  const ratingOf = cr => (cr.includes('/') ? 1 / Number(cr.split('/')[1]) : Number(cr));
  /** Côté du pion, en cases. */
  const spanOf = creature => Math.max(1, creature.size);
  const average = levels => levels.reduce((sum, level) => sum + level, 0) / levels.length;
  const xpOf = (creatures, catalogue) => creatures.reduce((sum, { id, count }) => sum + count * Encounters.xpOf(catalogue.get(id)?.challenge), 0);
  const sizesOf = (creatures, catalogue) => creatures.flatMap(({ id, count }) => Array(count).fill(spanOf(catalogue.get(id) || { size: 1 })));

  /**
   * Tire un groupe : [{ id, count }], du plus fort au plus faible, ou null si rien ne convient.
   * `catalogue` : Map des créatures ; `fits(tailles)` : la salle a-t-elle la place ?
   */
  function draw({ room, catalogue, levels, difficulty, fits = () => true, random = Math.random }) {
    const at = Encounters.LEVELS.indexOf(difficulty), limits = Encounters.budget(levels), top = limits[at], floor = at ? limits[at - 1] : top * 0.6;
    if (at < 0 || !levels.length) return null;
    const cap = Math.max(1, average(levels)), most = Math.min(MAX_DRAWN, Math.max(2, levels.length * 2)), pick = list => list[Math.floor(random() * list.length)];
    const pools = new Map(), poolOf = name => {
      if (!pools.has(name)) pools.set(name, FAMILIES[name].map(id => catalogue.get(id)).filter(Boolean).map(entry => ({ id: entry.id, xp: Encounters.xpOf(entry.challenge), span: spanOf(entry), cr: ratingOf(entry.cr) })).filter(({ xp, cr }) => xp > 0 && xp <= top && cr <= cap));
      return pools.get(name);
    };
    let best = null;
    for (let attempt = 0; attempt < 280; attempt++) {
      const pool = poolOf(attempt < 160 ? pick(familiesOf(room)) : attempt < 200 ? 'mighty' : pick(Object.keys(FAMILIES)));
      if (!pool.length) continue;
      const kinds = [...new Set(Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(pool)))], counts = new Map();
      let left = top, total = 0;
      while (total < most) {
        const able = kinds.filter(({ xp }) => xp <= left);
        if (!able.length) break;
        const one = pick(able);
        counts.set(one, (counts.get(one) || 0) + 1);
        left -= one.xp;
        total++;
      }
      const xp = top - left;
      if (!total || (best && xp <= best.xp)) continue;
      const list = [...counts].sort(([a], [b]) => b.xp - a.xp);
      if (!fits(list.flatMap(([{ span }, count]) => Array(count).fill(span)))) continue;
      best = { xp, list: list.map(([{ id }, count]) => ({ id, count })) };
      if (xp > floor) break;
    }
    return best?.list || null;
  }

  // --- Butin ---------------------------------------------------------------------------------------
  // Le SRD n'a pas de table de trésor : ces montants sont ceux de Bleu Donjon. Palier d'après le niveau moyen.
  const TIERS = [{ from: 1, coins: 5, rarities: ['uncommon'] }, { from: 5, coins: 30, rarities: ['uncommon', 'rare'] }, { from: 11, coins: 150, rarities: ['rare', 'very-rare'] }, { from: 17, coins: 700, rarities: ['very-rare'] }];
  const COMMON = words('potion-of-healing potion-of-healing holy-water alchemists-fire acid antitoxin oil torch rope candle ink book map perfume mirror rations dagger handaxe shortsword shortbow light-hammer lantern-hooded lantern-bullseye spyglass magnifying-glass healers-kit thieves-tools climbers-kit grappling-hook clothes-fine bell manacles musical-instrument gaming-set hunting-trap waterskin blanket crowbar signal-whistle shield');
  // Objets maudits ou piégés : le MJ les ajoute lui-même s'il en veut.
  const CURSED = new Set(words('potion-of-poison armor-of-vulnerability shield-of-missile-attraction berserker-axe dust-of-sneezing-and-choking demon-armor bag-of-devouring mirror-of-life-trapping'));
  /** Contenu d'un coffre : { coins, items: [{ id, qty }] }. `catalogue` : Map des objets du SRD ; `rich` : trois fois plus d'or, et toujours un objet magique. */
  function drawLoot({ catalogue, levels, random = Math.random, rich = false }) {
    const level = levels.length ? average(levels) : 1, tier = TIERS.findLast(({ from }) => level >= from), die = n => 1 + Math.floor(random() * n), pick = list => list[Math.floor(random() * list.length)];
    const items = new Map(), add = id => { if (catalogue.has(id)) items.set(id, (items.get(id) || 0) + 1); };
    for (let left = die(3); left > 0; left--) add(pick(COMMON));
    if (rich || random() < 0.2) {
      const rarity = pick(tier.rarities), magic = [...catalogue.values()].filter(item => item.rarity === rarity && !CURSED.has(item.id));
      if (magic.length) add(pick(magic).id);
    }
    return { coins: (die(6) + die(6)) * tier.coins * (rich ? 3 : 1), items: [...items].map(([id, qty]) => ({ id, qty })) };
  }

  // --- Butin des vaincus : d'après la nature de la créature et son facteur de puissance -----------------
  const PURSES = [{ from: 0, dice: 1, coins: 1 }, { from: 1, dice: 1, coins: 4 }, { from: 5, dice: 2, coins: 10 }, { from: 11, dice: 2, coins: 50 }, { from: 17, dice: 2, coins: 200 }];
  // Équipées sans que le SRD ne leur donne de matériel, et l'inverse.
  const EQUIPPED = new Set(words('gnoll-warrior sahuagin-warrior azer-sentinel grimlock satyr merrow drider doppelganger medusa lamia oni rakshasa succubus incubus')), BARE = new Set(['troll-limb']);
  const POCKETS = words('potion-of-healing torch rope candle rations waterskin blanket gaming-set perfume mirror bell manacles crowbar signal-whistle hunting-trap oil dagger thieves-tools');
  /**
   * Ce que laisse un monstre vaincu : { coins, items: [{ id, qty }] }, ou null.
   * Un être équipé : pièces, son matériel, parfois un objet. Un mort-vivant : parfois quelques pièces. Une bête, une vase ou une plante : rien.
   * `creature` : fiche du SRD ; `gear` : ce qu'elle porte, [{ id, qty }].
   */
  function drawSpoils({ creature, gear = [], catalogue, random = Math.random }) {
    const cr = ratingOf(creature.cr), purse = PURSES.findLast(({ from }) => cr >= from), die = n => 1 + Math.floor(random() * n), pick = list => list[Math.floor(random() * list.length)];
    const undead = creature.kind === 'undead', equipped = !undead && !BARE.has(creature.id) && (gear.length > 0 || EQUIPPED.has(creature.id) || creature.kind === 'humanoid' || creature.kind === 'giant');
    if (!undead && !equipped) return null;
    const coins = random() < (undead ? 0.3 : 0.75) ? Array.from({ length: purse.dice }, () => die(6)).reduce((sum, n) => sum + n) * purse.coins : 0;
    const items = new Map(), add = (id, qty = 1) => { if (catalogue.has(id)) items.set(id, (items.get(id) || 0) + qty); };
    if (equipped) {
      if (gear.length && random() < 0.4) { const { id, qty } = pick(gear); add(id, die(qty)); }
      if (random() < 0.25) add(pick(POCKETS));
      if (random() < (cr >= 5 ? 0.1 : cr >= 1 ? 0.03 : 0)) {
        const { rarities } = TIERS.findLast(({ from }) => Math.max(1, cr) >= from), rarity = rarities[0], magic = [...catalogue.values()].filter(item => item.rarity === rarity && !CURSED.has(item.id));
        if (magic.length) add(pick(magic).id);
      }
    }
    return coins || items.size ? { coins, items: [...items].map(([id, qty]) => ({ id, qty })) } : null;
  }

  // --- Lecture : une saisie illisible est refusée ----------------------------------------------------
  /** { creatures: [{ id, count }], ambush } ou null si la salle est vide. */
  function readDwellers(input) {
    if (!input || typeof input !== 'object') throw new Error('Habitants invalides.');
    if (!Array.isArray(input.creatures) || !input.creatures.length) return null;
    const creatures = Encounters.read(input.creatures);
    if (creatures.reduce((sum, { count }) => sum + count, 0) > MAX_ROOM) throw new Error(`${MAX_ROOM} monstres maximum par salle.`);
    return { creatures, ...(input.ambush === true && { ambush: true }) };
  }
  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  /** { coins, items: [{ id, qty } | { name, qty }] } ou null si le coffre est vide. */
  function readLoot(input) {
    if (input === null || input === undefined) return null;
    const { coins = 0, items = [] } = input;
    if (!whole(coins, 0, MAX_COINS)) throw new Error(`De 0 à ${MAX_COINS} pièces d’or par coffre.`);
    if (!Array.isArray(items) || items.length > MAX_LINES) throw new Error(`${MAX_LINES} objets différents maximum par coffre.`);
    const list = items.map(item => {
      const name = typeof item?.name === 'string' ? item.name.trim() : '', id = item?.id;
      if (!whole(item?.qty, 1, MAX_QTY)) throw new Error(`De 1 à ${MAX_QTY} exemplaires par objet.`);
      if (id !== undefined ? typeof id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(id) : !name || name.length > MAX_NAME) throw new Error('Objet du coffre invalide.');
      return id !== undefined ? { id, qty: item.qty } : { name, qty: item.qty };
    });
    return coins || list.length ? { coins, items: list } : null;
  }
  return { FAMILIES, CURSED, MAX_DRAWN, MAX_ROOM, MAX_LINES, MAX_COINS, MAX_QTY, MAX_NAME, familiesOf, spanOf, sizesOf, xpOf, draw, drawLoot, drawSpoils, readDwellers, readLoot };
});
