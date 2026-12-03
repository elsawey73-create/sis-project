// Startup checks for signing secrets. Never include the secret value in the message.

const WEAK_SECRETS = new Set([
  'change_this_to_a_long_random_text',
  'secret',
  'jwt_secret',
  'changeme',
  'password',
  'your_jwt_secret',
  'replace_me',
  'local_dev_jwt_secret_at_least_32_chars',
]);
WEAK_SECRETS.add(['acu-dev', 'transcript'].join('-'));

function secretProblem(value) {
  const text = value == null ? '' : String(value);
  if (!text) return 'missing';
  if (text.length < 32) return 'short';
  if (WEAK_SECRETS.has(text)) return 'default';
  if (new Set(text).size < 8) return 'low-diversity';
  return null;
}

function assertSigningSecrets() {
  const access = secretProblem(process.env.JWT_SECRET);
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is required. Set it in backend/.env.');
    process.exit(1);
  }
  const production = process.env.NODE_ENV === 'production';
  if (production && access) {
    console.error('JWT_SECRET is too weak for production. Use at least 32 characters of a random value, not a placeholder.');
    process.exit(1);
  }
  const refresh = process.env.JWT_REFRESH_SECRET;
  if (production && refresh) {
    const problem = secretProblem(refresh);
    if (problem) {
      console.error('JWT_REFRESH_SECRET is too weak for production. Use at least 32 characters of a random value, not a placeholder.');
      process.exit(1);
    }
  }
}

module.exports = { secretProblem, assertSigningSecrets, WEAK_SECRETS };
