const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { withTx } = require('../../utils/tx');
const { qualificationDecision, nextStudentCode } = require('../../domain/admissions');
const { loadLimits } = require('./regulationStore');

function clean(value, max) {
  const text = String(value || '').trim();
  if (!text) return null;
  return text.slice(0, max);
}

async function publicPrograms() {
  const [rows] = await db.query(
    `SELECT p.id, p.code, p.name_ar, p.name_en, d.name_ar AS department_ar, d.name_en AS department_en
     FROM programs p JOIN departments d ON d.id = p.department_id ORDER BY p.code`
  );
  return rows;
}

async function apply(body) {
  const nameAr = clean(body.full_name_ar, 200);
  const email = clean(body.email, 200);
  if (!nameAr || !email || !body.program_id) throw new HttpError(400, 'MISSING_FIELDS');
  const score = body.qualification_score == null || body.qualification_score === '' ? null : Number(body.qualification_score);
  if (score != null && (!Number.isFinite(score) || score < 0 || score > 100)) throw new HttpError(400, 'INVALID_SCORE');
  const [created] = await db.query(
    `INSERT INTO admission_applications
      (full_name_ar, full_name_en, email, phone, national_id, program_id, qualification, qualification_score)
     VALUES (?,?,?,?,?,?,?,?)`,
    [nameAr, clean(body.full_name_en, 200), email.toLowerCase(), clean(body.phone, 40), clean(body.national_id, 40), Number(body.program_id), clean(body.qualification, 200), score]
  );
  const docs = Array.isArray(body.documents) ? body.documents.slice(0, 6) : [];
  for (const doc of docs) {
    if (!doc || !doc.kind || !doc.file_name || !doc.data) continue;
    const raw = String(doc.data);
    const base64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
    const buffer = Buffer.from(base64, 'base64');
    if (!buffer.length || buffer.length > 700000) throw new HttpError(400, 'DOCUMENT_TOO_LARGE');
    await db.query(
      'INSERT INTO admission_documents (application_id, kind, file_name, file_mime, file_blob) VALUES (?,?,?,?,?)',
      [created.insertId, clean(doc.kind, 40), clean(doc.file_name, 200), clean(doc.file_mime, 80), buffer]
    );
  }
  return { id: created.insertId, status: 'pending' };
}

async function listApplications(status) {
  const params = [];
  let where = '';
  if (status) {
    where = 'WHERE a.status = ?';
    params.push(status);
  }
  const [rows] = await db.query(
    `SELECT a.id, a.full_name_ar, a.full_name_en, a.email, a.phone, a.national_id, a.qualification,
            a.qualification_score, a.status, a.review_note, a.created_at, a.student_user_id,
            p.code AS program_code, p.name_ar AS program_ar, p.name_en AS program_en,
            (SELECT GROUP_CONCAT(d.kind) FROM admission_documents d WHERE d.application_id = a.id) AS documents
     FROM admission_applications a
     LEFT JOIN programs p ON p.id = a.program_id
     ${where}
     ORDER BY a.id DESC
     LIMIT 200`,
    params
  );
  return rows.map((row) => ({ ...row, documents: row.documents ? String(row.documents).split(',') : [] }));
}

async function review(applicationId, reviewerId, { status, note, override }) {
  if (!['accepted', 'rejected', 'pending'].includes(status)) throw new HttpError(400, 'MISSING_FIELDS');
  return withTx(async (conn) => {
    const [[app]] = await conn.query('SELECT * FROM admission_applications WHERE id = ? FOR UPDATE', [applicationId]);
    if (!app) throw new HttpError(404, 'NOT_FOUND');
    if (app.status === 'accepted' && status === 'accepted') throw new HttpError(409, 'ALREADY_ACCEPTED');
    if (status !== 'accepted') {
      await conn.query(
        'UPDATE admission_applications SET status = ?, review_note = ?, reviewed_by = ? WHERE id = ?',
        [status, note ? String(note).slice(0, 500) : null, reviewerId, applicationId]
      );
      return { status };
    }
    const [docs] = await conn.query('SELECT kind FROM admission_documents WHERE application_id = ?', [applicationId]);
    const limits = await loadLimits(conn);
    const check = qualificationDecision({
      score: app.qualification_score,
      minScore: limits.minScore == null ? 60 : limits.minScore,
      documents: docs.map((doc) => doc.kind),
    });
    if (!check.ok && !override) throw new HttpError(409, check.code, { missing: check.missing });
    const [[program]] = await conn.query('SELECT * FROM programs WHERE id = ?', [app.program_id]);
    if (!program) throw new HttpError(400, 'INVALID_REFERENCE');
    const year = new Date().getFullYear();
    const [codes] = await conn.query('SELECT login_id FROM users WHERE login_id LIKE ?', [`${year}%`]);
    const studentCode = nextStudentCode(year, codes.map((row) => row.login_id));
    const password = `Acu-${crypto.randomBytes(3).toString('hex')}`;
    const [user] = await conn.query(
      'INSERT INTO users (login_id, password_hash, full_name_ar, full_name_en, email, role) VALUES (?,?,?,?,?,?)',
      [studentCode, await bcrypt.hash(password, 10), app.full_name_ar, app.full_name_en, app.email.toLowerCase(), 'student']
    );
    await conn.query(
      'INSERT INTO students (user_id, student_code, department_id, level, admission_year, program_id) VALUES (?,?,?,?,?,?)',
      [user.insertId, studentCode, program.department_id, 1, year, program.id]
    );
    await conn.query(
      'UPDATE admission_applications SET status = ?, review_note = ?, reviewed_by = ?, student_user_id = ? WHERE id = ?',
      ['accepted', note ? String(note).slice(0, 500) : null, reviewerId, user.insertId, applicationId]
    );
    return { status: 'accepted', student_code: studentCode, password, user_id: user.insertId };
  });
}

module.exports = { publicPrograms, apply, listApplications, review };
