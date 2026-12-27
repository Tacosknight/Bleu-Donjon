'use strict';
const sharp = require('sharp');
/** Carte Universal VTT minimale : 8 × 6 cases, image de 70 px par case, origine décalée. */
module.exports = async function uvtt(changes = {}) {
  const image = await sharp({ create: { width: 560, height: 420, channels: 3, background: '#9a8f80' } }).png().toBuffer();
  const at = (x, y) => ({ x: x + 2, y: y + 1 });
  return {
    format: 0.3,
    resolution: { map_origin: at(0, 0), map_size: { x: 8, y: 6 }, pixels_per_grid: 70 },
    line_of_sight: [[at(4, 0), at(4, 1), at(4, 2)], [at(4, 3), at(4, 6)], [at(20, 20), at(21, 20)], [at(1, 1), { x: 'NaN', y: 0 }]],
    objects_line_of_sight: [[at(1, 4), at(2, 4), at(2, 5), at(1, 4)]],
    portals: [{ position: at(4, 2.5), bounds: [at(4, 2), at(4, 3)], rotation: 0, closed: true, freestanding: false }, { bounds: [at(6, 0), at(7, 0)], closed: false }],
    lights: [{ position: at(6, 3), range: 3, intensity: 1, color: 'ffeccd8b', shadows: true }, { position: at(1, 1), range: 0 }],
    environment: { baked_lighting: false, ambient_light: 'ffffffff' },
    image: image.toString('base64'),
    ...changes
  };
};
