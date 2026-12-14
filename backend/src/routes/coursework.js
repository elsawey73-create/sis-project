const router = require('express').Router();
const db = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { offeringStudio } = require('../services/portal');
const { decodeUpload, contentDisposition } = require('../utils/uploads');
const { resultsAreHidden } = require('../services/features/regulationStore');

function fileFromBody(body) {
  const file = decodeUpload(body, { maxBytes: 1500000 });
  if (!file) return { file_name: null, stored_name: null, file_mime: null, file_blob: null };
  return file;
}

async function ownOffering(user, offeringId) {
  const [[row]] = await db.query(
    'SELECT id, instructor_id FROM course_offerings WHERE id = ?',
    [offeringId]
  );
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  if (user.role === 'instructor' && Number(row.instructor_id) !== Number(user.id)) throw new HttpError(403, 'FORBIDDEN');
  return row;
}

async function enrolled(studentId, offeringId) {
  const [[row]] = await db.query(
    `SELECT id FROM enrollments
     WHERE student_id = ? AND offering_id = ? AND status = 'enrolled' AND approval = 'approved'`,
    [studentId, offeringId]
  );
  if (!row) throw new HttpError(403, 'NOT_ENROLLED');
}

router.get('/mine', authenticate, authorize('student'), async (req, res) => {
  const [assignments] = await db.query(
    `SELECT a.id, a.title, a.body, a.due_at, c.code, a.offering_id,
            sub.id AS submission_id, sub.grade, sub.submitted_at, sub.file_name
     FROM assignments a
     JOIN course_offerings o ON o.id = a.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     LEFT JOIN assignment_submissions sub ON sub.assignment_id = a.id AND sub.student_id = e.student_id
     ORDER BY a.due_at IS NULL, a.due_at, a.id DESC`,
    [req.user.id]
  );
  const [quizzes] = await db.query(
    `SELECT q.id, q.title, q.opens_at, q.closes_at, c.code, att.score
     FROM quizzes q
     JOIN course_offerings o ON o.id = q.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     LEFT JOIN quiz_attempts att ON att.quiz_id = q.id AND att.student_id = e.student_id
     ORDER BY q.closes_at IS NULL, q.closes_at`,
    [req.user.id]
  );
  const [materials] = await db.query(
    `SELECT m.id, m.title, m.file_name, m.created_at, c.code
     FROM lecture_materials m
     JOIN course_offerings o ON o.id = m.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     ORDER BY m.id DESC`,
    [req.user.id]
  );
  if (await resultsAreHidden(db, req.user.id)) {
    assignments.forEach((row) => { row.grade = null; });
    quizzes.forEach((row) => { row.score = null; });
  }
  res.json({ assignments, quizzes, materials });
});

router.get('/quizzes/:id', authenticate, authorize('student'), async (req, res) => {
  const [[quiz]] = await db.query(
    `SELECT q.*, c.code FROM quizzes q
     JOIN course_offerings o ON o.id = q.offering_id
     JOIN courses c ON c.id = o.course_id WHERE q.id = ?`,
    [req.params.id]
  );
  if (!quiz) throw new HttpError(404, 'NOT_FOUND');
  await enrolled(req.user.id, quiz.offering_id);
  const [questions] = await db.query(
    'SELECT id, kind, prompt, choices_json FROM quiz_questions WHERE quiz_id = ? ORDER BY id',
    [quiz.id]
  );
  questions.forEach((q) => { q.choices = q.choices_json ? JSON.parse(q.choices_json) : []; delete q.choices_json; });
  res.json({ id: quiz.id, title: quiz.title, opens_at: quiz.opens_at, closes_at: quiz.closes_at, code: quiz.code, questions });
});

router.post('/quizzes/:id/submit', authenticate, authorize('student'), async (req, res) => {
  const [[quiz]] = await db.query('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
  if (!quiz) throw new HttpError(404, 'NOT_FOUND');
  await enrolled(req.user.id, quiz.offering_id);
  const now = Date.now();
  if (quiz.opens_at && new Date(quiz.opens_at).getTime() > now) throw new HttpError(403, 'REGISTRATION_CLOSED');
  if (quiz.closes_at && new Date(quiz.closes_at).getTime() < now) throw new HttpError(403, 'REGISTRATION_CLOSED');
  const [questions] = await db.query('SELECT id, answer FROM quiz_questions WHERE quiz_id = ? ORDER BY id', [quiz.id]);
  const answers = Array.isArray(req.body.answers) ? req.body.answers.map((value) => String(value)) : [];
  let correct = 0;
  questions.forEach((question, index) => {
    if (String(answers[index] || '').trim().toLowerCase() === String(question.answer).trim().toLowerCase()) correct += 1;
  });
  const score = questions.length ? Math.round((correct / questions.length) * 1000) / 10 : 0;
  await db.query(
    `INSERT INTO quiz_attempts (quiz_id, student_id, score, answers_json)
     VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE score = VALUES(score), answers_json = VALUES(answers_json), submitted_at = CURRENT_TIMESTAMP`,
    [quiz.id, req.user.id, score, JSON.stringify(answers)]
  );
  res.json({ score, correct, total: questions.length });
});

router.post('/assignments/:id/submit', authenticate, authorize('student'), async (req, res) => {
  const [[assignment]] = await db.query('SELECT * FROM assignments WHERE id = ?', [req.params.id]);
  if (!assignment) throw new HttpError(404, 'NOT_FOUND');
  await enrolled(req.user.id, assignment.offering_id);
  const file = fileFromBody(req.body);
  await db.query(
    `INSERT INTO assignment_submissions (assignment_id, student_id, note, file_name, stored_name, file_mime, file_blob)
     VALUES (?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE note = VALUES(note), file_name = VALUES(file_name), stored_name = VALUES(stored_name),
       file_mime = VALUES(file_mime), file_blob = VALUES(file_blob), submitted_at = CURRENT_TIMESTAMP`,
    [assignment.id, req.user.id, String(req.body.note || '').slice(0, 2000), file.file_name, file.stored_name, file.file_mime, file.file_blob]
  );
  res.json({ ok: true });
});

router.get('/materials/:id/file', authenticate, async (req, res) => {
  const [[row]] = await db.query('SELECT * FROM lecture_materials WHERE id = ?', [req.params.id]);
  if (!row || !row.file_blob) throw new HttpError(404, 'NOT_FOUND');
  if (req.user.role === 'student') await enrolled(req.user.id, row.offering_id);
  else if (req.user.role === 'instructor') await ownOffering(req.user, row.offering_id);
  else if (req.user.role !== 'admin') throw new HttpError(403, 'FORBIDDEN');
  res.set('Content-Disposition', contentDisposition(row.file_name, row.file_mime));
  res.type(row.file_mime || 'application/octet-stream');
  res.send(row.file_blob);
});

router.get('/offerings/:id/overview', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  res.json(await offeringStudio(req.params.id));
});

