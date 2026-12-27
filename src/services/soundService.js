'use strict';
// Musiques et bruitages d'une campagne. La liste suit la campagne ; ce qui joue reste en mémoire.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { fail, validId } = require('./assetService');

const MAX_SOUND_BYTES = 30 * 1024 * 1024;
const MAX_SOUNDS = 200;
const TYPES = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' };
const KINDS = ['music', 'effect'], OUTPUTS = ['all', 'screen'];
const DEFAULTS = { output: 'all', musicVolume: 60, effectVolume: 80 };

/** Format d'après les premiers octets : ni l'extension ni le type annoncé ne comptent. */
function formatOf(head) {
  const text = (from, to) => head.toString('latin1', from, to);
  if (text(0, 4) === 'OggS') return 'ogg';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(4, 8) === 'ftyp') return 'm4a';
  if (text(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0)) return 'mp3';
  return null;
}
const nameOf = value => { const name = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 80); if (!name) throw fail(400, 'Donnez un nom à ce son.'); return name; };
function kindOf(value) { if (!KINDS.includes(value)) throw fail(400, 'Type de son inconnu.'); return value; }
const soundUrl = (room, sound) => `/api/sounds/${sound.id}?roomId=${encodeURIComponent(room.id)}`;

class SoundService {
  constructor({ directory, roomManager, assetService }) {
    Object.assign(this, { directory: path.resolve(directory), roomManager, assetService });
    this.playing = new Map(); // campagne → { id, soundId, startedAt }
    this.heard = new Map(); // campagne → sons déjà lancés, donc lisibles : { all, screen }
  }
  async init() { await fs.mkdir(this.directory, { recursive: true, mode: 0o700 }); }
  of(room) { return { ...DEFAULTS, ...room.sounds, list: room.sounds?.list || [] }; }
  find(room, id) {
    const sound = this.of(room).list.find(item => item.id === id);
    if (!sound) throw fail(404, 'Son introuvable.');
    return sound;
  }
  fileOf({ id, format }) {
    if (!validId(id) || !Object.hasOwn(TYPES, format)) throw fail(404, 'Son introuvable.');
    return path.join(this.directory, `${id}.${format}`);
  }

  /** Vérifie et écrit le fichier ; la campagne reste à mettre à jour. */
  async store(room, buffer, { name, kind }, reserved = 0) {
    const sound = { id: randomUUID(), name: nameOf(name), kind: kindOf(kind), format: formatOf(buffer), size: buffer.length, createdAt: new Date().toISOString() };
    if (!sound.format) throw fail(400, 'Format non pris en charge. Utilisez MP3, OGG, WAV ou M4A.');
    if (buffer.length > MAX_SOUND_BYTES) throw fail(413, 'Son trop volumineux : 30 Mo maximum.');
    if (this.assetService.used(room) + reserved + buffer.length > this.assetService.quota) throw fail(413, 'L’espace de la campagne est plein. Supprimez des sons ou des images inutilisés.');
    await fs.writeFile(this.fileOf(sound), buffer, { flag: 'wx', mode: 0o600 });
    return sound;
  }
  async add(room, buffer, fields) {
    if (this.of(room).list.length >= MAX_SOUNDS) throw fail(400, `${MAX_SOUNDS} sons maximum par campagne.`);
    const sound = await this.store(room, buffer, fields), before = room.sounds;
    room.sounds = { ...this.of(room), list: [...this.of(room).list, sound] };
    try { await this.roomManager.persist(room.id); }
    catch (error) { room.sounds = before; await this.removeFiles([sound]); throw error; }
    return sound;
  }
  async removeFiles(list) { for (const sound of list || []) try { await fs.rm(this.fileOf(sound), { force: true }); } catch (error) { console.error('[Sons]', error.message); } }
  async remove(room, id) {
    const sound = this.find(room, id), before = room.sounds;
    room.sounds = { ...before, list: before.list.filter(item => item !== sound) };
    try { await this.roomManager.persist(room.id); } catch (error) { room.sounds = before; throw error; }
    if (this.playing.get(room.id)?.soundId === id) this.playing.delete(room.id);
    await this.removeFiles([sound]);
  }
  update(room, id, { name, kind }) {
    const sound = this.find(room, id);
    const next = { ...(name !== undefined && { name: nameOf(name) }), ...(kind !== undefined && { kind: kindOf(kind) }) };
    Object.assign(sound, next);
    if (sound.kind !== 'music' && this.playing.get(room.id)?.soundId === id) this.playing.delete(room.id);
    this.roomManager.triggerAutoSave(room.id);
  }
  configure(room, fields) {
    const next = {};
    if (fields.output !== undefined) { if (!OUTPUTS.includes(fields.output)) throw fail(400, 'Sortie inconnue.'); next.output = fields.output; }
    for (const key of ['musicVolume', 'effectVolume']) if (fields[key] !== undefined) {
      if (!Number.isInteger(fields[key]) || fields[key] < 0 || fields[key] > 100) throw fail(400, 'Volume : entre 0 et 100.');
      next[key] = fields[key];
    }
    room.sounds = { ...this.of(room), ...next };
    const music = this.playing.get(room.id);
    if (music) this.allow(room, music.soundId);
    this.roomManager.triggerAutoSave(room.id);
  }

  allow(room, id) {
    if (!this.heard.has(room.id)) this.heard.set(room.id, { all: new Set(), screen: new Set() });
    this.heard.get(room.id)[this.of(room).output].add(id);
  }
  /** Lance une musique en boucle, ou rend le bruitage à diffuser. */
  play(room, id) {
    const sound = this.find(room, id), { output, effectVolume } = this.of(room);
    this.allow(room, id);
    if (sound.kind === 'effect') return { id: randomUUID(), url: soundUrl(room, sound), volume: effectVolume, output };
    this.playing.set(room.id, { id: randomUUID(), soundId: id, startedAt: Date.now() });
    return null;
  }
  stop(room) { this.playing.delete(room.id); }
  close(roomId) { this.playing.delete(roomId); this.heard.delete(roomId); }

  /** Ce que ce participant doit savoir. Les noms restent chez le MJ : ils en diraient trop. */
  for(room, role) {
    const { list, ...settings } = this.of(room), music = this.playing.get(room.id);
    const sound = music && list.find(item => item.id === music.soundId);
    const audible = role === 'screen' || settings.output === 'all';
    const playing = sound && (audible || role === 'mj') ? { id: music.id, url: soundUrl(room, sound), startedAt: music.startedAt, ...(role === 'mj' && { soundId: sound.id }) } : null;
    if (role !== 'mj') return { music: playing, musicVolume: settings.musicVolume };
    return { ...settings, music: playing, list: list.map(({ id, name, kind, size }) => ({ id, name, kind, size, url: soundUrl(room, { id }) })) };
  }
  /** Fichier demandé par ce participant : le MJ les lit tous, les autres seulement ceux qu'on leur a fait entendre. */
  open(room, role, id) {
    const heard = this.heard.get(room.id);
    if (role !== 'mj' && !heard?.all.has(id) && !(role === 'screen' && heard?.screen.has(id))) throw fail(404, 'Son introuvable.');
    const sound = this.find(room, id);
    return { file: this.fileOf(sound), type: TYPES[sound.format] };
  }
}
module.exports = { SoundService, MAX_SOUND_BYTES, MAX_SOUNDS };
