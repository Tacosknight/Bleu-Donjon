'use strict';
const { apply } = require('../../public/js/shared/state-patch');
/** Suit l'état transmis à un client comme le fait le navigateur : état complet, puis différences. */
module.exports = function follow(socket) {
  const view = { state: null, seq: 0, full: 0, patches: [] };
  socket.on('campaign:authoritative', ({ seq, ...state }) => { view.state = state; view.seq = seq; view.full++; });
  socket.on('campaign:patch', ({ seq, patch }) => {
    if (seq !== view.seq + 1) throw new Error(`Différence perdue : ${view.seq} puis ${seq}`);
    view.seq = seq; view.patches.push(patch); view.state = apply(view.state, patch);
  });
  return view;
};
