'use strict';

// Image montrée à la table : le MJ choisit à qui, chacun peut la replier.
(() => {
  const { el, button, dialog, emit, run } = window.VttUI;
  const box = el('section', null, 'shown-image hidden');
  box.setAttribute('aria-label', tr('Image montrée par le MJ'));
  const picture = el('img'), caption = el('p'), bar = el('div', null, 'actions');
  const again = button(tr('Revoir l’image'), () => fold(false));
  again.classList.add('shown-again', 'hidden');
  const hide = button(tr('Masquer'), () => fold(true));
  const stop = button(tr('Ne plus montrer'), () => emit('image:hide').catch(error => notify(error.message)));
  stop.classList.add('btn-primary');
  bar.append(stop, hide);
  box.append(picture, caption, bar);
  document.querySelector('.stage').append(box, again);

  let shown = null, folded = false;
  function fold(value) {
    folded = value;
    box.classList.toggle('hidden', !shown || folded);
    again.classList.toggle('hidden', !shown || !folded);
  }
  window.onShown = image => {
    const changed = image?.id !== shown?.id;
    shown = image;
    if (image && changed) {
      picture.src = image.url;
      picture.alt = image.title || tr('Image montrée par le MJ');
      document.querySelector('.stage').scrollTop = 0;
      if (CURRENT_ROLE !== 'mj') window.showTable(false); // sur un téléphone, le panneau de table la cacherait
      caption.textContent = image.title;
      caption.classList.toggle('hidden', !image.title);
    }
    if (!image) picture.removeAttribute('src');
    stop.classList.toggle('hidden', CURRENT_ROLE !== 'mj');
    fold(changed ? false : folded);
  };

  /** Demande à qui montrer l'image. Rend true si elle est montrée. */
  window.showImageToAll = ({ url, title = '' }) => new Promise(resolve => {
    const d = dialog(tr('Montrer une image'));
    let done = false;
    d.box.addEventListener('close', () => resolve(done));
    const send = to => run(d.status, async () => { await emit('image:show', { url, title: title.slice(0, 120), to: to() }); done = true; d.box.close(); });
    const all = button(tr('À toute la table'), send(() => null));
    all.classList.add('btn-primary');
    const some = el('fieldset', null, 'dialog-set');
    some.append(el('legend', tr('Ou à quelques participants')));
    d.body.append(all, some);
    window.VttUI.participants(['player', 'observer']).then(members => {
      for (const member of members) {
        const label = el('label', null, 'check'), pick = el('input');
        pick.type = 'checkbox';
        pick.value = member.memberId;
        label.append(pick, el('span', member.name));
        some.append(label);
      }
      if (members.length) some.append(button(tr('Montrer aux participants cochés'), send(() => [...some.querySelectorAll('input:checked')].map(input => input.value))));
      else some.append(el('p', tr('Aucun joueur n’a encore rejoint la table.'), 'hint'));
    }).catch(error => { d.status.textContent = error.message; });
  });
})();
