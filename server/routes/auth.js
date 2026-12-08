const express = require('express');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { getJwtSecret } = require('../utils/jwtSecret');
const { normalisePhone } = require('../utils/phone');
const { createToken, hashToken } = require('../utils/tokens');
const { getClientUrl } = require('../utils/clientUrl');
const { rateLimit } = require('../utils/rateLimit');
const { linkGuestBookings } = require('../utils/linkBookings');
const { googleClientId, isAdminEmail } = require('../utils/authConfig');
const {
  sendVerificationEmail, sendPasswordResetEmail, sendPasswordChangedEmail
} = require('../utils/accountEmails');

const router = express.Router();
const googleClient = new OAuth2Client();

const MIN_PASSWORD = 8;
const MINUTE = 60 * 1000;

const signToken = (user) => jwt.sign(
  { userId: user._id, role: user.role, tv: user.tokenVersion || 0 },
  getJwtSecret(),
  { expiresIn: '7d' }
);

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  role: user.role,
  emailVerified: Boolean(user.emailVerified),
  hasPassword: Boolean(user.password),
  googleLinked: Boolean(user.googleId),
  // The address is in ADMIN_EMAIL but the account isn't an admin yet: the dashboard explains
  // how to finish (sign in with Google, or reset the password once).
  adminInvite: user.role !== 'admin' && isAdminEmail(user.email)
});

// Coerce to a plain string so a JSON object like {"$gt": ""} can't become a query operator.
const normaliseEmail = (value) => String(value || '').trim().toLowerCase();
const isEmail = (email) => email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
const cleanName = (value) => String(value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
const isToken = (value) => /^[a-f0-9]{64}$/.test(String(value || ''));

const emailKey = (req) => normaliseEmail(req.body?.email);

// An account whose email is in ADMIN_EMAIL becomes an admin, but only when its owner has just
// proved the address is theirs: by signing in with Google, or with a password reset link.
// Confirming the email is not enough: anyone can sign up with someone else's address, and if
// the owner then clicked the confirmation link, the stranger's password would open the admin
// panel. For the same reason a Google sign-in that makes an admin removes any password the
// account had (the owner can add one in Admin → My Account) and signs out other sessions.
const promoteListedAdmin = (user, { viaGoogle = false } = {}) => {
  if (user.role === 'admin' || !isAdminEmail(user.email)) return;
  user.role = 'admin';
  if (viaGoogle) {
    user.password = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
};

const startEmailVerification = async (user) => {
  const clientUrl = getClientUrl();
  if (!clientUrl) {
    console.error('[AUTH] CLIENT_URL is not set, so verification emails cannot be sent.');
    return false;
  }
  const { token, hash } = createToken();
  user.emailVerificationTokenHash = hash;
  user.emailVerificationExpires = new Date(Date.now() + 48 * 60 * MINUTE);
  await user.save();
  await sendVerificationEmail(user, `${clientUrl}/verify-email/${token}`);
  return true;
};


router.post('/register',
  rateLimit({ name: 'register', windowMs: 60 * MINUTE, max: 10 }),
  async (req, res) => {
    // `role` is never read from the request: anyone who signs up is a customer.
    const name = cleanName(req.body.name);
    const email = normaliseEmail(req.body.email);
    const password = String(req.body.password || '');
    const phoneInput = req.body.phone;

    if (!name) return res.status(400).json({ message: 'Please enter your name.' });
    if (!isEmail(email)) return res.status(400).json({ message: 'Please enter a valid email address.' });
    if (password.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD} characters.` });
    }
    let phone;
    if (phoneInput !== undefined && String(phoneInput).trim() !== '') {
      phone = normalisePhone(phoneInput);
      if (!phone) return res.status(400).json({ message: 'Please enter a valid phone number (add the country code if outside India).' });
    }

    if (await User.exists({ email })) {
      return res.status(400).json({ message: 'An account with this email already exists. Please log in instead.' });
    }

    const user = await User.create({ name, email, password, phone, role: 'user' });
    await startEmailVerification(user);

    res.status(201).json({
      message: 'Account created. Please check your email to confirm your address.',
      token: signToken(user),
      user: publicUser(user)
    });
  });


router.post('/login',
  rateLimit({ name: 'login-ip', windowMs: 15 * MINUTE, max: 30 }),
  rateLimit({ name: 'login-email', windowMs: 15 * MINUTE, max: 10, key: emailKey }),
  async (req, res) => {
    const email = normaliseEmail(req.body.email);
    const password = String(req.body.password || '');

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Incorrect email or password.' });
    }
    if (!user.password) {
      return res.status(400).json({
        message: user.googleId
          ? 'This account uses Google sign-in. Use "Continue with Google", or reset your password to add one.'
          : 'Please use "Forgot password" to set a password for this account.'
      });
    }
    if (!(await user.comparePassword(password))) {
      return res.status(400).json({ message: 'Incorrect email or password.' });
    }

    res.json({ message: 'Login successful', token: signToken(user), user: publicUser(user) });
  });


// Google sign-in with an ID token from Google's button. The token is checked against
// our own client ID, so tokens issued to other apps are rejected.
router.post('/google',
  rateLimit({ name: 'google', windowMs: 15 * MINUTE, max: 30 }),
  async (req, res) => {
    const clientId = googleClientId();
    if (!clientId) {
      return res.status(503).json({ message: 'Google sign-in is not set up yet. Please use email and password.' });
    }
    const credential = req.body.credential;
    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({ message: 'Google sign-in failed. Please try again.' });
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      return res.status(400).json({ message: 'Google sign-in failed. Please try again.' });
    }
    if (!payload?.email || !payload.email_verified) {
      return res.status(400).json({ message: 'Your Google account email is not verified.' });
    }

    const email = normaliseEmail(payload.email);
    let user = await User.findOne({ email });

    if (user) {
      if (user.googleId && user.googleId !== payload.sub) {
        return res.status(400).json({ message: 'This email is linked to a different Google account.' });
      }
      if (!user.googleId) {
        user.googleId = payload.sub;
        // Someone may have registered this email without owning it. Google proves who owns
        // it, so the unconfirmed password and any sessions made with it stop working.
        if (user.password && !user.emailVerified) {
          user.password = undefined;
          user.tokenVersion = (user.tokenVersion || 0) + 1;
        }
      }
      user.emailVerified = true;
      user.emailVerificationTokenHash = undefined;
      user.emailVerificationExpires = undefined;
    } else {
      user = new User({
        name: cleanName(payload.name) || email.split('@')[0],
        email,
        googleId: payload.sub,
        emailVerified: true,
        role: 'user'
      });
    }
    promoteListedAdmin(user, { viaGoogle: true });
    await user.save();

    await linkGuestBookings(user);
    res.json({ message: 'Google login successful', token: signToken(user), user: publicUser(user) });
  });


router.get('/profile', auth, async (req, res) => {
  const user = await User.findById(req.user._id);
  res.json({ user: publicUser(user) });
});


router.put('/profile', auth, async (req, res) => {
  const user = await User.findById(req.user._id);

  if ('name' in req.body) {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ message: 'Please enter your name.' });
    user.name = name;
  }
  if ('phone' in req.body) {
    if (req.body.phone === null || String(req.body.phone).trim() === '') {
      user.phone = undefined;
    } else {
      const phone = normalisePhone(req.body.phone);
      if (!phone) return res.status(400).json({ message: 'Please enter a valid phone number (add the country code if outside India).' });
      user.phone = phone;
    }
  }

  await user.save();
  res.json({ message: 'Profile updated.', user: publicUser(user) });
});


// Change (or, for Google-only accounts, set) the password. Signs out other devices.
router.put('/password', auth,
  rateLimit({ name: 'password-change', windowMs: 15 * MINUTE, max: 10, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const user = await User.findById(req.user._id);
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD} characters.` });
    }
    if (user.password && !(await user.comparePassword(req.body.currentPassword))) {
      return res.status(400).json({ message: 'Your current password is not correct.' });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await sendPasswordChangedEmail(user);

    res.json({ message: 'Password updated. Other devices have been signed out.', token: signToken(user), user: publicUser(user) });
  });


