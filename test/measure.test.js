'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ok, table, settle } = require('./support/table');

const measures = socket => socket.received.filter(item => item.event === 'map:measured').map(item => item.payload);
const line = (startX, currentX, more) => ({ type: 'measure', startX, startY: 200, currentX, currentY: 200, ...more });

test('la règle s’affiche chez les autres, seulement s’ils en voient les deux bouts', async t => {
  const { gm, ada, bob } = await table(t); // Ada voit autour de 200,200 ; Bob n'a pas de pion.
  ada.emit('map:measure', line(200, 300, { sender: 'Le MJ', secret: 1 }));
  await settle(ada, bob, gm);
  const [seen] = measures(gm);
  assert.deepEqual(seen, { id: seen.id, type: 'measure', startX: 200, startY: 200, currentX: 300, currentY: 200, sender: 'Ada' }, 'le nom vient du serveur, rien d’autre ne passe');
  assert.equal(measures(ada).length, 0, 'son auteur la trace déjà');
  assert.ok(measures(bob).every(item => item.end));

  // Le MJ mesure derrière un mur : Ada n'en apprend aucune position, et la règle déjà vue s'efface.
  await ok(gm, 'map:add_wall', { wall: { x1: 320, y1: 0, x2: 320, y2: 900, blocksLight: true, blocksMovement: true } });
  gm.emit('map:measure', line(220, 300));
  await settle(gm, ada);
  assert.equal(measures(ada).at(-1).currentX, 300);
  gm.emit('map:measure', line(220, 777));
  await settle(gm, ada);
  assert.deepEqual(measures(ada).at(-1), { id: measures(ada)[0].id, end: true });
  assert.equal(JSON.stringify(measures(ada)).includes('777'), false);

  // Une forme inconnue ou une position absurde est ignorée.
  const count = measures(gm).length;
  for (const wrong of [line(1, 2, { type: 'x' }), line(1, 'a'), line(1, 1e9), null]) ada.emit('map:measure', wrong);
  await settle(ada, gm);
  assert.equal(measures(gm).length, count);

  // Relâchée, ou navigateur fermé : elle disparaît.
  ada.emit('map:clear_measure', {});
  await settle(ada, gm);
  assert.deepEqual(measures(gm).at(-1), { id: seen.id, end: true });
  ada.emit('map:measure', line(200, 250));
  await settle(ada, gm);
  const last = measures(gm).at(-1).id;
  ada.disconnect();
  await new Promise(resolve => setTimeout(resolve, 200));
  await settle(gm);
  assert.deepEqual(measures(gm).at(-1), { id: last, end: true });
});
