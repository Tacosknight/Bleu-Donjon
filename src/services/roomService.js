'use strict';
const { hash, secret } = require('./sessionService');
const fail = (status, message) => Object.assign(new Error(message), { status });

const memberIdOf = (roomId, identityId) => hash(`${roomId}:${identityId}`).slice(0, 16);

class RoomService {
  constructor(roomManager) { this.manager = roomManager; this.rooms = new Map(); }
  async init() {}
  getRoom(id) { return this.rooms.get(id) || null; }
  hasActiveMJ(id) { return Boolean(this.rooms.get(id)?.users.some(u => u.role === 'mj')); }
  membership(roomId, identityId) { return this.manager.rooms.get(roomId)?.access?.members?.[identityId] || null; }
  async create(roomId, identityId, { save = true } = {}) {
    if (!/^[\p{L}\p{N}_ -]{1,80}$/u.test(roomId)) throw fail(400, 'Nom de campagne invalide (80 caractères maximum).');
    if (this.manager.rooms.has(roomId) || await this.manager.repository.exists(roomId)) throw fail(409, 'Cette campagne existe déjà. Une invitation ou un rattachement local est nécessaire.');
    const room = this.manager.createRoom(roomId);
    room.access = { ownerId: identityId, members: { [identityId]: { role: 'mj' } }, invitations: {} };
    room.isSaved = true;
    if (save) try { await this.manager.persist(roomId); }
    catch (error) { this.manager.rooms.delete(roomId); throw error; }
    return room;
  }
  async invite(roomId, identityId, characterId) {
    if (this.membership(roomId, identityId)?.role !== 'mj') throw new Error('Action réservée au MJ.');
    const room = this.manager.rooms.get(roomId);
    if (characterId && !room.characters.some(c => c.id === characterId)) throw new Error('Personnage introuvable.');
    const code = secret();
    room.access.invitations[hash(code)] = { expiresAt: Date.now() + 86400000, characterId: characterId || null };
    await this.manager.persist(roomId);
    return code;
  }
  async accept(roomId, identityId, code) {
    const room = this.manager.rooms.get(roomId);
    const invite = typeof code === 'string' && room?.access?.invitations?.[hash(code)];
    if (!invite || invite.expiresAt <= Date.now()) throw new Error('Invitation invalide ou expirée.');
    if (!room.access.members[identityId] && Object.values(room.access.members).filter(m => m.role === 'player').length >= 4) throw new Error('La campagne comporte déjà quatre joueurs.');
    if (!room.access.members[identityId]) room.access.members[identityId] = { role: 'player' };
    if (invite.characterId) {
      const char = room.characters.find(c => c.id === invite.characterId);
      if (char) char.ownerId = identityId;
    }
    delete room.access.invitations[hash(code)];
    await this.manager.persist(roomId);
  }
  async joinRoom(roomId, { socketId, identityId, username }) {
    const member = this.membership(roomId, identityId);
    if (!member) throw new Error('Une invitation est nécessaire pour rejoindre cette campagne.');
    if (member.name !== username) { member.name = username; this.manager.triggerAutoSave(roomId); }
    let room = this.rooms.get(roomId);
    if (!room) { room = { id: roomId, users: [] }; this.rooms.set(roomId, room); }
    // memberId désigne un participant sans révéler son identité privée.
    const user = { socketId, identityId, memberId: memberIdOf(roomId, identityId), username, role: member.role, joinedAt: new Date().toISOString() };
    room.users = room.users.filter(u => u.socketId !== socketId);
    room.users.push(user);
    return { room, user };
  }
  async removeUser(socketId) {
    for (const [roomId, room] of this.rooms) {
      const idx = room.users.findIndex(u => u.socketId === socketId);
      if (idx >= 0) { const [user] = room.users.splice(idx, 1); return { roomId, room, user }; }
    }
    return null;
  }
  async deleteRoom(id) { this.rooms.delete(id); }

  /** Campagnes de cette identité, pour l'accueil. */
  campaignsOf(identityId) {
    return [...this.manager.rooms.values()].filter(room => room.access?.members?.[identityId]).map(room => {
      const member = room.access.members[identityId];
      return {
        name: room.id, role: member.role, username: member.name || null, owner: room.access.ownerId === identityId,
        players: Object.values(room.access.members).filter(m => m.role === 'player').length,
        savedAt: this.manager.repository.entries.get(room.id)?.savedAt || null
      };
    }).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  }

  /** Participants vus par le MJ, sans leur identité privée. */
  members(roomId) {
    const room = this.manager.rooms.get(roomId);
    const present = this.getRoom(roomId)?.users || [];
    return {
      members: Object.entries(room.access.members).map(([identityId, member]) => ({
        memberId: memberIdOf(roomId, identityId), role: member.role, owner: identityId === room.access.ownerId,
        name: member.name || present.find(u => u.identityId === identityId)?.username || 'Sans pseudo',
        connected: present.some(u => u.identityId === identityId),
        characterId: room.characters.find(c => c.ownerId === identityId)?.id || null
      })),
      heroes: room.characters.map(c => ({ id: c.id, name: c.name })),
      pendingInvites: Object.values(room.access.invitations || {}).filter(i => i.expiresAt > Date.now()).length
    };
  }
  _member(roomId, memberId) {
    const room = this.manager.rooms.get(roomId);
    const identityId = Object.keys(room.access.members).find(key => memberIdOf(roomId, key) === memberId);
    if (!identityId) throw new Error('Participant introuvable.');
    return { room, identityId };
  }
  /** Son héros reste dans la campagne, prêt à être confié à quelqu'un d'autre. */
  async revoke(roomId, memberId) {
    const { room, identityId } = this._member(roomId, memberId);
    if (identityId === room.access.ownerId) throw new Error('Le propriétaire ne peut pas être retiré.');
    delete room.access.members[identityId];
    if (room.savedRolls) delete room.savedRolls[identityId];
    for (const character of room.characters) if (character.ownerId === identityId) { character.ownerId = null; character.socketId = null; }
    await this.manager.persist(roomId);
    return identityId;
  }
  async cancelInvitations(roomId) {
    this.manager.rooms.get(roomId).access.invitations = {};
    await this.manager.persist(roomId);
  }
  /** Confie un héros à un joueur, par exemple après la restauration d'une archive. */
  async assign(roomId, memberId, characterId) {
    const { room, identityId } = this._member(roomId, memberId);
    if (room.access.members[identityId].role !== 'player') throw new Error('Seul un joueur peut recevoir un héros.');
    const hero = characterId ? room.characters.find(c => c.id === characterId) : null;
    if (characterId && !hero) throw new Error('Personnage introuvable.');
    for (const character of room.characters) if (character.ownerId === identityId) { character.ownerId = null; character.socketId = null; }
    if (hero) {
      hero.ownerId = identityId;
      hero.socketId = this.getRoom(roomId)?.users.find(u => u.identityId === identityId)?.socketId || null;
    }
    await this.manager.persist(roomId);
  }
}
module.exports = { RoomService };
