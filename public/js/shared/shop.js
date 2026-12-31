'use strict';

// Marchands : prix, monnaie et stocks proposés. Partagé par le serveur et le navigateur.
// Tous les montants sont des nombres entiers de pièces de cuivre : 1 po = 10 pa = 100 pc.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shop = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const MAX_LINES = 40, MAX_QTY = 99, MAX_PRICE = 100000000, MAX_COUNT = 9999, RATE = 50;
  // closed : fermée ; near : les héros proches du pion ; all : toute la table, sans distance.
  const MODES = ['closed', 'near', 'all'];
  const words = text => text.split(' ');
  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

  // --- Monnaie ---------------------------------------------------------------------------------------
  const COINS = [
    { type: 'coins', worth: 100, name: { fr: 'Pièces d’or', en: 'Gold pieces' }, words: /^(pieces? d['’]or|gold pieces?|po|gp)$/ },
    { type: 'silver', worth: 10, name: { fr: 'Pièces d’argent', en: 'Silver pieces' }, words: /^(pieces? d['’]argent|silver pieces?|pa|sp)$/ },
    { type: 'copper', worth: 1, name: { fr: 'Pièces de cuivre', en: 'Copper pieces' }, words: /^(pieces? de cuivre|copper pieces?|pc|cp)$/ }
  ];
  const plain = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  /** La monnaie que représente un objet du sac, ou null. Des pièces ajoutées à la main se reconnaissent à leur nom. */
  const coinOf = item => COINS.find(({ type }) => item?.type === type) || COINS.find(coin => coin.words.test(plain(item?.name))) || null;
  const countOf = item => Math.max(1, Math.min(MAX_COUNT, parseInt(item?.qty, 10) || 1));
  const purseOf = inventory => (inventory || []).reduce((sum, item) => sum + (coinOf(item)?.worth || 0) * countOf(item), 0);
  /** Un montant, en pièces d'or, d'argent et de cuivre. */
  const split = amount => ({ coins: Math.floor(amount / 100), silver: Math.floor(amount % 100 / 10), copper: amount % 10 });
  /** Le même sac avec `amount` en pièces. Une ligne qui sert encore garde son identifiant. `make(champs)` prépare une ligne neuve. */
  function withPurse(inventory, amount, make, language = 'fr') {
    const left = split(amount), kept = [];
    for (const item of inventory || []) {
      const coin = coinOf(item);
      if (!coin) { kept.push(item); continue; }
      const qty = Math.min(MAX_COUNT, left[coin.type]);
      left[coin.type] -= qty;
      if (qty) kept.push({ ...item, qty, type: coin.type });
    }
    for (const { type, name } of COINS) while (left[type] > 0) {
      const qty = Math.min(MAX_COUNT, left[type]);
      left[type] -= qty;
      kept.push(make({ name: name[language] || name.fr, desc: '', icon: '💰', type, qty }));
    }
    return kept;
  }
  /** Montant écrit en pièces d'or, « 12,5 » : 1250. Rend null s'il est illisible. */
  function read(text) {
    const [, gold, cents = ''] = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(String(text ?? '').replace(/\s/g, '')) || [];
    const amount = gold === undefined ? null : Number(gold) * 100 + Number(cents.padEnd(2, '0'));
    return amount !== null && amount <= MAX_PRICE ? amount : null;
  }

  // --- Prix ------------------------------------------------------------------------------------------
  // Objets magiques : d'après leur rareté, la moitié pour ce qui ne sert qu'une fois.
  const RARITY = { common: 100, uncommon: 400, rare: 4000, 'very-rare': 40000, legendary: 200000 };
  // Le SRD écrit « variable » : le prix le plus courant.
  const VARIES = { ammunition: 100, 'arcane-focus': 1000, 'druidic-focus': 100, 'holy-symbol': 500, 'gaming-set': 50, 'musical-instrument': 1500 };
  /** Prix d'un objet du SRD, français ou anglais, ou null s'il n'en a pas. */
  function priceOf(entry) {
    if (!entry) return null;
    if (entry.rarity) return RARITY[entry.rarity] ? RARITY[entry.rarity] * (entry.form === 'potion' || entry.form === 'scroll' ? 50 : 100) : null;
    const [, digits, unit] = /^([\d\s.,]+)\s*(po|pa|pc|gp|sp|cp)$/i.exec(entry.price || '') || [];
    if (!unit) return VARIES[entry.id] ?? null;
    return Number(digits.replace(/\D/g, '')) * { p: { o: 100, a: 10, c: 1 }, g: { p: 100 }, s: { p: 10 }, c: { p: 1 } }[unit[0].toLowerCase()][unit[1].toLowerCase()];
  }
  /** Ce qu'un marchand donne pour un objet de cette valeur. */
  const offerFor = (worth, rate) => (worth === null ? null : Math.floor(worth * rate / 100));

  // --- Stocks proposés -------------------------------------------------------------------------------
  // `always` : toujours là ; `some` : tirés dans la liste ; `magic` : combien d'objets magiques, et lesquels.
  const TYPES = {
    general: { always: words('backpack bedroll rations rope torch waterskin'), draw: 10, some: words('oil candle tinderbox blanket lantern-hooded lantern-bullseye crowbar grappling-hook shovel sack pouch ladder pole mirror bell chain caltrops ball-bearings hunting-trap tent clothes-travelers book ink ink-pen paper parchment map healers-kit climbers-kit manacles net signal-whistle explorers-pack dungeoneers-pack ammunition') },
    smith: { always: words('dagger shield ammunition'), draw: 12, some: words('shortsword longsword greatsword rapier scimitar battleaxe greataxe handaxe warhammer mace maul morningstar flail spear javelin halberd glaive pike trident war-pick light-crossbow heavy-crossbow shortbow longbow leather-armor studded-leather-armor hide-armor scale-mail chain-shirt ring-mail chain-mail splint-armor breastplate half-plate-armor plate-armor') },
    alchemist: { always: words('potion-of-healing vial'), draw: 5, some: words('acid alchemists-fire antitoxin oil poison-basic perfume alchemists-supplies herbalism-kit poisoners-kit bottle-glass component-pouch healers-kit'), magic: { count: 3, forms: ['potion'] } },
    temple: { always: words('potion-of-healing holy-water holy-symbol healers-kit'), draw: 5, some: words('candle antitoxin robe bell book parchment priests-pack herbalism-kit blanket rations lamp oil'), magic: { count: 1, forms: ['potion', 'scroll'] } },
    crafts: { always: words('ammunition'), draw: 10, some: words('alchemists-supplies brewers-supplies calligraphers-supplies carpenters-tools cartographers-tools cobblers-tools cooks-utensils glassblowers-tools jewelers-tools leatherworkers-tools masons-tools navigators-tools painters-supplies potters-tools smiths-tools thieves-tools tinkers-tools weavers-tools woodcarvers-tools disguise-kit forgery-kit herbalism-kit musical-instrument gaming-set lock magnifying-glass spyglass') },
    magic: { always: words('arcane-focus component-pouch'), draw: 2, some: words('ink parchment book druidic-focus holy-symbol magnifying-glass'), magic: { count: 7 } }
  };
  const TIERS = [{ from: 1, rarities: ['common', 'uncommon'] }, { from: 5, rarities: ['uncommon', 'uncommon', 'rare'] }, { from: 11, rarities: ['uncommon', 'rare', 'rare', 'very-rare'] }, { from: 17, rarities: ['rare', 'very-rare'] }];
  /** Stock d'un type de marchand : [{ id, qty, price }]. `catalogue` : objets du SRD ; `cursed` : à ne jamais proposer. */
  function stock({ type, catalogue, levels = [], cursed = new Set(), random = Math.random }) {
    const plan = TYPES[type];
    if (!plan) throw new Error('Type de marchand inconnu.');
    const die = n => 1 + Math.floor(random() * n), lines = new Map();
    const add = (entry, most) => { const price = priceOf(entry); if (price !== null && !lines.has(entry.id)) lines.set(entry.id, { id: entry.id, qty: die(most), price }); };
    // Le cher est rare, le courant abondant.
    const usual = entry => { const price = priceOf(entry); return price >= 20000 ? 1 : price >= 2500 ? 3 : 10; };
    for (const id of plan.always) if (catalogue.has(id)) add(catalogue.get(id), usual(catalogue.get(id)));
    const pool = plan.some.filter(id => catalogue.has(id));
    for (let left = plan.draw; left > 0 && pool.length; left--) { const entry = catalogue.get(pool.splice(die(pool.length) - 1, 1)[0]); add(entry, usual(entry)); }
    if (plan.magic) {
      const level = levels.length ? levels.reduce((sum, n) => sum + n, 0) / levels.length : 1, { rarities } = TIERS.findLast(({ from }) => level >= from), { count, forms } = plan.magic;
      for (let left = count; left > 0; left--) {
        const rarity = rarities[die(rarities.length) - 1], able = [...catalogue.values()].filter(entry => entry.rarity === rarity && !cursed.has(entry.id) && !lines.has(entry.id) && (!forms || forms.includes(entry.form)));
        if (!able.length) continue;
        const entry = able[die(able.length) - 1];
        add(entry, entry.form === 'potion' ? 2 : 1);
      }
    }
    return [...lines.values()];
  }

  // --- Lecture : une saisie illisible est refusée ----------------------------------------------------
  /** { mode, buys, rate, items: [{ key?, id | name, qty, price }] } */
  function readShop(input) {
    if (!input || typeof input !== 'object' || !MODES.includes(input.mode) || typeof input.buys !== 'boolean' || !whole(input.rate, 0, 100)) throw new Error('Boutique invalide.');
    if (!Array.isArray(input.items) || input.items.length > MAX_LINES) throw new Error(`${MAX_LINES} objets différents maximum par boutique.`);
    const items = input.items.map(({ key, id, name, qty, price } = {}) => {
      const text = typeof name === 'string' ? name.trim() : '';
      if (key !== undefined ? typeof key !== 'string' || key.length > 80 : id !== undefined ? typeof id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(id) : !text || text.length > 120) throw new Error('Objet de la boutique invalide.');
      if (!whole(qty, 1, MAX_QTY)) throw new Error(`De 1 à ${MAX_QTY} exemplaires par objet.`);
      if (!whole(price, 0, MAX_PRICE)) throw new Error('Donnez un prix à chaque objet.');
      return key !== undefined ? { key, qty, price } : id !== undefined ? { id, qty, price } : { name: text, qty, price };
    });
    return { mode: input.mode, buys: input.buys, rate: input.rate, items };
  }
  return { MAX_LINES, MAX_QTY, MAX_PRICE, RATE, MODES, COINS, TYPES, coinOf, countOf, purseOf, split, withPurse, read, priceOf, offerFor, stock, readShop };
});
