'use strict';
const Grid = require('../../public/js/shared/grid');
/** Place d'un pion posé en (x, y) : sur la grille si la scène l'aimante. */
const landing = (scene, x, y, size) => scene.grid?.snap ? Grid.snapToken({ x, y }, size) : { x, y };
module.exports = { landing };
