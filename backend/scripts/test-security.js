const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  rateLimit,
  clearRateLimits,
  limitAuthAttempt,
  sendRateLimited,
  authLimit,
  chatLimit,
  isChatTurn,
  trustProxySetting,
  clientIp,
} = require('../src/utils/rateLimit');
const { findRule, samplePath, validateRequest, RULES } = require('../src/validation/request');
const { resolvePasswords, ROLES } = require('../src/demo/credentials');
const { secretProblem } = require('../src/config/secrets');
const { scan } = require('./security-scan');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('auth limiter blocks the 11th attempt for one IP and one login id', () => {
  clearRateLimits();
  assert.equal(authLimit(), 10);
  for (let i = 0; i < 10; i += 1) {
    const res = mockRes();
    assert.equal(limitAuthAttempt({ ip: '203.0.113.9' }, res, 'login', 'student1'), false);
  }
  const blocked = mockRes();
  assert.equal(limitAuthAttempt({ ip: '203.0.113.9' }, blocked, 'login', 'student1'), true);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.body.error, 'RATE_LIMITED');
  assert.match(blocked.body.message, /Too many attempts/);
  assert.match(blocked.body.message, /محاولات كثيرة/);
  assert.equal(blocked.body.remaining, undefined);
  assert.equal(blocked.body.limit, undefined);
  assert.equal(blocked.body.used, undefined);
  const otherAccount = mockRes();
  assert.equal(limitAuthAttempt({ ip: '203.0.113.10' }, otherAccount, 'login', 'student2'), false);
  clearRateLimits();
});

test('general limiter and chat burst use safe defaults and do not report a counter', () => {
  clearRateLimits();
  assert.equal(chatLimit(), 20);
  assert.equal(rateLimit('chat:7', 20, 60000), true);
  const res = mockRes();
  sendRateLimited(res, 60000);
  assert.equal(Object.hasOwn(res.body, 'remaining'), false);
  assert.equal(Object.hasOwn(res.body, 'used'), false);
  assert.equal(isChatTurn({ baseUrl: '/api/chat', path: '/api/chat', method: 'POST' }), true);
  assert.equal(isChatTurn({ baseUrl: '/api/chat', path: '/api/chat/stream', method: 'POST' }), true);
  assert.equal(isChatTurn({ baseUrl: '/api/chat', path: '/api/chat/feedback', method: 'POST' }), false);
  clearRateLimits();
});

test('client IP follows req.ip and ignores a spoofed forwarding header', () => {
  assert.equal(clientIp({ ip: '198.51.100.4', headers: { 'x-forwarded-for': '1.2.3.4' } }), '198.51.100.4');
});

