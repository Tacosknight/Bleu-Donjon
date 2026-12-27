'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
// Avant le serveur : les dés de ces tests peuvent être forcés au maximum.
const crypto = require('node:crypto'), { randomInt } = crypto;
let lucky = false;
crypto.randomInt = (min, max) => lucky ? max - 1 : randomInt(min, max);
const { io } = require('socket.io-client');
const { ok, refused, table, settle } = require('./support/table');
const follow = require('./support/follow');

function wav(seconds) {
  const size = Math.round(8000 * seconds), data = Buffer.alloc(44 + size, 128);
  data.write('RIFF', 0); data.writeUInt32LE(36 + size, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24); data.writeUInt32LE(8000, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34);
  data.write('data', 36); data.writeUInt32LE(size, 40);
  return data;
}
async function send(gm, name, seconds = 60, kind = 'music') {
  const form = new FormData();
  form.append('file', new Blob([wav(0.2)]), 'son');
  const response = await fetch(`${gm.url}/api/sounds?${new URLSearchParams({ roomId: 'table', name, kind, ...(seconds && { duration: seconds }) })}`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form });
  return (await response.json()).soundId;
}
async function screenOf(t, gm) {
  const socket = Object.assign(io(gm.url, { extraHeaders: { Cookie: gm.cookie }, transports: ['websocket'], reconnection: false }), { received: [] });
  t.after(() => socket.disconnect());
  socket.view = follow(socket);
  socket.onAny((event, payload) => socket.received.push({ event, payload }));
  await new Promise(resolve => socket.once('connect', resolve));
  await ok(socket, 'room:join', { roomId: 'table', username: 'Écran', view: 'screen' });
  return socket;
}
const heard = user => user.view.state.sound.music;
const moments = socket => socket.received.filter(r => r.event === 'table:moment').map(r => r.payload);
const until = async check => { for (let i = 0; i < 120 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 25)); assert.ok(check()); };

test('une liste de lecture enchaîne ses morceaux dans l’ordre, en boucle', async t => {
  const { gm, ada } = await table(t);
  const [a, b, c] = [await send(gm, 'SECRET A'), await send(gm, 'SECRET B'), await send(gm, 'SECRET C')];
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'SECRET Taverne', soundIds: [a, b, c] } });
  await ok(gm, 'sound:play', { playlistId });
  const order = [];
  for (let i = 0; i < 4; i++) {
    await settle(gm, ada);
    assert.equal(heard(gm).playlistId, playlistId);
    assert.equal(heard(ada).url, gm.view.state.sound.list.find(s => s.id === heard(gm).soundId).url);
    order.push(heard(gm).soundId);
    await ok(gm, 'sound:next');
  }
  assert.deepEqual(order, [a, b, c, a]);
  // Le morceau retiré ne revient pas ; le supprimer pendant qu'il joue passe au suivant.
  await ok(gm, 'sound:playlist:save', { playlist: { id: playlistId, soundIds: [a, b] } });
  await settle(gm);
  assert.equal(heard(gm).soundId, b);
  await ok(gm, 'sound:delete', { soundId: b });
  await settle(gm);
  assert.equal(heard(gm).soundId, a);
  assert.deepEqual(gm.view.state.sound.playlists[0].soundIds, [a]);
  assert.equal(heard(gm).loop, true);
  // Les joueurs n'apprennent ni les noms, ni l'existence des listes.
  assert.doesNotMatch(JSON.stringify(ada.received), /SECRET|playlist/);
  await ok(gm, 'sound:playlist:delete', { playlistId });
  await settle(gm, ada);
  assert.deepEqual([heard(gm), heard(ada), gm.view.state.sound.playlists], [null, null, []]);
  await refused(gm, 'sound:next');
});

test('en aléatoire, chaque morceau passe une fois par tour et jamais deux fois de suite', async t => {
  const { gm } = await table(t);
  const ids = [await send(gm, 'A'), await send(gm, 'B'), await send(gm, 'C')];
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'Combat', order: 'shuffle', soundIds: ids } });
  await ok(gm, 'sound:play', { playlistId });
  const heardIds = [];
  for (let i = 0; i < 30; i++) { await settle(gm); heardIds.push(heard(gm).soundId); await ok(gm, 'sound:next'); }
  for (let i = 0; i < 30; i += 3) assert.equal(new Set(heardIds.slice(i, i + 3)).size, 3);
  assert.ok(heardIds.every((id, i) => id !== heardIds[i - 1]));
});

