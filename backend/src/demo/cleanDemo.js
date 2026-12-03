const db = require('../config/db');
const {
  USER_PREFIX,
  SEMESTER_PREFIX,
  EMAIL_DOMAIN,
  SERIAL_PREFIX,
  SETTING_KEY,
  REGULATION_PREFIX,
  assertNotProduction,
} = require('./prefixes');

function chunk(ids, size = 400) {
  const groups = [];
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  return groups;
}

async function remove(sql, ids) {
  let removed = 0;
  const marks = sql.match(/\?/g)?.length || 1;
  for (const group of chunk(ids)) {
    const params = Array.from({ length: marks }, () => group);
    const [result] = await db.query(sql, params);
    removed += result.affectedRows || 0;
  }
  return removed;
}

async function ids(sql, params = []) {
  const [rows] = await db.query(sql, params);
  return rows.map((row) => row.id);
}

async function cleanDemo() {
  const report = {};
  const users = ids(
    `SELECT id FROM users WHERE login_id LIKE ? AND login_id REGEXP '^acudemo-[a-z0-9]+$'`,
    [`${USER_PREFIX}%`]
  );
  const courses = ids(
    `SELECT id FROM courses WHERE code REGEXP '^Z9[A-Z]{2,4}[0-9]{3,4}$'`
  );
  const programs = ids(`SELECT id FROM programs WHERE code REGEXP '^Z9P[A-Z]{2,4}$'`);
  const departments = ids(`SELECT id FROM departments WHERE code REGEXP '^Z9D[A-Z]{2,4}$'`);
  const faculties = ids(`SELECT id FROM faculties WHERE code REGEXP '^Z9F[A-Z]{2,4}$'`);
  const semesters = ids(`SELECT id FROM semesters WHERE name_en LIKE ?`, [`${SEMESTER_PREFIX}%`]);
  const rooms = ids(`SELECT id FROM rooms WHERE code LIKE 'Z9R-%'`);
  const skills = ids(`SELECT id FROM skills WHERE code LIKE 'Z9SK-%'`);
  const tracks = ids(`SELECT id FROM career_tracks WHERE code LIKE 'Z9TR-%'`);
  const applications = ids(
    `SELECT id FROM admission_applications WHERE email LIKE ?`,
    [`%${EMAIL_DOMAIN}`]
  );
  const found = {
    users: await users,
    courses: await courses,
    programs: await programs,
    departments: await departments,
    faculties: await faculties,
    semesters: await semesters,
    rooms: await rooms,
    skills: await skills,
    tracks: await tracks,
    applications: await applications,
  };

  const offerings = found.courses.length
    ? await ids(`SELECT id FROM course_offerings WHERE course_id IN (?)`, [found.courses])
    : [];
  const enrollments = [];
  if (found.users.length) {
    enrollments.push(...await ids(`SELECT id FROM enrollments WHERE student_id IN (?)`, [found.users]));
  }
  const exams = offerings.length
    ? await ids(`SELECT id FROM course_exams WHERE offering_id IN (?)`, [offerings])
    : [];
  const quizzes = offerings.length
    ? await ids(`SELECT id FROM quizzes WHERE offering_id IN (?)`, [offerings])
    : [];
  const assignments = offerings.length
    ? await ids(`SELECT id FROM assignments WHERE offering_id IN (?)`, [offerings])
    : [];
  const invoices = found.users.length
    ? await ids(`SELECT id FROM invoices WHERE student_id IN (?)`, [found.users])
    : [];

  const foreignStudents = offerings.length
    ? await ids(
      `SELECT e.id FROM enrollments e
       JOIN users u ON u.id = e.student_id
       WHERE e.offering_id IN (?) AND u.login_id NOT LIKE ?`,
      [offerings, `${USER_PREFIX}%`]
    )
    : [];
  if (foreignStudents.length) {
    throw new Error(`Refusing to clean: ${foreignStudents.length} non-demo enrollments reference demo sections.`);
  }

  const step = async (name, sql, list) => {
    report[name] = list.length ? await remove(sql, list) : 0;
  };

  if (found.users.length) {
    await step('chat_feedback', 'DELETE FROM chat_feedback WHERE student_id IN (?)', found.users);
    await step('chat_messages', 'DELETE FROM chat_messages WHERE student_id IN (?)', found.users);
    await step('chat_usage', 'DELETE FROM chat_usage WHERE student_id IN (?)', found.users);
    await step('assistant_messages', 'DELETE FROM assistant_messages WHERE user_id IN (?)', found.users);
    await step('assistant_usage', 'DELETE FROM assistant_usage WHERE user_id IN (?)', found.users);
    await step('quiz_attempts', 'DELETE FROM quiz_attempts WHERE student_id IN (?)', found.users);
    await step('assignment_submissions', 'DELETE FROM assignment_submissions WHERE student_id IN (?)', found.users);
    await step('course_evaluations', 'DELETE FROM course_evaluations WHERE student_id IN (?)', found.users);
    await step('messages', 'DELETE FROM messages WHERE sender_id IN (?) OR receiver_id IN (?)', found.users);
    await step('notifications', 'DELETE FROM notifications WHERE user_id IN (?)', found.users);
    await step('notification_preferences', 'DELETE FROM notification_preferences WHERE user_id IN (?)', found.users);
    await step('notification_dedup', 'DELETE FROM notification_dedup WHERE user_id IN (?)', found.users);
    await step('academic_warnings', 'DELETE FROM academic_warnings WHERE student_id IN (?) OR advisor_id IN (?)', found.users);
    await step('early_warnings', 'DELETE FROM early_warnings WHERE student_id IN (?)', found.users);
    await step('advisor_students', 'DELETE FROM advisor_students WHERE student_id IN (?) OR advisor_id IN (?)', found.users);
    await step('password_reset_tokens', 'DELETE FROM password_reset_tokens WHERE user_id IN (?)', found.users);
    await step('activity_log', 'DELETE FROM activity_log WHERE actor_id IN (?)', found.users);
    await step('scholarships', 'DELETE FROM scholarships WHERE student_id IN (?)', found.users);
    await step('financial_holds', 'DELETE FROM financial_holds WHERE student_id IN (?)', found.users);
    await step('issued_documents', 'DELETE FROM issued_documents WHERE student_id IN (?)', found.users);
    await step('section_swaps', 'DELETE FROM section_swaps WHERE student_a IN (?) OR student_b IN (?)', found.users);
    await step('section_waitlist', 'DELETE FROM section_waitlist WHERE student_id IN (?)', found.users);
  } else {
    await db.query(`DELETE FROM issued_documents WHERE serial LIKE ?`, [`${SERIAL_PREFIX}%`]);
  }
  if (invoices.length) await step('payments', 'DELETE FROM payments WHERE invoice_id IN (?)', invoices);
  if (found.users.length) await step('invoices', 'DELETE FROM invoices WHERE student_id IN (?)', found.users);
  if (exams.length) await step('exam_reminder_sent', 'DELETE FROM exam_reminder_sent WHERE exam_id IN (?)', exams);
  if (found.users.length && exams.length === 0) {
    await step('exam_reminder_sent_users', 'DELETE FROM exam_reminder_sent WHERE user_id IN (?)', found.users);
  }
  if (quizzes.length) await step('quiz_questions', 'DELETE FROM quiz_questions WHERE quiz_id IN (?)', quizzes);
  if (offerings.length) {
    await step('quizzes', 'DELETE FROM quizzes WHERE offering_id IN (?)', offerings);
    await step('assignments', 'DELETE FROM assignments WHERE offering_id IN (?)', offerings);
    await step('lecture_materials', 'DELETE FROM lecture_materials WHERE offering_id IN (?)', offerings);
    await step('announcements', 'DELETE FROM announcements WHERE offering_id IN (?)', offerings);
    await step('course_exams', 'DELETE FROM course_exams WHERE offering_id IN (?)', offerings);
    await step('course_evaluations_offering', 'DELETE FROM course_evaluations WHERE offering_id IN (?)', offerings);
    await step('qr_attendance_sessions', 'DELETE FROM qr_attendance_sessions WHERE class_id IN (?)', offerings);
    await step('attendance_sessions', 'DELETE FROM attendance_sessions WHERE offering_id IN (?)', offerings);
    await step('section_waitlist_offering', 'DELETE FROM section_waitlist WHERE offering_id IN (?)', offerings);
  }
  if (enrollments.length) await step('grades', 'DELETE FROM grades WHERE enrollment_id IN (?)', enrollments);
  if (found.users.length) await step('enrollments', 'DELETE FROM enrollments WHERE student_id IN (?)', found.users);
  if (offerings.length) await step('course_offerings', 'DELETE FROM course_offerings WHERE id IN (?)', offerings);
  if (found.courses.length) {
    await step('course_prerequisites', 'DELETE FROM course_prerequisites WHERE course_id IN (?) OR prerequisite_id IN (?)', found.courses);
    await step('course_corequisites', 'DELETE FROM course_corequisites WHERE course_id IN (?) OR corequisite_id IN (?)', found.courses);
    await step('program_requirements', 'DELETE FROM program_requirements WHERE course_id IN (?)', found.courses);
    await step('course_skills', 'DELETE FROM course_skills WHERE course_id IN (?)', found.courses);
    await step('courses', 'DELETE FROM courses WHERE id IN (?)', found.courses);
  }
  if (found.programs.length) await step('fee_plans', 'DELETE FROM fee_plans WHERE program_id IN (?)', found.programs);
  if (found.semesters.length) {
    await db.query(
      `DELETE FROM fee_plans WHERE semester_id IN (?) AND (program_id IS NULL OR program_id IN (?))`,
      [found.semesters, found.programs.length ? found.programs : [0]]
    );
  }
  if (found.tracks.length) await step('track_skills', 'DELETE FROM track_skills WHERE track_id IN (?)', found.tracks);
  if (found.skills.length) await step('skills', 'DELETE FROM skills WHERE id IN (?)', found.skills);
  if (found.tracks.length) await step('career_tracks', 'DELETE FROM career_tracks WHERE id IN (?)', found.tracks);
  if (found.applications.length) {
    await step('admission_documents', 'DELETE FROM admission_documents WHERE application_id IN (?)', found.applications);
    await step('admission_applications', 'DELETE FROM admission_applications WHERE id IN (?)', found.applications);
  }
  if (found.users.length) {
    await step('students', 'DELETE FROM students WHERE user_id IN (?)', found.users);
    await step('instructors', 'DELETE FROM instructors WHERE user_id IN (?)', found.users);
    await step('users', 'DELETE FROM users WHERE id IN (?)', found.users);
  }
  if (found.programs.length) await step('programs', 'DELETE FROM programs WHERE id IN (?)', found.programs);
  if (found.departments.length) await step('departments', 'DELETE FROM departments WHERE id IN (?)', found.departments);
  if (found.faculties.length) {
    await db.query(`DELETE FROM regulations WHERE faculty_id IN (?) AND title LIKE ?`, [found.faculties, `${REGULATION_PREFIX}%`]);
    await step('faculties', 'DELETE FROM faculties WHERE id IN (?)', found.faculties);
  }
  await db.query(`DELETE FROM regulations WHERE title LIKE ?`, [`${REGULATION_PREFIX}%`]);
  if (found.rooms.length) await step('rooms', 'DELETE FROM rooms WHERE id IN (?)', found.rooms);
  if (found.semesters.length) await step('semesters', 'DELETE FROM semesters WHERE id IN (?)', found.semesters);
  const [setting] = await db.query('DELETE FROM app_settings WHERE setting_key = ?', [SETTING_KEY]);
  report.settings = setting.affectedRows || 0;

  const [left] = await db.query(
    `SELECT COUNT(*) AS n FROM users WHERE login_id LIKE ?`,
    [`${USER_PREFIX}%`]
  );
  if (Number(left[0].n) !== 0) {
    throw new Error(`Demo cleanup left ${left[0].n} demo users.`);
  }
  return report;
}

async function main(argv = process.argv) {
  assertNotProduction(argv);
  const started = Date.now();
  const report = await cleanDemo();
  const removed = Object.values(report).reduce((sum, value) => sum + Number(value || 0), 0);
  console.log(`Removed ${removed} demo rows in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  const interesting = Object.entries(report).filter(([, count]) => count > 0);
  for (const [table, count] of interesting) console.log(`  ${table}: ${count}`);
  if (!interesting.length) console.log('No demo rows were present.');
  await db.end();
}

module.exports = { cleanDemo, main };

if (require.main === module) {
  main().catch(async (error) => {
    console.error(error.message);
    try { await db.end(); } catch { /* already closed */ }
    process.exit(1);
  });
}
