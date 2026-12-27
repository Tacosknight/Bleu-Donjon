'use strict';
/**
 * Politique de sécurité du navigateur : aucun script, cadre ou envoi vers un autre site.
 * Les styles en ligne servent aux jauges et aux couleurs des héros. Les images d'autres
 * sites restent permises : le MJ peut illustrer une scène par une adresse web.
 */
function contentSecurityPolicy(host) {
  // Certains Safari n'incluent pas ws: dans 'self'.
  const live = /^[a-z0-9.:[\]-]+$/i.test(host || '') ? ` ws://${host} wss://${host}` : '';
  return [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data: blob: http: https:", "media-src 'self' blob:", `connect-src 'self'${live}`, "worker-src 'self' blob:",
    "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"
  ].join('; ');
}
module.exports = { contentSecurityPolicy };
