// The secret used to sign and verify login tokens.
// There is deliberately no fallback value: a default written in the source code
// (which is public) would let anyone forge tokens, including admin ones.
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return secret;
};

module.exports = { getJwtSecret };
