const db = require('../config/db');
const { getStanding } = require('./gpa');
const { predictForStudent } = require('./predictor');

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function studentDashboard(studentId) {
  const standing = await getStanding(db, studentId);
  const earned = Number(standing.credits_earned) || 0;
  const [[counts]] = await db.query(
    `SELECT
       SUM(e.status = 'completed') AS passed,
       SUM(e.status = 'failed') AS failed
     FROM enrollments e WHERE e.student_id = ?`,
    [studentId]
  );
  const [[registered]] = await db.query(
    `SELECT COUNT(*) AS n, COALESCE(SUM(c.credit_hours), 0) AS credits
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     WHERE e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'`,
    [studentId]
  );
  const [[attendance]] = await db.query(
    `SELECT SUM(sess.status = 'closed') AS total,
            SUM(sess.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     JOIN attendance_sessions sess ON sess.offering_id = o.id
     LEFT JOIN attendance_records ar ON ar.session_id = sess.id AND ar.student_id = e.student_id
     WHERE e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'`,
    [studentId]
  );
  const total = Number(attendance?.total) || 0;
  const attended = Number(attendance?.attended) || 0;
  const today = DAY[new Date().getDay()];
  const [timetable] = await db.query(
    `SELECT c.code, c.name_ar, c.name_en, m.start_time, m.end_time, m.room, m.type,
            r.building, r.floor_label, r.name_en AS room_name
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     JOIN offering_meetings m ON m.offering_id = o.id AND m.day_of_week = ?
     LEFT JOIN rooms r ON r.id = m.room_id
     WHERE e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     ORDER BY m.start_time`,
    [today, studentId]
  );
  const [notices] = await db.query(
    `SELECT a.id, a.title, a.body, a.created_at, c.code
     FROM announcements a
     JOIN course_offerings o ON o.id = a.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled'
     ORDER BY a.id DESC LIMIT 6`,
    [studentId]
  );
  const [pending] = await db.query(
    `SELECT a.id, a.title, a.due_at, c.code
     FROM assignments a
     JOIN course_offerings o ON o.id = a.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     LEFT JOIN assignment_submissions sub ON sub.assignment_id = a.id AND sub.student_id = e.student_id
     WHERE sub.id IS NULL AND (a.due_at IS NULL OR a.due_at >= NOW())
     ORDER BY a.due_at IS NULL, a.due_at
     LIMIT 6`,
    [studentId]
  );
  return {
    standing,
    creditsEarned: earned,
    creditsRemaining: Math.max(0, Math.round((174 - earned) * 10) / 10),
    creditsRequired: 174,
    passed: Number(counts?.passed) || 0,
    failed: Number(counts?.failed) || 0,
    registered: Number(registered?.n) || 0,
    registeredCredits: Number(registered?.credits) || 0,
    attendancePct: total ? Math.round((attended / total) * 1000) / 10 : null,
    today,
    timetable,
    notices,
    pendingAssignments: pending,
  };
}

async function offeringStudio(offeringId) {
  const predictionStudents = await db.query(
    `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     JOIN students st ON st.user_id = u.id
     WHERE e.offering_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
     ORDER BY st.student_code`,
    [offeringId]
  );
  const rows = [];
  for (const student of predictionStudents[0]) {
    const prediction = await predictForStudent(student.id);
    const course = prediction.courses.find((item) => Number(item.offeringId) === Number(offeringId));
    rows.push({ ...student, course: course || null });
  }
  const present = rows.filter((row) => row.course && row.course.attendance.totalSessions > 0);
  const attended = present.reduce((sum, row) => sum + row.course.attendance.attended, 0);
  const sessions = present.reduce((sum, row) => sum + row.course.attendance.totalSessions, 0);
  return {
    attendancePct: sessions ? Math.round((attended / sessions) * 1000) / 10 : null,
    students: rows,
  };
}

module.exports = { studentDashboard, offeringStudio };
