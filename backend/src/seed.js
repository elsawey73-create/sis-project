// Demo data for one empty local database. Run once: npm run seed
// The passwords below are for local demos. The script exits when NODE_ENV=production.
require('dotenv').config();
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to load demo accounts while NODE_ENV=production.');
  process.exit(1);
}
const bcrypt = require('bcryptjs');
const db = require('./config/db');
const { gradeFromTotal, computeTotal } = require('./services/gpa');
const { featureExtras } = require('./seedFeatures');

const iso = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

async function user(loginId, ar, en, role, pw) {
  const [r] = await db.query(
    'INSERT INTO users (login_id, password_hash, full_name_ar, full_name_en, role) VALUES (?,?,?,?,?)',
    [loginId, await bcrypt.hash(pw, 10), ar, en, role]
  );
  return r.insertId;
}

async function portalsExtras() {
  const [[advisor]] = await db.query("SELECT id FROM users WHERE login_id = 'A1001'");
  let advisorId = advisor?.id;
  if (!advisorId) advisorId = await user('A1001', 'أ. ليلى حسن', 'Ms. Laila Hassan', 'advisor', 'Advisor@123');
  const [students] = await db.query("SELECT id FROM users WHERE login_id IN ('20250001','20260001') AND role = 'student'");
  for (const student of students) {
    await db.query(
      `INSERT INTO advisor_students (advisor_id, student_id) VALUES (?,?)
       ON DUPLICATE KEY UPDATE advisor_id = advisor_id`,
      [advisorId, student.id]
    );
  }
  const [[roomCount]] = await db.query('SELECT COUNT(*) AS n FROM rooms');
  if (Number(roomCount.n) === 0) {
    const rooms = [
      ['A1', 'Engineering', '1', 'قاعة أ1', 'Hall A1'],
      ['A2', 'Engineering', '1', 'قاعة أ2', 'Hall A2'],
      ['A3', 'Engineering', '2', 'قاعة أ3', 'Hall A3'],
      ['B1', 'Science', '1', 'قاعة ب1', 'Hall B1'],
      ['B2', 'Science', '1', 'قاعة ب2', 'Hall B2'],
      ['B3', 'Science', '2', 'قاعة ب3', 'Hall B3'],
      ['C1', 'Languages', '1', 'قاعة ج1', 'Hall C1'],
      ['C2', 'Languages', '1', 'قاعة ج2', 'Hall C2'],
      ['C3', 'Languages', '2', 'قاعة ج3', 'Hall C3'],
      ['Lab1', 'Engineering', '0', 'معمل 1', 'Lab 1'],
      ['Lab2', 'Engineering', '0', 'معمل 2', 'Lab 2'],
    ];
    for (const row of rooms) {
      await db.query('INSERT INTO rooms (code, building, floor_label, name_ar, name_en) VALUES (?,?,?,?,?)', row);
    }
  }
  await db.query(
    `UPDATE offering_meetings m JOIN rooms r ON r.code = m.room
     SET m.room_id = r.id WHERE m.room_id IS NULL`
  );
  const [logins] = await db.query('SELECT login_id FROM users');
  const demoLogins = new Set(['admin', 'D1001', 'D1002', '20250001', '20260001', 'A1001']);
  const demoOnly = logins.every((row) => demoLogins.has(row.login_id));
  const [[workCount]] = await db.query('SELECT COUNT(*) AS n FROM assignments');
  if (!demoOnly || Number(workCount.n) > 0) {
    console.log('Portal extras applied.');
    return;
  }
  const [[offering]] = await db.query(
    `SELECT o.id, o.instructor_id FROM course_offerings o
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     WHERE c.code = 'CS101' LIMIT 1`
  );
  if (!offering) {
    console.log('Portal extras applied.');
    return;
  }
  const author = offering.instructor_id;
  const [asg] = await db.query(
    'INSERT INTO assignments (offering_id, title, body, due_at, created_by) VALUES (?,?,?, DATE_ADD(NOW(), INTERVAL 7 DAY), ?)',
    [offering.id, 'Problem set 1', 'Solve the first three exercises.', author]
  );
  const [[sara]] = await db.query("SELECT id FROM users WHERE login_id = '20260001'");
  if (sara) {
    await db.query('INSERT INTO assignment_submissions (assignment_id, student_id, note) VALUES (?,?,?)', [asg.insertId, sara.id, 'Submitted in class.']);
  }
  const [quiz] = await db.query(
    'INSERT INTO quizzes (offering_id, title, opens_at, closes_at, created_by) VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 14 DAY), ?)',
    [offering.id, 'Week 1 check', author]
  );
  await db.query(
    'INSERT INTO quiz_questions (quiz_id, kind, prompt, choices_json, answer) VALUES (?,?,?,?,?)',
    [quiz.insertId, 'tf', 'A variable stores a value.', null, 'true']
  );
  await db.query(
    'INSERT INTO quiz_questions (quiz_id, kind, prompt, choices_json, answer) VALUES (?,?,?,?,?)',
    [quiz.insertId, 'mcq', '2 + 2 = ?', JSON.stringify(['3', '4']), '4']
  );
  await db.query(
    'INSERT INTO lecture_materials (offering_id, title, file_name, file_mime, file_blob, created_by) VALUES (?,?,?,?,?,?)',
    [offering.id, 'Week 1 slides', 'week1.txt', 'text/plain', Buffer.from('Introduction to the course.'), author]
  );
  const [[examCount]] = await db.query('SELECT COUNT(*) AS n FROM course_exams WHERE offering_id = ?', [offering.id]);
  if (Number(examCount.n) === 0) {
    await db.query(
      'INSERT INTO course_exams (offering_id, title, exam_at, created_by) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY), ?)',
      [offering.id, 'Midterm', author]
    );
  }
  console.log('Portal extras applied.');
}

