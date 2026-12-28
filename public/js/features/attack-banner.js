'use strict';

// Bandeau du nom d'une attaque : une bande qui entre, tient le temps de lire, puis repart. Elle ne prend jamais un clic.
// Grand format pour un boss ou une attaque chargée. Le serveur n'envoie un nom qu'à qui voit l'attaquant.
(() => {
  const { el } = window.VttUI;
  const LAST = { small: 1500, big: 2400 }, LEAST = { small: 650, big: 1300 }, REPEAT = 60000, MAX = 4;
  const band = el('div', null, 'attack-banner hidden'), by = el('span'), name = el('strong');
  band.setAttribute('aria-hidden', 'true'); // les annonces du lecteur d'écran partent avec chaque attaque
  band.append(by, name);
  document.getElementById('map-canvas-container').append(band);
  let line = [], shown = null, timer = 0;
  const told = new Map(); // `pion|nom` -> instant
  const at = () => { const bar = document.querySelector('.boss-bar:not(.hidden)'); return (bar ? bar.offsetTop + bar.offsetHeight : 0) + 12; };

  function next() {
    clearTimeout(timer);
    const item = line.shift();
    shown = item || null;
    band.classList.add('hidden');
    if (!item) return;
    band.className = `attack-banner${item.big ? ' is-big' : ''}${window.motionAllowed() ? '' : ' is-still'} hidden`;
    band.style.setProperty('--tint', /^#[0-9a-f]{6}$/i.test(item.tint) ? SpellParts.mix(item.tint, '#ffffff', 0.3) : '#e3b021');
    band.style.setProperty('--last', `${LAST[item.big ? 'big' : 'small']}ms`);
    band.style.top = `${at()}px`;
    by.textContent = item.by || '';
    name.textContent = item.name;
    void band.offsetWidth; // l'entrée repart du début
    band.classList.remove('hidden');
    item.since = performance.now();
    wait();
  }
  /** Une autre attaque attend : celle-ci cède sa place dès qu'on a eu le temps de la lire. */
  function wait() {
    clearTimeout(timer);
    const kind = shown.big ? 'big' : 'small', left = (line.length ? LEAST : LAST)[kind] - (performance.now() - shown.since);
    timer = setTimeout(next, Math.max(0, left));
  }
  /** `once` : la même attaque vient d'être nommée (le jet, puis les dégâts ou le sort), on ne la répète pas. */
  window.nameAttack = ({ tokenId = '', name, by = '', tint = null, big = false, once = false }) => {
    if (!name || !CURRENT_ROOM) return;
    const key = `${tokenId}|${name}`, now = performance.now(), again = now - (told.get(key) ?? -Infinity) < REPEAT;
    if (told.size > 60) told.clear();
    told.set(key, now);
    if (once && again) return;
    line = [...line, { name, by, tint, big }].slice(-MAX);
    if (shown) wait(); else next();
  };
  socket.on('hero:attack', ({ tokenId, name, once }) => {
    const token = (tacticalMapState.tokens || []).find(item => item.id === tokenId);
    window.nameAttack({ tokenId, name: tr.given(name), by: token?.name || '', tint: token?.color, once });
  });
  /** Pour les tests. */
  window.bannerStatus = () => shown && { name: shown.name, by: shown.by, big: shown.big, waiting: line.length };
})();
