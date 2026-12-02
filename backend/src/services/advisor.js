const db = require('../config/db');

function recommendFromPlan({ courses, passedIds, failedIds, enrolledIds }) {
  const passed = new Set(passedIds.map(Number));
  const failed = new Set(failedIds.map(Number));
  const enrolled = new Set(enrolledIds.map(Number));
  const open = [];
  for (const course of courses) {
    if (passed.has(Number(course.id)) || enrolled.has(Number(course.id))) continue;
    const missing = (course.prereqIds || []).filter((id) => !passed.has(Number(id)));
    if (missing.length) continue;
    open.push({
      id: course.id,
      code: course.code,
      name_ar: course.name_ar,
      name_en: course.name_en,
      credit_hours: Number(course.credit_hours),
      retake: failed.has(Number(course.id)),
    });
  }
  open.sort((a, b) => Number(b.retake) - Number(a.retake) || String(a.code).localeCompare(String(b.code)));
  return open;
}

async function planFor(studentId) {
  const [[student]] = await db.query(
    `SELECT st.department_id, st.level, st.admission_year, u.full_name_ar, u.full_name_en, st.student_code
     FROM students st JOIN users u ON u.id = st.user_id WHERE st.user_id = ?`,
    [studentId]
  );
  if (!student) return null;
  const [courses] = await db.query(
    `SELECT c.id, c.code, c.name_ar, c.name_en, c.credit_hours
     FROM courses c WHERE c.department_id = ? OR c.department_id IN (
       SELECT id FROM departments WHERE code = 'GEN'
     ) ORDER BY c.code`,
    [student.department_id]
  );
  const [pres] = await db.query('SELECT course_id, prerequisite_id FROM course_prerequisites');
  const prereq = new Map();
  for (const row of pres) {
    if (!prereq.has(row.course_id)) prereq.set(row.course_id, []);
    prereq.get(row.course_id).push(row.prerequisite_id);
  }
  const [history] = await db.query(
    `SELECT o.course_id, e.status FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND e.status IN ('completed','failed','enrolled')`,
    [studentId]
  );
  const passedIds = history.filter((row) => row.status === 'completed').map((row) => row.course_id);
  const failedIds = history.filter((row) => row.status === 'failed').map((row) => row.course_id);
  const enrolledIds = history.filter((row) => row.status === 'enrolled').map((row) => row.course_id);
  const catalog = courses.map((course) => ({ ...course, prereqIds: prereq.get(course.id) || [] }));
  const passed = new Set(passedIds.map(Number));
  const completed = catalog.filter((course) => passed.has(Number(course.id)));
  const remaining = catalog.filter((course) => !passed.has(Number(course.id)));
  const totalHours = catalog.reduce((sum, course) => sum + Number(course.credit_hours), 0);
  const doneHours = completed.reduce((sum, course) => sum + Number(course.credit_hours), 0);
  return {
    student,
    completed,
    remaining,
    recommendations: recommendFromPlan({ courses: catalog, passedIds, failedIds, enrolledIds }),
    progressPct: totalHours ? Math.round((doneHours / totalHours) * 1000) / 10 : 0,
    planHours: totalHours,
    doneHours,
  };
}

module.exports = { recommendFromPlan, planFor };
