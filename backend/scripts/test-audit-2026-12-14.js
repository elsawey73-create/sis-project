const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'local_dev_jwt_secret_at_least_32_chars';
delete process.env.LLM_API_KEY;
delete process.env.RESEND_API_KEY;
delete process.env.PASSWORD_RESET_RETURN_LINK;

const { resetPageLink } = require('../src/controllers/authController');
const { validateHeaderValue } = require('http');
const { decodeUpload, contentDisposition } = require('../src/utils/uploads');
const { clearRateLimits } = require('../src/utils/rateLimit');
const { HttpError } = require('../src/utils/errors');
const db = require('../src/config/db');

delete process.env.LLM_API_KEY;

const REPO = path.join(__dirname, '..', '..');
const originalQuery = db.query.bind(db);

function reqWithOrigin(origin) {
  return { get: (name) => (String(name).toLowerCase() === 'origin' ? origin : '') };
}

function withFrontend(value, fn) {
  const previous = process.env.FRONTEND_URL;
  const previousEnv = process.env.NODE_ENV;
  if (value === undefined) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = value;
  try {
    return fn();
  } finally {
    process.env.NODE_ENV = previousEnv;
    if (previous === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous;
  }
}

test('password reset link ignores a public Origin when FRONTEND_URL is unset', () => {
  withFrontend(undefined, () => {
    process.env.NODE_ENV = 'production';
    const produced = resetPageLink(reqWithOrigin('https://evil.example'), 'reset-token');
    assert.equal(produced.includes('evil.example'), false);
    assert.equal(produced.startsWith('/reset-password?token='), true);

    process.env.NODE_ENV = 'development';
    const devPublic = resetPageLink(reqWithOrigin('https://evil.example'), 'reset-token');
    assert.equal(devPublic.includes('evil.example'), false);
    const publicIp = resetPageLink(reqWithOrigin('http://8.8.8.8:5173'), 'reset-token');
    assert.equal(publicIp.includes('8.8.8.8'), false);
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'http://app.example';
    const insecure = resetPageLink(reqWithOrigin('https://evil.example'), 'reset-token');
    assert.equal(insecure.includes('app.example'), false);
    assert.equal(insecure.startsWith('/reset-password?token='), true);
  });
});

test('password reset link keeps FRONTEND_URL and a development LAN origin', () => {
  withFrontend('https://app.example', () => {
    process.env.NODE_ENV = 'production';
    const produced = resetPageLink(reqWithOrigin('https://evil.example'), 'reset-token');
    assert.equal(produced, 'https://app.example/reset-password?token=reset-token');
  });
  withFrontend(undefined, () => {
    process.env.NODE_ENV = 'development';
    const lan = resetPageLink(reqWithOrigin('http://192.168.1.20:5173'), 'reset-token');
    assert.equal(lan, 'http://192.168.1.20:5173/reset-password?token=reset-token');
  });
});

test('office uploads must match the declared container, not only the mime label', () => {
  const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
  assert.throws(
    () => decodeUpload({
      file_base64: exe.toString('base64'),
      file_name: 'notes.docx',
      file_mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }, { maxBytes: 100000 }),
    (err) => err instanceof HttpError && err.code === 'FILE_TYPE'
  );
  const text = Buffer.from('hello notes');
  assert.throws(
    () => decodeUpload({
      file_base64: text.toString('base64'),
      file_name: 'notes.doc',
      file_mime: 'application/msword',
    }, { maxBytes: 100000 }),
    (err) => err instanceof HttpError && err.code === 'FILE_TYPE'
  );
  const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(32, 1)]);
  const docx = decodeUpload({
    file_base64: zip.toString('base64'),
    file_name: 'notes.docx',
    file_mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }, { maxBytes: 100000 });
  assert.equal(docx.file_mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(docx.file_name, 'notes.docx');
  assert.match(docx.stored_name, /^[a-f0-9]{32}\.docx$/);
});

test('a download name keeps the sanitised original and drops header and path characters', () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(16, 2)]);
  const uploaded = decodeUpload({
    file_base64: pdf.toString('base64'),
    file_name: 'reports/../../my notes".pdf\r\nX-Evil: 1',
    file_mime: 'application/pdf',
  }, { maxBytes: 100000 });
  assert.equal(uploaded.file_name, 'my notes.pdf');
  assert.match(uploaded.stored_name, /^[a-f0-9]{32}\.pdf$/);
  const header = contentDisposition(uploaded.file_name, uploaded.file_mime);
  assert.equal(header, 'attachment; filename="my notes.pdf"; filename*=UTF-8\'\'my%20notes.pdf');
  assert.equal(header.includes('\r'), false);
  assert.equal(header.includes('\n'), false);
  assert.equal(header.includes('X-Evil'), false);
  assert.equal(/^[\u0020-\u007e]+$/.test(header), true);
  validateHeaderValue('Content-Disposition', header);
});

