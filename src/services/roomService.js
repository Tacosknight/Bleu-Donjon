'use strict';
const { hash, secret } = require('./sessionService');
const { MAX_PLAYERS, MAX_SPECTATORS, ROLES, heroesOf, isSpectator } = require('../rules/party');
const { memberIdOf } = require('../rules/members');
const { forgetMember } = require('../state/journal');
const fail = (status, message) => Object.assign(new Error(message), { status });

const ROLE_NAMES = { mj: 'co-MJ', player: 'joueurs', spectator: 'spectateurs' };

class RoomService {
  constructor(roomManager) { this.manager = roomManager; this.rooms = new Map(); }
  async init() {}
  getRoom(id) { return this.rooms.get(id) || null; }
  hasActiveMJ(id) { return Boolean(this.rooms.get(id)?.users.some(u => u.role === 'mj')); }
  membership(roomId, identityId) { return this.manager.rooms.get(roomId)?.access?.members?.[identityId] || null; }
  /**
   * Rôle de cette connexion. Le MJ peut ouvrir l'écran de table dans son propre navigateur :
   * cette fenêtre-là n'a alors que les droits et les secrets d'un écran, c'est-à-dire aucun.
   */
  roleOf(socket) {
    const role = this.membership(socket.data.roomId, socket.data.identityId)?.role;
    return role && socket.data.asScreen ? 'screen' : role || null;
  }
  isOwner(roomId, identityId) { return this.manager.rooms.get(roomId)?.access?.ownerId === identityId; }
  _checkCapacity(room, role) {
    const kind = isSpectator(role) ? 'spectator' : role;
    const count = Object.values(room.access.members).filter(m => (isSpectator(m.role) ? 'spectator' : m.role) === kind).length;
    const limit = kind === 'spectator' ? MAX_SPECTATORS : MAX_PLAYERS;
    if (count >= limit) throw new Error(`La campagne compte déjà ${limit} ${ROLE_NAMES[kind]}.`);
  }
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
  async invite(roomId, identityId, characterId, role = 'player', replaces) {
    if (this.membership(roomId, identityId)?.role !== 'mj') throw new Error('Action réservée au MJ.');
    if (!ROLES.includes(role)) throw new Error('Rôle inconnu.');
    if (role === 'mj' && !this.isOwner(roomId, identityId)) throw new Error('Seul le propriétaire peut inviter un co-MJ.');
    const room = this.manager.rooms.get(roomId);
    if (characterId && !room.characters.some(c => c.id === characterId)) throw new Error('Personnage introuvable.');
    if (typeof replaces === 'string') delete room.access.invitations[hash(replaces)]; // le MJ a changé d'avis avant de l'envoyer
    const code = secret();
    room.access.invitations[hash(code)] = { expiresAt: Date.now() + 86400000, characterId: (role === 'player' && characterId) || null, role };
    await this.manager.persist(roomId);
    return code;
  }
  async accept(roomId, identityId, code) {
    const room = this.manager.rooms.get(roomId);
    const invite = typeof code === 'string' && room?.access?.invitations?.[hash(code)];
    if (!invite || invite.expiresAt <= Date.now()) throw new Error('Invitation invalide ou expirée.');
    if (!room.access.members[identityId]) {
      const role = ROLES.includes(invite.role) ? invite.role : 'player';
      this._checkCapacity(room, role);
      room.access.members[identityId] = { role };
    }
    if (invite.characterId && room.access.members[identityId].role === 'player') {
      const char = room.characters.find(c => c.id === invite.characterId);
      if (char) char.ownerId = identityId;
    }
    delete room.access.invitations[hash(code)];
    await this.manager.persist(roomId);
  }
  async joinRoom(roomId, { socketId, identityId, username, role }) {
    const member = this.membership(roomId, identityId);
    if (!member) throw new Error('Une invitation est nécessaire pour rejoindre cette campagne.');
    if (role !== 'screen' && member.name !== username) { member.name = username; this.manager.triggerAutoSave(roomId); }
    let room = this.rooms.get(roomId);
    if (!room) { room = { id: roomId, users: [] }; this.rooms.set(roomId, room); }
    // memberId désigne un participant sans révéler son identité privée.
    const user = { socketId, identityId, memberId: memberIdOf(roomId, identityId), username, role: role || member.role, joinedAt: new Date().toISOString() };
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

  /** MJ d'au moins une campagne de cette installation. */
  isMaster(identityId) { return [...this.manager.rooms.values()].some(room => room.access?.members?.[identityId]?.role === 'mj'); }
  /**
   * Participant à qui rendre sa place par un lien. Ce lien ouvre son identité, donc toutes ses tables :
   * il n'est donné que si elles sont toutes à ce propriétaire, et jamais pour un MJ.
   */
  returningMember(roomId, ownerId, memberId) {
    if (!this.isOwner(roomId, ownerId)) throw fail(403, 'Action réservée au propriétaire de la campagne.');
    const { room, identityId } = this._member(roomId, memberId), member = room.access.members[identityId];
    if (this.isMaster(identityId)) throw fail(400, 'Un MJ revient avec son code de récupération, ou par une invitation.');
    const elsewhere = [...this.manager.rooms.values()].some(other => other.access?.members?.[identityId] && other.access.ownerId !== ownerId);
    if (elsewhere) throw fail(400, 'Cette personne joue aussi à la table d’un autre MJ : elle revient avec son code de récupération, ou par une invitation.');
    return { identityId, name: member.name || null };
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
        characterIds: heroesOf(room, identityId).map(c => c.id)
      })),
      heroes: room.characters.map(c => ({ id: c.id, slot: c.slot, name: c.name })),
      pendingInvites: Object.values(room.access.invitations || {}).filter(i => i.expiresAt > Date.now()).length
    };
  }
  _member(roomId, memberId) {
    const room = this.manager.rooms.get(roomId);
    const identityId = Object.keys(room.access.members).find(key => memberIdOf(roomId, key) === memberId);
    if (!identityId) throw fail(404, 'Participant introuvable.');
    return { room, identityId };
  }
  /** Son héros reste dans la campagne, prêt à être confié à quelqu'un d'autre. */
  async revoke(roomId, memberId, actorId) {
    const { room, identityId } = this._member(roomId, memberId);
    if (identityId === room.access.ownerId) throw new Error('Le propriétaire ne peut pas être retiré.');
    if (room.access.members[identityId].role === 'mj' && !this.isOwner(roomId, actorId)) throw new Error('Seul le propriétaire peut retirer un co-MJ.');
    delete room.access.members[identityId];
    if (room.savedRolls) delete room.savedRolls[identityId];
    this._release(room, identityId);
    forgetMember(room, identityId);
    await this.manager.persist(roomId);
    return identityId;
  }
  /** Change le rôle d'un participant. Quitter le rôle de joueur libère ses héros. */
  async setRole(roomId, actorId, memberId, role) {
    const { room, identityId } = this._member(roomId, memberId);
    if (!this.isOwner(roomId, actorId)) throw new Error('Seul le propriétaire change les rôles.');
    if (identityId === room.access.ownerId) throw new Error('Le propriétaire reste MJ.');
    if (!ROLES.includes(role)) throw new Error('Rôle inconnu.');
    const member = room.access.members[identityId];
    if (member.role === role) return;
    if (!(isSpectator(member.role) && isSpectator(role))) this._checkCapacity(room, role);
    const wasScreen = member.role === 'screen';
    member.role = role;
    if (role !== 'player') this._release(room, identityId);
    for (const user of this.getRoom(roomId)?.users || []) if (user.identityId === identityId && (wasScreen || user.role !== 'screen')) user.role = role;
    await this.manager.persist(roomId);
  }
  _release(room, identityId, keep = new Set()) {
    for (const character of heroesOf(room, identityId)) if (!keep.has(character.id)) { character.ownerId = null; character.socketId = null; }
  }
  /** Le joueur à qui le MJ confie un héros en le créant. */
  holder(roomId, memberId) {
    const { room, identityId } = this._member(roomId, memberId);
    if (room.access.members[identityId].role !== 'player') throw new Error('Seul un joueur peut recevoir un héros.');
    return { ownerId: identityId, socketId: this.getRoom(roomId)?.users.find(u => u.identityId === identityId)?.socketId || null };
  }
  async cancelInvitations(roomId) {
    this.manager.rooms.get(roomId).access.invitations = {};
    await this.manager.persist(roomId);
  }
  /** Confie des héros à un joueur, par exemple après la restauration d'une archive. */
  async assign(roomId, memberId, characterIds) {
    const { room, identityId } = this._member(roomId, memberId);
    if (room.access.members[identityId].role !== 'player') throw new Error('Seul un joueur peut recevoir un héros.');
    if (!Array.isArray(characterIds) || characterIds.some(id => !room.characters.some(c => c.id === id))) throw new Error('Personnage introuvable.');
    const wanted = new Set(characterIds);
    this._release(room, identityId, wanted);
    const socketId = this.getRoom(roomId)?.users.find(u => u.identityId === identityId)?.socketId || null;
    for (const hero of room.characters) if (wanted.has(hero.id)) Object.assign(hero, { ownerId: identityId, socketId });
    await this.manager.persist(roomId);
  }
}
module.exports = { RoomService };
