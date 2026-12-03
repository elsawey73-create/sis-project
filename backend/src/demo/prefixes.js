// Demo rows are recognized by these prefixes. Cleanup deletes only rows that
// match them, and never a user, course, or semester outside the prefix.
const USER_PREFIX = 'acudemo-';
const CODE_PREFIX = 'Z9';
const SEMESTER_PREFIX = 'Z9DEMO ';
const EMAIL_DOMAIN = '@z9demo.acu.test';
const SERIAL_PREFIX = 'Z9DEMO-';
const SETTING_KEY = 'z9demo_dataset';
const REGULATION_PREFIX = 'Z9DEMO ';

function assertNotProduction(argv) {
  const force = argv.includes('--force');
  if (process.env.NODE_ENV === 'production' && !force) {
    console.error('Refusing to change demo data while NODE_ENV=production. Pass --force to override.');
    process.exit(1);
  }
}

module.exports = {
  USER_PREFIX,
  CODE_PREFIX,
  SEMESTER_PREFIX,
  EMAIL_DOMAIN,
  SERIAL_PREFIX,
  SETTING_KEY,
  REGULATION_PREFIX,
  assertNotProduction,
};
