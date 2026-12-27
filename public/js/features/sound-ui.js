'use strict';

// Musiques et bruitages. Le serveur dit ce qui joue et depuis quand ; chaque appareil règle son propre volume.
(() => {
  const { el, button, selectField, dialog, emit, run, megabytes } = window.VttUI;
  let state = { music: null, musicVolume: 60 };
  let clockGap = 0; // horloge du serveur moins celle de cet appareil

  // --- Réglage de cet appareil -----------------------------------------------------------
  const KEY = 'vtt-sound-device';
  let linked = false;
  function device() {
    // L'écran de table suit seulement le volume choisi par le MJ : il n'a pas de commandes.
    if (CURRENT_ROLE === 'screen') return { volume: 100, muted: false };
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* réglage illisible */ }
    // Le téléphone du MJ est une télécommande : muet tant qu'on ne lui demande pas de jouer.
    return { volume: Number.isFinite(saved.volume) ? saved.volume : 100, muted: saved.muted ?? linked };
  }
  function setDevice(next) {
    localStorage.setItem(KEY, JSON.stringify({ ...device(), ...next }));
    apply();
  }
  const audible = () => Boolean(CURRENT_ROOM && CURRENT_ROLE) && !device().muted && !state.elsewhere && (CURRENT_ROLE !== 'mj' || state.output !== 'screen');
  const level = value => (Math.max(0, Math.min(100, value)) / 100) ** 2; // l'oreille entend en puissance

  // --- Lecteur -------------------------------------------------------------------------------
  // Tout passe par Web Audio : sur iPhone, le volume d'une balise audio ne se règle pas.
  let audio = null;
  const player = new Audio();
  player.loop = true;
  player.preload = 'auto';
  function context() {
    if (audio) return audio;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    const ctx = new Context(), music = ctx.createGain(), effects = ctx.createGain();
    ctx.createMediaElementSource(player).connect(music);
    music.connect(ctx.destination);
    effects.connect(ctx.destination);
    ctx.addEventListener('statechange', () => unlock.classList.toggle('hidden', ctx.state === 'running' || !wantsSound()));
    audio = { ctx, music, effects };
    return audio;
  }
  // Les navigateurs refusent le son avant un premier geste sur la page.
  const unlock = button('Activer le son', () => wake());
  unlock.classList.add('btn-primary', 'sound-unlock', 'hidden');
  document.body.append(unlock);
  let missedEffect = false;
  const wantsSound = () => audible() && Boolean(state.music || missedEffect);
  async function wake() {
    if (!audio) return prime();
    if (audio.ctx.state === 'running' && (current || !state.music)) return;
    current = null; // reprendre au bon endroit
    const resumed = audio.ctx.resume();
    apply(); // dans le geste même : l'iPhone n'autorise la lecture qu'à ce moment
    try { await resumed; } catch { return; }
    missedEffect = false;
    unlock.classList.add('hidden');
  }
  /** Premier geste à la table : un silence débloque le lecteur pour les musiques à venir. */
  function prime() {
    if (!audible() || state.music || !context()) return;
    audio.ctx.resume().catch(() => {});
    const url = URL.createObjectURL(silent());
    player.src = url;
    player.play().then(() => { if (!current) player.pause(); }, () => {}).finally(() => URL.revokeObjectURL(url));
  }
  function silent() {
    const data = new DataView(new ArrayBuffer(844)), text = (at, value) => [...value].forEach((letter, i) => data.setUint8(at + i, letter.charCodeAt(0)));
    text(0, 'RIFF'); data.setUint32(4, 836, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true);
    data.setUint16(20, 1, true); data.setUint16(22, 1, true); data.setUint32(24, 8000, true); data.setUint32(28, 8000, true); data.setUint16(32, 1, true); data.setUint16(34, 8, true);
    text(36, 'data'); data.setUint32(40, 800, true);
    for (let i = 44; i < 844; i++) data.setUint8(i, 128);
    return new Blob([data], { type: 'audio/wav' });
  }
  for (const gesture of ['pointerup', 'keydown']) document.addEventListener(gesture, () => wake(), true);

  let current = null, unreadable = null;
  const position = () => {
    const elapsed = Math.max(0, (Date.now() + clockGap - state.music.startedAt) / 1000);
    return elapsed < 1.5 ? 0 : elapsed;
  };
  function start() {
    player.play().catch(error => { if (error.name === 'NotAllowedError') { current = null; unlock.classList.remove('hidden'); } });
  }
  player.addEventListener('loadedmetadata', () => {
    if (!state.music) return;
    if (Number.isFinite(player.duration) && player.duration > 0) player.currentTime = position() % player.duration;
    start();
  });
  player.addEventListener('error', () => {
    if (!player.getAttribute('src') || unreadable === state.music?.id) return;
    unreadable = state.music?.id;
    notify('La musique ne peut pas être lue sur cet appareil.');
  });
  function silence() {
    if (!current) return;
    current = null;
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  function apply() {
    const { volume } = device();
    if (!audible() && sounding.size) hush();
    if (audio) {
      audio.music.gain.value = level(volume) * level(state.musicVolume);
      audio.effects.gain.value = level(volume);
    }
    if (!state.music || !audible()) { silence(); if (!wantsSound()) unlock.classList.add('hidden'); return; }
    if (!context()) return;
    if (current === state.music.id) return;
    audio.music.gain.value = level(volume) * level(state.musicVolume);
    audio.effects.gain.value = level(volume);
    current = state.music.id;
    player.src = state.music.url;
    if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
    start();
    setTimeout(() => { if (audio.ctx.state !== 'running' && wantsSound()) unlock.classList.remove('hidden'); }, 400);
  }

  // --- Bruitages ---------------------------------------------------------------------------------
  const buffers = new Map(), sounding = new Set();
  let hushed = 0;
  async function bufferOf(url) {
    if (!buffers.has(url)) {
      const loading = fetch(url).then(response => { if (!response.ok) throw new Error('Son introuvable.'); return response.arrayBuffer(); }).then(data => audio.ctx.decodeAudioData(data));
      buffers.set(url, loading);
      loading.catch(() => buffers.delete(url));
      if (buffers.size > 24) buffers.delete(buffers.keys().next().value);
    }
    return buffers.get(url);
  }
  async function playEffect({ url, volume }) {
    if (!audible() || !context()) return;
    if (audio.ctx.state !== 'running') {
      audio.ctx.resume().catch(() => {});
      await new Promise(resolve => setTimeout(resolve, 300));
      // Plus tard, il n'aurait plus de sens : on propose seulement d'activer le son.
      if (audio.ctx.state !== 'running') { missedEffect = true; unlock.classList.remove('hidden'); return; }
    }
    const asked = hushed;
    try {
      const buffer = await bufferOf(url);
      if (asked !== hushed || !audible()) return;
      const source = audio.ctx.createBufferSource(), gain = audio.ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = level(volume);
      source.connect(gain).connect(audio.effects);
      sounding.add(source);
      source.addEventListener('ended', () => sounding.delete(source));
      audio.effects.gain.value = level(device().volume);
      source.start();
    } catch { notify('Un bruitage ne peut pas être lu sur cet appareil.'); }
  }
  function hush() {
    hushed++;
    for (const source of sounding) source.stop();
    sounding.clear();
  }
  socket.on('sound:effect', playEffect);
  socket.on('sound:hush', hush);
  socket.on('room:closed_by_mj', () => { state = { ...state, music: null }; silence(); hush(); });
  window.onSoundClock = serverTime => { if (Number.isFinite(serverTime)) clockGap = serverTime - Date.now(); };
  window.onSound = (next, isLinked) => {
    if (isLinked !== undefined) linked = isLinked;
    if (next) state = next;
    apply();
    for (const board of boards) board.isConnected ? board.refresh() : boards.delete(board);
  };
  /** Pour les tests et le diagnostic : ce que cet appareil fait entendre. */
  window.soundStatus = () => ({ music: Boolean(current) && !player.paused, position: player.currentTime, running: audio?.ctx.state === 'running', effects: sounding.size, volume: audio?.music.gain.value });

  // --- Son de cet appareil -------------------------------------------------------------------------
  const slider = (label, value, change) => {
    const wrapper = el('label', null, 'field sound-slider'), control = el('input'), shown = el('span', `${value} %`), head = el('span', label, 'label');
    shown.setAttribute('aria-hidden', 'true'); // le curseur annonce déjà sa valeur
    Object.assign(control, { type: 'range', min: 0, max: 100, step: 5, value });
    head.append(shown);
    control.addEventListener('input', () => { shown.textContent = `${control.value} %`; change(Number(control.value)); });
    wrapper.append(head, control);
    return { wrapper, control, set(next) { control.value = next; shown.textContent = `${next} %`; } };
  };
  const checkbox = (text, checked, change) => {
    const label = el('label', null, 'check'), box = el('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.addEventListener('change', () => change(box.checked));
    label.append(box, el('span', text));
    return label;
  };
  document.getElementById('btn-sound').addEventListener('click', () => {
    const d = dialog('Son de cet appareil');
    d.body.append(checkbox('Couper musiques et bruitages', device().muted, muted => setDevice({ muted })),
      slider('Volume', device().volume, volume => setDevice({ volume })).wrapper,
      checkbox('Signaux de tour et de ping', soundsEnabled(), on => localStorage.setItem('vtt-sounds', on ? 'on' : 'off')));
    const why = state.elsewhere ? 'L’écran de table est ouvert dans ce navigateur : c’est lui qui joue le son.'
      : CURRENT_ROLE === 'mj' && state.output === 'screen' ? 'Les sons sortent seulement sur l’écran de table.' : 'Ces réglages ne concernent que cet appareil.';
    d.body.append(el('p', why, 'hint'));
  });

  // --- Tableau du MJ ------------------------------------------------------------------------------------
  const boards = new Set();
  const send = (event, data) => emit(event, data).catch(error => notify(error.message));
  /** Une commande au plus tous les 150 ms pendant qu'on glisse, la dernière toujours envoyée. */
  function paced(action) {
    let timer = null, last;
    return value => { last = value; timer ||= setTimeout(() => { timer = null; action(last); }, 150); };
  }
  window.soundBoard = ({ prepare = true } = {}) => {
    const node = el('div', null, 'sound-board'), effects = el('div', null, 'sound-effects'), tracks = el('div', null, 'sound-tracks');
    const effectsTitle = el('h3', 'Bruitages'), tracksTitle = el('h3', 'Musiques'), empty = el('p', 'Aucun son pour l’instant.', 'hint'), warning = el('p', null, 'notice hidden');
    const quiet = button('Tout couper', () => send('sound:stop', { all: true }));
    const music = slider('Volume de la musique', state.musicVolume, paced(musicVolume => send('sound:configure', { musicVolume })));
    const effect = slider('Volume des bruitages', state.effectVolume ?? 80, paced(effectVolume => send('sound:configure', { effectVolume })));
    const output = el('div', null, 'segments');
    output.setAttribute('role', 'group');
    output.setAttribute('aria-label', 'Sortie du son');
    for (const [value, text] of [['all', 'Toute la table'], ['screen', 'Écran de table']]) {
      const choice = button(text, () => send('sound:configure', { output: value }));
      choice.dataset.output = value;
      output.append(choice);
    }
    const foot = el('div', null, 'actions');
    foot.append(quiet, ...(prepare ? [button('Préparer les sons', () => window.soundsUI())] : []));
    node.append(warning, empty, effectsTitle, effects, tracksTitle, tracks, foot, music.wrapper, effect.wrapper, el('span', 'Sortie', 'label'), output);

    let drawn = '';
    node.refresh = () => {
      const { list = [], music: playing } = state, screens = tableMembers.some(user => user.role === 'screen');
      if (document.activeElement !== music.control) music.set(state.musicVolume);
      if (document.activeElement !== effect.control) effect.set(state.effectVolume ?? 80);
      for (const choice of output.children) { const on = choice.dataset.output === state.output; choice.classList.toggle('is-active', on); choice.setAttribute('aria-pressed', String(on)); }
      const silent = state.output === 'screen' && !screens;
      warning.textContent = silent ? 'Aucun écran de table n’est ouvert : personne n’entend les sons.' : '';
      warning.classList.toggle('hidden', !silent);
      const signature = JSON.stringify([list, playing?.soundId]);
      if (signature === drawn) return;
      drawn = signature;
      const focused = node.contains(document.activeElement) && document.activeElement.dataset.sound;
      const of = kind => list.filter(sound => sound.kind === kind);
      const key = (sound, cls, act) => { const b = button(sound.name, act); b.className = `btn ${cls}`; b.dataset.sound = sound.id; return b; };
      effects.replaceChildren(...of('effect').map(sound => key(sound, 'sound-effect', () => send('sound:play', { soundId: sound.id }))));
      tracks.replaceChildren(...of('music').map(sound => {
        const on = playing?.soundId === sound.id;
        const track = key(sound, `sound-track${on ? ' is-playing' : ''}`, () => on ? send('sound:stop') : send('sound:play', { soundId: sound.id }));
        track.setAttribute('aria-pressed', String(on));
        track.insertAdjacentHTML('afterbegin', Icons.html(on ? 'stop' : 'play'));
        return track;
      }));
      effectsTitle.classList.toggle('hidden', !effects.children.length);
      tracksTitle.classList.toggle('hidden', !tracks.children.length);
      empty.classList.toggle('hidden', list.length > 0);
      if (focused) node.querySelector(`[data-sound="${focused}"]`)?.focus({ preventScroll: true });
    };
    boards.add(node);
    node.refresh();
    return node;
  };
  window.addEventListener('campaign-options', () => { for (const board of boards) if (board.isConnected) board.refresh(); });

  // --- Préparation ------------------------------------------------------------------------------------------
  /** Durée du fichier, lue par ce navigateur : un son qu'il ne sait pas lire est signalé avant l'envoi. */
  const durationOf = file => new Promise((resolve, reject) => {
    const probe = new Audio(), url = URL.createObjectURL(file);
    const done = action => { clearTimeout(timer); URL.revokeObjectURL(url); action(); };
    const timer = setTimeout(() => done(() => reject(new Error('fichier illisible'))), 10000);
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', () => done(() => resolve(probe.duration)));
    probe.addEventListener('error', () => done(() => reject(new Error('format non lu par ce navigateur'))));
    probe.src = url;
  });
  async function sendSound(file) {
    if (file.size > 30 * 1024 * 1024) throw new Error('30 Mo maximum');
    const duration = await durationOf(file), body = new FormData();
    body.append('file', file, 'son');
    const query = new URLSearchParams({ roomId: CURRENT_ROOM, name: file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 80) || 'Son', kind: duration < 20 ? 'effect' : 'music' });
    let response;
    try { response = await fetch(`/api/sounds?${query}`, { method: 'POST', body }); } catch { throw new Error('le serveur ne répond pas'); }
    const result = await response.json().catch(() => null);
    if (!result?.success) throw new Error(result?.error || 'envoi refusé');
  }
  window.soundsUI = () => {
    const d = dialog('Sons');
    d.box.classList.add('dialog-wide');
    const wide = !matchMedia('(max-width: 700px)').matches;
    const add = window.VttUI.field('Ajouter des musiques et des bruitages', 'file');
    Object.assign(add.control, { multiple: true, accept: 'audio/*,.mp3,.ogg,.wav,.m4a' });
    add.control.addEventListener('change', async () => {
      const files = [...add.control.files], problems = [];
      add.control.disabled = true;
      for (const [index, file] of files.entries()) {
        d.status.textContent = `Envoi ${index + 1} sur ${files.length} : ${file.name}`;
        try { await sendSound(file); } catch (error) { problems.push(`${file.name} : ${error.message}`); }
      }
      add.control.disabled = false;
      add.control.value = '';
      const sent = files.length - problems.length;
      d.status.textContent = [sent && `${sent} son${sent > 1 ? 's' : ''} ajouté${sent > 1 ? 's' : ''}.`, ...problems].filter(Boolean).join(' ');
    });
    const list = el('ul', null, 'dialog-list'), preview = new Audio();
    let listening = null;
    const stopPreview = () => { preview.pause(); if (listening) listening.textContent = 'Écouter'; listening = null; };
    preview.addEventListener('ended', stopPreview);
    d.box.addEventListener('close', stopPreview);
    const line = sound => {
      const row = el('li', null, 'dialog-row sound-line'), name = el('input', null, 'input');
      name.value = sound.name;
      name.maxLength = 80;
      name.setAttribute('aria-label', `Nom de ${sound.name}`);
      name.addEventListener('change', run(d.status, () => emit('sound:update', { soundId: sound.id, fields: { name: name.value } })));
      const kind = selectField('', [['effect', 'Bruitage'], ['music', 'Musique']]).control;
      kind.value = sound.kind;
      kind.setAttribute('aria-label', `Type de ${sound.name}`);
      kind.addEventListener('change', run(d.status, () => emit('sound:update', { soundId: sound.id, fields: { kind: kind.value } })));
      const listen = button('Écouter', () => {
        const again = listening === listen;
        stopPreview();
        if (again) return;
        preview.src = sound.url;
        preview.play().catch(() => { stopPreview(); d.status.textContent = 'Ce son ne peut pas être lu sur cet appareil.'; });
        listening = listen;
        listen.textContent = 'Arrêter';
      });
      listen.setAttribute('aria-label', `Écouter ${sound.name} sur cet appareil`);
      const remove = button('Supprimer', run(d.status, async () => { if (confirm(`Supprimer « ${sound.name} » ?`)) { stopPreview(); await emit('sound:delete', { soundId: sound.id }); } }));
      remove.setAttribute('aria-label', `Supprimer ${sound.name}`);
      remove.classList.add('btn-danger');
      row.append(name, kind, el('small', megabytes(sound.size)), listen, remove);
      return row;
    };
    const holder = el('section');
    let drawn = '';
    holder.refresh = () => {
      const signature = JSON.stringify(state.list);
      if (signature === drawn) return;
      drawn = signature;
      stopPreview();
      list.replaceChildren(...(state.list || []).map(line));
    };
    holder.append(list);
    boards.add(holder);
    d.body.append(add.wrapper, el('p', 'MP3 de préférence, lu par tous les téléphones. OGG, WAV et M4A sont acceptés. 30 Mo maximum par son. N’ajoutez que des sons que vous avez le droit d’utiliser.', 'hint'), holder);
    if (wide) d.body.append(window.soundBoard({ prepare: false }));
    holder.refresh();
  };
  const entry = button('Sons', () => window.soundsUI());
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === 'Bibliothèque').after(entry);
})();
