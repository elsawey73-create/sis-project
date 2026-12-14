const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// New hashes use cost 12. Older cost-10 hashes still verify.
function bcryptRounds() {
  const n = Number(process.env.BCRYPT_ROUNDS);
  if (Number.isInteger(n) && n >= 12 && n <= 15) return n;
  return 12;
}

function hashPassword(password) {
  return bcrypt.hash(String(password), bcryptRounds());
}

let dummyHashPromise = null;

function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = bcrypt.hash(crypto.randomBytes(24).toString('hex'), bcryptRounds());
  return dummyHashPromise;
}

// Always runs a bcrypt compare. A missing hash is compared against a throwaway
// hash so an unknown account does not return faster than a wrong password.
async function passwordMatches(hash, password) {
  const stored = hash ? String(hash) : await dummyHash();
  let ok = false;
  try {
    ok = await bcrypt.compare(String(password ?? ''), stored);
  } catch {
    ok = false;
  }
  return Boolean(hash) && ok;
}

function hashCost(hash) {
  const match = /^\$2[aby]\$(\d{2})\$/.exec(String(hash || ''));
  return match ? Number(match[1]) : null;
}

function shouldRehash(hash) {
  const cost = hashCost(hash);
  return cost != null && cost < bcryptRounds();
}

module.exports = { bcryptRounds, hashPassword, passwordMatches, shouldRehash };