test('le morceau suivant part seul, avant la fin du premier pour laisser place au fondu', async t => {
  const { gm, ada } = await table(t);
  const [a, b] = [await send(gm, 'A', 2.4), await send(gm, 'B', null)]; // B vient d'une v2.0 : durée inconnue
  await ok(gm, 'sound:configure', { fade: 1 });
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'Marche', soundIds: [a, b] } });
  await ok(gm, 'sound:play', { playlistId });
  await settle(gm, ada);
  assert.deepEqual([heard(ada).loop, ada.view.state.sound.fade], [false, 1]);
  const first = heard(gm);
  await until(() => heard(gm).soundId === b && heard(ada).id === heard(gm).id);
  const gap = heard(gm).startedAt - first.startedAt;
  assert.ok(gap >= 1500 && gap < 2300, `enchaîné après ${gap} ms`);
  // Sans durée, la musique tourne en boucle ; dès que le MJ la mesure, la liste reprend.
  assert.equal(heard(ada).loop, true);
  await ok(gm, 'sound:update', { soundId: b, fields: { duration: 1.5 } });
  await until(() => heard(gm).soundId === a);
  for (const fade of [-1, 11, 2.5, '3']) await refused(gm, 'sound:configure', { fade });
});

test('changer de scène lance la liste, la lumière et la météo prévues, sur l’écran de table aussi', async t => {
  const { gm, ada, room } = await table(t);
  const screen = await screenOf(t, gm);
  const [a, b] = [await send(gm, 'A'), await send(gm, 'B')];
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'SECRET Crypte', soundIds: [a, b] } });
  const home = room.activeSceneId;
  const { scene } = await ok(gm, 'scene:create', { scene: { name: 'SECRET Crypte des rois' } });
  await ok(gm, 'scene:set_mood', { sceneId: scene.id, ambience: { music: playlistId, light: 'night' }, weather: { kind: 'rain', strength: 3 } });
  await ok(gm, 'scene:set_mood', { sceneId: home, ambience: { music: 'silence', light: 'day' } });
  await settle(gm, ada, screen);
  assert.deepEqual(gm.view.state.map.scenes.find(s => s.id === scene.id).weather, { kind: 'rain', strength: 3 });
  // Rien de la scène préparée ne filtre avant qu'on la montre.
  assert.doesNotMatch(JSON.stringify([ada.received, screen.received]), /SECRET|rain/);

  await ok(gm, 'scene:switch', { sceneId: scene.id });
  await settle(gm, ada, screen);
  for (const viewer of [ada, screen]) {
    const { map, sound } = viewer.view.state;
    assert.deepEqual([map.name, map.lightingMode, map.weather, Boolean(sound.music)], ['SECRET Crypte des rois', 'night', { kind: 'rain', strength: 3 }, true]);
    assert.equal(map.ambience, undefined);
    assert.equal(viewer.received.find(r => r.event === 'scene:switched').payload.scene.weather.kind, 'rain');
  }
  // La même liste continue si la scène suivante la prévoit aussi.
  const before = heard(gm).id;
  await ok(gm, 'scene:set_mood', { sceneId: home, ambience: { music: playlistId } });
  await ok(gm, 'scene:switch', { sceneId: home });
  await settle(gm);
  assert.deepEqual([heard(gm).id, gm.view.state.map.lightingMode], [before, 'day']);
  // Retour à la crypte pour un silence voulu.
  await ok(gm, 'scene:set_mood', { sceneId: scene.id, ambience: { music: 'silence' } });
  await ok(gm, 'scene:switch', { sceneId: scene.id });
  await settle(ada);
  assert.equal(heard(ada), null);
});

test('automatisme coupé : la scène change sans toucher à la musique ni à la lumière, sauf si le MJ le demande', async t => {
  const { gm, ada } = await table(t);
  const [a, b] = [await send(gm, 'A'), await send(gm, 'B')];
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'Crypte', soundIds: [b] } });
  const { scene } = await ok(gm, 'scene:create', { scene: { name: 'Crypte' } });
  await ok(gm, 'scene:set_mood', { sceneId: scene.id, ambience: { music: playlistId, light: 'night' } });
  await ok(gm, 'campaign:update_settings', { settings: { sceneAmbience: false } });
  await ok(gm, 'sound:play', { soundId: a });
  await ok(gm, 'scene:switch', { sceneId: scene.id });
  await settle(gm, ada);
  assert.deepEqual([heard(gm).soundId, ada.view.state.map.lightingMode], [a, 'day']);
  await ok(gm, 'scene:play_ambience');
  await settle(gm, ada);
  assert.deepEqual([heard(gm).soundId, ada.view.state.map.lightingMode], [b, 'night']);
  await ok(gm, 'sound:playlist:delete', { playlistId });
  await settle(gm);
  assert.equal(gm.view.state.map.scenes.find(s => s.id === scene.id).ambience.music, 'keep');
});

