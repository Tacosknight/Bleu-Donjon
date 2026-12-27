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
const ORDERS = ['loop', 'shuffle'], MAX_PLAYLISTS = 50, MAX_FADE = 10;
const DEFAULTS = { output: 'all', musicVolume: 60, effectVolume: 80, fade: 3 };

/** Format d'après les premiers octets : ni l'extension ni le type annoncé ne comptent. */
function formatOf(head) {
  const text = (from, to) => head.toString('latin1', from, to);
  if (text(0, 4) === 'OggS') return 'ogg';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(4, 8) === 'ftyp') return 'm4a';
  if (text(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0)) return 'mp3';
  return null;
}
/** Secondes mesurées par le navigateur du MJ : elles servent à enchaîner les morceaux. */
const durationOf = value => { const seconds = Number(value); return Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? Math.round(seconds * 100) / 100 : null; };
const nameOf = value => { const name = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 80); if (!name) throw fail(400, 'Donnez un nom à ce son.'); return name; };
function kindOf(value) { if (!KINDS.includes(value)) throw fail(400, 'Type de son inconnu.'); return value; }
const soundUrl = (room, sound) => `/api/sounds/${sound.id}?roomId=${encodeURIComponent(room.id)}`;

/** Ordre de passage. En aléatoire, le dernier morceau joué n'ouvre pas le tour suivant. */
function queueOf({ order, soundIds }, last = null) {
  const queue = [...soundIds];
  if (order !== 'shuffle') return queue;
  for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
  if (queue.length > 1 && queue[0] === last) queue.push(queue.shift());
  return queue;
}

class SoundService {
  constructor({ directory, roomManager, assetService }) {
    Object.assign(this, { directory: path.resolve(directory), roomManager, assetService });
    this.playing = new Map(); // campagne → { id, soundId, startedAt }, et pour une liste { playlistId, queue, timer }
    this.onAdvance = () => {}; // une liste est passée d'elle-même au morceau suivant
    this.heard = new Map(); // campagne → sons déjà lancés, donc lisibles : { all, screen }
  }
  async init() { await fs.mkdir(this.directory, { recursive: true, mode: 0o700 }); }
  of(room) { return { ...DEFAULTS, ...room.sounds, list: room.sounds?.list || [], playlists: room.sounds?.playlists || [] }; }
  find(room, id) {
    const sound = this.of(room).list.find(item => item.id === id);
    if (!sound) throw fail(404, 'Son introuvable.');
    return sound;
  }
  playlist(room, id) {
    const playlist = this.of(room).playlists.find(item => item.id === id);
    if (!playlist) throw fail(404, 'Liste de lecture introuvable.');
    return playlist;
  }
  fileOf({ id, format }) {
    if (!validId(id) || !Object.hasOwn(TYPES, format)) throw fail(404, 'Son introuvable.');
    return path.join(this.directory, `${id}.${format}`);
  }

