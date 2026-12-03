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

module.exports = { bcryptRounds, hashPassword };
