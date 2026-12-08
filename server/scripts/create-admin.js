// Creates an admin account, or turns an existing account into an admin and resets its password.
//
//   npm run create-admin -- --email you@example.com --name "Your Name"
//
// You'll be asked for the password, which is not shown on screen. For automation you can set
// ADMIN_PASSWORD instead. Uses MONGODB_URI from server/.env, so check which database it points to.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });
const readline = require('readline');
const mongoose = require('mongoose');
const User = require('../models/User');

const MIN_LENGTH = 12;

const arg = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
};

const askHidden = (question) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  process.stdout.write(question);
  rl._writeToOutput = () => {}; // don't echo the password
  rl.question('', (answer) => {
    rl.close();
    process.stdout.write('\n');
    resolve(answer);
  });
});

const main = async () => {
  const email = String(arg('email') || '').trim().toLowerCase();
  const name = String(arg('name') || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error('Usage: npm run create-admin -- --email you@example.com [--name "Your Name"]');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set in server/.env');
    process.exit(1);
  }

  const password = process.env.ADMIN_PASSWORD || await askHidden(`Admin password (at least ${MIN_LENGTH} characters): `);
  if (password.length < MIN_LENGTH) {
    console.error(`Please use at least ${MIN_LENGTH} characters.`);
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  let user = await User.findOne({ email });
  if (user) {
    user.role = 'admin';
    user.password = password;
    user.emailVerified = true;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // signs out any old sessions
    if (name) user.name = name;
  } else {
    user = new User({ name: name || 'Admin', email, password, role: 'admin', emailVerified: true });
  }
  await user.save();
  console.log(`Admin account ready: ${email}. Log in on the website to open the admin panel.`);
  await mongoose.disconnect();
};

main().catch(async (error) => {
  console.error('Could not create the admin:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
