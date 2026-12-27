'use strict';

// Images : envoi, création de jeton, images de la campagne et nettoyage.
(() => {
  const { el, button, field, selectField, dialog, emit, run, TOKEN_SIZES } = window.VttUI;
  const TYPES = 'image/png,image/jpeg,image/webp';
  const megabytes = bytes => bytes < 104858 ? tr`${Math.ceil(bytes / 1024)} ko` : tr`${(bytes / 1048576).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} Mo`;

  const loadImage = src => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(tr('Ce fichier n’est pas une image lisible.')));
    image.src = src;
  });
  async function openFile(file) {
    const url = URL.createObjectURL(file);
    try { return await loadImage(url); } finally { URL.revokeObjectURL(url); }
  }
  async function sendCanvas(canvas, name = '') {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.85));
    if (!blob) throw new Error(tr('L’image n’a pas pu être préparée.'));
    const body = new FormData();
    body.append('file', blob, 'image.webp');
    let response;
    try { response = await fetch(`/api/upload?${new URLSearchParams({ roomId: CURRENT_ROOM || '', name })}`, { method: 'POST', body }); }
    catch { throw new Error(tr('Le serveur ne répond pas.')); }
    const result = await response.json().catch(() => null);
    if (!result?.success) throw new Error(tr.server(result?.error) || tr('L’image n’a pas pu être envoyée.'));
    return result.url;
  }
  /** Réduit l'image dans le navigateur, l'envoie, et rend son adresse. */
  window.uploadImage = async (file, { maxSide = 400 } = {}) => {
    if (!file) throw new Error(tr('Choisissez une image.'));
    const image = await openFile(file), scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = el('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return sendCanvas(canvas, file.name);
  };
  const imageField = label => { const input = field(label, 'file'); input.control.accept = TYPES; return input; };
  /** Point de la carte au milieu de l'écran. */
  const viewCenter = () => {
    const rect = mapCanvas.getBoundingClientRect(), w = rect.width || innerWidth, h = rect.height || innerHeight;
    return { x: Math.round((w / 2 - mapCamera.x) / mapCamera.zoom), y: Math.round((h / 2 - mapCamera.y) / mapCamera.zoom) };
  };
  Object.assign(window.VttUI, { imageField, viewCenter, megabytes });

  // --- Jeton depuis une image -------------------------------------------------------
  /** `url` : image de départ ; `tokenId` : pion existant à illustrer, sinon un nouveau. */
  window.tokenMakerUI = ({ url = null, name = '', tokenId = null } = {}) => {
    const target = tokenId && (tacticalMapState.tokens || []).find(token => token.id === tokenId);
    const d = dialog(target ? tr`Image de ${target.name}` : tr('Créer un jeton'));
    const SIDE = 400;
    const canvas = el('canvas', null, 'token-preview');
    canvas.width = canvas.height = SIDE;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', tr('Aperçu du jeton. Glissez pour déplacer l’image, ou utilisez les flèches.'));
    const file = imageField(url ? tr('Autre image') : tr('Image'));
    const zoom = field(tr('Zoom'), 'range');
    Object.assign(zoom.control, { min: 1, max: 5, step: 0.01, value: 1 });
    zoom.control.className = '';
    const ring = el('label', null, 'check'), hasRing = el('input'), color = el('input', null, 'input');
    hasRing.type = 'checkbox';
    hasRing.checked = true;
    color.type = 'color';
    color.value = /^#[0-9a-f]{6}$/i.test(target?.color) ? target.color : '#8c1115';
    color.setAttribute('aria-label', tr('Couleur du liseré'));
    ring.append(hasRing, el('span', tr('Liseré de couleur')));
    const tools = el('div', null, 'stack hidden');
    tools.append(canvas, zoom.wrapper, ring, color);
    let image = null, x = 0, y = 0; // déplacement du centre de l'image, en pixels du jeton

    const scale = () => SIDE / Math.min(image.width, image.height) * Number(zoom.control.value);
    const draw = () => {
      if (!image) return;
      const s = scale(), limit = side => Math.max(0, (side * s - SIDE) / 2);
      x = Math.max(-limit(image.width), Math.min(limit(image.width), x));
      y = Math.max(-limit(image.height), Math.min(limit(image.height), y));
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, SIDE, SIDE);
      ctx.save();
      ctx.beginPath();
      ctx.arc(SIDE / 2, SIDE / 2, SIDE / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(image, SIDE / 2 + x - image.width * s / 2, SIDE / 2 + y - image.height * s / 2, image.width * s, image.height * s);
      ctx.restore();
      if (hasRing.checked) {
        ctx.lineWidth = SIDE * 0.07;
        ctx.strokeStyle = color.value;
        ctx.beginPath();
        ctx.arc(SIDE / 2, SIDE / 2, SIDE / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    const show = async loading => { image = await loading; x = y = 0; zoom.control.value = 1; tools.classList.remove('hidden'); draw(); };
    file.control.addEventListener('change', run(d.status, async () => {
      const chosen = file.control.files[0];
      if (!chosen) return;
      await show(openFile(chosen));
      if (!label.control.value) label.control.value = chosen.name.replace(/\.[^.]+$/, '').slice(0, 80);
    }));
    for (const control of [zoom.control, hasRing, color]) control.addEventListener('input', draw);
    canvas.addEventListener('pointerdown', event => {
      canvas.setPointerCapture(event.pointerId);
      let last = event;
      const ratio = SIDE / canvas.getBoundingClientRect().width;
      const move = next => { x += (next.clientX - last.clientX) * ratio; y += (next.clientY - last.clientY) * ratio; last = next; draw(); };
      canvas.addEventListener('pointermove', move);
      for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => canvas.removeEventListener('pointermove', move), { once: true });
    });
    canvas.addEventListener('wheel', event => { event.preventDefault(); zoom.control.value = Number(zoom.control.value) * (event.deltaY < 0 ? 1.08 : 1 / 1.08); draw(); }, { passive: false });
    canvas.addEventListener('keydown', event => {
      const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
      if (!step) return;
      event.preventDefault();
      x += step[0]; y += step[1];
      draw();
    });

    const label = field(tr('Nom')), hp = field(tr('PV'), 'number'), size = selectField(tr('Taille'), TOKEN_SIZES);
    label.control.maxLength = 80;
    label.control.value = name.replace(/\.[^.]+$/, '');
    Object.assign(hp.control, { min: 1, max: 9999, value: 10 });
    size.control.value = 40;
    const make = async () => {
      if (!image) throw new Error(tr('Choisissez une image.'));
      if (!target && !label.control.value.trim()) throw new Error(tr('Donnez un nom au jeton.'));
      const imageUrl = await sendCanvas(canvas, tr`Jeton ${label.control.value || target?.name || ''}`.trim());
      const life = Math.max(1, Number(hp.control.value) || 10);
      return { type: 'monster', name: label.control.value.trim(), imageUrl, color: color.value, size: Number(size.control.value), hp: life, maxHp: life };
    };
    const actions = el('div', null, 'actions');
    const primary = (text, action) => { const node = button(text, run(d.status, action)); node.classList.add('btn-primary'); return node; };
    if (target) actions.append(primary(tr('Appliquer au pion'), async () => {
      await emit('map:update_token', { tokenId, fields: { imageUrl: (await make()).imageUrl } });
      d.box.close();
    }));
    else actions.append(primary(tr('Poser sur la carte'), async () => {
      await emit('map:add_token', { token: { ...await make(), ...viewCenter() } });
      switchView('map');
      d.box.close();
      notify(tr('Jeton posé au centre de la vue.'));
    }), button(tr('Ranger dans la bibliothèque'), run(d.status, async () => {
      const token = await make();
      await emit('library:create', { type: 'token', name: token.name, data: token });
      d.status.textContent = tr`« ${token.name} » est dans la bibliothèque.`;
    })));
    const traits = el('div', null, 'cols');
    traits.append(hp.wrapper, size.wrapper);
    d.body.append(file.wrapper, tools, ...(target ? [] : [label.wrapper, traits]), actions);
    if (url) run(d.status, () => show(loadImage(url)))();
  };

  // --- Images de la campagne ------------------------------------------------------------
  /** Remplit `panel` : chaque image, où elle sert, et de quoi effacer celles qui ne servent plus. */
  window.campaignImages = (panel, status) => {
    const add = imageField(tr('Ajouter une image'));
    const filter = selectField(tr('Afficher'), [['', tr('Toutes les images')], ['free', tr('Celles qui ne servent plus')]]);
    const summary = el('p', null, 'hint'), clean = button(tr('Nettoyer')), grid = el('ul', null, 'image-grid');
    clean.classList.add('btn-danger');
    let images = [];
    const unused = image => !image.uses.length && !image.saved && !image.recent;
    const usage = image => image.uses.length ? image.uses.join(', ') : image.recent ? tr('Ajoutée à l’instant') : image.saved ? tr('Seulement dans des sauvegardes') : tr('Ne sert plus');
    const card = image => {
      const item = el('li'), picture = el('img');
      const name = image.name || tr('Image sans nom');
      Object.assign(picture, { src: image.url, alt: '', loading: 'lazy' });
      const actions = el('div', null, 'actions');
      const action = (text, act) => { const node = el('button', text, 'link'); node.type = 'button'; node.setAttribute('aria-label', tr`${text} : ${name}`); node.addEventListener('click', act); actions.append(node); return node; };
      action(tr('Jeton'), () => window.tokenMakerUI({ url: image.url, name: image.name || '' }));
      action(tr('Montrer'), run(status, async () => { if (await window.showImageToAll({ url: image.url, title: image.name?.replace(/\.[^.]+$/, '') || '' })) status.textContent = tr('Image montrée.'); }));
      action(tr('Ranger'), run(status, async () => {
        const chosen = prompt(tr('Nom dans la bibliothèque'), image.name?.replace(/\.[^.]+$/, '') || '');
        if (chosen === null) return;
        await emit('library:create', { type: 'image', name: chosen, url: image.url });
        status.textContent = tr`« ${chosen.trim()} » est dans la bibliothèque.`;
      }));
      if (!image.uses.length) action(tr('Supprimer'), run(status, async () => {
        if (!confirm(image.saved ? tr`Supprimer « ${name} » ? Les sauvegardes qui s’en servent la perdront.` : tr`Supprimer « ${name} » ?`)) return;
        draw((await emit('images:delete', { ids: [image.id] })).result);
      })).classList.add('is-danger');
      item.append(picture, el('b', name), el('small', `${usage(image)}, ${megabytes(image.size)}`), actions);
      return item;
    };
    const draw = result => {
      if (result) ({ images } = result);
      const free = images.filter(unused);
      if (result) summary.textContent = tr`${images.length} image${images.length > 1 ? 's' : ''}, ${megabytes(result.used)} sur ${megabytes(result.quota)}.`;
      clean.textContent = tr`Supprimer les ${free.length} images inutilisées`;
      if (free.length === 1) clean.textContent = tr('Supprimer l’image inutilisée');
      clean.classList.toggle('hidden', !free.length);
      const shown = filter.control.value ? images.filter(image => !image.uses.length) : images;
      grid.replaceChildren(...shown.map(card));
      if (!shown.length) grid.append(el('li', tr('Aucune image.'), 'hint'));
    };
    filter.control.addEventListener('change', () => draw());
    clean.addEventListener('click', run(status, async () => {
      const free = images.filter(unused);
      if (!confirm(tr`Supprimer pour de bon ${free.length} image${free.length > 1 ? 's' : ''} (${megabytes(free.reduce((sum, image) => sum + image.size, 0))}) ? Les images de la partie, des sauvegardes et de la bibliothèque restent.`)) return;
      const { result } = await emit('images:delete');
      draw(result);
      status.textContent = tr`${result.removed} image${result.removed > 1 ? 's' : ''} supprimée${result.removed > 1 ? 's' : ''}, ${megabytes(result.freed)} libérés.`;
    }));
    const refresh = async () => draw((await emit('images:list')).result);
    add.control.addEventListener('change', run(status, async () => {
      if (!add.control.files[0]) return;
      status.textContent = tr('Envoi de l’image');
      await uploadImage(add.control.files[0], { maxSide: 2048 });
      add.control.value = '';
      await refresh();
      status.textContent = tr('Image ajoutée.');
    }));
    panel.replaceChildren(add.wrapper, filter.wrapper, summary, clean, grid);
    return refresh();
  };
})();
