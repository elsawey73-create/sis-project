const router = require('express').Router();
const db = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { predictForStudent } = require('../services/predictor');
const { resultsAreHidden } = require('../services/features/regulationStore');

async function studentExists(studentId) {
  const [[row]] = await db.query('SELECT user_id FROM students WHERE user_id = ?', [studentId]);
  if (!row) throw new HttpError(404, 'NOT_FOUND');
}

async function instructorCanSee(instructorId, studentId) {
  const [[row]] = await db.query(
    `SELECT e.student_id
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND o.instructor_id = ?
     LIMIT 1`,
    [studentId, instructorId]
  );
  if (!row) throw new HttpError(403, 'FORBIDDEN');
}

async function ownOffering(offeringId, user) {
  const [[row]] = await db.query(
    'SELECT id, instructor_id FROM course_offerings WHERE id = ?',
    [offeringId]
  );
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  if (user.role === 'instructor' && Number(row.instructor_id) !== Number(user.id)) {
    throw new HttpError(403, 'FORBIDDEN');
  }
}

router.get('/me', authenticate, authorize('student'), async (req, res) => {
  if (await resultsAreHidden(db, req.user.id)) throw new HttpError(403, 'RESULTS_HIDDEN');
  res.json(await predictForStudent(req.user.id));
});

router.get('/students/:id', authenticate, authorize('instructor', 'admin', 'advisor'), async (req, res) => {
  const studentId = Number(req.params.id);
  await studentExists(studentId);
  if (req.user.role === 'instructor') await instructorCanSee(req.user.id, studentId);
  if (req.user.role === 'advisor') {
    const [[link]] = await db.query(
      'SELECT student_id FROM advisor_students WHERE advisor_id = ? AND student_id = ?',
      [req.user.id, studentId]
    );
    if (!link) throw new HttpError(403, 'FORBIDDEN');
  }
  res.json(await predictForStudent(studentId));
});

router.get('/offerings/:id/at-risk', authenticate, authorize('instructor', 'admin'), async (req, res) => {
  await ownOffering(req.params.id, req.user);
  const [students] = await db.query(
    `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     JOIN students st ON st.user_id = u.id
     WHERE e.offering_id = ? AND e.status = 'enrolled'
     ORDER BY st.student_code`,
    [req.params.id]
  );
  const atRisk = [];
  for (const student of students) {
    const prediction = await predictForStudent(student.id);
    const course = prediction.courses.find((item) => Number(item.offeringId) === Number(req.params.id));
    if (course && course.risk !== 'low') {
      atRisk.push({
        id: student.id,
        full_name_ar: student.full_name_ar,
        full_name_en: student.full_name_en,
        student_code: student.student_code,
        course,
      });
    }
  }
  res.json(atRisk);
});

module.exports = router;
