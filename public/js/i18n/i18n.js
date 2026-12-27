'use strict';

// Langue de l'interface. Le français est écrit dans le code et sert de clé : sans traduction,
// le texte français s'affiche. Chargé dans <head>, après display.js qui garde le choix.
(() => {
  const chosen = window.vttDisplay?.get().language || 'auto';
  const spoken = (navigator.languages?.[0] || navigator.language || 'fr').toLowerCase();
  const LANGUAGE = chosen === 'auto' ? (spoken.startsWith('fr') ? 'fr' : 'en') : chosen;
  const LOCALE = LANGUAGE === 'fr' ? 'fr-FR' : 'en-GB';
  document.documentElement.lang = LANGUAGE;
  // Le catalogue n'est demandé que s'il sert, et avant les scripts qui l'utilisent.
  if (LANGUAGE !== 'fr') document.write(`<script src="/js/i18n/${LANGUAGE}.js"><\/script>`);

  const catalog = () => window.VTT_TEXTS || { ui: {}, server: {} };
  const own = (table, key) => Object.hasOwn(table, key) ? table[key] : undefined;
  const exact = key => own(catalog().ui, key) ?? own(catalog().server, key);

  /** « {0} » reprend une valeur, « {0:mot|mots} » accorde avec elle. */
  const fill = (text, values) => text.replace(/\{(\d+)(?::([^|}]*)\|([^}]*))?\}/g, (_, index, one, many) =>
    one === undefined ? values[index] ?? '' : Number(values[index]) === 1 ? one : many);

  const keys = new WeakMap();
  /** tr`Bonjour ${nom}` ou tr('Bonjour') */
  const tr = (text, ...values) => {
    if (typeof text === 'string') return LANGUAGE === 'fr' ? text : exact(text) ?? text;
    if (LANGUAGE === 'fr') return String.raw({ raw: text }, ...values);
    if (!keys.has(text)) keys.set(text, text.reduce((key, part, index) => `${key}{${index - 1}}${part}`));
    const found = exact(keys.get(text));
    return found === undefined ? String.raw({ raw: text }, ...values) : fill(found, values);
  };

  /** « 3 pions » : le mot est au singulier, son pluriel prend un s. */
  tr.count = (number, word) => `${number} ${tr(word)}${(LANGUAGE === 'fr' ? number > 1 : number !== 1) ? 's' : ''}`;

  // Le serveur écrit en français pour tout le monde : chaque appareil traduit ce qu'il reçoit,
  // en retrouvant la phrase d'origine et ses valeurs.
  let patterns = null;
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const compile = () => Object.entries(catalog().server).filter(([key]) => /\{\d+\}/.test(key))
    .map(([key, text]) => {
      const order = [];
      const source = key.split(/(\{\d+\})/).map(part => /^\{\d+\}$/.test(part) ? (order.push(part.slice(1, -1)), '([^]*?)') : escape(part)).join('');
      return { text, order, weight: key.replace(/\{\d+\}/g, '').length, test: new RegExp(`^${source}$`) };
    }).sort((a, b) => b.weight - a.weight);
  tr.server = (text, least = 1, depth = 0) => {
    if (LANGUAGE === 'fr' || typeof text !== 'string' || !text) return text;
    const same = own(catalog().server, text) ?? own(catalog().ui, text);
    if (same !== undefined) return same;
    if (depth > 2) return text;
    patterns ??= compile();
    for (const { test, order, weight, text: target } of patterns) {
      if (weight < least) break;
      const match = test.exec(text);
      if (!match) continue;
      const values = [];
      order.forEach((index, at) => { values[index] = tr.server(match[at + 1], 1, depth + 1); });
      return fill(target, values);
    }
    return text;
  };

  /** Nom donné d'office par le jeu (scène, piège, objet de départ) ; ceux écrits à la table ne changent pas. */
  tr.given = text => LANGUAGE === 'fr' || typeof text !== 'string' ? text : own(catalog().server, text)
    ?? text.replace(/^Scène (?=#?\d+$)/, `${tr('Scène')} `);

  /** Message de la table : seuls ceux du jeu sont traduits, reconnus à leur auteur. */
  tr.message = message => {
    const sender = tr.server(message.sender, 10);
    return sender === message.sender ? message : { ...message, sender, text: tr.server(message.text, 10), to: tr.given(message.to) };
  };

  /** Traduit la page fournie par le serveur, une fois. */
  tr.page = root => {
    if (LANGUAGE === 'fr') return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, node =>
      ['svg', 'SCRIPT', 'STYLE'].includes(node.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        const [, before, text, after] = /^(\s*)([^]*?)(\s*)$/.exec(node.data);
        const found = text && exact(text.replace(/[ \t\r\n]+/g, ' '));
        if (found) node.data = before + found + after;
      } else for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'data-tip']) {
        const found = node.hasAttribute(name) && exact(node.getAttribute(name));
        if (found) node.setAttribute(name, found);
      }
    }
  };

  Object.assign(window, { tr, LANGUAGE, LOCALE });
})();
