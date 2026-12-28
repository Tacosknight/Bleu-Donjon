'use strict';

// Langue, taille du texte, contraste et animations, propres à cet appareil. Chargé dans <head> :
// la page s'affiche directement avec les bons réglages.
(() => {
  const KEY = 'vtt-display';
  const SIZES = { normal: '', large: '115%', huge: '130%' };
  const wantsContrast = matchMedia('(prefers-contrast: more)');
  const wantsStill = matchMedia('(prefers-reduced-motion: reduce)');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* Stockage indisponible : réglages d'origine. */ }

  const apply = () => {
    const root = document.documentElement;
    root.style.fontSize = SIZES[saved.text] || '';
    root.classList.toggle('more-contrast', saved.contrast === 'more' || (saved.contrast !== 'normal' && wantsContrast.matches));
  };
  /** Faux si le système ou cet appareil demande de ne rien animer. */
  window.motionAllowed = () => saved.motion !== 'off' && !wantsStill.matches;
  const applyMotion = () => {
    document.documentElement.classList.toggle('no-motion', saved.motion === 'off');
    window.dispatchEvent(new Event('motion-changed'));
  };
  wantsContrast.addEventListener('change', apply);
  wantsStill.addEventListener('change', applyMotion);
  applyMotion();
  apply();

  const share = (value, base) => (Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : base) / 100;
  window.vttDisplay = {
    /** Accents des actions : intensité et secousse de 0 à 1, éclats de lumière permis ou non. */
    feel: () => ({ intensity: share(saved.intensity, 100), shake: share(saved.shake, 0), flash: saved.flash !== 'off' }),
    get: () => ({ language: ['fr', 'en'].includes(saved.language) ? saved.language : 'auto', text: SIZES[saved.text] === undefined ? 'normal' : saved.text, contrast: ['more', 'normal'].includes(saved.contrast) ? saved.contrast : 'auto', motion: saved.motion === 'off' ? 'off' : 'auto' }),
    set(changes) {
      saved = { ...saved, ...changes };
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) { /* Valable jusqu'au rechargement. */ }
      apply();
      applyMotion();
    }
  };
})();
