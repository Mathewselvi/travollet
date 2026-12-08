const Package = require('../models/Package');

// Bookings an admin entered for a phone/WhatsApp customer have no account. When that
// customer later proves they own the email (Google sign-in, email confirmation or a
// password reset), attach those bookings to their account so they see them online.
const linkGuestBookings = async (user) => {
  if (!user || !user.email || !user.emailVerified) return;
  await Package.updateMany({ userId: null, 'customer.email': user.email }, { userId: user._id });
};

module.exports = { linkGuestBookings };
