'use strict';
// Vérifie qu'une adresse à partager mène bien à ce serveur, et sinon dit pourquoi.
// Seules les adresses déjà admises par le serveur sont contactées : un MJ ne peut pas
// s'en servir pour sonder d'autres machines.
const { isPrivateHost } = require('../security/origins');

const TIMEOUT = 6000;
const CERTIFICATE = /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME/;

function explainFailure(error) {
  const code = error.cause?.code || error.code || error.name;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Ce nom est introuvable sur Internet : adresse mal copiée, ou tunnel arrêté.';
  if (code === 'ECONNREFUSED') return 'La machine répond, mais rien n’écoute à ce port. Vérifiez le port et la redirection.';
  if (code === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT') return 'Aucune réponse : un pare-feu ou la box bloque sans doute le passage.';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'Cette machine est injoignable depuis le serveur.';
  if (CERTIFICATE.test(String(code))) return 'Le certificat HTTPS de cette adresse n’est pas valide.';
  return 'La connexion a échoué.';
}

function createLinkCheck({ instanceId, isAllowedOrigin, ownOrigins, secureCookies, knowsLan = true, fetch: request = fetch }) {
  const no = (code, message) => ({ reachable: false, code, message });
  return async function check(address, currentOrigin) {
    let url;
    try { url = new URL(/^[a-z]+:\/\//i.test(address) ? address : `https://${address}`); } catch { return no('invalid', 'Adresse illisible. Exemple : https://ma-table.exemple.fr'); }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return no('invalid', 'L’adresse doit commencer par http:// ou https://.');
    const { origin } = url;
    if (/^(localhost|127\.|\[::1\])/.test(url.hostname)) return { origin, ...no('loopback', 'Cette adresse ne fonctionne que sur cet ordinateur.') };
    const known = [...ownOrigins(), currentOrigin].includes(origin);
    if (!known || !isAllowedOrigin(origin, url.host)) {
      if (isPrivateHost(url.hostname) && !knowsLan) return { origin, ...no('container', 'Dans Docker, le serveur ne connaît pas l’adresse de votre machine. Ouvrez la table depuis cette adresse, puis relancez le test.') };
      return { origin, ...(isPrivateHost(url.hostname)
        ? no('other-machine', 'Cette adresse locale n’est pas celle de ce serveur. Elle change parfois après un redémarrage de la box.')
        : no('origin', `Ce serveur n’accepte pas encore cette adresse. Ajoutez-la à ALLOWED_ORIGINS dans le fichier .env, puis redémarrez : ALLOWED_ORIGINS=${origin}`)) };
    }
    if (secureCookies && url.protocol === 'http:') return { origin, ...no('cookies', 'SECURE_COOKIES=true exige HTTPS : avec cette adresse en HTTP, personne ne pourra se connecter.') };
    const started = performance.now();
    let response, body;
    try {
      response = await request(`${origin}/api/health`, { headers: { Origin: origin }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT) });
      body = (await response.text()).slice(0, 10000);
    } catch (error) { return { origin, ...no('unreachable', explainFailure(error)) }; }
    if (response.status >= 300 && response.status < 400) return { origin, ...no('redirect', 'Cette adresse redirige ailleurs. Partagez l’adresse finale, souvent en https://.') };
    let answer = null;
    try { answer = JSON.parse(body); } catch { /* une page, pas ce serveur */ }
    if (answer?.instance === instanceId) return { origin, reachable: true, code: 'ok', ms: Math.round(performance.now() - started), message: 'Cette adresse mène bien à votre table.' };
    if (response.status === 403) return { origin, ...no('host', 'Le relais modifie l’adresse demandée. Ajoutez-la à ALLOWED_ORIGINS, ou conservez l’en-tête Host dans sa configuration.') };
    if (answer?.instance) return { origin, ...no('other-server', 'Un autre serveur Foundry Lite répond à cette adresse.') };
    if (response.status >= 500) return { origin, ...no('relay', `Le tunnel ou le relais répond, mais ne joint pas ce serveur (erreur ${response.status}). Vérifiez le port qu’il vise.`) };
    return { origin, ...no('other-site', 'Un autre site répond à cette adresse, ou le tunnel affiche une page d’avertissement avant la table.') };
  };
}
module.exports = { createLinkCheck, explainFailure };
