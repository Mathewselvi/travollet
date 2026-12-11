const { createToken } = require('./tokens');
const { getClientUrl } = require('./clientUrl');
const { DAY_MS } = require('./dates');

const INVITE_DAYS = 7;

// A link for a new owner portal account to choose its password (it works for a week), or ''
// when the website's address is not set. Saves the account.
const inviteLink = async (user) => {
  const clientUrl = getClientUrl();
  if (!clientUrl) return '';
  const { token, hash } = createToken();
  user.resetPasswordTokenHash = hash;
  user.resetPasswordExpires = new Date(Date.now() + INVITE_DAYS * DAY_MS);
  await user.save();
  return `${clientUrl}/reset-password/${token}?welcome=owner`;
};

module.exports = { inviteLink, INVITE_DAYS };