  /** Vérifie et écrit le fichier ; la campagne reste à mettre à jour. */
  async store(room, buffer, { name, kind, duration }, reserved = 0) {
    const sound = { id: randomUUID(), name: nameOf(name), kind: kindOf(kind), format: formatOf(buffer), size: buffer.length, duration: durationOf(duration), createdAt: new Date().toISOString() };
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
    room.sounds = { ...before, list: before.list.filter(item => item !== sound), playlists: this.without(room, id) };
    try { await this.roomManager.persist(room.id); } catch (error) { room.sounds = before; throw error; }
    this.leave(room, id);
    await this.removeFiles([sound]);
  }
  /** Les listes de lecture, sans ce son. */
  without(room, id) { return this.of(room).playlists.map(playlist => ({ ...playlist, soundIds: playlist.soundIds.filter(item => item !== id) })); }
  /** Ce son ne peut plus jouer : sa liste continue avec le suivant, sinon la musique s'arrête. */
  leave(room, id) {
    const music = this.playing.get(room.id);
    if (music?.soundId !== id) return;
    if (!music.playlistId || !this.advance(room)) this.stop(room);
  }
  update(room, id, { name, kind, duration }) {
    const sound = this.find(room, id);
    const next = { ...(name !== undefined && { name: nameOf(name) }), ...(kind !== undefined && { kind: kindOf(kind) }), ...(durationOf(duration) && { duration: durationOf(duration) }) };
    Object.assign(sound, next);
    if (sound.kind !== 'music') {
      if (this.of(room).playlists.some(playlist => playlist.soundIds.includes(id))) room.sounds = { ...this.of(room), playlists: this.without(room, id) };
      this.leave(room, id);
    } else if (next.duration) this.schedule(room);
    this.roomManager.triggerAutoSave(room.id);
  }
  configure(room, fields) {
    const next = {};
    if (fields.output !== undefined) { if (!OUTPUTS.includes(fields.output)) throw fail(400, 'Sortie inconnue.'); next.output = fields.output; }
    for (const key of ['musicVolume', 'effectVolume']) if (fields[key] !== undefined) {
      if (!Number.isInteger(fields[key]) || fields[key] < 0 || fields[key] > 100) throw fail(400, 'Volume : entre 0 et 100.');
      next[key] = fields[key];
    }
    if (fields.fade !== undefined) {
      if (!Number.isInteger(fields.fade) || fields.fade < 0 || fields.fade > MAX_FADE) throw fail(400, `Fondu : entre 0 et ${MAX_FADE} secondes.`);
      next.fade = fields.fade;
    }
    room.sounds = { ...this.of(room), ...next };
    if (next.fade !== undefined) this.schedule(room);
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
    this.begin(room, id);
    return null;
  }
  begin(room, soundId, from = {}) {
    this.stop(room);
    this.allow(room, soundId);
    this.playing.set(room.id, { id: randomUUID(), soundId, startedAt: Date.now(), ...from });
    this.schedule(room);
  }
  stop(room) { this.halt(room.id); }
  halt(roomId) { clearTimeout(this.playing.get(roomId)?.timer); this.playing.delete(roomId); }
  close(roomId) { this.halt(roomId); this.heard.delete(roomId); }

  // --- Listes de lecture -----------------------------------------------------------------
  savePlaylist(room, fields) {
    const sounds = this.of(room), known = fields?.id === undefined ? null : this.playlist(room, fields.id);
    if (!known && sounds.playlists.length >= MAX_PLAYLISTS) throw fail(400, `${MAX_PLAYLISTS} listes de lecture maximum par campagne.`);
    const next = { ...(known || { id: randomUUID(), order: 'loop', soundIds: [] }) };
    if (!known || fields.name !== undefined) next.name = nameOf(fields?.name);
    if (fields.order !== undefined) { if (!ORDERS.includes(fields.order)) throw fail(400, 'Ordre de lecture inconnu.'); next.order = fields.order; }
    if (fields.soundIds !== undefined) {
      if (!Array.isArray(fields.soundIds) || fields.soundIds.some(id => this.find(room, id).kind !== 'music')) throw fail(400, 'Une liste de lecture ne contient que des musiques.');
      next.soundIds = [...new Set(fields.soundIds)];
    }
    room.sounds = { ...sounds, playlists: known ? sounds.playlists.map(item => item === known ? next : item) : [...sounds.playlists, next] };
    const music = this.playing.get(room.id);
    if (music?.playlistId === next.id) {
      // Le morceau en cours va à son terme ; la suite reprend après lui.
      const queue = queueOf(next, music.soundId), at = next.order === 'loop' ? queue.indexOf(music.soundId) : -1;
      music.queue = next.order === 'loop' ? queue.slice(at + 1) : queue.filter(id => id !== music.soundId);
      this.schedule(room);
    }
    this.roomManager.triggerAutoSave(room.id);
    return next;
  }
  removePlaylist(room, id) {
    this.playlist(room, id);
    const sounds = this.of(room);
    room.sounds = { ...sounds, playlists: sounds.playlists.filter(item => item.id !== id) };
    if (this.playing.get(room.id)?.playlistId === id) this.stop(room);
    this.roomManager.triggerAutoSave(room.id);
  }
  playPlaylist(room, id) {
    const playlist = this.playlist(room, id), [first, ...queue] = queueOf(playlist);
    if (!first) throw fail(400, 'Cette liste de lecture est vide.');
    this.begin(room, first, { playlistId: id, queue });
  }
  /** Morceau suivant de la liste en cours. Rend faux s'il n'y en a pas. */
  advance(room) {
    const music = this.playing.get(room.id), playlist = music?.playlistId && this.of(room).playlists.find(item => item.id === music.playlistId);
    if (!playlist?.soundIds.length) return false;
    const [next, ...queue] = music.queue.filter(id => playlist.soundIds.includes(id));
    if (next) this.begin(room, next, { playlistId: playlist.id, queue });
    else { const [first, ...rest] = queueOf(playlist, music.soundId); this.begin(room, first, { playlistId: playlist.id, queue: rest }); }
    return true;
  }
  /** Prévoit le passage au morceau suivant, assez tôt pour le fondu. Sans durée connue, le morceau tourne en boucle. */
  schedule(room) {
    const music = this.playing.get(room.id);
    if (!music) return;
    clearTimeout(music.timer);
    music.timer = null;
    const { list, playlists, fade } = this.of(room), duration = list.find(item => item.id === music.soundId)?.duration;
    const playlist = playlists.find(item => item.id === music.playlistId);
    if (!duration || !playlist || !playlist.soundIds.some(id => id !== music.soundId)) return;
    const played = ((Date.now() - music.startedAt) / 1000) % duration, step = Math.max(1, duration - Math.min(fade, duration / 3));
    music.timer = setTimeout(() => {
      if (this.playing.get(room.id) !== music || this.roomManager.rooms.get(room.id) !== room) return;
      if (this.advance(room)) this.onAdvance(room.id);
    }, Math.max(0, step - played) * 1000);
    music.timer.unref();
  }
  /** Musique voulue par la scène où entre la table. Une liste déjà lancée continue sans reprendre au début. */
  enterScene(room, wanted) {
    if (wanted === 'silence') return this.stop(room);
    const playlist = this.of(room).playlists.find(item => item.id === wanted);
    if (playlist?.soundIds.length && this.playing.get(room.id)?.playlistId !== wanted) this.playPlaylist(room, wanted);
  }

