// The public website address, used to build links in emails (password reset, email
// verification). It must come from configuration, never from request headers: otherwise
// an attacker could make the reset email point to their own site and steal the token.
const getClientUrl = () => {
  const configured = (process.env.CLIENT_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') return 'http://localhost:5173';
  return null;
};

module.exports = { getClientUrl };
