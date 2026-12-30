#!/usr/bin/env node
/**
 * Local release APK build.
 *   node scripts/build-apk.js              -> arm64-v8a only (small, any 64-bit phone)
 *   node scripts/build-apk.js --universal  -> all CPU architectures
 *   add --prebuild to force `expo prebuild` (regenerates android/, full native rebuild)
 *
 * `expo prebuild` wipes and recreates android/ (including Gradle's build output),
 * so it only runs when android/ is missing or app.json / package.json / assets
 * changed since the last prebuild. Fills in ANDROID_HOME from the default SDK
 * location when it is not set.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'android');
const stampFile = path.join(androidDir, '.prebuild-stamp');
const isWindows = process.platform === 'win32';
const universal = process.argv.includes('--universal');
const forcePrebuild = process.argv.includes('--prebuild');

const env = { ...process.env };
if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
  const guess = isWindows
    ? path.join(env.LOCALAPPDATA || '', 'Android', 'Sdk')
    : process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Android', 'sdk')
      : path.join(os.homedir(), 'Android', 'Sdk');
  if (fs.existsSync(guess)) env.ANDROID_HOME = guess;
  else {
    console.error('ANDROID_HOME is not set and no SDK was found at ' + guess);
    process.exit(1);
  }
}

// Gradle needs a JDK: fall back to the one bundled with Android Studio.
if (!env.JAVA_HOME) {
  const jbr = isWindows
    ? path.join(env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr')
    : process.platform === 'darwin'
      ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home'
      : path.join(os.homedir(), 'android-studio', 'jbr');
  if (fs.existsSync(jbr)) env.JAVA_HOME = jbr;
}

// Release signing (see plugins/with-release-signing.js): unless already in the environment,
// load ANDROID_KEYSTORE_* / ANDROID_KEY_* from ~/.peoplehub-signing/signing.properties.
const signingFile = env.PEOPLEHUB_SIGNING_FILE || path.join(os.homedir(), '.peoplehub-signing', 'signing.properties');
if (!env.ANDROID_KEYSTORE_PATH && fs.existsSync(signingFile)) {
  for (const line of fs.readFileSync(signingFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) env[m[1]] = m[2];
  }
  console.log(`Release signing: ${signingFile}`);
} else if (!env.ANDROID_KEYSTORE_PATH) {
  console.warn(`No ${signingFile}: the APK will be signed with the DEBUG key`);
}

function run(command, args, cwd, { shell = false } = {}) {
  console.log(`\n> ${path.basename(command)} ${args.join(' ')}`);
  const cmd = shell && isWindows ? `"${command}"` : command;
  const result = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: shell && isWindows });
  if (result.error) console.error(result.error);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function newestMtime(target) {
  if (!fs.existsSync(target)) return 0;
  const stat = fs.statSync(target);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return fs
    .readdirSync(target)
    .reduce((max, name) => Math.max(max, newestMtime(path.join(target, name))), stat.mtimeMs);
}

function needsPrebuild() {
  if (forcePrebuild) return 'forced with --prebuild';
  if (!fs.existsSync(path.join(androidDir, 'gradlew'))) return 'android/ is missing';
  if (!fs.existsSync(stampFile)) return 'no prebuild stamp';
  const stamp = fs.statSync(stampFile).mtimeMs;
  const inputs = ['app.json', 'app.config.js', 'google-services.json', 'package.json', 'assets', 'plugins'].map((p) => path.join(root, p));
  const changed = inputs.find((p) => newestMtime(p) > stamp);
  return changed ? `${path.relative(root, changed)} changed` : null;
}

const reason = needsPrebuild();
if (reason) {
  console.log(`Running expo prebuild (${reason})`);
  // Run the project's Expo CLI with this Node directly: no npx/shell resolution involved.
  const expoCli = require.resolve('expo/bin/cli', { paths: [root] });
  run(process.execPath, [expoCli, 'prebuild', '-p', 'android'], root);
  fs.writeFileSync(stampFile, new Date().toISOString() + '\n');
} else {
  console.log('android/ is up to date with app.json and assets; skipping prebuild (use --prebuild to force)');
}

// Absolute path: Windows shells may refuse to run programs from the current directory
// (NoDefaultCurrentDirectoryInExePath).
const gradlew = path.join(androidDir, isWindows ? 'gradlew.bat' : 'gradlew');
const gradleArgs = ['assembleRelease'];
if (!universal) gradleArgs.push('-PreactNativeArchitectures=arm64-v8a');
run(gradlew, gradleArgs, androidDir, { shell: true }); // .bat needs a shell on Windows

const apk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const mb = (fs.statSync(apk).size / 1024 / 1024).toFixed(1);
console.log(`\nAPK (${universal ? 'universal' : 'arm64-v8a'}, ${mb} MB): ${apk}`);