test('an Arabic download name stays in filename* and the header stays ASCII', () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(8, 3)]);
  const uploaded = decodeUpload({
    file_base64: pdf.toString('base64'),
    file_name: 'folder/تقرير المحاضرة.pdf\r\nX-Evil: 1',
    file_mime: 'application/pdf',
  }, { maxBytes: 100000 });
  assert.equal(uploaded.file_name, 'تقرير المحاضرة.pdf');
  const header = contentDisposition(uploaded.file_name, uploaded.file_mime);
  assert.equal(
    header,
    'attachment; filename="download.pdf"; filename*=UTF-8\'\'%D8%AA%D9%82%D8%B1%D9%8A%D8%B1%20%D8%A7%D9%84%D9%85%D8%AD%D8%A7%D8%B6%D8%B1%D8%A9.pdf'
  );
  assert.equal(header.includes('\r'), false);
  assert.equal(header.includes('X-Evil'), false);
  assert.equal(/^[\u0020-\u007e]+$/.test(header), true);
  validateHeaderValue('Content-Disposition', header);
});

test('a download extension follows the verified content type', () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(8, 4)]);
  const uploaded = decodeUpload({
    file_base64: pdf.toString('base64'),
    file_name: 'page.html',
    file_mime: 'application/pdf',
  }, { maxBytes: 100000 });
  assert.equal(uploaded.file_mime, 'application/pdf');
  assert.equal(uploaded.file_name, 'page.pdf');
  assert.match(uploaded.stored_name, /^[a-f0-9]{32}\.pdf$/);
  const header = contentDisposition('page.html', 'application/pdf');
  assert.equal(header, 'attachment; filename="page.pdf"; filename*=UTF-8\'\'page.pdf');
  validateHeaderValue('Content-Disposition', header);
});

test('gitignore covers env files, keys, and database dumps, and keeps migrations', () => {
  const ignored = (file) => {
    try {
      execFileSync('git', ['check-ignore', '-q', file], { cwd: REPO });
      return true;
    } catch {
      return false;
    }
  };
  assert.equal(ignored('backend/.env'), true);
  assert.equal(ignored('frontend/.env.local'), true);
  assert.equal(ignored('secrets/private.key'), true);
  assert.equal(ignored('certs/app.p12'), true);
  assert.equal(ignored('backups/db.dump'), true);
  assert.equal(ignored('backups/dump.sql.gz'), true);
  assert.equal(ignored('backend/sql/001_init.sql'), false);
  assert.equal(ignored('backup.sql'), true);
  assert.equal(ignored('backend/sql/999_future.sql'), false);
});

function gradeRow() {
  return {
    enrollment_id: 7,
    course_id: 3,
    credit_hours: 3,
    points: 3.7,
    letter: 'A-',
    total: 91,
    start_date: '2024-09-01',
    code: 'CS101',
    name_ar: 'مقدمة',
    name_en: 'Intro',
    term_ar: 'خريف',
    term_en: 'Fall',
    semester_id: 1,
    semester_ar: 'خريف',
    semester_en: 'Fall',
    has_practical: 0,
  };
}

function installHoldStub() {
  db.query = async (sql) => {
    const text = String(sql);
    if (text.includes('token_version')) return [[{ token_version: 1, role: 'student' }]];
    if (text.includes('financial_holds')) {
      return [[{ blocks_registration: 0, hides_results: 1, reason: 'fees' }]];
    }
    if (text.includes('full_name_ar') && text.includes('student_code')) {
      return [[{
        full_name_ar: 'طالب',
        full_name_en: 'Student',
        student_code: 'S1',
        level: 1,
        admission_year: 2024,
        department_ar: 'ح',
        department_en: 'CS',
      }]];
    }
    if (text.includes('g.points') || text.includes('g.letter') || text.includes('JOIN grades') || text.includes('g.total')) {
      return [[gradeRow()]];
    }
    if (text.includes('preferred_lang')) return [[{ preferred_lang: 'en' }]];
    if (text.includes('FROM semesters') || text.includes('semesters WHERE')) {
      return [[{ id: 1, name_ar: 'خريف', name_en: 'Fall', registration_open: 1 }]];
    }
    if (text.includes('COUNT(*) AS courses')) return [[{ courses: 1, credits: 3 }]];
    if (text.includes('AS credits')) return [[{ credits: 3 }]];
    if (text.includes('sub.grade')) {
      return [[{ id: 1, title: 'Homework', code: 'CS101', grade: 91, submission_id: 4 }]];
    }
    if (text.includes('att.score')) {
      return [[{ id: 2, title: 'Quiz', code: 'CS101', score: 88 }]];
    }
    if (text.includes('FROM courses c WHERE c.department_id')) {
      return [[{ id: 9, code: 'CS101', name_ar: 'مقدمة', name_en: 'Intro', credit_hours: 3 }]];
    }
    if (text.includes("e.status IN ('completed','failed','enrolled')")) {
      return [[{ course_id: 9, status: 'completed' }]];
    }
    if (text.includes('FROM career_tracks')) {
      return [[{ id: 1, code: 'SOFT', name_ar: 'مهارات', name_en: 'Soft' }]];
    }
    if (text.includes('track_skills')) {
      return [[{ track_id: 1, skill_id: 1, code: 'JS', name_ar: 'ج', name_en: 'JS', weight: 1 }]];
    }
    if (text.includes('FROM course_skills')) return [[{ course_id: 9, skill_id: 1, weight: 1 }]];
    if (text.includes("e.status = 'completed'")) return [[{ course_id: 9 }]];
    if (text.includes('INSERT') || text.includes('UPDATE')) return [{ insertId: 1, affectedRows: 1 }];
    return [[]];
  };
}