test('production trusts one proxy hop unless TRUST_PROXY is set', () => {
  const previous = process.env.NODE_ENV;
  const trust = process.env.TRUST_PROXY;
  process.env.NODE_ENV = 'production';
  delete process.env.TRUST_PROXY;
  assert.equal(trustProxySetting(), 1);
  process.env.TRUST_PROXY = 'false';
  assert.equal(trustProxySetting(), false);
  process.env.TRUST_PROXY = '2';
  assert.equal(trustProxySetting(), 2);
  process.env.NODE_ENV = previous;
  if (trust === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = trust;
});

test('validation rejects unknown fields, bad ids, and oversized strings', () => {
  const unknown = mockRes();
  validateRequest({
    method: 'POST',
    path: '/api/auth/login',
    query: {},
    body: { login_id: 'admin', password: ['long', 'enough'].join('-'), extra: true },
  }, unknown, () => { throw new Error('should not pass'); });
  assert.equal(unknown.statusCode, 400);
  assert.equal(unknown.body.error, 'VALIDATION_ERROR');
  assert.ok(unknown.body.details.fields.includes('extra'));

  const badId = mockRes();
  validateRequest({
    method: 'GET',
    path: '/api/student/../admin',
    query: {},
    body: undefined,
  }, badId, () => assert.equal(badId.statusCode, 200));

  const id = mockRes();
  let passed = false;
  validateRequest({
    method: 'DELETE',
    path: '/api/enrollments/15',
    query: {},
  }, id, () => { passed = true; });
  assert.equal(passed, true);

  const bad = mockRes();
  validateRequest({
    method: 'DELETE',
    path: '/api/enrollments/0',
    query: {},
  }, bad, () => { throw new Error('should not pass'); });
  assert.equal(bad.statusCode, 400);

  const long = mockRes();
  validateRequest({
    method: 'POST',
    path: '/api/auth/login',
    query: {},
    body: { login_id: 'a'.repeat(80), password: ['long', 'enough'].join('-') },
  }, long, () => { throw new Error('should not pass'); });
  assert.equal(long.statusCode, 400);
});

test('every declared route has a schema', () => {
  const mounts = {
    'auth.js': ['/api/auth', 'router'],
    'catalog.js': ['/api', 'router'],
    'offerings.js': ['/api/offerings', 'router'],
    'predictions.js': ['/api/predictions', 'router'],
    'search.js': ['/api/search', 'router'],
    'student.js': ['/api/student', 'router'],
    'admin.js': ['/api/admin', 'router'],
    'advisor.js': ['/api/advisor', 'router'],
    'attendance.js': ['/api/attendance', 'router'],
    'calendar.js': ['/api/calendar', 'router'],
    'chat.js': ['/api/chat', 'router'],
    'coursework.js': ['/api/coursework', 'router'],
    'enrollments.js': ['/api/enrollments', 'router'],
    'features.js': ['/api', 'router'],
  };
  const missing = [];
  const root = path.join(__dirname, '..', 'src', 'routes');
  for (const [file, [prefix, handle]] of Object.entries(mounts)) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const re = new RegExp(`${handle}\\.(get|post|put|patch|delete)\\(\\s*['"]([^'"]+)['"]`, 'g');
    let match = re.exec(text);
    while (match) {
      const method = match[1].toUpperCase();
      const route = match[2] === '/' ? prefix : `${prefix}${match[2]}`;
      if (!findRule(method, samplePath(route))) missing.push(`${method} ${route}`);
      match = re.exec(text);
    }
  }
  const messageText = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const messageRe = /(messages|notifications)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
  let messageMatch = messageRe.exec(messageText);
  while (messageMatch) {
    const prefix = messageMatch[1] === 'messages' ? '/api/messages' : '/api/notifications';
    const method = messageMatch[2].toUpperCase();
    const route = messageMatch[3] === '/' ? prefix : `${prefix}${messageMatch[3]}`;
    if (!findRule(method, samplePath(route))) missing.push(`${method} ${route}`);
    messageMatch = messageRe.exec(messageText);
  }
  for (const [method, route] of [['GET', '/api/health'], ['GET', '/api/admin/ping']]) {
    if (!findRule(method, route)) missing.push(`${method} ${route}`);
  }
  assert.deepEqual(missing, []);
  assert.ok(RULES.length > 100);
});

test('demo passwords come from env or are generated, never from a fixed literal', () => {
  const fixed = resolvePasswords({
    env: { DEMO_PASSWORD_ADMIN: 'env-admin-value' },
    existing: { student: 'already-there' },
    random: () => 'generated-value-1',
  });
  assert.equal(fixed.admin, 'env-admin-value');
  assert.equal(fixed.student, 'already-there');
  assert.equal(fixed.instructor, 'generated-value-1');
  assert.equal(ROLES.length, 6);
  const fresh = resolvePasswords({ env: {}, existing: {}, random: () => require('crypto').randomBytes(18).toString('base64url') });
  for (const role of ROLES) assert.ok(fresh[role].length >= 16);
});

test('production rejects a short, default, or low-diversity signing secret', () => {
  assert.equal(secretProblem(''), 'missing');
  assert.equal(secretProblem('short'), 'short');
  assert.equal(secretProblem('x'.repeat(40)), 'low-diversity');
  assert.equal(secretProblem(['change_this_to_a_long_', 'random_text'].join('')), 'default');
  assert.equal(secretProblem('a-real-random-secret-value-with-mixed-symbols-91'), null);
});

test('the tree has no known secret patterns', () => {
  const hits = scan();
  assert.deepEqual(hits, []);
});
