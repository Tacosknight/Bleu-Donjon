'use strict';

// Taille du texte et contraste, propres à cet appareil. Chargé dans <head> :
// la page s'affiche directement avec les bons réglages.
(() => {
  const KEY = 'vtt-display';
  const SIZES = { normal: '', large: '115%', huge: '130%' };
  const wantsContrast = matchMedia('(prefers-contrast: more)');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* Stockage indisponible : réglages d'origine. */ }

  const apply = () => {
    const root = document.documentElement;
    root.style.fontSize = SIZES[saved.text] || '';
    root.classList.toggle('more-contrast', saved.contrast === 'more' || (saved.contrast !== 'normal' && wantsContrast.matches));
  };
  wantsContrast.addEventListener('change', apply);
  apply();

  window.vttDisplay = {
    get: () => ({ text: SIZES[saved.text] === undefined ? 'normal' : saved.text, contrast: ['more', 'normal'].includes(saved.contrast) ? saved.contrast : 'auto' }),
    set(changes) {
      saved = { ...saved, ...changes };
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) { /* Valable jusqu'au rechargement. */ }
      apply();
    }
  };
})();