function restoreQuery() {
  db.query = originalQuery;
}

function tokenFor(id = 42) {
  return jwt.sign(
    { id, role: 'student', tv: 1, typ: 'access' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: 120 }
  );
}

function buildApp() {
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/student', require('../src/routes/student'));
  app.use('/api/coursework', require('../src/routes/coursework'));
  app.use('/api/offerings', require('../src/routes/offerings'));
  app.use('/api/enrollments', require('../src/routes/enrollments'));
  app.use('/api/chat', require('../src/routes/chat'));
  app.use('/api/predictions', require('../src/routes/predictions'));
  app.use('/api', require('../src/routes/features'));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code });
    console.error(err);
    return res.status(500).json({ error: 'SERVER_ERROR', detail: err.message });
  });
  return app;
}

async function call(app, method, apiPath, { token, body } = {}) {
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}${apiPath}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const buf = Buffer.from(await res.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString('utf8')); } catch { json = null; }
    return { status: res.status, json, text: buf.toString('utf8') };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('a financial hold hides grades on the other student endpoints and the assistant', async () => {
  installHoldStub();
  clearRateLimits();
  try {
    const app = buildApp();
    const token = tokenFor();
    const exported = await call(app, 'GET', '/api/student/export.xlsx', { token });
    assert.equal(exported.status, 403);
    assert.equal(exported.json && exported.json.error, 'RESULTS_HIDDEN');

    const summary = await call(app, 'GET', '/api/student/summary', { token });
    assert.equal(summary.status, 200);
    assert.equal(summary.json.results_hidden, true);
    assert.equal(summary.json.standing.cgpa, null);
    assert.equal(JSON.stringify(summary.json).includes('3.7'), false);
    assert.equal(JSON.stringify(summary.json).includes('A-'), false);

    const dashboard = await call(app, 'GET', '/api/student/dashboard', { token });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.json.results_hidden, true);
    assert.equal(dashboard.json.creditsEarned, null);
    assert.equal(dashboard.json.passed, null);
    assert.equal(JSON.stringify(dashboard.json).includes('3.7'), false);

    const chat = await call(app, 'POST', '/api/chat', {
      token,
      body: { message: 'what is my grade', lang: 'en' },
    });
    assert.equal(chat.status, 200);
    assert.equal(JSON.stringify(chat.json).includes('A-'), false);
    assert.equal(JSON.stringify(chat.json).includes('91'), false);
    assert.match(chat.json.reply, /hidden/i);

    const profile = await call(app, 'POST', '/api/chat', {
      token,
      body: { message: 'what is my gpa', lang: 'en' },
    });
    assert.equal(JSON.stringify(profile.json).includes('3.7'), false);

    const predicted = await call(app, 'GET', '/api/predictions/me', { token });
    assert.equal(predicted.status, 403);
    assert.equal(predicted.json.error, 'RESULTS_HIDDEN');

    const audit = await call(app, 'GET', '/api/features/audit/me', { token });
    assert.equal(audit.status, 403);
    assert.equal(audit.json.error, 'RESULTS_HIDDEN');

    const whatIf = await call(app, 'POST', '/api/features/what-if', { token, body: {} });
    assert.equal(whatIf.status, 403);
    assert.equal(whatIf.json.error, 'RESULTS_HIDDEN');

    const issued = await call(app, 'POST', '/api/features/documents', {
      token,
      body: { kind: 'transcript', format: 'json' },
    });
    assert.equal(issued.status, 403);
    assert.equal(issued.json.error, 'RESULTS_HIDDEN');

    const passport = await call(app, 'GET', '/api/features/passport/me', { token });
    assert.equal(passport.status, 200);
    assert.equal(passport.json[0].percent, 0);
    assert.equal(passport.json[0].skills[0].earned, 0);

    const plan = await call(app, 'GET', '/api/student/plan', { token });
    assert.equal(plan.status, 200);
    assert.deepEqual(plan.json.remaining, []);
    assert.deepEqual(plan.json.recommendations, []);
    assert.equal(plan.json.planHours, null);
    assert.equal(JSON.stringify(plan.json).includes('3.7'), false);
    assert.equal(JSON.stringify(plan.json).includes('CS101'), false);

    const registration = await call(app, 'GET', '/api/features/registration/status', { token });
    assert.equal(registration.status, 200);
    assert.equal(registration.json.gpa, null);
    assert.equal(JSON.stringify(registration.json).includes('3.7'), false);

    const options = await call(app, 'GET', '/api/features/schedules/options', { token });
    assert.equal(options.status, 200);
    assert.equal(options.json.gpa, null);
    assert.equal(JSON.stringify(options.json).includes('3.7'), false);

    const coursework = await call(app, 'GET', '/api/coursework/mine', { token });
    assert.equal(coursework.status, 200);
    assert.equal(coursework.json.assignments[0].grade, null);
    assert.equal(coursework.json.quizzes[0].score, null);
    assert.equal(JSON.stringify(coursework.json).includes('91'), false);
    assert.equal(JSON.stringify(coursework.json).includes('88'), false);

    const credit = await call(app, 'POST', '/api/chat', {
      token,
      body: { message: 'can I register 18 hours with my GPA', lang: 'en' },
    });
    assert.equal(credit.status, 200);
    assert.equal(JSON.stringify(credit.json).includes('3.7'), false);
  } finally {
    restoreQuery();
    clearRateLimits();
  }
});

