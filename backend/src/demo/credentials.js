// Demo passwords are never stored in source.
// Seed reads DEMO_PASSWORD_<ROLE> or backend/.demo-credentials, and generates
// any missing value into that gitignored file. The file is the only copy.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROLES = ['admin', 'instructor', 'advisor', 'affairs', 'management', 'student'];
const CREDENTIALS_FILE = path.join(__dirname, '..', '..', '.demo-credentials');

function envName(role) {
  return `DEMO_PASSWORD_${role.toUpperCase()}`;
}

function generatePassword() {
  return crypto.randomBytes(18).toString('base64url');
}

function readExisting(file = CREDENTIALS_FILE) {
  const found = {};
  if (!fs.existsSync(file)) return found;
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1);
    if (ROLES.includes(key) && value) found[key] = value;
  }
  return found;
}

function resolvePasswords({ env = process.env, existing = {}, random = generatePassword } = {}) {
  const map = {};
  for (const role of ROLES) {
    const fromEnv = String(env[envName(role)] || '').trim();
    if (fromEnv) map[role] = fromEnv;
    else if (existing[role]) map[role] = String(existing[role]);
    else map[role] = random();
  }
  return map;
}

function writeCredentials(map, file = CREDENTIALS_FILE) {
  const lines = [
    '# Local demo passwords. Gitignored. Do not commit this file.',
    '# Override any line with DEMO_PASSWORD_ADMIN, DEMO_PASSWORD_INSTRUCTOR,',
    '# DEMO_PASSWORD_ADVISOR, DEMO_PASSWORD_AFFAIRS, DEMO_PASSWORD_MANAGEMENT,',
    '# or DEMO_PASSWORD_STUDENT.',
    ...ROLES.map((role) => `${role}=${map[role]}`),
    '',
  ];
  fs.writeFileSync(file, lines.join('\n'), { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    /* Windows has no Unix mode bits. The file is still gitignored. */
  }
}

function demoPasswords() {
  const existing = readExisting();
  const map = resolvePasswords({ existing });
  const changed = ROLES.some((role) => existing[role] !== map[role]);
  if (changed || !fs.existsSync(CREDENTIALS_FILE)) writeCredentials(map);
  return map;
}

function credentialFileNote() {
  return 'Demo passwords are in backend/.demo-credentials (gitignored), or in DEMO_PASSWORD_* environment variables. They are not printed.';
}

module.exports = {
  ROLES,
  CREDENTIALS_FILE,
  generatePassword,
  resolvePasswords,
  demoPasswords,
  credentialFileNote,
};
