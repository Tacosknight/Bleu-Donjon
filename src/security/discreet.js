'use strict';
const { publicBoss } = require('../rules/bosses');
const { publicCharge } = require('../rules/strikes');
// Ordinateur « discret » : le MJ a gardé ses secrets sur son téléphone lié. Le serveur ne les envoie plus
// aux autres navigateurs de la même identité, donc rien ne peut s'y afficher par mégarde.

/** Ce navigateur est-il privé des secrets ? Jamais un appareil lié : c'est lui qui les montre. */
function isDiscreet(socket, room) {
  return Boolean(room && !socket.data.linked && !socket.data.asScreen && room.access?.members?.[socket.data.identityId]?.secretsOnPhone);
}
const privateRoll = value => 'total' in value && Boolean(value.visibility) && value.visibility !== 'public';
/** Message ou jet que tout le monde n'a pas reçu, ou sa trace dans l'historique. */
const isPrivate = value => Boolean(value && typeof value === 'object' && (value.whisper || privateRoll(value) || value.action === 'dice:roll'));

/** Ligne du journal de table à taire. Une annonce sans identifiant ne concerne que le MJ : pièges, créatures cachées. */
const isPrivateEntry = value => isPrivate(value) || !value.id;

/** Copie sans messages privés, jets cachés, notes du MJ ni image réservée à quelques-uns. */
function maskSecrets(value) {
  if (Array.isArray(value)) return value.filter(item => !isPrivate(item)).map(maskSecrets);
  if (!value || typeof value !== 'object') return value;
  if (isPrivate(value)) return null;
  const result = {}, disguised = value.form?.secret === true;
  for (const [key, item] of Object.entries(value)) {
    if (key === 'gmNotes' || key === 'secretNotes') continue;
    if (key === 'spoils' && item?.state && item.state !== 'open') continue; // butin que le MJ n'a pas encore laissé
    if (key === 'shop' && item?.mode === 'closed') continue; // boutique en préparation
    if (key === 'fallen') continue; // vaincus dont les PX ne sont pas encore partagés
    if (key === 'name' && value.secret) { result[key] = null; continue; } // sort posé d'un PNJ dont la fiche est réservée
    if (key === 'bosses' && Array.isArray(item)) { result[key] = item.map(publicBoss); continue; }
    if (key === 'charges' && Array.isArray(item)) { result[key] = item.map(publicCharge); continue; }
    if (key === 'blows' || key === 'spent' || key === 'used' || key === 'fight' || key === 'own' || key === 'series') continue; // la fiche d'attaque reste au téléphone
    if (value.secret && (key === 'concentration' || key === 'checks')) continue; // un lanceur réservé ne se trahit pas
    if (key === 'struck' || (key === 'acts' && value.by?.npcId)) { if (item?.slow) result.slow = true; continue; } // effet du sort posé d'une créature
    if (disguised && ['before', 'npcId', 'hp', 'maxHp'].includes(key)) continue; // qui se cache sous cette forme
    result[key] = key === 'notes' && Array.isArray(item) ? [] : key === 'shown' && item?.to ? null : maskSecrets(item);
  }
  if (disguised) delete result.form.secret;
  return result;
}
module.exports = { isDiscreet, isPrivate, isPrivateEntry, maskSecrets };
