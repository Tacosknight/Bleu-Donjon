'use strict';

// Moments forts : réussite critique, niveau gagné et chute d'un héros.
(() => {
  const { el } = window.VttUI;
  const box = el('div', null, 'moment hidden'), who = el('strong'), what = el('span');
  box.setAttribute('aria-hidden', 'true'); // annoncé à part
  box.append(who, what);
  document.body.append(box);
  let ending = null;
  function show(kind, name, text) {
    clearTimeout(ending);
    who.textContent = name;
    what.textContent = text;
    box.className = `moment is-${kind}`;
    ending = setTimeout(() => box.classList.add('hidden'), 3000);
  }

  function celebrate() {
    if (window.motionAllowed() && typeof confetti === 'function') confetti({ particleCount: 140, spread: 100, startVelocity: 42, origin: { y: 0.5 }, colors: ['#1f5f8b', '#dce9ef', '#ffffff'], shapes: ['square'], disableForReducedMotion: true });
  }

  // Le serveur ne signale que les jets publics.
  socket.on('table:moment', ({ kind, who: name, level }) => {
    if (kind === 'level' && CURRENT_ROOM) {
      window.soundMoment('critical');
      if (CURRENT_ROLE === 'mj') return;
      show('level', name, tr`Niveau ${level}`);
      celebrate();
    }
    if (kind !== 'critical') return;
    // Quand le dé se pose à l'écran.
    const in3d = window.inThrow();
    window.afterDice(() => {
      if (!CURRENT_ROOM) return;
      window.soundMoment('critical');
      if (CURRENT_ROLE !== 'screen' || in3d) return; // le dé et son verdict sont déjà à l'écran
      show('critical', name, tr('Réussite critique'));
      celebrate();
    }, window.motionAllowed() ? 2000 : 0);
  });

  // Une chute se lit dans l'état que cet appareil a déjà reçu : elle ne peut rien apprendre de plus.
  let known = new Map(), table = null;
  window.noticeFalls = () => {
    const next = new Map([...charactersCache.values()].filter(hero => hero.created && hero.maxHp > 0).map(hero => [hero.id ?? hero.slot, hero]));
    const now = `${CURRENT_ROOM}|${CURRENT_EPOCH}`, same = table === now;
    const fallen = !same || !campaignSettings.moments ? [] : [...next].filter(([id, hero]) => known.get(id) > 0 && hero.hp <= 0).map(([, hero]) => hero);
    known = new Map([...next].map(([id, hero]) => [id, hero.hp]));
    table = now;
    for (const hero of fallen) {
      // Un héros hors de vue, invisible ou réservé tombe sans bruit, sauf pour son joueur et le MJ.
      const seen = (tacticalMapState.tokens || []).some(token => token.type === 'player' && token.slot === hero.slot);
      if (!seen && CURRENT_ROLE !== 'mj' && !mySlots.includes(hero.slot)) continue;
      window.soundMoment('fall');
      if (CURRENT_ROLE === 'mj') continue;
      show('fall', hero.name, tr('tombe'));
      window.announce(tr`${hero.name} tombe.`);
    }
  };
})();
