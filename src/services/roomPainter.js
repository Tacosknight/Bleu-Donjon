'use strict';
// Image d'un lieu assemblé, dessinée par le même code que l'aperçu du navigateur. Une à la fois : une grande carte occupe plusieurs cœurs.
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const Rooms = require('../../public/js/shared/rooms');

const CELL = 40; // pixels par case : seize salles font 3 840 pixels de côté
let queue = Promise.resolve();

/** `map` : résultat de Rooms.build. Rend un fichier provisoire, à effacer par l'appelant. */
function drawRooms(map, { clear = false, directory }) {
  const task = queue.then(async () => {
    const file = path.join(directory, `${randomUUID()}.webp`);
    await sharp(Buffer.from(Rooms.draw(map, { cell: CELL, clear }))).webp({ quality: 82 }).toFile(file);
    return file;
  });
  queue = task.catch(() => {});
  return task;
}
module.exports = { drawRooms, CELL };
