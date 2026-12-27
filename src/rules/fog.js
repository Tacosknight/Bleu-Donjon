'use strict';
const { paint, isValid } = require('../../public/js/shared/fog-mask');

/**
 * Garantit `scene.fog`. Les zones révélées une à une avant la v1.4 sont fondues
 * dans la grille ; une zone illisible est ignorée plutôt que de bloquer la partie.
 */
function normalizeFog(scene) {
  if (!scene.fog || !isValid(scene.fog.tiles)) scene.fog = { tiles: {} };
  if (scene.revealedAreas) {
    for (const area of Array.isArray(scene.revealedAreas) ? scene.revealedAreas : []) {
      try { paint(scene.fog.tiles, area); } catch { /* zone illisible */ }
    }
    delete scene.revealedAreas;
  }
  return scene;
}
module.exports = { normalizeFog, paint };
