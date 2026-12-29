'use strict';
// Faux relais : dit ce que dit cloudflared, puis attend qu'on l'arrête. `mode` : open, blocked, offline, drop.
const { spawn } = require('node:child_process');
const ORIGIN = 'https://un-deux-trois-quatre.trycloudflare.com';
const SCRIPT = `
const [mode] = process.argv.slice(1), say = text => console.error('2026-12-28T08:14:20Z INF ' + text);
say('Requesting new quick Tunnel on trycloudflare.com... https://api.trycloudflare.com/tunnel');
if (mode === 'offline') process.exit(1);
say('|  ${ORIGIN}  |');
if (mode === 'blocked') process.exit(1);
setTimeout(() => say('Registered tunnel connection connIndex=0'), 50);
if (mode === 'drop') setTimeout(() => process.exit(1), 400);
setInterval(() => {}, 1000);`;
/** Réglages pour createServer({ internet }). `calls` garde les commandes lancées. */
function relay(mode = 'open') {
  const calls = [], children = [];
  return {
    calls, children, ORIGIN, settle: 20, authority: async () => null,
    run: (program, args, options) => { calls.push([program, ...args]); const child = spawn(process.execPath, ['-e', SCRIPT, '--', mode], options); children.push(child); return child; }
  };
}
module.exports = { relay, ORIGIN };
