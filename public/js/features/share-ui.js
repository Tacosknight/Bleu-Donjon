'use strict';

// Fichiers à partager : en enregistrer un, en choisir un. Le contenu est décrit dans share-files.js.
(() => {
  const { el, button, run } = window.VttUI;

  /** Enregistre un texte JSON sous un nom lisible. */
  window.saveFile = (prefix, name, text) => {
    const link = el('a'), clean = SheetRules.keyFor(name).replaceAll('_', '-');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = `${prefix}-${clean}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  /** Bouton qui fait choisir un fichier, puis donne son texte à `read`. */
  window.importButton = (label, status, read) => {
    const file = el('input', null, 'hidden'), node = button(label, () => file.click()), box = el('span', null, 'import-file');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.setAttribute('aria-label', label);
    file.addEventListener('change', run(status, async () => {
      const [chosen] = file.files;
      if (!chosen) return;
      node.disabled = true;
      try {
        if (chosen.size > ShareFiles.MAX_SIZE) throw new Error(tr('Ce fichier est trop volumineux.'));
        await read(await chosen.text());
      } finally { file.value = ''; node.disabled = false; }
    }));
    box.append(node, file);
    return { node: box, control: node };
  };

  // --- Image d'un sort, gardée dans le fichier ---------------------------------------------------
  window.imageToText = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(tr('L’image de ce sort est introuvable. Retirez-la, puis recommencez.'));
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(reader.result));
      reader.addEventListener('error', () => reject(reader.error));
      reader.readAsDataURL(blob);
    });
  };
  window.textToImage = text => {
    const [, type, data] = /^data:([^;]+);base64,(.*)$/.exec(text);
    return new File([Uint8Array.from(atob(data), letter => letter.charCodeAt(0))], 'sort', { type });
  };
})();
