const crypto = require('crypto');
const QRCode = require('qrcode');
const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { getStanding } = require('../gpa');
const { signTranscript, verifyTranscript, makeSerial } = require('../../domain/transcriptVerify');
const { resultsAreHidden } = require('./regulationStore');
const { pdfBuffer } = require('../exports');

let devSecret = null;

function secret() {
  const configured = process.env.TRANSCRIPT_SECRET || process.env.JWT_SECRET;
  if (configured) return configured;
  if (!devSecret) devSecret = crypto.randomBytes(32).toString('hex');
  return devSecret;
}

function appBase() {
  return (process.env.PUBLIC_APP_URL || 'http://localhost:5173').replace(/\/$/, '');
}

async function payloadFor(studentId, kind) {
  const [[student]] = await db.query(
    `SELECT u.full_name_ar, u.full_name_en, st.student_code, st.level, st.admission_year,
            d.name_ar AS department_ar, d.name_en AS department_en, p.name_en AS program_en, p.code AS program_code
     FROM users u
     JOIN students st ON st.user_id = u.id
     JOIN departments d ON d.id = st.department_id
     LEFT JOIN programs p ON p.id = st.program_id
     WHERE u.id = ?`,
    [studentId]
  );
  if (!student) throw new HttpError(404, 'NOT_FOUND');
  const standing = await getStanding(db, studentId);
  const [courses] = await db.query(
    `SELECT s.name_en AS term, c.code, c.name_en AS name, c.credit_hours AS credits, g.letter, g.points
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN semesters s ON s.id = o.semester_id
     JOIN courses c ON c.id = o.course_id
     JOIN grades g ON g.enrollment_id = e.id AND g.published = 1
     WHERE e.student_id = ? AND e.status IN ('completed','failed')
     ORDER BY s.start_date, c.code`,
    [studentId]
  );
  const serial = makeSerial();
  const payload = {
    serial,
    kind,
    student_code: student.student_code,
    name_en: student.full_name_en || student.full_name_ar,
    name_ar: student.full_name_ar,
    program: student.program_code || null,
    department: student.department_en,
    level: student.level,
    admission_year: student.admission_year,
    cgpa: standing.cgpa,
    credits_earned: standing.credits_earned,
    courses: kind === 'enrollment' ? courses.filter((row) => false) : courses.map((row) => ({
      term: row.term,
      code: row.code,
      name: row.name,
      credits: Number(row.credits),
      letter: row.letter,
      points: Number(row.points),
    })),
  };
  if (kind === 'enrollment') {
    const [now] = await db.query(
      `SELECT c.code, c.name_en AS name, c.credit_hours AS credits
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       WHERE e.student_id = ? AND e.status = 'enrolled'
       ORDER BY c.code`,
      [studentId]
    );
    payload.courses = now.map((row) => ({ code: row.code, name: row.name, credits: Number(row.credits) }));
  }
  const signed = signTranscript(payload, secret());
  await db.query(
    `INSERT INTO issued_documents (student_id, kind, serial, payload_hash, signature, payload_json)
     VALUES (?,?,?,?,?,?)`,
    [studentId, kind, serial, signed.hash, signed.signature, JSON.stringify(payload)]
  );
  return { payload, ...signed, url: `${appBase()}/verify/${serial}` };
}

async function renderPdf(issued) {
  const png = await QRCode.toBuffer(issued.url, { type: 'png', width: 180, margin: 1 });
  return pdfBuffer((doc) => {
    doc.fontSize(16).text('Ahram Canadian University', { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(13).text(issued.payload.kind === 'enrollment' ? 'Enrollment certificate' : 'Official transcript');
    doc.fontSize(10).text(`Serial ${issued.payload.serial}`);
    doc.moveDown(0.4);
    doc.fontSize(11).text(`${issued.payload.name_en} · ${issued.payload.student_code}`);
    doc.text(`${issued.payload.department || ''} ${issued.payload.program ? '· ' + issued.payload.program : ''}`);
    doc.text(`Cumulative GPA ${issued.payload.cgpa ?? '—'} · Credits ${issued.payload.credits_earned ?? 0}`);
    doc.moveDown(0.4);
    for (const course of issued.payload.courses) {
      doc.text(`${course.code}  ${course.name || ''}  ${course.credits} cr  ${course.letter || ''}`);
    }
    doc.moveDown(0.6);
    doc.fontSize(8).text(`SHA-256 ${issued.hash}`);
    doc.text('Verify this document at the address encoded in the QR code.');
    doc.image(png, doc.page.width - 160, 48, { width: 96 });
  });
}

async function issue(studentId, kind) {
  if (await resultsAreHidden(db, studentId)) throw new HttpError(403, 'RESULTS_HIDDEN');
  const issued = await payloadFor(studentId, kind === 'enrollment' ? 'enrollment' : 'transcript');
  const pdf = await renderPdf(issued);
  return { serial: issued.payload.serial, hash: issued.hash, url: issued.url, pdf };
}

async function verify(serial) {
  const [[row]] = await db.query(
    'SELECT serial, kind, payload_hash, signature, payload_json, issued_at FROM issued_documents WHERE serial = ?',
    [serial]
  );
  if (!row) return { valid: false, serial };
  let payload;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    return { valid: false, serial };
  }
  const valid = verifyTranscript(payload, row.payload_hash, row.signature, secret());
  return {
    valid,
    serial: row.serial,
    kind: row.kind,
    issued_at: row.issued_at,
    hash: row.payload_hash,
    document: valid ? payload : null,
  };
}

module.exports = { issue, verify };
