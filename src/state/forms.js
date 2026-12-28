'use strict';
const Forms = require('../rules/forms');
const { heroAt, heroOfToken } = require('../rules/party');

/** Métamorphoses. `target` : { slot } pour un héros, { tokenId } pour une créature. */
const formMethods = {
  _bearer(room, { slot, tokenId } = {}) {
    if (tokenId === undefined) {
      const hero = heroAt(room, slot);
      if (!hero) throw new Error('Héros introuvable.');
      return { hero };
    }
    const token = (room.map.tokens || []).find(item => item.id === tokenId);
    if (!token) throw new Error('Pion introuvable.');
    const hero = heroOfToken(room, token);
    return hero ? { hero } : { token };
  },
  _dressed(room) {
    this.syncPlayerTokens(room.id);
    this._touch(room);
  },
  /** Donne une forme déjà lue. L'identité d'un héros est connue de la table : la sienne ne se cache pas. */
  takeForm(roomId, target, form, { secret = false } = {}) {
    const room = this.getRoom(roomId), { hero, token } = this._bearer(room, target);
    if (hero) hero.form = form;
    else Forms.dress(room.map, token, { ...form, ...(secret && { secret: true }) });
    this._dressed(room);
    return form;
  },
  leaveForm(roomId, target) {
    const room = this.getRoom(roomId), { hero, token } = this._bearer(room, target);
    if (!(hero || token).form) throw new Error('Ce pion a déjà sa forme d’origine.');
    if (hero) delete hero.form;
    else Forms.undress(room.map, token);
    this._dressed(room);
  },
  /** Correction du MJ : 0 fait tomber la forme. */
  setFormHp(roomId, target, hp) {
    const room = this.getRoom(roomId), bearer = this._bearer(room, target), actor = bearer.hero || bearer.token;
    if (!Forms.hasVitals(actor.form)) throw new Error('Cette forme n’a pas de PV.');
    if (!Number.isInteger(hp) || hp < 0 || hp > actor.form.maxHp) throw new Error(`PV de la forme : entier entre 0 et ${actor.form.maxHp} attendu.`);
    if (!hp) return this.leaveForm(roomId, target);
    actor.form = { ...actor.form, hp };
    this._dressed(room);
  },
  allowForm(roomId, slot, form) {
    const room = this.getRoom(roomId), { hero } = this._bearer(room, { slot }), forms = hero.forms || [];
    if (forms.length >= Forms.MAX_FORMS) throw new Error(`${Forms.MAX_FORMS} formes permises maximum par héros.`);
    if (forms.some(other => other.name === form.name)) throw new Error(`« ${form.name} » est déjà permise à ce héros.`);
    hero.forms = [...forms, form];
    this._touch(room);
  },
  forbidForm(roomId, slot, formId) {
    const room = this.getRoom(roomId), { hero } = this._bearer(room, { slot });
    if (!hero.forms?.some(form => form.id === formId)) throw new Error('Cette forme n’est plus permise.');
    hero.forms = hero.forms.filter(form => form.id !== formId);
    this._touch(room);
  },
  /** Dégâts sur un pion : les PV de forme d'abord, puis les vrais. `unknown` : PV supposés d'un pion qui n'en a pas. */
  hurtToken(roomId, token, damage, unknown = 0) {
    const room = this.getRoom(roomId), hero = heroOfToken(room, token), actor = hero || token;
    const shaped = Boolean(actor.form), left = Forms.absorb(actor, damage), hp = token.hp != null && token.hp !== '' ? Number(token.hp) : NaN;
    if (left > 0) actor.hp = token.hp = Math.max(0, (Number.isFinite(hp) ? hp : unknown) - left);
    if (!hero && shaped && !token.form) Forms.undress(room.map, token);
    this._dressed(room);
    return token;
  }
};
module.exports = { formMethods };
