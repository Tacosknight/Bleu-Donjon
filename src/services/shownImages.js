'use strict';
const { memberIdOf } = require('../rules/members');
/** Image montrée par le MJ, une par campagne. `to` : participants choisis, ou null pour toute la table. */
class ShownImages extends Map {
  for(room, viewer) {
    const image = this.get(room.id);
    if (!image) return null;
    const { to, ...shared } = image;
    if (viewer.role === 'mj') return image;
    // L'écran de table est vu de tous : jamais une image réservée à quelques-uns.
    return !to || (viewer.role !== 'screen' && to.includes(memberIdOf(room.id, viewer.identityId))) ? shared : null;
  }
}
module.exports = { ShownImages };