router.get('/offerings/:id/assignments', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const [rows] = await db.query(
    'SELECT id, title, body, due_at, created_at FROM assignments WHERE offering_id = ? ORDER BY id DESC',
    [req.params.id]
  );
  res.json(rows);
});

router.post('/offerings/:id/assignments', authenticate, authorize('instructor'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const title = String(req.body.title || '').trim();
  if (!title) throw new HttpError(400, 'MISSING_FIELDS');
  const [created] = await db.query(
    'INSERT INTO assignments (offering_id, title, body, due_at, created_by) VALUES (?,?,?,?,?)',
    [req.params.id, title, req.body.body || null, req.body.due_at || null, req.user.id]
  );
  res.status(201).json({ id: created.insertId });
});

router.get('/assignments/:id/submissions', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  const [[assignment]] = await db.query('SELECT * FROM assignments WHERE id = ?', [req.params.id]);
  if (!assignment) throw new HttpError(404, 'NOT_FOUND');
  await ownOffering(req.user, assignment.offering_id);
  const [rows] = await db.query(
    `SELECT sub.id, sub.note, sub.file_name, sub.grade, sub.submitted_at, u.full_name_ar, u.full_name_en, st.student_code
     FROM assignment_submissions sub
     JOIN users u ON u.id = sub.student_id
     JOIN students st ON st.user_id = u.id
     WHERE sub.assignment_id = ?`,
    [assignment.id]
  );
  res.json(rows);
});

router.put('/submissions/:id/grade', authenticate, authorize('instructor'), async (req, res) => {
  const grade = Number(req.body.grade);
  if (!Number.isFinite(grade) || grade < 0 || grade > 100) throw new HttpError(400, 'INVALID_GRADE');
  const [[sub]] = await db.query(
    `SELECT sub.id, a.offering_id FROM assignment_submissions sub
     JOIN assignments a ON a.id = sub.assignment_id WHERE sub.id = ?`,
    [req.params.id]
  );
  if (!sub) throw new HttpError(404, 'NOT_FOUND');
  await ownOffering(req.user, sub.offering_id);
  await db.query('UPDATE assignment_submissions SET grade = ? WHERE id = ?', [grade, sub.id]);
  res.json({ ok: true });
});

router.post('/offerings/:id/quizzes', authenticate, authorize('instructor'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const title = String(req.body.title || '').trim();
  const questions = Array.isArray(req.body.questions) ? req.body.questions : [];
  if (!title || !questions.length) throw new HttpError(400, 'MISSING_FIELDS');
  const [created] = await db.query(
    'INSERT INTO quizzes (offering_id, title, opens_at, closes_at, created_by) VALUES (?,?,?,?,?)',
    [req.params.id, title, req.body.opens_at || null, req.body.closes_at || null, req.user.id]
  );
  for (const question of questions) {
    const kind = question.kind === 'tf' ? 'tf' : 'mcq';
    const prompt = String(question.prompt || '').trim();
    const answer = String(question.answer || '').trim();
    if (!prompt || !answer) throw new HttpError(400, 'MISSING_FIELDS');
    await db.query(
      'INSERT INTO quiz_questions (quiz_id, kind, prompt, choices_json, answer) VALUES (?,?,?,?,?)',
      [created.insertId, kind, prompt, JSON.stringify(question.choices || []), answer]
    );
  }
  res.status(201).json({ id: created.insertId });
});

router.get('/offerings/:id/quizzes', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const [rows] = await db.query(
    'SELECT id, title, opens_at, closes_at FROM quizzes WHERE offering_id = ? ORDER BY id DESC',
    [req.params.id]
  );
  res.json(rows);
});

router.post('/offerings/:id/materials', authenticate, authorize('instructor'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const title = String(req.body.title || '').trim();
  if (!title) throw new HttpError(400, 'MISSING_FIELDS');
  const file = fileFromBody(req.body);
  const [created] = await db.query(
    'INSERT INTO lecture_materials (offering_id, title, file_name, stored_name, file_mime, file_blob, created_by) VALUES (?,?,?,?,?,?,?)',
    [req.params.id, title, file.file_name, file.stored_name, file.file_mime, file.file_blob, req.user.id]
  );
  res.status(201).json({ id: created.insertId });
});

router.get('/offerings/:id/materials', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  await ownOffering(req.user, req.params.id);
  const [rows] = await db.query(
    'SELECT id, title, file_name, created_at FROM lecture_materials WHERE offering_id = ? ORDER BY id DESC',
    [req.params.id]
  );
  res.json(rows);
});

module.exports = router;
