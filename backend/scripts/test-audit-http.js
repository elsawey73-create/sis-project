// Calls the real routers against the local database. No production host.
// Prints statuses only. Does not print passwords, tokens, or row contents.
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing the HTTP audit while NODE_ENV=production.');
  process.exit(1);
}

const crypto = require('crypto');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const express = require('express');

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'local_dev_jwt_secret_at_least_32_chars';
delete process.env.LLM_API_KEY;
delete process.env.RESEND_API_KEY;

const db = require('../src/config/db');
const { databaseConfig } = require('../src/config/env');
const { HttpError } = require('../src/utils/errors');
const { clearRateLimits } = require('../src/utils/rateLimit');
const { validateRequest } = require('../src/validation/request');
const { authenticate, authorize } = require('../src/middleware/auth');

const host = String(databaseConfig().host || '');
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.error('Refusing the HTTP audit because DB_HOST is not local.');
  process.exit(1);
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(validateRequest);
  app.use('/api/auth', require('../src/routes/auth'));
  app.use('/api', require('../src/routes/catalog'));
  app.use('/api/offerings', require('../src/routes/offerings'));
  app.use('/api/enrollments', require('../src/routes/enrollments'));
  app.use('/api/instructor', require('../src/routes/instructor'));
  app.use('/api/student', require('../src/routes/student'));
  app.use('/api/predictions', require('../src/routes/predictions'));
  app.use('/api/advisor', require('../src/routes/advisor'));
  app.get('/api/admin/ping', authenticate, authorize('admin'), (req, res) => res.json({ message: 'Hello admin' }));
  app.use('/api/admin', require('../src/routes/admin'));
  app.use('/api', require('../src/routes/features'));
  const { messages, notifications } = require('../src/routes/messages');
  app.use('/api/messages', messages);
  app.use('/api/notifications', notifications);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code });
    console.error(err.code || err.message);
    return res.status(500).json({ error: 'SERVER_ERROR' });
  });
  return app;
}

async function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function call(base, method, path, { token, body, ip } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(ip ? { 'X-Forwarded-For': ip } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, json };
}

