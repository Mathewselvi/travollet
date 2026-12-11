const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getJwtSecret } = require('../utils/jwtSecret');

const SAFE_FIELDS = '-password -emailVerificationTokenHash -resetPasswordTokenHash';

// Resolves the logged-in user from the "Authorization: Bearer <token>" header.
// A token stops working when the user's tokenVersion changes (password change/reset).
const authenticate = async (req) => {
  const header = req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return { status: 401, message: 'Please log in to continue.' };

  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch (error) {
    if (error.message.includes('JWT_SECRET')) throw error; // server misconfiguration, not a bad token
    return { status: 401, message: 'Your session has expired. Please log in again.' };
  }

  const user = await User.findById(decoded.userId).select(SAFE_FIELDS);
  if (!user || (decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    return { status: 401, message: 'Your session has expired. Please log in again.' };
  }
  return { user };
};

const auth = async (req, res, next) => {
  try {
    const result = await authenticate(req);
    if (!result.user) return res.status(result.status).json({ message: result.message });
    req.user = result.user;
    return next();
  } catch (error) {
    return next(error);
  }
};

// For things anyone may do, signed in or not (sending a booking request as a guest).
// No token: carries on as a guest. A token that is sent must be valid, so a signed-in
// customer whose session ran out is asked to log in again instead of silently becoming a guest.
const optionalAuth = async (req, res, next) => {
  if (!req.header('Authorization')) return next();
  return auth(req, res, next);
};

const adminAuth = async (req, res, next) => {
  try {
    const result = await authenticate(req);
    if (!result.user) return res.status(result.status).json({ message: result.message });
    if (result.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Admin privileges required.' });
    }
    req.user = result.user;
    return next();
  } catch (error) {
    return next(error);
  }
};

// Stay owners, for the owner portal: their own stays only (see routes/owner.js).
const ownerAuth = async (req, res, next) => {
  try {
    const result = await authenticate(req);
    if (!result.user) return res.status(result.status).json({ message: result.message });
    if (result.user.role !== 'owner') {
      return res.status(403).json({ message: 'This page is for property owners who work with us.' });
    }
    req.user = result.user;
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { auth, optionalAuth, adminAuth, ownerAuth };
