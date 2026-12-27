'use strict';

// Charge d'un lancer : l'énergie des secousses du téléphone, ou d'un frottement du doigt,
// remplit une jauge de 0 à 1. Elle change la force du lancer à l'écran, jamais le résultat.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DiceCharge = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const QUIET = 4;        // m/s² : en dessous, la main ne fait que tenir le téléphone
  const CALM_MS = 320;    // calme qui signifie « je lâche les dés »
  const ENOUGH = 0.18;    // charge à partir de laquelle ce calme lance
  function createCharge() {
    let level = 0, last = null, active = null, shaken = false, push = [0, 1];
    const fill = amount => { level = Math.min(1, level + amount); };
    return {
      get level() { return level; },
      get shaken() { return shaken; },
      /** Dernière direction franche du geste, dans le plan de l'écran. */
      get angle() { return push; },
      /** Accélération sans la gravité, en m/s², et l'heure en ms. */
      motion([x, y, z], now) {
        const strength = Math.sqrt(x * x + y * y + z * z);
        const seconds = last === null ? 0 : Math.min(0.1, Math.max(0, now - last) / 1000);
        last = now;
        if (!(strength > QUIET)) return;
        active = now;
        fill((Math.min(strength, 30) - QUIET) * 0.045 * seconds);
        if (level >= ENOUGH) shaken = true;
        const flat = Math.sqrt(x * x + y * y);
        if (flat > 8) push = [x / flat, y / flat];
      },
      /** Déplacement du doigt, en pixels (y vers le bas). */
      rub(dx, dy) {
        const distance = Math.sqrt(dx * dx + dy * dy);
        fill(Math.min(distance, 60) / 1500);
        if (distance > 3) push = [dx / distance, -dy / distance];
      },
      /** Vrai une fois : le téléphone a été secoué, puis s'est calmé. */
      released(now) { return shaken && active !== null && now - active > CALM_MS; }
    };
  }
  /** Retire la gravité quand le capteur ne sait pas le faire (filtre passe-haut). */
  function gravityFilter() {
    let rest = null;
    return ([x, y, z]) => {
      rest = rest ? rest.map((g, i) => g * 0.9 + [x, y, z][i] * 0.1) : [x, y, z];
      return [x - rest[0], y - rest[1], z - rest[2]];
    };
  }
  return { createCharge, gravityFilter, ENOUGH, CALM_MS };
});
