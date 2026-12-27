'use strict';

// Ambiance des scènes, pilotée par le MJ depuis « Diriger » ou l'ordinateur, et transition d'une scène à l'autre.
(() => {
  const { el, button, selectField, dialog, emit, run } = window.VttUI;
  const WEATHERS = [['none', tr('Aucune')], ['rain', tr('Pluie')], ['snow', tr('Neige')], ['mist', tr('Brume')]];
  const STRENGTHS = [[1, tr('Légère')], [2, tr('Normale')], [3, tr('Forte')]];
  const LIGHTS = [['day', tr('Jour')], ['night', tr('Nuit')]];
  const labelOf = (options, value) => options.find(([key]) => key === value)?.[1];
  const scenes = () => tacticalMapState.scenes || [];
  const activeId = () => tacticalMapState.activeSceneId || tacticalMapState.id;
  const say = promise => promise.catch(error => notify(error.message));

  /** Choix exclusif à gros boutons. */
  const segments = (label, options, change) => {
    const box = el('div', null, 'segments');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    for (const [value, text] of options) {
      const choice = button(text, () => change(value));
      choice.dataset.value = value;
      box.append(choice);
    }
    box.set = value => { for (const choice of box.children) { const on = choice.dataset.value === String(value); choice.classList.toggle('is-active', on); choice.setAttribute('aria-pressed', String(on)); } };
    return box;
  };

  // --- Réglage d'une scène -----------------------------------------------------------
  window.sceneMoodUI = sceneId => {
    const scene = scenes().find(item => item.id === sceneId);
    if (!scene) return;
    const d = dialog(tr`Ambiance : ${tr.given(scene.name)}`);
    const save = changes => run(d.status, () => emit('scene:set_mood', { sceneId, ...changes }))();
    const lists = window.playlists();
    const music = selectField(tr('Musique à l’arrivée'), [['keep', tr('Ne rien changer')], ['silence', tr('Couper la musique')], ...lists.map(item => [item.id, item.name])]);
    music.control.value = scene.ambience.music;
    if (!music.control.value) music.control.value = 'keep'; // liste supprimée depuis
    music.control.addEventListener('change', () => save({ ambience: { music: music.control.value } }));
    const light = selectField(tr('Lumière à l’arrivée'), [['keep', tr('Celle laissée dans la scène')], ...LIGHTS]);
    light.control.value = scene.ambience.light;
    light.control.addEventListener('change', () => save({ ambience: { light: light.control.value } }));
    const weather = selectField(tr('Météo'), WEATHERS), strength = selectField(tr('Intensité'), STRENGTHS);
    const showStrength = () => strength.wrapper.classList.toggle('hidden', weather.control.value === 'none');
    weather.control.value = scene.weather.kind;
    strength.control.value = scene.weather.strength;
    showStrength();
    weather.control.addEventListener('change', () => { showStrength(); save({ weather: { kind: weather.control.value } }); });
    strength.control.addEventListener('change', () => save({ weather: { strength: Number(strength.control.value) } }));
    d.body.append(music.wrapper);
    if (!lists.length) {
      const create = button(tr('Créer une liste de lecture'), () => { d.box.close(); window.soundsUI(); });
      d.body.append(el('p', tr('Une scène lance une liste de lecture. Vous n’en avez pas encore.'), 'hint'), create);
    }
    d.body.append(light.wrapper, weather.wrapper, strength.wrapper);
    if (sceneId === activeId()) d.body.append(el('p', tr('La météo change aussitôt à la table. Musique et lumière partent à l’arrivée dans la scène.'), 'hint'));
  };

  // --- Tableau « Scènes » du téléphone -------------------------------------------------
  let board = null;
  window.sceneBoard = () => {
    const node = el('div', null, 'scene-board'), here = el('section', null, 'scene-here'), rows = el('div', null, 'scene-rows');
    const name = el('h3'), light = segments(tr('Lumière'), LIGHTS, mode => say(emit('map:set_lighting_mode', { mode })));
    const mood = weather => say(emit('scene:set_mood', { sceneId: activeId(), weather }));
    const weather = segments(tr('Météo'), WEATHERS, kind => mood({ kind })), strength = segments(tr('Intensité de la météo'), STRENGTHS, value => mood({ strength: value }));
    const tune = button(tr('Régler'), () => window.sceneMoodUI(activeId())), play = button(tr('Lancer l’ambiance'), () => say(emit('scene:play_ambience')));
    const actions = el('div', null, 'actions');
    actions.append(tune, play, button(tr('Ajouter une image'), () => window.mapImages.choose()));
    here.append(name, light, weather, strength, actions);
    const auto = el('label', null, 'check'), box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => emit('campaign:update_settings', { settings: { sceneAmbience: box.checked } }).catch(error => { box.checked = campaignSettings.sceneAmbience; notify(error.message); }));
    auto.append(box, el('span', tr('Lancer la musique et la lumière prévues en changeant de scène')));
    const others = el('h3', tr('Autres scènes'));
    node.append(here, others, rows, auto);
    let drawn = '';
    node.refresh = () => {
      const all = scenes(), current = all.find(scene => scene.id === activeId()), lists = window.playlists();
      box.checked = campaignSettings.sceneAmbience;
      light.set(tacticalMapState.lightingMode || 'day');
      if (current?.weather) { weather.set(current.weather.kind); strength.set(current.weather.strength); strength.classList.toggle('hidden', current.weather.kind === 'none'); }
      const signature = JSON.stringify([activeId(), lists.map(item => [item.id, item.name]), all.map(scene => [scene.id, scene.name, scene.ambience, scene.weather, scene.lightingMode])]);
      if (signature === drawn) return;
      drawn = signature;
      name.textContent = tr.given(current?.name) || tr('Scène');
      play.classList.toggle('hidden', !current?.ambience || (current.ambience.music === 'keep' && current.ambience.light === 'keep'));
      const focused = node.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
      rows.replaceChildren(...all.filter(scene => scene.id !== activeId()).map(scene => {
        const { ambience = {}, weather: sky = {} } = scene, row = el('div', null, 'scene-row'), text = el('div');
        const facts = [ambience.music === 'silence' ? tr('Sans musique') : lists.find(item => item.id === ambience.music)?.name,
          labelOf(LIGHTS, ambience.light === 'keep' ? scene.lightingMode : ambience.light), sky.kind !== 'none' && labelOf(WEATHERS, sky.kind)];
        text.append(el('strong', tr.given(scene.name)), el('small', facts.filter(Boolean).join(', ')));
        const open = button(tr('Ouvrir'), async () => {
          open.disabled = true;
          try { await emit('scene:switch', { sceneId: scene.id }); } catch (error) { notify(error.message); open.disabled = false; }
        }), set = button(tr('Régler'), () => window.sceneMoodUI(scene.id));
        open.classList.add('btn-gm');
        open.setAttribute('aria-label', tr`Ouvrir ${tr.given(scene.name)}`);
        set.setAttribute('aria-label', tr`Régler ${tr.given(scene.name)}`);
        row.append(text, set, open);
        return row;
      }));
      others.classList.toggle('hidden', !rows.children.length);
      if (focused) node.querySelector(`[aria-label="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    };
    return board = node;
  };
  window.renderScenes = () => { if (CURRENT_ROLE === 'mj') board?.refresh(); };

  // --- Transition : écran de table et joueurs ----------------------------------------------
  // Le MJ, lui, garde la main : sa carte change aussitôt.
  const frame = document.getElementById('map-canvas-container');
  const curtain = el('div', null, 'curtain hidden'), leaving = el('canvas'), dark = el('div', null, 'curtain-dark'), place = el('p');
  curtain.append(leaving, dark, place);
  frame.append(curtain);
  const mapCanvas = document.getElementById('tactical-map-canvas');
  let turn = 0;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const drawnBackground = () => !tacticalMapState.backgroundUrl || Boolean(bgImage?.complete && bgImage.naturalWidth);
  window.sceneTransition = async scene => {
    if (CURRENT_ROLE === 'mj' || !CURRENT_ROLE || scene.id === tacticalMapState.id) return;
    const mine = ++turn, over = () => mine !== turn;
    place.textContent = tr.given(scene.name);
    window.announce?.(tr`Nouvelle scène : ${tr.given(scene.name)}`);
    const moving = window.motionAllowed();
    // L'image de la scène quittée reste dessous le temps que le noir se fasse.
    if (moving && mapCanvas.width && mapCanvas.height) {
      leaving.width = mapCanvas.width;
      leaving.height = mapCanvas.height;
      leaving.getContext('2d').drawImage(mapCanvas, 0, 0);
    }
    curtain.className = `curtain${moving ? '' : ' is-still'}`;
    if (!moving) { await wait(2600); if (!over()) curtain.classList.add('hidden'); return; }
    void curtain.offsetWidth; // point de départ du fondu
    curtain.classList.add('is-closed');
    await wait(520);
    if (over()) return;
    leaving.width = leaving.height = 0; // mémoire rendue
    await wait(1400);
    for (let i = 0; i < 40 && !drawnBackground(); i++) await wait(100);
    if (over()) return;
    curtain.classList.remove('is-closed');
    await wait(820);
    if (!over()) curtain.classList.add('hidden');
  };
})();