(async () => {
  const stamp = crypto.randomBytes(3).toString('hex');
  const password = crypto.randomBytes(12).toString('base64url');
  const hash = await bcrypt.hash(password, 4);
  const logins = {
    admin: `secauditadm${stamp}`,
    a: `secauditA${stamp}`,
    b: `secauditB${stamp}`,
  };
  const deptCode = `Z${stamp}`.slice(0, 20);
  let deptId = null;
  let messageId = null;
  const server = await listen(buildApp());
  const base = `http://127.0.0.1:${server.address().port}`;
  clearRateLimits();
  try {
    const [dept] = await db.query(
      'INSERT INTO departments (code, name_ar, name_en) VALUES (?,?,?)',
      [deptCode, 'تدقيق', 'Audit']
    );
    deptId = dept.insertId;
    const insertUser = async (login, role) => {
      const [row] = await db.query(
        'INSERT INTO users (login_id, password_hash, full_name_ar, full_name_en, role) VALUES (?,?,?,?,?)',
        [login, hash, 'تدقيق', 'Audit', role]
      );
      return row.insertId;
    };
    const adminId = await insertUser(logins.admin, 'admin');
    const studentA = await insertUser(logins.a, 'student');
    const studentB = await insertUser(logins.b, 'student');
    await db.query(
      'INSERT INTO students (user_id, student_code, department_id, level, admission_year) VALUES (?,?,?,?,?)',
      [studentA, logins.a, deptId, 1, 2026]
    );
    await db.query(
      'INSERT INTO students (user_id, student_code, department_id, level, admission_year) VALUES (?,?,?,?,?)',
      [studentB, logins.b, deptId, 1, 2026]
    );
    const [message] = await db.query(
      'INSERT INTO messages (sender_id, receiver_id, subject, body) VALUES (?,?,?,?)',
      [studentB, adminId, 'audit', 'idor-marker']
    );
    messageId = message.insertId;

    const anon = await call(base, 'GET', '/api/admin/stats');
    assert.equal(anon.status, 401, 'admin stats without a token');
    const guarded = [
      ['GET', '/api/admin/ping'],
      ['GET', '/api/admin/activity'],
      ['GET', '/api/admin/settings'],
      ['GET', '/api/admin/backup'],
      ['GET', '/api/admin/users'],
      ['GET', '/api/admin/rooms'],
      ['GET', '/api/instructors'],
      ['GET', '/api/features/overview'],
      ['GET', '/api/features/admissions'],
      ['GET', '/api/features/affairs/summary'],
    ];
    for (const [method, path] of guarded) {
      const response = await call(base, method, path);
      assert.equal(response.status, 401, `${method} ${path} without a token`);
    }
    const create = await call(base, 'POST', '/api/admin/users', {
      body: {
        login_id: `secauditx${stamp}`,
        password: ['long', 'enough', 'password'].join('-'),
        full_name_ar: 'لا',
        role: 'admin',
      },
    });
    assert.equal(create.status, 401, 'creating an admin without a token');
    const [created] = await db.query('SELECT id FROM users WHERE login_id = ?', [`secauditx${stamp}`]);
    assert.equal(created.length, 0, 'unauthenticated create wrote a user');

    const loginA = await call(base, 'POST', '/api/auth/login', {
      body: { login_id: logins.a, password },
    });
    const loginB = await call(base, 'POST', '/api/auth/login', {
      body: { login_id: logins.b, password },
    });
    const loginAdmin = await call(base, 'POST', '/api/auth/login', {
      body: { login_id: logins.admin, password },
    });
    assert.equal(loginA.status, 200, 'student A login');
    assert.equal(loginAdmin.status, 200, 'admin login');
    const tokenA = loginA.json.token;
    const tokenB = loginB.json.token;
    const tokenAdmin = loginAdmin.json.token;

    const asStudent = await call(base, 'GET', '/api/admin/stats', { token: tokenA });
    assert.equal(asStudent.status, 403, 'student reading admin stats');
    const backup = await call(base, 'GET', '/api/admin/backup', { token: tokenA });
    assert.equal(backup.status, 403, 'student downloading the admin backup');
    const pay = await call(base, 'POST', `/api/features/billing/${studentA}/payments`, {
      token: tokenA,
      body: { amount: 10, method: 'cash' },
    });
    assert.equal(pay.status, 403, 'student recording a payment');
    const otherBill = await call(base, 'GET', `/api/features/billing/${studentB}`, { token: tokenA });
    assert.equal(otherBill.status, 403, 'student reading another billing statement');
    const otherPredict = await call(base, 'GET', `/api/predictions/students/${studentB}`, { token: tokenA });
    assert.equal(otherPredict.status, 403, 'student reading another prediction');
    const thread = await call(base, 'GET', `/api/messages/threads/${messageId}`, { token: tokenA });
    assert.equal(thread.status, 404, 'student reading another thread');
    assert.equal(JSON.stringify(thread.json).includes('idor-marker'), false);
    const ownThread = await call(base, 'GET', `/api/messages/threads/${messageId}`, { token: tokenB });
    assert.equal(ownThread.status, 200, 'sender reading their thread');
    const adminStats = await call(base, 'GET', '/api/admin/stats', { token: tokenAdmin });
    assert.equal(adminStats.status, 200, 'admin reading admin stats');

    const injected = await call(base, 'POST', '/api/auth/login', {
        body: { login_id: "' OR 1=1 --", password: 'x'.repeat(1) },
    });
    assert.equal(injected.status, 401, 'login treats the payload as a username');

    clearRateLimits();
    let limited = null;
    for (let i = 0; i < 11; i += 1) {
      limited = await call(base, 'POST', '/api/auth/login', {
        body: { login_id: logins.a, password: ['wrong', 'password'].join('-') },
      });
    }
    assert.equal(limited.status, 429, 'eleventh login is rate limited');
    console.log('http audit ok');
  } finally {
    clearRateLimits();
    const ids = Object.values(logins);
    if (messageId) await db.query('DELETE FROM messages WHERE id = ?', [messageId]);
    await db.query('DELETE FROM students WHERE student_code IN (?)', [ids]);
    await db.query('DELETE FROM users WHERE login_id IN (?)', [ids]);
    if (deptId) await db.query('DELETE FROM departments WHERE id = ?', [deptId]);
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  }
})().catch((err) => {
  console.error(err.message || 'http audit failed');
  process.exit(1);
});