test('un joueur ne règle ni liste, ni ambiance ; une valeur inconnue est refusée', async t => {
  const { gm, ada, room } = await table(t);
  const music = await send(gm, 'A'), effect = await send(gm, 'Porte', 0.5, 'effect'), sceneId = room.activeSceneId;
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'Liste' } });
  for (const [event, data] of [['sound:playlist:save', { playlist: { name: 'x' } }], ['sound:playlist:delete', { playlistId }], ['sound:play', { playlistId }], ['sound:next', {}], ['scene:set_mood', { sceneId, weather: { kind: 'rain' } }], ['scene:play_ambience', {}]]) await refused(ada, event, data);
  await refused(gm, 'sound:play', { playlistId }); // vide
  for (const playlist of [{ name: ' ' }, { id: 'inconnue', name: 'x' }, { name: 'x', order: 'autre' }, { name: 'x', soundIds: [effect] }, { name: 'x', soundIds: ['__proto__'] }, { name: 'x', soundIds: music }, null]) await refused(gm, 'sound:playlist:save', { playlist });
  for (const mood of [{ weather: { kind: 'lave' } }, { weather: { strength: 9 } }, { weather: { __proto: 1 } }, { ambience: { light: 'rouge' } }, { ambience: { music: 'inconnue' } }]) await refused(gm, 'scene:set_mood', { sceneId, ...mood });
  await refused(gm, 'scene:set_mood', { sceneId: 'inconnue', weather: { kind: 'rain' } });
  // Une musique devenue bruitage quitte ses listes.
  await ok(gm, 'sound:playlist:save', { playlist: { id: playlistId, soundIds: [music] } });
  await ok(gm, 'sound:update', { soundId: music, fields: { kind: 'effect' } });
  await settle(gm);
  assert.deepEqual(gm.view.state.sound.playlists[0].soundIds, []);
});

test('un coup critique public est souligné partout ; un jet privé, caché ou désactivé ne l’est nulle part', async t => {
  const { gm, ada, bob } = await table(t);
  const screen = await screenOf(t, gm), all = [gm, ada, bob, screen];
  lucky = true;
  t.after(() => { lucky = false; });
  const natural = (who, visibility) => ok(who, 'dice:roll', { formula: '1d20', sender: 'Ada', visibility });
  await natural(ada, 'private');
  await natural(ada, 'blind');
  await natural(gm, 'private');
  await settle(gm, ada, bob);
  for (const viewer of all) assert.deepEqual(moments(viewer), []);
  await natural(ada, 'public');
  await settle(gm, ada, bob, screen);
  for (const viewer of all) assert.deepEqual(moments(viewer), [{ kind: 'critical', who: 'Ada' }]);
  await ok(gm, 'campaign:update_settings', { settings: { moments: false } });
  await natural(ada, 'public');
  await settle(screen);
  assert.equal(moments(screen).length, 1);
});

test('les listes et l’ambiance suivent l’archive, vers une autre campagne aussi', async t => {
  const { app, gm, room } = await table(t);
  const [a, b] = [await send(gm, 'A'), await send(gm, 'B')];
  const { playlistId } = await ok(gm, 'sound:playlist:save', { playlist: { name: 'Taverne', order: 'shuffle', soundIds: [b, a] } });
  await ok(gm, 'scene:set_mood', { sceneId: room.activeSceneId, ambience: { music: playlistId, light: 'night' }, weather: { kind: 'snow', strength: 1 } });
  const archive = Buffer.from(await (await fetch(`${gm.url}/api/campaigns/archive?roomId=table`, { headers: { Cookie: gm.cookie } })).arrayBuffer());
  const load = async query => { const form = new FormData(); form.append('file', new Blob([archive]), 'a.zip'); return (await fetch(`${gm.url}/api/campaigns/import?${query}`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form })).json(); };
  assert.equal((await load('name=Copie')).missing, 0);
  const copy = app.services.roomManager.getRoom('Copie'), names = new Map(copy.sounds.list.map(s => [s.id, s.name]));
  assert.deepEqual([copy.sounds.playlists[0].order, copy.sounds.playlists[0].soundIds.map(id => names.get(id))], ['shuffle', ['B', 'A']]);
  assert.deepEqual([copy.scenes[0].ambience, copy.scenes[0].weather], [{ music: copy.sounds.playlists[0].id, light: 'night' }, { kind: 'snow', strength: 1 }]);
  assert.equal(copy.sounds.list[0].duration, 60);
  assert.equal((await load('roomId=table')).success, true);
  assert.equal(room.sounds.playlists.length, 1);
});
