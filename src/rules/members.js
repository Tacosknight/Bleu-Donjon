'use strict';
const { createHash } = require('node:crypto');
/** Désigne un participant dans une campagne, sans révéler son identité privée. */
const memberIdOf = (roomId, identityId) => createHash('sha256').update(`${roomId}:${identityId}`).digest('hex').slice(0, 16);
const isMemberId = value => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value);
module.exports = { memberIdOf, isMemberId };