(async () => {
  try {
    const [[existingUsers]] = await db.query('SELECT COUNT(*) AS n FROM users');
    if (Number(existingUsers.n) > 0) {
      await portalsExtras();
      await featureExtras();
      process.exit(0);
    }
    // ---------- Departments ----------
    const dept = {};
    for (const [code, ar, en] of [
      ['CS', 'علوم الحاسب', 'Computer Science'],
      ['IS', 'نظم المعلومات', 'Information Systems'],
      ['MTH', 'الرياضيات', 'Mathematics'],
      ['GEN', 'المتطلبات العامة', 'General Requirements'],
    ]) {
      const [r] = await db.query('INSERT INTO departments (code,name_ar,name_en) VALUES (?,?,?)', [code, ar, en]);
      dept[code] = r.insertId;
    }

    // ---------- Courses and prerequisites ----------
    const C = {}; // code -> {id, practical}
    const courses = [
      // code, Arabic name, English name, credits, department, practical?, prerequisites
      ['ENG101', 'اللغة الإنجليزية 1', 'English Language 1', 2, 'GEN', 0, []],
      ['MTH101', 'تفاضل وتكامل 1', 'Calculus 1', 3, 'MTH', 0, []],
      ['MTH102', 'تفاضل وتكامل 2', 'Calculus 2', 3, 'MTH', 0, ['MTH101']],
      ['MTH201', 'الرياضيات المتقطعة', 'Discrete Mathematics', 3, 'MTH', 0, ['MTH101']],
      ['CS101', 'مقدمة في البرمجة', 'Introduction to Programming', 3, 'CS', 1, []],
      ['CS102', 'البرمجة الكائنية', 'Object-Oriented Programming', 3, 'CS', 1, ['CS101']],
      ['CS201', 'هياكل البيانات', 'Data Structures', 3, 'CS', 1, ['CS102']],
      ['CS230', 'نظم قواعد البيانات', 'Database Systems', 3, 'CS', 1, ['CS102']],
      ['CS301', 'تحليل وتصميم الخوارزميات', 'Algorithms', 3, 'CS', 0, ['CS201', 'MTH201']],
      ['CS310', 'نظم التشغيل', 'Operating Systems', 3, 'CS', 1, ['CS201']],
      ['IS101', 'مقدمة في نظم المعلومات', 'Introduction to Information Systems', 3, 'IS', 0, []],
      ['IS210', 'تحليل وتصميم النظم', 'Systems Analysis and Design', 3, 'IS', 0, ['IS101']],
    ];
    for (const [code, ar, en, cr, d, prac] of courses) {
      const [r] = await db.query(
        `INSERT INTO courses (code,name_ar,name_en,description_ar,description_en,credit_hours,has_practical,department_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [code, ar, en, `يغطي هذا المقرر أساسيات ${ar}.`, `Covers the fundamentals of ${en}.`, cr, prac, dept[d]]
      );
      C[code] = { id: r.insertId, practical: prac };
    }
    for (const [code, , , , , , pre] of courses)
      for (const p of pre)
        await db.query('INSERT INTO course_prerequisites (course_id, prerequisite_id) VALUES (?,?)', [C[code].id, C[p].id]);

    // ---------- Users ----------
    await user('admin', 'مدير النظام', 'System Admin', 'admin', 'Admin@123');
    const d1 = await user('D1001', 'د. أحمد محمد', 'Dr. Ahmed Mohamed', 'instructor', 'Doctor@123');
    const d2 = await user('D1002', 'د. منى سمير', 'Dr. Mona Samir', 'instructor', 'Doctor@123');
    await db.query('INSERT INTO instructors (user_id, department_id) VALUES (?,?)', [d1, dept.CS]);
    await db.query('INSERT INTO instructors (user_id, department_id) VALUES (?,?)', [d2, dept.MTH]);

    const amr = await user('20250001', 'عمرو علي', 'Amr Ali', 'student', 'Student@123');
    const sara = await user('20260001', 'سارة حسن', 'Sara Hassan', 'student', 'Student@123');
    await db.query('INSERT INTO students (user_id,student_code,department_id,level,admission_year) VALUES (?,?,?,?,?)', [amr, '20250001', dept.CS, 2, 2025]);
    await db.query('INSERT INTO students (user_id,student_code,department_id,level,admission_year) VALUES (?,?,?,?,?)', [sara, '20260001', dept.CS, 1, 2026]);

    // ---------- Semesters ----------
    const sem = async (ar, en, s, e, rs, re, cur) =>
      (await db.query(
        'INSERT INTO semesters (name_ar,name_en,start_date,end_date,registration_start,registration_end,is_current) VALUES (?,?,?,?,?,?,?)',
        [ar, en, s, e, rs, re, cur]
      ))[0].insertId;
    const spring = await sem('ربيع 2026', 'Spring 2026', '2026-02-15', '2026-06-20', '2026-02-01', '2026-02-28', 0);
    const fall = await sem('خريف 2026', 'Fall 2026', '2026-09-20', '2027-01-20', iso(-30), iso(60), 1);

    // ---------- Offerings and meetings ----------
    const offer = async (code, semId, instr, meetings, capacity = 40) => {
      const [r] = await db.query(
        'INSERT INTO course_offerings (course_id,semester_id,instructor_id,section,capacity) VALUES (?,?,?,?,?)',
        [C[code].id, semId, instr, '1', capacity]
      );
      for (const [day, st, en, room, type] of meetings)
        await db.query(
          'INSERT INTO offering_meetings (offering_id,day_of_week,start_time,end_time,room,type) VALUES (?,?,?,?,?,?)',
          [r.insertId, day, st, en, room, type]
        );
      return r.insertId;
    };

    // Previous term. Amr completed it, and the grades are published.
    const past = {
      CS101: await offer('CS101', spring, d1, [['Sat', '09:00', '11:00', 'A1', 'lecture']]),
      MTH101: await offer('MTH101', spring, d2, [['Sun', '09:00', '11:00', 'B3', 'lecture']]),
      ENG101: await offer('ENG101', spring, d2, [['Mon', '09:00', '11:00', 'C1', 'lecture']]),
      IS101: await offer('IS101', spring, d1, [['Tue', '09:00', '11:00', 'C2', 'lecture']]),
    };
    const history = {
      CS101: { coursework: 46, midterm: null, practical: 9, final_exam: 40 },
      MTH101: { coursework: 48, midterm: null, practical: null, final_exam: 34 },
      ENG101: { coursework: 54, midterm: null, practical: null, final_exam: 35 },
      IS101: { coursework: 45, midterm: null, practical: null, final_exam: 32 },
    };
    for (const [code, g] of Object.entries(history)) {
      const [e] = await db.query("INSERT INTO enrollments (student_id, offering_id, status) VALUES (?,?,'completed')", [amr, past[code]]);
      const total = computeTotal(g, C[code].practical);
      const { letter, points } = gradeFromTotal(total);
      await db.query(
        'INSERT INTO grades (enrollment_id,coursework,midterm,practical,final_exam,total,letter,points,published) VALUES (?,?,?,?,?,?,?,?,1)',
        [e.insertId, g.coursework, g.midterm, g.practical, g.final_exam, total, letter, points]
      );
    }

    // Current term. CS102 and MTH201 overlap on purpose, Sunday 09:00–11:00.
    const f = {
      CS101: await offer('CS101', fall, d1, [['Sat', '09:00', '11:00', 'A1', 'lecture'], ['Mon', '11:00', '13:00', 'Lab1', 'lab']]),
      CS102: await offer('CS102', fall, d1, [['Sun', '09:00', '11:00', 'A2', 'lecture'], ['Tue', '11:00', '13:00', 'Lab2', 'lab']]),
      CS201: await offer('CS201', fall, d1, [['Thu', '09:00', '12:00', 'A3', 'lecture']]),
      IS101: await offer('IS101', fall, d1, [['Tue', '09:00', '11:00', 'C2', 'lecture']]),
      IS210: await offer('IS210', fall, d1, [['Wed', '11:00', '13:00', 'C3', 'lecture']]),
      MTH101: await offer('MTH101', fall, d2, [['Sat', '11:00', '13:00', 'B3', 'lecture']]),
      MTH102: await offer('MTH102', fall, d2, [['Sun', '11:00', '13:00', 'B1', 'lecture'], ['Wed', '09:00', '11:00', 'B1', 'section']]),
      MTH201: await offer('MTH201', fall, d2, [['Sun', '09:00', '11:00', 'B2', 'lecture']]),
      ENG101: await offer('ENG101', fall, d2, [['Mon', '09:00', '11:00', 'C1', 'lecture']]),
    };
    // Sara is enrolled in two courses so the instructor roster is not empty.
    await db.query('INSERT INTO enrollments (student_id, offering_id) VALUES (?,?)', [sara, f.CS101]);
    await db.query('INSERT INTO enrollments (student_id, offering_id) VALUES (?,?)', [sara, f.ENG101]);

    console.log('Done! Test accounts (ID / password):');
    console.log('  admin     / Admin@123    (admin)');
    console.log('  D1001     / Doctor@123   (Dr. Ahmed - CS)');
    console.log('  D1002     / Doctor@123   (Dr. Mona - Math)');
    console.log('  20250001  / Student@123  (Amr - has a previous semester)');
    console.log('  20260001  / Student@123  (Sara - new student)');
    console.log('  A1001     / Advisor@123  (advisor)');
    await portalsExtras();
    await featureExtras();
  } catch (e) {
    console.error('Seed failed:', e.message);
    process.exit(1);
  }
  process.exit(0);
})();
