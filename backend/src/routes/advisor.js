const router = require('express').Router();
const db = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { planFor } = require('../services/advisor');
const { predictForStudent } = require('../services/predictor');
const { getStanding } = require('../services/gpa');
const { notify } = require('../services/notify');

router.use(authenticate, authorize('advisor', 'admin'));

async function canAdvise(user, studentId) {
  if (user.role === 'admin') return;
  const [[row]] = await db.query(
    'SELECT student_id FROM advisor_students WHERE advisor_id = ? AND student_id = ?',
    [user.id, studentId]
  );
  if (!row) throw new HttpError(403, 'FORBIDDEN');
}

router.get('/students', async (req, res) => {
  const where = req.user.role === 'admin' ? '1=1' : 'a.advisor_id = ?';
  const params = req.user.role === 'admin' ? [] : [req.user.id];
  const [rows] = await db.query(
    `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code, st.level
     FROM advisor_students a
     JOIN users u ON u.id = a.student_id
     JOIN students st ON st.user_id = u.id
     WHERE ${where}
     ORDER BY st.student_code`,
    params
  );
  const list = [];
  for (const student of rows) {
    const standing = await getStanding(db, student.id);
    const prediction = await predictForStudent(student.id);
    const high = prediction.courses.filter((course) => course.risk === 'high').length;
    list.push({
      ...student,
      cgpa: standing.cgpa,
      credits_earned: standing.credits_earned,
      highRisk: high,
    });
  }
  res.json(list);
});

router.get('/students/:id', async (req, res) => {
  await canAdvise(req.user, req.params.id);
  const plan = await planFor(req.params.id);
  if (!plan) throw new HttpError(404, 'NOT_FOUND');
  const prediction = await predictForStudent(req.params.id);
  const standing = await getStanding(db, req.params.id);
  const [warnings] = await db.query(
    'SELECT id, level, message, created_at FROM academic_warnings WHERE student_id = ? ORDER BY id DESC',
    [req.params.id]
  );
  res.json({ plan, prediction, standing, warnings });
});

router.post('/students/:id/warnings', async (req, res) => {
  await canAdvise(req.user, req.params.id);
  const message = String(req.body.message || '').trim();
  const level = ['watch', 'warning', 'probation'].includes(req.body.level) ? req.body.level : 'warning';
  if (!message) throw new HttpError(400, 'MISSING_FIELDS');
  const [created] = await db.query(
    'INSERT INTO academic_warnings (student_id, advisor_id, level, message) VALUES (?,?,?,?)',
    [req.params.id, req.user.id, level, message.slice(0, 500)]
  );
  await notify(db, req.params.id, 'academic_warning', { level, message });
  res.status(201).json({ id: created.insertId });
});

router.get('/registrations', async (req, res) => {
  const advisorSql = req.user.role === 'admin' ? '1=1' : 'a.advisor_id = ?';
  const params = req.user.role === 'admin' ? [] : [req.user.id];
  const [rows] = await db.query(
    `SELECT e.id, e.student_id, u.full_name_ar, u.full_name_en, st.student_code,
            c.code, c.name_ar, c.name_en, c.credit_hours, e.enrolled_at
     FROM enrollments e
     JOIN advisor_students a ON a.student_id = e.student_id
     JOIN users u ON u.id = e.student_id
     JOIN students st ON st.user_id = u.id
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     WHERE e.status = 'enrolled' AND e.approval = 'pending' AND ${advisorSql}
     ORDER BY e.enrolled_at`,
    params
  );
  res.json(rows);
});

router.post('/registrations/:id', async (req, res) => {
  const decision = req.body.approval === 'rejected' ? 'rejected' : req.body.approval === 'approved' ? 'approved' : null;
  if (!decision) throw new HttpError(400, 'MISSING_FIELDS');
  const [[row]] = await db.query('SELECT id, student_id FROM enrollments WHERE id = ? AND approval = \'pending\'', [req.params.id]);
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  await canAdvise(req.user, row.student_id);
  await db.query('UPDATE enrollments SET approval = ? WHERE id = ?', [decision, row.id]);
  await notify(db, row.student_id, 'registration_open', { enrollment_id: row.id, approval: decision });
  res.json({ ok: true, approval: decision });
});

module.exports = router;
