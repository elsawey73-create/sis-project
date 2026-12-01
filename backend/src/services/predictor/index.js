const db = require('../../config/db');
const { getStanding } = require('../gpa');
const { getNumber } = require('../settings');
const { predictFromSnapshot } = require('./ruleBased');

async function attendanceByOffering(studentId, offeringIds) {
  const map = new Map();
  if (!offeringIds.length) return map;
  const [rows] = await db.query(
    `SELECT s.offering_id,
            SUM(s.status = 'closed') AS total_sessions,
            SUM(s.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
     FROM attendance_sessions s
     LEFT JOIN attendance_records ar ON ar.session_id = s.id AND ar.student_id = ?
     WHERE s.offering_id IN (${offeringIds.map(() => '?').join(',')})
     GROUP BY s.offering_id`,
    [studentId, ...offeringIds]
  );
  rows.forEach((row) => map.set(Number(row.offering_id), row));
  return map;
}

async function loadSnapshot(studentId) {
  const standing = await getStanding(db, studentId);
  const absenceDefault = await getNumber('absence_limit_pct');
  const [courses] = await db.query(
    `SELECT e.id AS enrollment_id, o.id AS offering_id, c.code, c.name_ar, c.name_en,
            c.credit_hours, c.has_practical, o.absence_limit_pct,
            g.coursework, g.midterm, g.practical, g.final_exam,
            s.end_date, s.is_current
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id
     LEFT JOIN grades g ON g.enrollment_id = e.id
     WHERE e.student_id = ? AND e.status = 'enrolled'
     ORDER BY c.code`,
    [studentId]
  );
  const attendance = await attendanceByOffering(studentId, courses.map((row) => row.offering_id));
  const [[history]] = await db.query(
    `SELECT COUNT(DISTINCT o.semester_id) AS terms, COALESCE(SUM(c.credit_hours), 0) AS credits
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id
     WHERE e.student_id = ? AND e.status IN ('completed','failed') AND s.is_current = 0`,
    [studentId]
  );
  const [[current]] = await db.query(
    `SELECT s.end_date, COALESCE(SUM(c.credit_hours), 0) AS credits
     FROM semesters s
     LEFT JOIN course_offerings o ON o.semester_id = s.id
     LEFT JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled'
     LEFT JOIN courses c ON c.id = o.course_id
     WHERE s.is_current = 1
     GROUP BY s.id, s.end_date
     LIMIT 1`,
    [studentId]
  );
  return {
    cgpa: standing.cgpa,
    creditsEarned: standing.credits_earned,
    priorTermCount: Number(history?.terms) || 0,
    priorTermCredits: Number(history?.credits) || 0,
    currentCredits: Number(current?.credits) || 0,
    termEnd: current?.end_date || null,
    courses: courses.map((row) => {
      const sessions = attendance.get(Number(row.offering_id));
      const total = Number(sessions?.total_sessions) || 0;
      const attended = Number(sessions?.attended) || 0;
      const absentPct = total ? Math.round(((total - attended) / total) * 1000) / 10 : 0;
      return {
        offeringId: row.offering_id,
        enrollmentId: row.enrollment_id,
        code: row.code,
        name_ar: row.name_ar,
        name_en: row.name_en,
        creditHours: row.credit_hours,
        hasPractical: !!row.has_practical,
        marks: {
          coursework: row.coursework,
          midterm: row.midterm,
          practical: row.practical,
          final_exam: row.final_exam,
        },
        attendance: {
          attended,
          totalSessions: total,
          absentPct,
          limitPct: row.absence_limit_pct == null ? absenceDefault : Number(row.absence_limit_pct),
        },
      };
    }),
  };
}

async function predictForStudent(studentId) {
  return predictFromSnapshot(await loadSnapshot(studentId));
}

module.exports = { predictForStudent, predictFromSnapshot, loadSnapshot };
