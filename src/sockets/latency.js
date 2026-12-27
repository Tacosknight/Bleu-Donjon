'use strict';
// Le serveur mesure lui-même l'aller-retour de chaque joueur et le montre au MJ.
const INTERVAL = 5000;
const TIMEOUT = 4000;

function startLatencyMonitor(io, { interval = INTERVAL, timeout = Math.min(TIMEOUT, interval) } = {}) {
  const measure = socket => new Promise(resolve => {
    const start = performance.now();
    socket.timeout(timeout).emit('net:ping', error => resolve(error ? null : Math.round(performance.now() - start)));
  });
  async function round() {
    const members = [...io.sockets.sockets.values()].filter(s => s.data.roomId && s.data.user);
    const rooms = Map.groupBy ? Map.groupBy(members, s => s.data.roomId)
      : members.reduce((map, s) => map.set(s.data.roomId, [...(map.get(s.data.roomId) || []), s]), new Map());
    for (const sockets of rooms.values()) {
      const gms = sockets.filter(s => s.data.user.role === 'mj');
      const players = sockets.filter(s => ['player', 'observer'].includes(s.data.user.role));
      if (!gms.length || !players.length) continue;
      Promise.all(players.map(async s => ({ memberId: s.data.user.memberId, username: s.data.user.username, ms: await measure(s) })))
        .then(list => gms.forEach(gm => { if (gm.connected && gm.data.user?.role === 'mj') gm.emit('net:latency', { players: list }); }));
    }
  }
  const timer = setInterval(round, interval);
  timer.unref?.();
  return () => clearInterval(timer);
}
module.exports = { startLatencyMonitor };