router.post('/forgot-password',
  rateLimit({ name: 'forgot-ip', windowMs: 60 * MINUTE, max: 10 }),
  rateLimit({ name: 'forgot-email', windowMs: 60 * MINUTE, max: 3, key: emailKey }),
  async (req, res) => {
    const email = normaliseEmail(req.body.email);
    if (!isEmail(email)) return res.status(400).json({ message: 'Please enter a valid email address.' });

    const clientUrl = getClientUrl();
    if (!clientUrl) {
      console.error('[AUTH] CLIENT_URL is not set, so password reset links cannot be built.');
      return res.status(503).json({ message: 'Password reset is not available right now. Please contact us.' });
    }

    const user = await User.findOne({ email });
    if (user) {
      const { token, hash } = createToken();
      user.resetPasswordTokenHash = hash;
      user.resetPasswordExpires = new Date(Date.now() + 30 * MINUTE);
      await user.save();
      await sendPasswordResetEmail(user, `${clientUrl}/reset-password/${token}`);
    }

    // Same answer either way, so nobody can find out which emails have accounts.
    res.json({ message: 'If an account exists for that email, we have sent a link to reset the password. It works for 30 minutes.' });
  });


router.post('/reset-password',
  rateLimit({ name: 'reset', windowMs: 60 * MINUTE, max: 15 }),
  async (req, res) => {
    const invalid = { message: 'This reset link is invalid or has expired. Please request a new one.' };
    const password = String(req.body.password || '');
    if (password.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD} characters.` });
    }
    if (!isToken(req.body.token)) return res.status(400).json(invalid);

    const user = await User.findOne({
      resetPasswordTokenHash: hashToken(req.body.token),
      resetPasswordExpires: { $gt: new Date() }
    });
    if (!user) return res.status(400).json(invalid);

    user.password = password;
    user.resetPasswordTokenHash = undefined;
    user.resetPasswordExpires = undefined;
    user.emailVerified = true; // the email link proves they own the address
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    promoteListedAdmin(user);
    await user.save();
    await linkGuestBookings(user);

    res.json({ message: 'Your password has been reset.', token: signToken(user), user: publicUser(user) });
  });


router.post('/verify-email',
  rateLimit({ name: 'verify', windowMs: 60 * MINUTE, max: 20 }),
  async (req, res) => {
    const invalid = { message: 'This confirmation link is invalid or has expired. Log in and ask for a new one from your profile.' };
    if (!isToken(req.body.token)) return res.status(400).json(invalid);

    const user = await User.findOne({
      emailVerificationTokenHash: hashToken(req.body.token),
      emailVerificationExpires: { $gt: new Date() }
    });
    if (!user) return res.status(400).json(invalid);

    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();
    await linkGuestBookings(user);
    res.json({ message: 'Thank you, your email address is confirmed.' });
  });


router.post('/resend-verification', auth,
  rateLimit({ name: 'resend-verify', windowMs: 60 * MINUTE, max: 3, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const user = await User.findById(req.user._id);
    if (user.emailVerified) return res.json({ message: 'Your email address is already confirmed.' });
    if (!(await startEmailVerification(user))) {
      return res.status(503).json({ message: 'Email confirmation is not available right now. Please try later.' });
    }
    res.json({ message: `We sent a new confirmation link to ${user.email}.` });
  });

module.exports = router;