test('unknown login still takes a password hash comparison', async () => {
  clearRateLimits();
  db.query = async () => [[]];
  const { login } = require('../src/controllers/authController');
  const started = Date.now();
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  try {
    await login({
      body: { login_id: 'nobody-audit', password: ['not', 'a', 'real', 'password'].join('-') },
      ip: '203.0.113.44',
      headers: {},
    }, res);
    const elapsed = Date.now() - started;
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'INVALID_CREDENTIALS');
    assert.ok(elapsed >= 40, `unknown account returned in ${elapsed}ms`);
  } finally {
    restoreQuery();
    clearRateLimits();
  }
});

test('a successful login rehashes a hash below the current cost', async () => {
  const bcrypt = require('bcryptjs');
  const crypto = require('crypto');
  const { login } = require('../src/controllers/authController');
  clearRateLimits();
  const secret = crypto.randomBytes(9).toString('hex');
  const oldHash = await bcrypt.hash(secret, 4);
  const updates = [];
  db.query = async (sql, params) => {
    const text = String(sql);
    if (text.includes('UPDATE users SET password_hash')) {
      updates.push(params[0]);
      return [{ affectedRows: 1 }];
    }
    if (text.includes('FROM users')) {
      return [[{
        id: 3,
        login_id: 'rehash-user',
        password_hash: oldHash,
        full_name_ar: 'ا',
        full_name_en: 'Rehash',
        role: 'student',
        preferred_lang: 'en',
        token_version: 0,
      }]];
    }
    return [[]];
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  try {
    await login({
      body: { login_id: 'rehash-user', password: secret },
      ip: '203.0.113.77',
      headers: {},
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(updates.length, 1);
    assert.match(updates[0], /^\$2[aby]\$12\$/);
  } finally {
    restoreQuery();
    clearRateLimits();
  }
});

test('student text cannot run another student lookup or a grade change', async () => {
  const { executeTool } = require('../src/services/chat/tools');
  const { allowed } = require('../src/services/chat/selectTools');
  assert.equal(allowed('student', 'find_student'), false);
  assert.equal(allowed('student', 'get_grades'), true);
  await assert.rejects(
    () => executeTool({ id: 5, role: 'student' }, 'find_student', { query: '20260001' }, {}),
    (err) => err && err.code === 'FORBIDDEN'
  );
  await assert.rejects(
    () => executeTool({ id: 5, role: 'student' }, 'update_grade', { letter: 'A+' }, {}),
    (err) => err && err.code === 'FORBIDDEN'
  );
  const pending = await executeTool(
    { id: 5, role: 'student' },
    'create_registration_request',
    { offeringIds: [1] },
    {}
  );
  assert.equal(pending.blocks[0].type, 'confirm');
  assert.equal(pending.blocks.some((block) => block.type === 'registration_result'), false);
});
