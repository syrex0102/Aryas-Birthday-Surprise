const { spawn } = require('node:child_process');

const env = { ...process.env };

if (env.REPLIT_EXPO_DEV_DOMAIN) {
  env.EXPO_PACKAGER_PROXY_URL = /^https?:\/\//i.test(env.REPLIT_EXPO_DEV_DOMAIN)
    ? env.REPLIT_EXPO_DEV_DOMAIN
    : `https://${env.REPLIT_EXPO_DEV_DOMAIN}`;
}

if (env.REPLIT_DEV_DOMAIN) {
  env.EXPO_PUBLIC_DOMAIN = env.REPLIT_DEV_DOMAIN;
  env.REACT_NATIVE_PACKAGER_HOSTNAME = env.REPLIT_DEV_DOMAIN;
}

if (env.REPL_ID) {
  env.EXPO_PUBLIC_REPL_ID = env.REPL_ID;
}

const args = [require.resolve('expo/bin/cli'), 'start', '--localhost'];
if (env.PORT) args.push('--port', env.PORT);
const extraArgs = process.argv.slice(2);
if (extraArgs[0] === '--') extraArgs.shift();
args.push(...extraArgs);

const expo = spawn(process.execPath, args, { env, stdio: 'inherit' });

expo.on('error', (error) => {
  console.error(`Could not start Expo CLI: ${error.message}`);
  process.exitCode = 1;
});

expo.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