  /** Ce que ce participant doit savoir. Les noms restent chez le MJ : ils en diraient trop. */
  for(room, role) {
    const { list, ...settings } = this.of(room), music = this.playing.get(room.id);
    const sound = music && list.find(item => item.id === music.soundId);
    const audible = role === 'screen' || settings.output === 'all';
    const playing = sound && (audible || role === 'mj') ? { id: music.id, url: soundUrl(room, sound), startedAt: music.startedAt, loop: !music.timer, ...(role === 'mj' && { soundId: sound.id, playlistId: music.playlistId || null }) } : null;
    if (role !== 'mj') return { music: playing, musicVolume: settings.musicVolume, effectVolume: settings.effectVolume, fade: settings.fade, ...(!audible && { quiet: true }) };
    return { ...settings, music: playing, list: list.map(({ id, name, kind, size, duration }) => ({ id, name, kind, size, duration: duration || null, url: soundUrl(room, { id }) })) };
  }
  /** Fichier demandé par ce participant : le MJ les lit tous, les autres seulement ceux qu'on leur a fait entendre. */
  open(room, role, id) {
    const heard = this.heard.get(room.id);
    if (role !== 'mj' && !heard?.all.has(id) && !(role === 'screen' && heard?.screen.has(id))) throw fail(404, 'Son introuvable.');
    const sound = this.find(room, id);
    return { file: this.fileOf(sound), type: TYPES[sound.format] };
  }
}
/** Listes d'une archive ajoutées à celles de la campagne ; celles qu'elle a déjà restent telles quelles. */
function importPlaylists(current, incoming, ids, list) {
  const music = new Set(list.filter(sound => sound.kind === 'music').map(sound => sound.id)), all = [...current];
  for (const item of incoming) {
    if (all.length >= MAX_PLAYLISTS) break;
    if (!validId(item?.id) || all.some(playlist => playlist.id === item.id)) continue;
    const soundIds = [...new Set((Array.isArray(item.soundIds) ? item.soundIds : []).map(id => ids.get(id)).filter(id => music.has(id)))];
    all.push({ id: item.id, name: nameOf(item.name || 'Liste'), order: ORDERS.includes(item.order) ? item.order : 'loop', soundIds });
  }
  return all;
}
module.exports = { SoundService, importPlaylists, MAX_SOUND_BYTES, MAX_SOUNDS };
