'use strict';

// Musiques et bruitages. Le serveur dit ce qui joue et depuis quand ; chaque appareil règle son propre volume.
(() => {
  const { el, button, selectField, dialog, emit, run, megabytes } = window.VttUI;
  let state = { music: null, musicVolume: 60, fade: 3 };
  let clockGap = 0; // horloge du serveur moins celle de cet appareil

  // --- Réglage de cet appareil -----------------------------------------------------------
  const KEY = 'vtt-sound-device';
  let linked = false;
  function device() {
    // L'écran de table suit seulement le volume choisi par le MJ : il n'a pas de commandes.
    if (CURRENT_ROLE === 'screen') return { volume: 100, muted: false, game: 100 };
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* réglage illisible */ }
    // Le téléphone du MJ est une télécommande : muet tant qu'on ne lui demande pas de jouer.
    return { volume: Number.isFinite(saved.volume) ? saved.volume : 100, muted: saved.muted ?? linked, game: Number.isFinite(saved.game) ? saved.game : 100 };
  }
  function setDevice(next) {
    localStorage.setItem(KEY, JSON.stringify({ ...device(), ...next }));
    apply();
  }
  let trial = false; // bac à sable de l'accueil : des sons, sans table
  const audible = () => (trial || Boolean(CURRENT_ROOM && CURRENT_ROLE)) && !device().muted && !state.elsewhere && !state.quiet && (CURRENT_ROLE !== 'mj' || state.output !== 'screen');
  const level = value => (Math.max(0, Math.min(100, value)) / 100) ** 2; // l'oreille entend en puissance

  // --- Lecteur -------------------------------------------------------------------------------
  // Tout passe par Web Audio : sur iPhone, le volume d'une balise audio ne se règle pas.
  let audio = null;
  // Deux platines : pendant un fondu, l'une s'efface et l'autre monte.
  const decks = [new Audio(), new Audio()].map(player => { player.preload = 'auto'; return { player, gain: null, ready: false, stopping: null }; });
  let live = decks[0];
  function context() {
    if (audio) return audio;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    const ctx = new Context(), music = ctx.createGain(), effects = ctx.createGain();
    for (const deck of decks) ctx.createMediaElementSource(deck.player).connect(deck.gain = ctx.createGain()).connect(music);
    music.connect(ctx.destination);
    effects.connect(ctx.destination);
    ctx.addEventListener('statechange', () => unlock.classList.toggle('hidden', ctx.state === 'running' || !wantsSound()));
    audio = { ctx, music, effects };
    return audio;
  }
  // Les navigateurs refusent le son avant un premier geste sur la page.
  const unlock = button(tr('Activer le son'), () => wake());
  unlock.classList.add('btn-primary', 'sound-unlock', 'hidden');
  document.body.append(unlock);
  let missedEffect = false;
  const wantsSound = () => audible() && Boolean(state.music || missedEffect);
  async function wake() {
    if (!audio) return prime();
    if (audible()) decks.filter(deck => !deck.ready && deck !== live).forEach(ready);
    if (audio.ctx.state === 'running' && (current || !state.music)) return;
    current = null; // reprendre au bon endroit
    const resumed = audio.ctx.resume();
    apply(); // dans le geste même : l'iPhone n'autorise la lecture qu'à ce moment
    try { await resumed; } catch { return; }
    missedEffect = false;
    unlock.classList.add('hidden');
  }
  /** Premier geste à la table : un silence débloque les lecteurs pour les musiques à venir. */
  function prime() {
    if (!audible() || state.music || !context()) return;
    audio.ctx.resume().catch(() => {});
    decks.forEach(ready);
  }
  function ready(deck) {
    const { player } = deck, url = URL.createObjectURL(silent());
    deck.ready = true;
    player.src = url;
    player.play().then(() => { if (player.src === url) player.pause(); }, () => { if (player.src === url) deck.ready = false; }).finally(() => URL.revokeObjectURL(url));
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
  const playing = deck => deck === live && current && deck.player.dataset.music === current;
  function start(deck) {
    deck.player.play().then(() => { deck.ready = true; }, error => { if (error.name === 'NotAllowedError' && playing(deck)) { current = null; unlock.classList.remove('hidden'); } });
  }
  for (const deck of decks) {
    const { player } = deck;
    player.addEventListener('loadedmetadata', () => {
      if (!playing(deck) || !state.music) return;
      const at = position();
      if (Number.isFinite(player.duration) && player.duration > 0) {
        if (!player.loop && at >= player.duration) return; // terminée : la suivante arrive
        player.currentTime = at % player.duration;
      }
      start(deck);
    });
    player.addEventListener('error', () => {
      if (!playing(deck) || unreadable === state.music?.id) return;
      unreadable = state.music?.id;
      notify(tr('La musique ne peut pas être lue sur cet appareil.'));
    });
  }
  function clear(deck) {
    clearTimeout(deck.stopping);
    deck.stopping = null;
    if (!deck.player.dataset.music) return;
    delete deck.player.dataset.music;
    deck.player.pause();
    deck.player.removeAttribute('src');
    deck.player.load();
  }
  /** Mène une platine à ce niveau, à puissance constante pour que la somme des deux ne creuse pas. */
  function ramp(deck, to, seconds) {
    const { gain } = deck.gain, now = audio.ctx.currentTime, from = gain.value;
    gain.cancelScheduledValues(now);
    if (!(seconds > 0)) { gain.setValueAtTime(to, now); return; }
    gain.setValueCurveAtTime(Float32Array.from({ length: 33 }, (_, i) => { const x = i / 32 * Math.PI / 2; return from + (to - from) * (to > from ? Math.sin(x) : 1 - Math.cos(x)); }), now, seconds);
  }
  function fadeOut(deck, seconds) {
    if (!deck.player.dataset.music || deck.stopping) return;
    ramp(deck, 0, seconds);
    deck.stopping = setTimeout(() => clear(deck), seconds * 1000 + 60);
  }
  /** Arrête la musique : aussitôt, ou en l'effaçant. */
  function silence(seconds = 0) {
    current = null;
    if (seconds > 0 && audio) decks.forEach(deck => fadeOut(deck, seconds));
    else decks.forEach(clear);
  }
  /** Pose la musique de la table sur la platine libre ; celle qui jouait s'efface quand la nouvelle démarre vraiment. */
  function change(music) {
    const before = live.player.dataset.music && !live.stopping && !live.player.paused ? live : null;
    const deck = before ? decks.find(item => item !== before) : live, { player } = deck;
    clear(deck);
    live = deck;
    current = music.id;
    player.dataset.music = music.id;
    player.loop = music.loop !== false;
    const fade = before ? state.fade || 0 : 0;
    ramp(deck, before && fade ? 0 : 1, 0);
    player.src = music.url;
    if (before) {
      let done = false;
      const cross = () => {
        if (done) return;
        done = true;
        if (current === music.id) ramp(deck, 1, fade);
        fadeOut(before, fade);
      };
      player.addEventListener('playing', cross, { once: true });
      setTimeout(cross, 4000); // fichier lent ou illisible : l'ancienne musique s'arrête quand même
    }
    start(deck);
  }
  function apply() {
    const { volume } = device();
    if (!audible() && sounding.size) hush();
    if (audio) {
      audio.music.gain.value = level(volume) * level(state.musicVolume);
      audio.effects.gain.value = level(volume);
    }
    if (!state.music || !audible()) { if (current || !audible()) silence(audible() ? state.fade : 0); if (!wantsSound()) unlock.classList.add('hidden'); return; }
    if (!context()) return;
    if (current === state.music.id) { live.player.loop = state.music.loop !== false; return; }
    audio.music.gain.value = level(volume) * level(state.musicVolume);
    audio.effects.gain.value = level(volume);
    if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
    change(state.music);
    setTimeout(() => { if (audio.ctx.state !== 'running' && wantsSound()) unlock.classList.remove('hidden'); }, 400);
  }

  // --- Bruitages ---------------------------------------------------------------------------------
  const buffers = new Map(), sounding = new Set();
  let hushed = 0;
  async function bufferOf(url) {
    if (!buffers.has(url)) {
      const loading = fetch(url).then(response => { if (!response.ok) throw new Error(tr('Son introuvable.')); return response.arrayBuffer(); }).then(data => audio.ctx.decodeAudioData(data));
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
    } catch { notify(tr('Un bruitage ne peut pas être lu sur cet appareil.')); }
  }
  function hush() {
    hushed++;
    for (const source of sounding) source.stop();
    sounding.clear();
  }
  socket.on('sound:effect', playEffect);
  socket.on('sound:hush', () => { hush(); silence(); });
  /** Signal d'un moment fort, fabriqué ici : aucun fichier à fournir. */
  window.soundMoment = kind => {
    if (!audible() || !context() || audio.ctx.state !== 'running') return;
    const { ctx } = audio, at = ctx.currentTime + 0.02, loud = level(state.effectVolume ?? 80);
    audio.effects.gain.value = level(device().volume);
    const note = (type, from, to, start, length, volume) => {
      const source = ctx.createOscillator(), gain = ctx.createGain();
      source.type = type;
      source.frequency.setValueAtTime(from, at + start);
      source.frequency.exponentialRampToValueAtTime(to, at + start + length);
      gain.gain.setValueAtTime(0.0001, at + start);
      gain.gain.exponentialRampToValueAtTime(volume * loud + 0.0001, at + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + start + length);
      source.connect(gain).connect(audio.effects);
      sounding.add(source);
      source.addEventListener('ended', () => sounding.delete(source));
      source.start(at + start);
      source.stop(at + start + length + 0.05);
    };
    if (kind === 'critical') [523, 659, 784, 1047].forEach((hertz, i) => { note('triangle', hertz, hertz, i * 0.09, 1.1, 0.35); note('sine', hertz * 2, hertz * 2, i * 0.09, 0.7, 0.12); });
    else { note('sine', 130, 38, 0, 1.3, 0.9); note('triangle', 98, 92, 0.25, 1.9, 0.35); note('triangle', 117, 110, 0.25, 1.9, 0.3); }
  };
  const STRIKES = { stone: [190, 900, 0.09], ember: [150, 700, 0.11], frost: [620, 3200, 0.14], storm: [240, 1700, 0.1], thorn: [130, 520, 0.08],
    bone: [410, 2100, 0.05], glass: [940, 4600, 0.2], forge: [330, 2600, 0.26], wood: [175, 760, 0.06], pearl: [560, 2900, 0.08] };
  /** Sol : part du volume, part de l'éclat. Le feutre étouffe, la pierre claque. */
  const GROUNDS = { felt: [0.55, 0.45], chart: [0.7, 0.7], deck: [0.95, 0.75], slab: [1.05, 1.15], altar: [1.05, 1.1] };
  let lastStrike = 0, grit = null;
  /** Choc d'un dé : un claquement bref, plus sourd ou plus cristallin selon sa matière et le plateau. */
  window.soundImpact = (element, speed, together, tray) => {
    if (!audible() || !audio || audio.ctx.state !== 'running') return;
    const [soft, dull] = GROUNDS[tray] || [1, 1];
    const { ctx } = audio, at = ctx.currentTime, loud = level(state.effectVolume ?? 80) * Math.min(1, speed / 22) ** 1.3 * (together ? 1 : soft);
    if (at - lastStrike < 0.022 || loud < 0.01) return;
    lastStrike = at;
    audio.effects.gain.value = level(device().volume);
    if (!grit) { grit = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate); const data = grit.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }
    const [tone, bright, tail] = STRIKES[element] || STRIKES.stone, sway = 0.85 + Math.random() * 0.3;
    const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), snap = ctx.createGain(), body = ctx.createOscillator(), ring = ctx.createGain();
    noise.buffer = grit;
    Object.assign(filter, { type: 'bandpass' });
    filter.frequency.value = bright * sway * (together ? 1.7 : dull);
    filter.Q.value = 1.1;
    snap.gain.setValueAtTime(loud * 1.4, at);
    snap.gain.exponentialRampToValueAtTime(0.0001, at + 0.05 + tail * 0.4);
    body.type = ['frost', 'glass', 'forge', 'pearl'].includes(element) ? 'sine' : 'triangle';
    body.frequency.setValueAtTime(tone * sway * (together ? 1.5 : 1), at);
    body.frequency.exponentialRampToValueAtTime(tone * sway * 0.6, at + tail);
    ring.gain.setValueAtTime(loud * 0.7, at);
    ring.gain.exponentialRampToValueAtTime(0.0001, at + tail);
    noise.connect(filter).connect(snap).connect(audio.effects);
    body.connect(ring).connect(audio.effects);
    noise.start(at); noise.stop(at + 0.2);
    body.start(at); body.stop(at + tail + 0.02);
  };
  /** Souffle filtré ou note, fabriqués ici. `noise` et `tone` : fréquence de départ et d'arrivée. */
  function synth({ noise, tone, type = 'sine', q = 1, start = 0, length, volume, rise = 0.02 }) {
    const { ctx } = audio, at = ctx.currentTime + 0.01 + start, gain = ctx.createGain();
    let source, pitch, last = null;
    if (noise) {
      if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const data = hiss.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }
      source = ctx.createBufferSource();
      Object.assign(source, { buffer: hiss, loop: true });
      last = ctx.createBiquadFilter();
      last.type = 'bandpass';
      last.Q.value = q;
      pitch = last.frequency;
      source.connect(last);
    } else { source = ctx.createOscillator(); source.type = type; pitch = source.frequency; }
    const [from, to] = noise || tone;
    pitch.setValueAtTime(from, at);
    pitch.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume + 0.0001, at + Math.min(rise, length / 2));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    (last || source).connect(gain).connect(audio.effects);
    sounding.add(source);
    source.addEventListener('ended', () => sounding.delete(source));
    source.start(at);
    source.stop(at + length + 0.05);
  }
  let hiss = null;
  /** Volume des sons fabriqués ici pour les sorts, les coups et les portes, réglable sur chaque appareil. */
  const gameLevel = () => level(state.effectVolume ?? 80) * level(device().game);
  let recent = [];
  /** Plusieurs sons rapprochés baissent chacun : une salve ne couvre pas la conversation. */
  function crowd() {
    const now = performance.now();
    recent = recent.filter(at => now - at < 350);
    recent.push(now);
    return 1 / Math.sqrt(recent.length);
  }
  /** Un son ne part que si l'appareil a déjà le droit d'en jouer. */
  const canSynth = () => audible() && Boolean(context()) && audio.ctx.state === 'running';
  // Voix de chaque matière : souffle, puis note.
  const VOICES = {
    none: [[600, 1400], [392, 523], 'sine'], fire: [[300, 900], [110, 70], 'sawtooth'], ice: [[2600, 5200], [1320, 1760], 'sine'], lightning: [[1800, 5000], [90, 45], 'square'],
    brambles: [[500, 1300], [150, 110], 'triangle'], stone: [[160, 90], [80, 45], 'triangle'], water: [[500, 1100], [300, 180], 'sine'], wind: [[400, 1600], [220, 330], 'sine'],
    light: [[1500, 3800], [660, 990], 'sine'], shadow: [[260, 120], [98, 73], 'triangle'], poison: [[700, 380], [180, 130], 'triangle'], blood: [[420, 200], [120, 80], 'sine'], arcane: [[800, 2200], [440, 660], 'triangle'],
    force: [[1200, 3000], [294, 588], 'triangle'], thunder: [[240, 60], [70, 38], 'sawtooth'], mind: [[900, 1900], [370, 554], 'sine'], spirit: [[380, 900], [196, 147], 'sine'], web: [[2200, 900], [130, 98], 'triangle'],
    tentacles: [[320, 140], [92, 62], 'sine'], insects: [[3400, 4300], [172, 208], 'sawtooth'], crystal: [[3600, 6200], [1046, 1175], 'triangle'], sand: [[2600, 1500], [140, 104], 'sine'],
    mist: [[520, 300], [247, 220], 'sine'], music: [[1100, 1700], [523, 440], 'triangle'], metal: [[4200, 7000], [740, 698], 'square']
  };
  const CLOSINGS = {
    explosion: { noise: [420, 60], length: 1, volume: 1.5, q: 0.5 }, wave: { noise: [200, 1500], length: 0.7, volume: 0.6, rise: 0.2 }, heal: { tone: [660, 990], length: 0.9, volume: 0.35 }, bind: { tone: [240, 120], type: 'square', length: 0.35, volume: 0.18 },
    summon: { tone: [110, 440], type: 'triangle', length: 0.9, volume: 0.5, rise: 0.4 }, vanish: { tone: [990, 160], length: 0.6, volume: 0.3 }, mark: { noise: [900, 300], length: 0.5, volume: 0.4 },
    bless: { tone: [523, 1047], length: 1.2, volume: 0.35, rise: 0.25 }, shatter: { noise: [5200, 1400], length: 0.5, volume: 0.8, q: 2, rise: 0.005 }, target: { tone: [330, 247], type: 'triangle', length: 0.5, volume: 0.45 },
    pull: { noise: [1500, 70], length: 1.2, volume: 0.9, rise: 0.6 }, ash: { noise: [3200, 700], length: 1.4, volume: 0.4, rise: 0.15 },
    freeze: { noise: [3000, 6800], length: 0.8, volume: 0.6, q: 3, rise: 0.02 }, petrify: { noise: [150, 70], length: 1.1, volume: 1.2, rise: 0.05 }, sleep: { tone: [330, 220], length: 1.6, volume: 0.3, rise: 0.5 },
    dazzle: { tone: [880, 1320], length: 1, volume: 0.3, rise: 0.08 }, corrupt: { tone: [110, 58], type: 'sawtooth', length: 1.2, volume: 0.16, rise: 0.3 }, slash: { noise: [6500, 1800], length: 0.35, volume: 0.7, q: 2, rise: 0.01 }
  };
  /** Sons des sorts hors d'une table. À appeler dans un geste ; `muted` règle le son de cet appareil. */
  window.trySounds = (on, muted) => {
    trial = on;
    if (muted !== undefined) setDevice({ muted });
    if (audible() && context()) audio.ctx.resume().catch(() => {});
    return !device().muted;
  };
  /** Son d'un sort sans fichier du MJ. */
  window.soundSpell = cast => {
    if (!canSynth()) return;
    const { matter, ending, from, to, seed = 0 } = cast, { gather, contact, last } = window.SpellFx.rhythm(cast);
    // Le timbre varie un peu d'un lancer à l'autre, de la même façon sur tous les écrans.
    const sway = 0.94 + (seed % 13) / 100, tuned = pair => pair.map(hertz => hertz * sway);
    const loud = gameLevel() * crowd(), [noise, tone, type] = VOICES[matter] || VOICES.none, wait = from ? gather : 0;
    audio.effects.gain.value = level(device().volume);
    if (from) synth({ noise: tuned([noise[0] * 0.6, noise[0]]), length: Math.max(0.2, gather + 0.05), volume: 0.35 * loud, rise: gather * 0.8 });
    if (!to) return; // cible hors de vue : seulement l'incantation
    synth({ noise: tuned(noise), start: wait, length: 0.8, volume: 0.8 * loud, rise: 0.04 });
    synth({ tone: tuned(tone), type, start: wait, length: 0.9, volume: (type === 'square' || type === 'sawtooth' ? 0.16 : 0.42) * loud });
    const closing = CLOSINGS[ending];
    // Le contact s'entend quand il se voit ; un effet final proche le remplace.
    if (contact > gather + 0.05 && !(closing && !cast.stays && last - contact < 0.15)) synth({ noise: tuned([noise[1] * 0.7, noise[0] * 0.45]), start: contact, length: 0.16, volume: 0.45 * loud, rise: 0.004 });
    if (closing && !cast.stays) synth({ ...closing, start: last, volume: closing.volume * loud });
  };
  /** Fin d'un sort posé : seulement son effet final. */
  window.soundSpellEnd = ({ ending }) => {
    const closing = CLOSINGS[ending];
    if (!closing || !canSynth()) return;
    audio.effects.gain.value = level(device().volume);
    synth({ ...closing, volume: closing.volume * gameLevel() * crowd() });
  };
  // Boss : quelques bruits par attaque, jamais pour un boss que l'on ne voit pas.
  const ROARS = {
    hit_bite: [{ noise: [900, 300], start: 0.3, length: 0.12, volume: 0.7, rise: 0.003 }, { tone: [150, 70], type: 'sawtooth', length: 0.4, volume: 0.12, rise: 0.12 }, { noise: [2200, 900], start: 0.4, length: 0.08, volume: 0.6, rise: 0.002 }],
    hit_blade: [{ noise: [3400, 900], start: 0.22, length: 0.24, volume: 0.7, rise: 0.03 }, { tone: [880, 660], start: 0.4, length: 0.12, volume: 0.12 }],
    hit_blunt: [{ noise: [300, 900], length: 0.36, volume: 0.3, rise: 0.25 }, { tone: [125, 44], type: 'triangle', start: 0.4, length: 0.32, volume: 0.9, rise: 0.003 }, { noise: [600, 160], start: 0.4, length: 0.2, volume: 0.7, rise: 0.004 }],
    hit_point: [{ noise: [1500, 4200], start: 0.1, length: 0.3, volume: 0.4, rise: 0.22 }, { tone: [260, 120], type: 'triangle', start: 0.4, length: 0.1, volume: 0.5, rise: 0.003 }],
    hit_soft: [{ noise: [260, 620], start: 0.05, length: 0.5, volume: 0.7, q: 1.6, rise: 0.2 }, { tone: [92, 60], type: 'triangle', start: 0.38, length: 0.3, volume: 0.5, rise: 0.02 }],
    hit_magic: [{ tone: [392, 784], start: 0.05, length: 0.38, volume: 0.25, rise: 0.15 }, { noise: [2600, 700], start: 0.4, length: 0.35, volume: 0.5, rise: 0.004 }, { tone: [587, 294], start: 0.42, length: 0.4, volume: 0.25 }],
    hit_swarm: [{ noise: [3000, 3900], length: 0.9, volume: 0.35, q: 5, rise: 0.25 }, { tone: [210, 240], type: 'sawtooth', length: 0.8, volume: 0.05, rise: 0.2 }],
    hit_breath: [{ noise: [260, 760], length: 1.1, volume: 0.9, q: 0.6, rise: 0.22 }, { tone: [96, 58], type: 'sawtooth', length: 0.9, volume: 0.14, rise: 0.2 }],
    hit_roar: [{ tone: [140, 62], type: 'sawtooth', length: 1, volume: 0.24, rise: 0.12 }, { noise: [420, 180], length: 1, volume: 0.7, q: 1.2, rise: 0.1 }],
    hit_wave: [{ tone: [70, 34], type: 'triangle', start: 0.12, length: 0.7, volume: 0.9, rise: 0.01 }, { noise: [800, 180], start: 0.12, length: 0.7, volume: 0.7, q: 0.6, rise: 0.02 }],
    charging: [{ tone: [196, 294], type: 'triangle', length: 0.5, volume: 0.35, rise: 0.2 }, { tone: [294, 440], type: 'triangle', start: 0.3, length: 0.5, volume: 0.3, rise: 0.15 }],
    dragon_claw: [{ noise: [3200, 700], start: 0.16, length: 0.22, volume: 0.8, rise: 0.02 }, { tone: [190, 70], type: 'triangle', start: 0.2, length: 0.2, volume: 0.4 }],
    dragon_breath: [{ noise: [240, 700], length: 1.3, volume: 1, q: 0.6, rise: 0.25 }, { tone: [84, 52], type: 'sawtooth', length: 1.2, volume: 0.18, rise: 0.2 }],
    dragon_tail: [{ noise: [380, 1500], length: 0.3, volume: 0.7, rise: 0.14 }, { tone: [110, 48], type: 'triangle', start: 0.3, length: 0.3, volume: 0.7, rise: 0.004 }],
    dragon_dive: [{ noise: [260, 1900], length: 0.8, volume: 0.9, q: 0.8, rise: 0.4 }, { noise: [900, 220], start: 0.6, length: 0.5, volume: 0.5 }],
    dragon_inferno: [{ tone: [46, 92], type: 'sawtooth', length: 0.5, volume: 0.2, rise: 0.4 }, { noise: [160, 900], start: 0.3, length: 1.7, volume: 1.1, q: 0.5, rise: 0.3 }, { tone: [70, 38], type: 'triangle', start: 0.35, length: 1.3, volume: 0.7 }],
    golem_fist: [{ tone: [120, 40], type: 'triangle', start: 0.2, length: 0.35, volume: 0.9, rise: 0.003 }, { noise: [700, 180], start: 0.2, length: 0.25, volume: 0.8, rise: 0.004 }],
    golem_slam: [{ tone: [90, 34], type: 'triangle', start: 0.15, length: 0.6, volume: 1, rise: 0.004 }, { noise: [420, 120], start: 0.15, length: 1, volume: 0.9, q: 0.6, rise: 0.01 }],
    golem_rebuttal: [{ tone: [523, 784], length: 0.25, volume: 0.4 }, { tone: [784, 392], start: 0.22, length: 0.5, volume: 0.35 }],
    golem_cross: [{ noise: [1300, 240], length: 0.6, volume: 0.8, q: 1.4, rise: 0.01 }, { tone: [80, 36], type: 'triangle', length: 0.8, volume: 0.9, rise: 0.004 }],
    golem_ring: [{ tone: [38, 74], type: 'triangle', length: 1.3, volume: 1, rise: 0.3 }, { noise: [130, 380], length: 1.4, volume: 0.9, q: 0.6, rise: 0.35 }],
    plant_whip: [{ noise: [500, 3000], length: 0.2, volume: 0.5, rise: 0.16 }, { noise: [3600, 900], start: 0.25, length: 0.1, volume: 0.9, rise: 0.002 }],
    plant_seed: [{ tone: [330, 196], type: 'triangle', start: 0.32, length: 0.16, volume: 0.4, rise: 0.01 }, { tone: [294, 165], type: 'triangle', start: 0.46, length: 0.18, volume: 0.4, rise: 0.01 }, { noise: [500, 900], start: 0.45, length: 0.5, volume: 0.25, q: 2, rise: 0.2 }],
    plant_thorns: [{ noise: [240, 900], length: 0.8, volume: 0.9, q: 1.2, rise: 0.12 }, { noise: [1700, 700], start: 0.2, length: 0.12, volume: 0.6, rise: 0.003 }, { noise: [1900, 800], start: 0.36, length: 0.12, volume: 0.6, rise: 0.003 }, { noise: [2200, 900], start: 0.52, length: 0.14, volume: 0.6, rise: 0.003 }],
    plant_bloom: [{ tone: [130, 330], type: 'triangle', length: 0.26, volume: 0.4, rise: 0.2 }, { noise: [1300, 300], start: 0.24, length: 0.7, volume: 0.9, q: 0.8, rise: 0.006 }, { tone: [98, 62], type: 'triangle', start: 0.24, length: 0.4, volume: 0.6, rise: 0.004 }],
    plant_hedge: [{ noise: [180, 1100], length: 1, volume: 1, q: 0.8, rise: 0.3 }, { tone: [58, 110], type: 'sawtooth', length: 0.9, volume: 0.14, rise: 0.25 }, { noise: [900, 240], start: 0.95, length: 0.5, volume: 0.45 }],
    plant_reaction: [{ noise: [300, 1300], length: 0.24, volume: 0.6, rise: 0.18 }, { tone: [165, 62], type: 'triangle', start: 0.24, length: 0.22, volume: 0.8, rise: 0.003 }],
    lich_bolt: [{ tone: [1175, 392], start: 0.1, length: 0.24, volume: 0.25, rise: 0.02 }, { noise: [900, 200], start: 0.3, length: 0.3, volume: 0.7, rise: 0.003 }],
    lich_clock: [...[0.05, 0.22, 0.38, 0.52, 0.64].map(start => ({ tone: [1568, 1318], start, length: 0.05, volume: 0.3, rise: 0.002 })), { noise: [200, 1500], start: 0.62, length: 0.5, volume: 1, q: 0.7, rise: 0.3 }, { tone: [52, 104], type: 'triangle', start: 0.7, length: 0.5, volume: 0.9, rise: 0.2 }],
    lich_arc: [{ noise: [700, 3200], length: 0.42, volume: 0.6, rise: 0.36 }, { tone: [698, 1047], start: 0.4, length: 0.4, volume: 0.3, rise: 0.003 }, { tone: [82, 41], type: 'triangle', start: 0.42, length: 0.6, volume: 0.9, rise: 0.004 }],
    lich_collapse: [{ tone: [392, 98], type: 'triangle', length: 1.2, volume: 0.4, rise: 0.2 }, { noise: [2600, 160], start: 0.15, length: 1.1, volume: 0.8, q: 0.8, rise: 0.25 }, { tone: [49, 44], start: 0.85, length: 0.6, volume: 0.9, rise: 0.01 }],
    lich_echo: [{ tone: [880, 659], length: 0.5, volume: 0.18, rise: 0.25 }, { tone: [659, 440], start: 0.38, length: 0.6, volume: 0.22, rise: 0.01 }, { noise: [1700, 500], start: 0.4, length: 0.45, volume: 0.4, rise: 0.01 }],
    lich_reaction: [{ tone: [523, 1047], length: 0.18, volume: 0.25, rise: 0.15 }, { noise: [3600, 900], start: 0.32, length: 0.2, volume: 0.7, rise: 0.003 }, { tone: [784, 330], start: 0.33, length: 0.3, volume: 0.25 }],
    roncevieille: [{ noise: [160, 900], length: 1.1, volume: 0.9, q: 0.8, rise: 0.35 }, { tone: [73, 147], type: 'sawtooth', length: 0.9, volume: 0.18, rise: 0.3 }],
    liche: [{ tone: [196, 392], type: 'triangle', length: 1, volume: 0.4, rise: 0.3 }, ...[0.2, 0.45, 0.65, 0.8].map(start => ({ tone: [1568, 1175], start, length: 0.06, volume: 0.28, rise: 0.002 })), { tone: [65, 49], start: 0.85, length: 0.7, volume: 0.8, rise: 0.01 }],
    minotaur_axe: [{ noise: [700, 3200], length: 0.24, volume: 0.6, rise: 0.18 }, { tone: [1320, 990], start: 0.26, length: 0.3, volume: 0.2, rise: 0.002 }, { tone: [140, 60], type: 'triangle', start: 0.26, length: 0.22, volume: 0.6, rise: 0.003 }],
    minotaur_charge: [...[0.12, 0.27, 0.4, 0.51, 0.6, 0.67].map(start => ({ tone: [120, 58], type: 'triangle', start, length: 0.09, volume: 0.55, rise: 0.003 })), { noise: [200, 900], length: 0.72, volume: 0.6, q: 0.7, rise: 0.5 }, { tone: [82, 32], type: 'triangle', start: 0.72, length: 0.6, volume: 1, rise: 0.003 }, { noise: [800, 160], start: 0.72, length: 0.45, volume: 0.9, rise: 0.003 }],
    minotaur_rebuff: [{ noise: [400, 1600], length: 0.18, volume: 0.4, rise: 0.14 }, { tone: [240, 88], type: 'triangle', start: 0.2, length: 0.16, volume: 0.7, rise: 0.003 }],
    minotaur_sweep: [{ noise: [420, 3400], start: 0.08, length: 0.42, volume: 0.9, q: 0.9, rise: 0.2 }, { tone: [990, 660], start: 0.3, length: 0.4, volume: 0.14, rise: 0.05 }, { tone: [96, 48], type: 'triangle', start: 0.14, length: 0.4, volume: 0.6, rise: 0.02 }],
    minotaur_crack: [{ tone: [92, 36], type: 'triangle', start: 0.14, length: 0.4, volume: 0.9, rise: 0.003 }, { noise: [1500, 260], start: 0.14, length: 0.7, volume: 0.8, q: 1.5, rise: 0.01 }, { noise: [300, 110], start: 0.4, length: 0.9, volume: 0.5, rise: 0.1 }],
    hydra_body: [{ tone: [110, 42], type: 'triangle', start: 0.24, length: 0.35, volume: 0.9, rise: 0.003 }, { noise: [500, 1900], start: 0.24, length: 0.5, volume: 0.7, q: 0.6, rise: 0.02 }],
    hydra_bite: [{ noise: [300, 1300], length: 0.26, volume: 0.5, rise: 0.2 }, { noise: [2600, 1000], start: 0.3, length: 0.08, volume: 0.9, rise: 0.002 }, { tone: [170, 80], type: 'triangle', start: 0.3, length: 0.14, volume: 0.6, rise: 0.003 }],
    hydra_venom: [{ noise: [3600, 1500], length: 0.9, volume: 0.6, q: 1.8, rise: 0.12 }, { noise: [700, 1300], start: 0.4, length: 0.8, volume: 0.35, q: 4, rise: 0.2 }],
    hydra_sweep: [{ noise: [300, 1700], length: 0.36, volume: 0.8, rise: 0.16 }, { noise: [1400, 2600], start: 0.3, length: 0.4, volume: 0.4, rise: 0.05 }, { tone: [120, 54], type: 'triangle', start: 0.28, length: 0.25, volume: 0.6, rise: 0.004 }],
    hydra_triple: [...[0.4, 0.53, 0.66].flatMap(start => [{ noise: [2700, 900], start, length: 0.08, volume: 0.7, rise: 0.002 }, { tone: [160, 74], type: 'triangle', start, length: 0.13, volume: 0.5, rise: 0.003 }]), { noise: [260, 1100], length: 0.4, volume: 0.5, rise: 0.3 }],
    hydra_flood: [{ noise: [180, 1300], length: 1.4, volume: 1, q: 0.5, rise: 0.4 }, { noise: [1800, 3200], start: 0.4, length: 1, volume: 0.35, q: 0.8, rise: 0.4 }, { tone: [58, 40], type: 'triangle', length: 1.2, volume: 0.6, rise: 0.3 }],
    brisefer: [{ tone: [150, 72], type: 'sawtooth', length: 0.9, volume: 0.2, rise: 0.15 }, { noise: [900, 400], length: 0.5, volume: 0.6, q: 1.4, rise: 0.1 }, ...[0.2, 0.42, 0.64].map(start => ({ tone: [96, 40], type: 'triangle', start, length: 0.2, volume: 0.7, rise: 0.003 }))],
    hydre: [...[196, 165, 131].map((pitch, i) => ({ tone: [pitch, pitch * 0.55], type: 'sawtooth', start: i * 0.14, length: 0.8, volume: 0.12, rise: 0.1 })), { noise: [260, 1300], length: 1.2, volume: 0.8, q: 0.6, rise: 0.3 }],
    post_broken: [{ noise: [2400, 400], start: 0.72, length: 0.22, volume: 0.9, q: 1.2, rise: 0.002 }, { tone: [230, 90], type: 'triangle', start: 0.72, length: 0.18, volume: 0.6, rise: 0.003 }, { noise: [1300, 500], start: 0.86, length: 0.2, volume: 0.4, rise: 0.003 }],
    head_cut: [{ noise: [3400, 800], length: 0.14, volume: 0.8, rise: 0.01 }, { tone: [330, 110], type: 'sawtooth', start: 0.1, length: 0.4, volume: 0.12, rise: 0.02 }],
    head_sealed: [{ noise: [2600, 900], length: 0.35, volume: 0.4, q: 2, rise: 0.05 }, { tone: [392, 523], start: 0.22, length: 0.35, volume: 0.25, rise: 0.02 }],
    head_grown: [{ noise: [240, 900], length: 0.5, volume: 0.6, q: 2.5, rise: 0.3 }, { tone: [98, 196], type: 'sawtooth', start: 0.15, length: 0.45, volume: 0.12, rise: 0.2 }],
    cut_seed: [{ noise: [3400, 900], length: 0.12, volume: 0.7, rise: 0.01 }, { tone: [262, 131], type: 'triangle', start: 0.1, length: 0.16, volume: 0.35, rise: 0.004 }],
    cut_echo: [{ noise: [5200, 1900], start: 0.08, length: 0.22, volume: 0.6, rise: 0.002 }, { tone: [1319, 880], start: 0.08, length: 0.3, volume: 0.22, rise: 0.003 }],
    brasecime: [{ tone: [62, 130], type: 'sawtooth', length: 0.9, volume: 0.22, rise: 0.25 }, { noise: [220, 1100], length: 1.1, volume: 0.9, rise: 0.3 }],
    basalte: [{ tone: [98, 196], type: 'triangle', length: 1.1, volume: 0.6, rise: 0.2 }, { noise: [300, 110], length: 0.9, volume: 0.8, rise: 0.02 }]
  };
  window.soundBoss = kind => {
    if (!ROARS[kind] || !canSynth()) return;
    const loud = gameLevel() * crowd();
    audio.effects.gain.value = level(device().volume);
    for (const voice of ROARS[kind]) synth({ ...voice, volume: voice.volume * loud });
  };
  let lastStrikes = {};
  /** Coup, soin ou porte, quand la partie le confirme. Plusieurs pions touchés ensemble ne font qu'un son. */
  window.soundStrike = (kind, strong = false) => {
    const now = performance.now();
    if (!canSynth() || now - (lastStrikes[kind] || 0) < 120) return;
    lastStrikes[kind] = now;
    const loud = gameLevel() * crowd(), sway = 0.94 + Math.random() * 0.12;
    audio.effects.gain.value = level(device().volume);
    if (kind === 'hit') {
      synth({ noise: [900 * sway, 2600 * sway], length: 0.12, volume: 0.3 * loud, rise: 0.08 });
      synth({ noise: [1500 * sway, 300 * sway], start: window.GameFeel.CONTACT, length: strong ? 0.22 : 0.12, volume: (strong ? 1.1 : 0.7) * loud, q: 0.8, rise: 0.003 });
      synth({ tone: [(strong ? 120 : 170) * sway, 55], type: 'triangle', start: window.GameFeel.CONTACT, length: strong ? 0.28 : 0.14, volume: (strong ? 0.75 : 0.45) * loud, rise: 0.003 });
    } else if (kind === 'heal') { synth({ tone: [587 * sway, 784 * sway], length: 0.6, volume: 0.22 * loud, rise: 0.12 }); synth({ noise: [1800, 3600], length: 0.5, volume: 0.1 * loud, rise: 0.2 }); }
    else if (kind === 'shape') { synth({ noise: [500 * sway, 2400 * sway], length: 0.32, volume: 0.35 * loud, rise: 0.2 }); synth({ tone: [196 * sway, 392 * sway], type: 'triangle', start: 0.2, length: 0.4, volume: 0.3 * loud, rise: 0.06 }); }
    else if (kind === 'ask') { synth({ tone: [784, 784], length: 0.14, volume: 0.2 * loud, rise: 0.01 }); synth({ tone: [988, 988], start: 0.12, length: 0.22, volume: 0.18 * loud, rise: 0.01 }); }
    else if (kind === 'device') { synth({ noise: [1900, 700], length: 0.05, volume: 0.55 * loud, q: 1.4, rise: 0.002 }); synth({ tone: [(strong ? 150 : 200) * sway, (strong ? 82 : 130) * sway], type: 'triangle', start: 0.07, length: 0.2, volume: 0.55 * loud, rise: 0.004 }); }
    else if (kind === 'piece') { synth({ noise: [260 * sway, 150], length: 0.24, volume: 0.6 * loud, q: 1.1, rise: 0.03 }); synth({ tone: [96 * sway, 74], type: 'triangle', start: 0.16, length: 0.14, volume: 0.4 * loud, rise: 0.004 }); }
    else if (kind === 'solved') [523, 659, 784, 1047].forEach((tone, at) => synth({ tone: [tone, tone], start: 0.1 + at * 0.09, length: 0.5, volume: 0.17 * loud, rise: 0.01 }));
    else if (kind === 'yes') { synth({ tone: [659, 880], length: 0.3, volume: 0.2 * loud, rise: 0.03 }); }
    else if (kind === 'no') { synth({ tone: [330, 247], type: 'triangle', length: 0.28, volume: 0.3 * loud, rise: 0.02 }); }
    else if (kind === 'door') { synth({ tone: [(strong ? 190 : 240) * sway, (strong ? 260 : 170) * sway], type: 'sawtooth', length: 0.2, volume: 0.05 * loud, rise: 0.05 }); synth({ noise: [420, 160], start: strong ? 0.02 : 0.22, length: 0.13, volume: 0.6 * loud, rise: 0.004 }); }
  };
  /** Machine à sous : le levier, les rouleaux qui défilent, puis chacun qui s'arrête. */
  window.soundSlots = ({ reels, duration }) => {
    if (!canSynth()) return;
    const loud = level(state.effectVolume ?? 80), lead = 0.35; // le meuble monte d'abord
    audio.effects.gain.value = level(device().volume);
    synth({ noise: [900, 2600], start: lead, length: 0.3, volume: 0.6 * loud, q: 3, rise: 0.1 });
    synth({ tone: [150, 90], type: 'triangle', start: lead + 0.32, length: 0.16, volume: 0.6 * loud, rise: 0.004 });
    reels.forEach((reel, i) => {
      // Un cliquet par case qui passe, au plus une vingtaine par seconde.
      let last = Math.floor(reel.position(0)), free = 0;
      if (i === reels.length - 1) for (let time = 0.4; time < reel.stop; time += 0.01) {
        const cell = Math.floor(reel.position(time));
        if (cell === last || time < free) continue;
        last = cell; free = time + 0.055;
        synth({ noise: [2600, 1900], start: lead + time, length: 0.03, volume: 0.3 * loud, q: 4, rise: 0.002 });
      }
      synth({ noise: [700, 220], start: lead + reel.stop - 0.3, length: 0.14, volume: 1.1 * loud, q: 1, rise: 0.003 });
      synth({ tone: [330 + i * 110, 320 + i * 110], type: 'triangle', start: lead + reel.stop - 0.28, length: 0.25, volume: 0.3 * loud, rise: 0.004 });
    });
    [523, 659, 784, 1047, 784, 1047].forEach((hertz, i) => synth({ tone: [hertz, hertz], type: 'triangle', start: lead + duration + 0.05 + i * 0.09, length: 0.35, volume: 0.32 * loud, rise: 0.004 }));
  };
  /** Mécanisme d'une serrure. `strain` : usure du crochet, de 0 à 1. */
  window.soundLock = (kind, strain = 0) => {
    if (!canSynth()) return;
    const loud = level(state.effectVolume ?? 80);
    audio.effects.gain.value = level(device().volume);
    if (kind === 'tick') synth({ noise: [3200, 2200], length: 0.03, volume: 0.35 * loud, q: 3, rise: 0.002 });
    else if (kind === 'turn') { synth({ noise: [900, 500], length: 0.18, volume: 0.45 * loud, q: 2, rise: 0.01 }); synth({ tone: [210, 150], type: 'triangle', length: 0.1, volume: 0.25 * loud }); }
    else if (kind === 'creak') { const pitch = 320 + strain * 520 + Math.random() * 60; synth({ tone: [pitch, pitch * 1.12], type: 'sawtooth', length: 0.09, volume: (0.06 + strain * 0.1) * loud, rise: 0.01 }); synth({ noise: [1800 + strain * 1800, 1500], length: 0.07, volume: (0.2 + strain * 0.35) * loud, q: 4, rise: 0.005 }); }
    else if (kind === 'snap') { synth({ noise: [4200, 700], length: 0.12, volume: 1.4 * loud, q: 0.8, rise: 0.002 }); synth({ tone: [1500, 240], type: 'square', length: 0.09, volume: 0.25 * loud, rise: 0.002 }); }
    else if (kind === 'open') [0, 0.12, 0.3].forEach((start, i) => { synth({ noise: [1400 - i * 420, 260], start, length: 0.14, volume: (0.6 + i * 0.3) * loud, q: 1.5, rise: 0.003 }); synth({ tone: [260 - i * 60, 90], type: 'triangle', start, length: 0.2, volume: (0.35 + i * 0.15) * loud, rise: 0.003 }); });
  };
  window.playSound = playEffect;
  window.campaignEffects = () => (state.list || []).filter(sound => sound.kind === 'effect');
  socket.on('room:closed_by_mj', () => { state = { ...state, music: null }; silence(); hush(); });
  window.onSoundClock = serverTime => { if (Number.isFinite(serverTime)) clockGap = serverTime - Date.now(); };
  window.onSound = (next, isLinked) => {
    if (isLinked !== undefined) linked = isLinked;
    if (next) state = next;
    apply();
    measureMissing();
    for (const board of boards) board.isConnected ? board.refresh() : boards.delete(board);
  };
  /** Pour les tests et le diagnostic : ce que cet appareil fait entendre. */
  window.soundStatus = () => ({ music: Boolean(current) && !live.player.paused, id: current, url: state.music?.url, position: live.player.currentTime, decks: decks.filter(deck => deck.player.dataset.music && !deck.player.paused).map(deck => deck.gain?.gain.value), running: audio?.ctx.state === 'running', effects: sounding.size, volume: audio?.music.gain.value });

  // --- Son de cet appareil -------------------------------------------------------------------------
  const slider = (label, value, change, { max = 100, step = 5, unit = '%' } = {}) => {
    const wrapper = el('label', null, 'field sound-slider'), control = el('input'), shown = el('span', `${value} ${unit}`), head = el('span', label, 'label');
    shown.setAttribute('aria-hidden', 'true'); // le curseur annonce déjà sa valeur
    Object.assign(control, { type: 'range', min: 0, max, step, value });
    head.append(shown);
    control.addEventListener('input', () => { shown.textContent = `${control.value} ${unit}`; change(Number(control.value)); });
    wrapper.append(head, control);
    return { wrapper, control, set(next) { control.value = next; shown.textContent = `${next} ${unit}`; } };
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
    const d = dialog(tr('Son de cet appareil'));
    d.body.append(checkbox(tr('Couper musiques et bruitages'), device().muted, muted => setDevice({ muted })),
      slider(tr('Volume'), device().volume, volume => setDevice({ volume })).wrapper,
      slider(tr('Sorts, coups et portes'), device().game, game => setDevice({ game })).wrapper,
      checkbox(tr('Signaux de tour et de ping'), soundsEnabled(), on => localStorage.setItem('vtt-sounds', on ? 'on' : 'off')));
    const why = state.elsewhere ? tr('L’écran de table est ouvert dans ce navigateur : c’est lui qui joue le son.')
      : CURRENT_ROLE === 'mj' && state.output === 'screen' ? tr('Les sons sortent seulement sur l’écran de table.') : tr('Ces réglages ne concernent que cet appareil.');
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
    const effectsTitle = el('h3', tr('Bruitages')), tracksTitle = el('h3', tr('Musiques')), lists = el('div', null, 'sound-tracks'), listsTitle = el('h3', tr('Listes de lecture')), now = el('div', null, 'sound-now hidden'), empty = el('p', tr('Aucun son pour l’instant.'), 'hint'), warning = el('p', null, 'notice hidden');
    const quiet = button(tr('Tout couper'), () => send('sound:stop', { all: true }));
    const music = slider(tr('Volume de la musique'), state.musicVolume, paced(musicVolume => send('sound:configure', { musicVolume })));
    const effect = slider(tr('Volume des bruitages'), state.effectVolume ?? 80, paced(effectVolume => send('sound:configure', { effectVolume })));
    const fade = slider(tr('Fondu entre deux musiques'), state.fade ?? 3, paced(value => send('sound:configure', { fade: value })), { max: 10, step: 1, unit: 's' });
    const nowName = el('strong'), next = button(tr('Morceau suivant'), () => send('sound:next'));
    now.append(nowName, next);
    const output = el('div', null, 'segments');
    output.setAttribute('role', 'group');
    output.setAttribute('aria-label', tr('Sortie du son'));
    for (const [value, text] of [['all', tr('Toute la table')], ['screen', tr('Écran de table')]]) {
      const choice = button(text, () => send('sound:configure', { output: value }));
      choice.dataset.output = value;
      output.append(choice);
    }
    const foot = el('div', null, 'actions');
    foot.append(quiet, ...(prepare ? [button(tr('Préparer les sons'), () => window.soundsUI())] : []));
    node.append(warning, empty, now, effectsTitle, effects, listsTitle, lists, tracksTitle, tracks, foot, music.wrapper, effect.wrapper, fade.wrapper, el('span', tr('Sortie'), 'label'), output);

    let drawn = '';
    node.refresh = () => {
      const { list = [], playlists = [], music: playing } = state, screens = tableMembers.some(user => user.role === 'screen');
      if (document.activeElement !== music.control) music.set(state.musicVolume);
      if (document.activeElement !== effect.control) effect.set(state.effectVolume ?? 80);
      if (document.activeElement !== fade.control) fade.set(state.fade ?? 3);
      for (const choice of output.children) { const on = choice.dataset.output === state.output; choice.classList.toggle('is-active', on); choice.setAttribute('aria-pressed', String(on)); }
      const silent = state.output === 'screen' && !screens;
      warning.textContent = silent ? tr('Aucun écran de table n’est ouvert : personne n’entend les sons.') : '';
      warning.classList.toggle('hidden', !silent);
      const signature = JSON.stringify([list, playlists, playing?.soundId, playing?.playlistId]);
      if (signature === drawn) return;
      drawn = signature;
      const focused = node.contains(document.activeElement) && document.activeElement.dataset.sound;
      const of = kind => list.filter(sound => sound.kind === kind);
      const key = (sound, cls, act) => { const b = button(sound.name, act); b.className = `btn ${cls}`; b.dataset.sound = sound.id; return b; };
      effects.replaceChildren(...of('effect').map(sound => key(sound, 'sound-effect', () => send('sound:play', { soundId: sound.id }))));
      const track = (item, on, command) => {
        const row = key(item, `sound-track${on ? ' is-playing' : ''}`, () => on ? send('sound:stop') : send('sound:play', command));
        row.setAttribute('aria-pressed', String(on));
        row.insertAdjacentHTML('afterbegin', Icons.html(on ? 'stop' : 'play'));
        return row;
      };
      tracks.replaceChildren(...of('music').map(sound => track(sound, playing?.soundId === sound.id && !playing.playlistId, { soundId: sound.id })));
      lists.replaceChildren(...playlists.filter(item => item.soundIds.length).map(item => track(item, playing?.playlistId === item.id, { playlistId: item.id })));
      const listed = playlists.find(item => item.id === playing?.playlistId);
      now.classList.toggle('hidden', !listed);
      nowName.textContent = listed ? list.find(sound => sound.id === playing.soundId)?.name || '' : '';
      next.classList.toggle('hidden', !(listed?.soundIds.length > 1));
      listsTitle.classList.toggle('hidden', !lists.children.length);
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
  const durationOf = source => new Promise((resolve, reject) => {
    const probe = new Audio(), url = typeof source === 'string' ? source : URL.createObjectURL(source);
    const done = action => { clearTimeout(timer); if (url !== source) URL.revokeObjectURL(url); probe.removeAttribute('src'); action(); };
    const timer = setTimeout(() => done(() => reject(new Error(tr('fichier illisible')))), 10000);
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', () => done(() => resolve(probe.duration)));
    probe.addEventListener('error', () => done(() => reject(new Error(tr('format non lu par ce navigateur')))));
    probe.src = url;
  });
  // Musiques ajoutées avant la v2.1 : leur durée manque pour enchaîner les morceaux. Le navigateur du MJ la mesure.
  const measured = new Set();
  async function measureMissing() {
    if (CURRENT_ROLE !== 'mj') return;
    const listed = new Set((state.playlists || []).flatMap(item => item.soundIds));
    for (const { id, url } of (state.list || []).filter(sound => !sound.duration && listed.has(sound.id) && !measured.has(sound.id))) {
      measured.add(id);
      try { const duration = await durationOf(url); if (Number.isFinite(duration)) await emit('sound:update', { soundId: id, fields: { duration } }); } catch { /* elle tournera en boucle */ }
    }
  }
  async function sendSound(file) {
    if (file.size > 30 * 1024 * 1024) throw new Error(tr('30 Mo maximum'));
    const duration = await durationOf(file), body = new FormData();
    body.append('file', file, 'son');
    const query = new URLSearchParams({ roomId: CURRENT_ROOM, name: file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 80) || tr('Son'), kind: duration < 20 ? 'effect' : 'music', ...(Number.isFinite(duration) && { duration }) });
    let response;
    try { response = await fetch(`/api/sounds?${query}`, { method: 'POST', body }); } catch { throw new Error(tr('le serveur ne répond pas')); }
    const result = await response.json().catch(() => null);
    if (!result?.success) throw new Error(tr.server(result?.error) || tr('envoi refusé'));
  }
  /** Une liste de lecture : nom, ordre, morceaux. Chaque changement est enregistré aussitôt. */
  function playlistUI(id) {
    const find = () => state.playlists?.find(item => item.id === id), first = find();
    if (!first) return;
    const d = dialog(tr('Liste de lecture'));
    const save = fields => run(d.status, () => emit('sound:playlist:save', { playlist: { id, ...fields } }))();
    const name = window.VttUI.field(tr('Nom'), 'text', first.name), order = selectField(tr('Lecture'), [['loop', tr('Dans l’ordre, en boucle')], ['shuffle', tr('Aléatoire')]]);
    name.control.maxLength = 80;
    name.control.addEventListener('change', () => save({ name: name.control.value }));
    order.control.value = first.order;
    order.control.addEventListener('change', () => save({ order: order.control.value }));
    const holder = el('section', null, 'playlist'), chosen = el('ol', null, 'dialog-list'), others = el('ul', null, 'dialog-list'), othersTitle = el('h3', tr('Ajouter')), none = el('p', null, 'hint');
    const act = (text, label, action) => { const b = button(text, action); b.setAttribute('aria-label', label); return b; };
    let drawn = '';
    holder.refresh = () => {
      const playlist = find();
      if (!playlist) return d.box.close();
      const music = (state.list || []).filter(sound => sound.kind === 'music'), { soundIds } = playlist;
      const signature = JSON.stringify([soundIds, music.map(sound => [sound.id, sound.name])]);
      if (signature === drawn) return;
      drawn = signature;
      const focused = holder.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
      const line = (sound, ...actions) => { const row = el('li', null, 'dialog-row'); row.append(el('span', sound.name, 'dialog-row-name'), ...actions); return row; };
      chosen.replaceChildren(...soundIds.map((soundId, at) => {
        const sound = music.find(item => item.id === soundId);
        const up = act(tr('Monter'), tr`Monter ${sound.name}`, () => { const next = [...soundIds]; [next[at - 1], next[at]] = [next[at], next[at - 1]]; save({ soundIds: next }); });
        up.disabled = at === 0;
        return line(sound, up, act(tr('Retirer'), tr`Retirer ${sound.name}`, () => save({ soundIds: soundIds.filter(item => item !== soundId) })));
      }));
      const rest = music.filter(sound => !soundIds.includes(sound.id));
      others.replaceChildren(...rest.map(sound => line(sound, act(tr('Ajouter'), tr`Ajouter ${sound.name}`, () => save({ soundIds: [...soundIds, sound.id] })))));
      othersTitle.classList.toggle('hidden', !rest.length);
      none.textContent = !music.length ? tr('Ajoutez d’abord des musiques dans « Sons ».') : !soundIds.length ? tr('Aucun morceau dans cette liste.') : '';
      if (focused) [...holder.querySelectorAll('button')].find(node => node.getAttribute('aria-label') === focused && !node.disabled)?.focus({ preventScroll: true });
    };
    holder.append(el('h3', tr('Morceaux')), none, chosen, othersTitle, others);
    boards.add(holder);
    const remove = button(tr('Supprimer la liste'), run(d.status, async () => { if (confirm(tr`Supprimer la liste « ${find().name} » ? Les musiques restent.`)) { await emit('sound:playlist:delete', { playlistId: id }); d.box.close(); } }));
    remove.classList.add('btn-danger');
    d.body.append(name.wrapper, order.wrapper, holder, remove);
    holder.refresh();
  }
  /** Les listes, dans la préparation des sons. */
  function playlistsSection(status) {
    const holder = el('section'), list = el('ul', null, 'dialog-list');
    const create = button(tr('Nouvelle liste de lecture'), run(status, async () => {
      const { playlistId } = await emit('sound:playlist:save', { playlist: { name: tr`Liste ${(state.playlists || []).length + 1}` } });
      for (let i = 0; i < 40 && !state.playlists?.some(item => item.id === playlistId); i++) await new Promise(resolve => setTimeout(resolve, 50));
      playlistUI(playlistId);
    }));
    let drawn = '';
    holder.refresh = () => {
      const signature = JSON.stringify(state.playlists);
      if (signature === drawn) return;
      drawn = signature;
      list.replaceChildren(...(state.playlists || []).map(item => {
        const row = el('li', null, 'dialog-row'), count = item.soundIds.length, change = button(tr('Modifier'), () => playlistUI(item.id));
        change.setAttribute('aria-label', tr`Modifier la liste ${item.name}`);
        row.append(el('span', item.name, 'dialog-row-name'), el('small', tr`${count} morceau${count > 1 ? 'x' : ''}${item.order === 'shuffle' ? tr(', aléatoire') : ''}`), change);
        return row;
      }));
    };
    holder.append(el('h3', tr('Listes de lecture')), list, create);
    boards.add(holder);
    holder.refresh();
    return holder;
  }
  window.playlists = () => state.playlists || [];
  window.soundsUI = () => {
    const d = dialog(tr('Sons'));
    d.box.classList.add('dialog-wide');
    const wide = !matchMedia('(max-width: 700px)').matches;
    const add = window.VttUI.field(tr('Ajouter des musiques et des bruitages'), 'file');
    Object.assign(add.control, { multiple: true, accept: 'audio/*,.mp3,.ogg,.wav,.m4a' });
    add.control.addEventListener('change', async () => {
      const files = [...add.control.files], problems = [];
      add.control.disabled = true;
      for (const [index, file] of files.entries()) {
        d.status.textContent = tr`Envoi ${index + 1} sur ${files.length} : ${file.name}`;
        try { await sendSound(file); } catch (error) { problems.push(tr`${file.name} : ${error.message}`); }
      }
      add.control.disabled = false;
      add.control.value = '';
      const sent = files.length - problems.length;
      d.status.textContent = [sent && tr`${sent} son${sent > 1 ? 's' : ''} ajouté${sent > 1 ? 's' : ''}.`, ...problems].filter(Boolean).join(' ');
    });
    const list = el('ul', null, 'dialog-list'), preview = new Audio();
    let listening = null;
    const stopPreview = () => { preview.pause(); if (listening) listening.textContent = tr('Écouter'); listening = null; };
    preview.addEventListener('ended', stopPreview);
    d.box.addEventListener('close', stopPreview);
    const line = sound => {
      const row = el('li', null, 'dialog-row sound-line'), name = el('input', null, 'input');
      name.value = sound.name;
      name.maxLength = 80;
      name.setAttribute('aria-label', tr`Nom de ${sound.name}`);
      name.addEventListener('change', run(d.status, () => emit('sound:update', { soundId: sound.id, fields: { name: name.value } })));
      const kind = selectField('', [['effect', tr('Bruitage')], ['music', tr('Musique')]]).control;
      kind.value = sound.kind;
      kind.setAttribute('aria-label', tr`Type de ${sound.name}`);
      kind.addEventListener('change', run(d.status, () => emit('sound:update', { soundId: sound.id, fields: { kind: kind.value } })));
      const listen = button(tr('Écouter'), () => {
        const again = listening === listen;
        stopPreview();
        if (again) return;
        preview.src = sound.url;
        preview.play().catch(() => { stopPreview(); d.status.textContent = tr('Ce son ne peut pas être lu sur cet appareil.'); });
        listening = listen;
        listen.textContent = tr('Arrêter');
      });
      listen.setAttribute('aria-label', tr`Écouter ${sound.name} sur cet appareil`);
      const remove = button(tr('Supprimer'), run(d.status, async () => { if (confirm(tr`Supprimer « ${sound.name} » ?`)) { stopPreview(); await emit('sound:delete', { soundId: sound.id }); } }));
      remove.setAttribute('aria-label', tr`Supprimer ${sound.name}`);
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
    d.body.append(add.wrapper, el('p', tr('MP3 de préférence, lu par tous les téléphones. OGG, WAV et M4A sont acceptés. 30 Mo maximum par son. N’ajoutez que des sons que vous avez le droit d’utiliser.'), 'hint'), holder, playlistsSection(d.status));
    if (wide) d.body.append(window.soundBoard({ prepare: false }));
    holder.refresh();
  };
  const entry = button(tr('Sons'), () => window.soundsUI());
  entry.className = 'menu-item';
  [...document.querySelectorAll('#campaign-menu-items .menu-item')].find(node => node.textContent === tr('Bibliothèque')).after(entry);
})();
