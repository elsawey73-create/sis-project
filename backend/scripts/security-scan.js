// Fails when source, docs, or fixtures contain known secret patterns.
// Prints the rule and the file only. It does not print the matching text.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SKIP_DIRS = new Set([
  'node_modules', 'dist', '.git', 'coverage', 'build', '.gradle', '.idea',
]);
const SKIP_FILES = new Set(['package-lock.json']);

const RULES = [
  { name: 'vendor-key', re: new RegExp(['gsk', '_[A-Za-z0-9]{10,}'].join('')) },
  { name: 'google-key', re: new RegExp(['AIza', '[0-9A-Za-z\\-_]{20,}'].join('')) },
  { name: 'aws-key', re: /AKIA[0-9A-Z]{16}/ },
  { name: 'private-key', re: new RegExp(`${['-----', 'BEGIN '].join('')}(?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----`) },
  { name: 'slack-token', re: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'password-literal', re: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{3,}['"]/i },
  { name: 'hash-literal', re: /bcrypt\.hash(?:Sync)?\(\s*['"][^'"]{3,}['"]/ },
];

const BANNED = [
  ['Acu', 'Demo-'].join(''),
  ['Admin', '@123'].join(''),
  ['Doctor', '@123'].join(''),
  ['Student', '@123'].join(''),
  ['Advisor', '@123'].join(''),
  ['Affairs', '@123'].join(''),
  ['Manage', '@123'].join(''),
  ['Pass', '1234'].join(''),
  ['acu-dev', 'transcript'].join('-'),
];

function skipFile(name) {
  if (SKIP_FILES.has(name)) return true;
  if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) return true;
  if (name === '.demo-credentials' || name.endsWith('.demo-credentials')) return true;
  if (/\.(png|jpg|jpeg|webp|gif|ico|jar|woff2?|pdf|mp4)$/i.test(name)) return true;
  return false;
}

function walk(dir, hits) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, hits);
      continue;
    }
    if (!entry.isFile() || skipFile(entry.name)) continue;
    const stat = fs.statSync(full);
    if (stat.size > 1024 * 1024) continue;
    let text;
    try {
      text = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\u0000')) continue;
    const rel = path.relative(ROOT, full);
    for (const rule of RULES) {
      if (rule.re.test(text)) hits.push(`${rule.name} ${rel}`);
    }
    for (const needle of BANNED) {
      if (text.includes(needle)) hits.push(`banned-literal ${rel}`);
    }
  }
}

function scan() {
  const hits = [];
  walk(ROOT, hits);
  return hits;
}

if (require.main === module) {
  const hits = scan();
  if (hits.length) {
    console.error(`security scan failed (${hits.length})`);
    for (const hit of hits) console.error(hit);
    process.exit(1);
  }
  console.log('security scan ok');
}

module.exports = { scan };
