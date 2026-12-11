const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String
  },
  googleId: {
    type: String
  },
  // Stored normalised, e.g. +919847012345 (see utils/phone.js).
  phone: {
    type: String,
    trim: true
  },
  // 'owner': a partner who uses the owner portal: a stay owner (the stays in `ownedStays`), a
  // bike rental agency (`ownedAgency`), or both.
  role: {
    type: String,
    enum: ['user', 'admin', 'owner'],
    default: 'user'
  },
  ownedStays: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Stay'
  }],
  ownedAgency: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency'
  },
  emailVerified: {
    type: Boolean,
    default: false
  },
  // Bumped to log the user out everywhere (password change/reset, account takeover protection).
  tokenVersion: {
    type: Number,
    default: 0
  },
  emailVerificationTokenHash: String,
  emailVerificationExpires: Date,
  resetPasswordTokenHash: String,
  resetPasswordExpires: Date
}, {
  timestamps: true
});


userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return;
  this.password = await bcrypt.hash(this.password, 10);
});


userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;
  return await bcrypt.compare(String(candidatePassword || ''), this.password);
};

// Never send secrets to the browser, even by accident.
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.emailVerificationTokenHash;
    delete ret.emailVerificationExpires;
    delete ret.resetPasswordTokenHash;
    delete ret.resetPasswordExpires;
    delete ret.tokenVersion;
    return ret;
  }
});

module.exports = mongoose.model('User', userSchema);
