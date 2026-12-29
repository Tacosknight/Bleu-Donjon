'use strict';
const { randomUUID } = require('node:crypto');
const srd = require('../rules/srd');
const Monsters = require('../rules/monsterAttacks');
const Strikes = require('../rules/strikes');
const Own = require('../../public/js/shared/own-attacks');
const { CREATURE } = require('../../public/js/shared/sheet-rules');
const { isDown, headOf } = require('../../public/js/shared/bosses');

/** Attaques des monstres. Le MJ choisit l'attaque et la cible ; le serveur fait le reste. */
const monsterMethods = {
  _monster(roomId, tokenId) {
    const room = this.getRoom(roomId), token = Strikes.tokenAt(room.map, tokenId);
    if (!token || token.type === 'player') throw new Error('Monstre introuvable sur la carte.');
    if ((room.map.bosses || []).some(boss => boss.tokenId === token.id)) throw new Error('Ce boss a son propre panneau d’attaque.');
    return { room, token, npc: token.npcId ? (room.sheets?.npcs || []).find(item => item.id === token.npcId) : null };
  },
  /** D'où viennent ses attaques : sa forme du moment, son bloc 5E, ou le corps choisi à la main. */
  async monsterAttacks(roomId, tokenId, language) {
    const { room, token, npc } = this._monster(roomId, tokenId), bare = String(token.name || '').replace(/\s+(?:n°\s*)?\d+$/, ''), shape = token.form && (token.form.name || token.name.replace(/ \([^)]*\)$/, ''));
    const id = (shape && await srd.creatureNamed(shape)) || (npc?.srd && Object.hasOwn(Monsters.BODY_OF, npc.srd) ? npc.srd : null) || (npc?.templateId === CREATURE && await srd.creatureNamed(npc.name))
      || (!npc && !token.form && !token.fight && await srd.creatureNamed(bare)) || null;
    // Sous une autre forme, il a les attaques de cette forme.
    const own = token.form ? [] : Own.readList((npc || token).own).map(attack => ({ ...attack, own: true, section: 'own' })), withOwn = found => {
      const attacks = [...own, ...found.attacks], kept = token.form ? [] : Own.readPlan((npc || token).series, attacks);
      return { ...found, attacks, custom: kept.length > 0, plan: kept.length ? kept : Own.readPlan(found.groups.map(({ any: [first], count }) => ({ id: first, count })), attacks) };
    };
    if (id) return { room, token, npc, hand: false, ...withOwn(await Monsters.creatureAttacks(id, language)) };
    const fight = npc?.fight || token.fight, chosen = Monsters.isFight(fight) ? fight : Monsters.guess({ icon: npc?.icon || token.icon, maxHp: token.maxHp });
    return { room, token, npc, hand: true, ...withOwn(Monsters.handAttacks(chosen, token, srd.languageOf(language))) };
  },
  /** Corps et force d'un monstre fait à la main. Ils suivent sa fiche, ou son pion s'il n'en a pas. */
  setMonsterBody(roomId, { tokenId, body, might }) {
    const { room, token, npc } = this._monster(roomId, tokenId);
    if (!Monsters.isFight({ body, might })) throw new Error('Corps ou force inconnus.');
    (npc || token).fight = { body, might };
    this._touch(room);
  },
  /** Attaque composée par le MJ, neuve ou modifiée. Elle suit la fiche du monstre, ou son pion s'il n'en a pas. */
  setOwnAttack(roomId, { tokenId, attack }) {
    const { room, token, npc } = this._monster(roomId, tokenId), keeper = npc || token, list = Own.readList(keeper.own), at = list.findIndex(item => item.id === attack?.id);
    if (token.form) throw new Error('Rendez-lui sa forme pour modifier ses attaques.');
    if (attack?.id !== undefined && at === -1) throw new Error('Cette attaque n’existe plus.');
    if (at === -1 && list.length >= Own.MAX_OWN) throw new Error(`${Own.MAX_OWN} attaques à vous maximum par monstre.`);
    const ready = { ...Own.readAttack(attack), id: at === -1 ? `own_${randomUUID()}` : attack.id };
    keeper.own = at === -1 ? [...list, ready] : list.with(at, ready);
    this._touch(room);
    return ready;
  },
  removeOwnAttack(roomId, { tokenId, attackId }) {
    const { room, token, npc } = this._monster(roomId, tokenId), keeper = npc || token, list = Own.readList(keeper.own), left = list.filter(item => item.id !== attackId);
    if (left.length === list.length) throw new Error('Cette attaque n’existe plus.');
    if (left.length) keeper.own = left; else delete keeper.own;
    this._touch(room);
  },
  /** L'attaque prête à partir, sans ce qui ne sert qu'à la fiche. Refuse ce que le monstre ne peut pas faire. */
  _ready(token, attack) {
    const why = Strikes.stops(token);
    if (why) throw new Error(why === 'down' ? 'Ce monstre est à terre, à 0 PV.' : 'Ce monstre ne peut pas agir.');
    if (Object.hasOwn(token.spent || {}, attack.id)) throw new Error('Cette attaque se recharge.');
    if (!Own.usesLeft(attack, token.used)) throw new Error('Cette attaque a servi autant que possible aujourd’hui.');
    const { section: _section, text: _text, added: _added, own: _own, uses: _uses, reach: _reach, ranged: _ranged, ...kept } = attack, ready = Strikes.readAttack(kept);
    if (!ready) throw new Error('Attaque illisible.');
    return ready;
  },
  /** Un usage du jour en moins. */
  _spend(token, attack) { if (attack.uses) token.used = { ...token.used, [attack.id]: (token.used?.[attack.id] || 0) + 1 }; },
  /** L'attaque part, ou commence à se charger. Rend l'annonce pour la table. */
  monsterStrike(roomId, { room, token }, attack, input) {
    const ready = this._ready(token, attack);
    const note = ready.charged ? Strikes.charge(room, token, ready, input) : Strikes.launch(room, token, ready, Strikes.readAim(room.map, token, ready, input));
    this._spend(token, attack);
    this._touch(room);
    return note;
  },
  /** Suite d'attaques sur un même héros. */
  monsterSeries(roomId, { room, token, attacks, groups }, { plan: asked, targetId, blowId }) {
    const plan = Own.readPlan(asked, attacks);
    if (!plan.length) throw new Error('Choisissez au moins une attaque.');
    const why = Strikes.stops(token);
    if (why) throw new Error(why === 'down' ? 'Ce monstre est à terre, à 0 PV.' : 'Ce monstre ne peut pas agir.');
    const done = Strikes.series(room, token, { plan, attacks, groups, targetId, blowId }, { ready: attack => this._ready(token, attack), spend: attack => this._spend(token, attack) });
    this._touch(room);
    return done;
  },
  /** La suite réglée par le MJ. Elle suit la fiche du monstre, ou son pion ; vide : retour à celle de son bloc. */
  saveSeries(roomId, { room, token, npc, attacks }, asked) {
    const keeper = npc || token, plan = Own.readPlan(asked, attacks);
    if (token.form) throw new Error('Rendez-lui sa forme pour modifier ses attaques.');
    if (plan.length) keeper.series = plan; else delete keeper.series;
    this._touch(room);
  },
  /** Rend un usage du jour. */
  giveUse(roomId, { tokenId, attackId }) {
    const { room, token } = this._monster(roomId, tokenId), count = token.used?.[attackId] || 0;
    if (!count) throw new Error('Cette attaque a déjà tous ses usages.');
    const { [attackId]: _count, ...others } = token.used, next = count > 1 ? { ...others, [attackId]: count - 1 } : others;
    if (Object.keys(next).length) token.used = next; else delete token.used;
    this._touch(room);
  },
  /** Nouveau jour : usages et recharges reviennent à tous les monstres, sur toutes les scènes. Rend leur nombre. */
  newDay(roomId) {
    const room = this.getRoom(roomId);
    let count = 0;
    for (const scene of room.scenes) for (const token of scene.tokens || []) if (token.used || token.spent) { delete token.used; delete token.spent; count++; }
    this._touch(room);
    return count;
  },
  _charge(roomId, chargeId) {
    const room = this.getRoom(roomId), pending = (room.map.charges || []).find(item => item.id === chargeId);
    if (!pending) throw new Error('Cette attaque n’est plus en charge.');
    return { room, pending };
  },
  releaseMonster(roomId, chargeId) { const { room, pending } = this._charge(roomId, chargeId), note = Strikes.release(room, pending); this._touch(room); return note; },
  cancelMonster(roomId, chargeId) {
    const { room, pending } = this._charge(roomId, chargeId);
    room.map.charges = room.map.charges.filter(item => item !== pending);
    this._touch(room);
    return { type: 'cancelled', tokenId: pending.tokenId, cells: pending.cells, why: 'gm' };
  },
  /** Le MJ a choisi les PV perdus par chaque héros touché : { tokenId: PV }. `effect` : héros qui reçoivent aussi l'état. */
  resolveMonster(roomId, { blowId, lost = {}, effect = [], effects = {}, part = null }) {
    const room = this.getRoom(roomId), { map } = room, blow = (map.blows || []).find(item => item.id === blowId);
    if (!blow) throw new Error('Cette attaque est déjà réglée.');
    if (blow.slot !== undefined) return this._hurtFoes(room, blow, lost, part);
    const rows = blow.rows.filter(row => Strikes.tokenAt(map, row.tokenId)), marked = Array.isArray(effect) ? effect : [];
    for (const { tokenId } of rows) if (!Number.isInteger(lost?.[tokenId]) || lost[tokenId] < 0 || lost[tokenId] > 9999) throw new Error('PV perdus : entier entre 0 et 9999 attendu.');
    map.blows = map.blows.filter(item => item !== blow);
    const isHero = ({ tokenId }) => Strikes.tokenAt(map, tokenId)?.type === 'player';
    this.woundHeroes(roomId, rows.filter(isHero).map(({ tokenId }) => ({ token: Strikes.tokenAt(map, tokenId), lost: lost[tokenId] })));
    // Un sort posé touche aussi les créatures ; pour un boss, c'est une zone, sans attaquant désigné.
    for (const row of rows) {
      const token = Strikes.tokenAt(map, row.tokenId), amount = lost[row.tokenId], boss = !isHero(row) && (map.bosses || []).find(item => item.tokenId === row.tokenId);
      if (!token || !amount || isHero(row)) continue;
      if (!boss) this.adjustCreature(roomId, token.id, -amount); else if (!isDown(token)) this.hurtBoss(roomId, { bossId: boss.id, amount });
    }
    for (const { tokenId } of rows) if (blow.effect && marked.includes(tokenId) && Strikes.tokenAt(map, tokenId)) this.setTokenCondition(roomId, tokenId, blow.effect, blow.spellId && map.currentTurn?.tokenId === tokenId ? 2 : 1); // son propre tour, qui s'achève, ne compte pas
    // Une suite peut donner plusieurs états : seulement ceux de ses coups qui ont porté.
    if (blow.series) for (const { tokenId, steps } of rows) for (const id of new Set(steps.map(step => step.effect).filter(Boolean))) if (Array.isArray(effects?.[id]) && effects[id].includes(tokenId) && Strikes.tokenAt(map, tokenId)) this.setTokenCondition(roomId, tokenId, id, 1);
    this._touch(room);
  },
  /** Attaque d'un héros : le MJ peut avoir changé d'ennemi. Un boss garde sa règle de garde. */
  _hurtFoes(room, blow, lost, part) {
    const { map } = room, hits = Object.entries(lost || {}).map(([tokenId, amount]) => ({ token: Strikes.tokenAt(map, tokenId), amount }));
    if (hits.length > 64 || hits.some(({ token, amount }) => !token || token.type === 'player' || !Number.isInteger(amount) || amount < 0 || amount > 9999)) throw new Error('PV perdus : entier entre 0 et 9999 attendu.');
    const giant = (map.bosses || [])[0], cuts = [];
    if (part !== null && headOf(giant || {}, part)?.state !== 'up') throw new Error('Cette tête est coupée.');
    map.blows = map.blows.filter(item => item !== blow);
    const attacker = Strikes.tokenAt(map, blow.tokenId);
    for (const { token, amount } of hits) {
      const boss = (map.bosses || []).find(item => item.tokenId === token.id);
      if (!amount) continue;
      if (!boss) this.adjustCreature(room.id, token.id, -amount);
      else if (!isDown(token)) { const done = this.hurtBoss(room.id, { bossId: boss.id, amount, from: attacker?.id ?? null, part }); if (done.cut) cuts.push(done); }
    }
    if (giant?.aims) { const { [blow.slot]: _aimed, ...others } = giant.aims; giant.aims = others; }
    this._touch(room);
    return { cuts };
  }
};
module.exports = { monsterMethods };
