const crypto = require('crypto');

// One-time tokens for password reset and email verification. Only the SHA-256 hash is
// stored, so a database leak does not expose usable links.
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const createToken = () => {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, hash: hashToken(token) };
};

module.exports = { createToken, hashToken };
