// Sign-in settings read from the server's environment (server/.env, or the API's environment
// variables on Vercel).

// Pasted values sometimes keep quotes or a trailing space or newline, which would make every
// check against them fail, so those are removed.
const clean = (value) => String(value || '').trim().replace(/^["']+|["']+$/g, '').trim();

// The OAuth client ID from Google Cloud Console. The website asks the API for it
// (GET /api/settings), so this is the only place it is set and the two can never disagree.
const googleClientId = () => clean(process.env.GOOGLE_CLIENT_ID);

// The admin's email address(es) from ADMIN_EMAIL; separate several with commas. Alerts about
// new requests, enquiries and messages go here, and these addresses can become admins
// (see promoteListedAdmin in routes/auth.js).
const adminEmails = () => clean(process.env.ADMIN_EMAIL)
  .split(',')
  .map((email) => clean(email).toLowerCase())
  .filter(Boolean);

const isAdminEmail = (email) => adminEmails().includes(clean(email).toLowerCase());

module.exports = { googleClientId, adminEmails, isAdminEmail };
