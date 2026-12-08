// One command for the browser tests: starts the API on a throwaway database (stack.js) and the
// website (Vite), runs browser.test.js, then stops both. Your real .env and database are not used.
//   npm install
//   npx playwright install chromium   (once)
//   npm test
const { spawn } = require('child_process');
const path = require('path');

const API_PORT = process.env.E2E_API_PORT || '5055';
const CLIENT_PORT = process.env.E2E_CLIENT_PORT || '5175';
const env = { ...process.env, E2E_API_PORT: API_PORT, E2E_CLIENT_URL: `http://localhost:${CLIENT_PORT}` };
const clientDir = path.join(__dirname, '..', 'client');

const children = [];
const start = (args, options = {}) => {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  child.stderr.on('data', (data) => process.stderr.write(data));
  children.push(child);
  return child;
};
const stopAll = () => children.forEach((child) => child.kill('SIGTERM'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (url, label, seconds = 180) => {
  for (let i = 0; i < seconds; i += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(1000);
  }
  throw new Error(`${label} did not start on ${url}`);
};

process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});

(async () => {
  start([path.join(__dirname, 'stack.js')], { env });
  start([path.join(clientDir, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', CLIENT_PORT, '--strictPort'], {
    cwd: clientDir,
    env: { ...env, VITE_API_URL: '/api', VITE_SITE_URL: '', API_PROXY_TARGET: `http://localhost:${API_PORT}` }
  });

  try {
    await waitFor(`http://localhost:${API_PORT}/api/health`, 'The API');
    await waitFor(`http://localhost:${CLIENT_PORT}/`, 'The website');
    const code = await new Promise((resolve) => {
      spawn(process.execPath, [path.join(__dirname, 'browser.test.js')], { stdio: 'inherit', env }).on('exit', resolve);
    });
    stopAll();
    process.exit(code);
  } catch (error) {
    console.error(error.message);
    stopAll();
    process.exit(1);
  }
})();
