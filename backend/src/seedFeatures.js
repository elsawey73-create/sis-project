// Idempotent demo rows for the ACU feature set. Safe to run after the base seed.
const db = require('./config/db');
const { hashPassword } = require('./utils/passwords');

async function ensureUser(loginId, ar, en, role, password) {
  const [[existing]] = await db.query('SELECT id FROM users WHERE login_id = ?', [loginId]);
  if (existing) return existing.id;
  const [created] = await db.query(
    'INSERT INTO users (login_id, password_hash, full_name_ar, full_name_en, role) VALUES (?,?,?,?,?)',
    [loginId, await hashPassword(password), ar, en, role]
  );
  return created.insertId;
}

const CODE_TABLES = new Set(['faculties', 'departments', 'programs', 'courses', 'skills', 'career_tracks']);

async function idByCode(table, code) {
  if (!CODE_TABLES.has(table)) throw new Error('Unexpected lookup table');
  const [[row]] = await db.query(`SELECT id FROM ${table} WHERE code = ?`, [code]);
  return row ? row.id : null;
}

async function featureExtras(passwords) {
  const facultyId = await idByCode('faculties', 'ENG') || await (async () => {
    const [created] = await db.query(
      'INSERT INTO faculties (code, name_ar, name_en) VALUES (?,?,?)',
      ['ENG', 'كلية الهندسة', 'Faculty of Engineering']
    );
    return created.insertId;
  })();
  await db.query("UPDATE departments SET faculty_id = ? WHERE code IN ('CS','IS','MTH','GEN') AND faculty_id IS NULL", [facultyId]);

  const [[cs]] = await db.query("SELECT id FROM departments WHERE code = 'CS'");
  if (cs && !(await idByCode('programs', 'BSCS'))) {
    await db.query(
      'INSERT INTO programs (faculty_id, department_id, code, name_ar, name_en, total_credits) VALUES (?,?,?,?,?,?)',
      [facultyId, cs.id, 'BSCS', 'بكالوريوس علوم الحاسب', 'BSc Computer Science', 36]
    );
  }
  const programId = await idByCode('programs', 'BSCS');
  if (programId) {
    await db.query('UPDATE students SET program_id = ? WHERE program_id IS NULL AND department_id = ?', [programId, cs.id]);
    const [[reqCount]] = await db.query('SELECT COUNT(*) AS n FROM program_requirements WHERE program_id = ?', [programId]);
    if (Number(reqCount.n) === 0) {
      const required = ['ENG101', 'MTH101', 'MTH102', 'MTH201', 'CS101', 'CS102', 'CS201', 'CS230', 'CS301', 'CS310'];
      const electives = ['IS101', 'IS210'];
      for (const code of required) {
        const courseId = await idByCode('courses', code);
        if (courseId) await db.query("INSERT INTO program_requirements (program_id, course_id, kind) VALUES (?,?, 'required')", [programId, courseId]);
      }
      for (const code of electives) {
        const courseId = await idByCode('courses', code);
        if (courseId) {
          await db.query(
            "INSERT INTO program_requirements (program_id, course_id, kind, elective_group, min_credits) VALUES (?,?, 'elective', 'general', 3)",
            [programId, courseId]
          );
        }
      }
      let projectId = await idByCode('courses', 'CS499');
      if (!projectId) {
        const [created] = await db.query(
          `INSERT INTO courses (code, name_ar, name_en, credit_hours, has_practical, department_id)
           VALUES ('CS499','مشروع التخرج','Graduation Project',3,0,?)`,
          [cs.id]
        );
        projectId = created.insertId;
      }
      await db.query("INSERT INTO program_requirements (program_id, course_id, kind) VALUES (?,?, 'project')", [programId, projectId]);
    }
  }

  const cs201 = await idByCode('courses', 'CS201');
  const cs301 = await idByCode('courses', 'CS301');
  if (cs201 && cs301) {
    await db.query(
      'INSERT IGNORE INTO course_corequisites (course_id, corequisite_id) VALUES (?,?)',
      [cs301, cs201]
    );
    await db.query(
      "UPDATE courses SET grade_weights = ? WHERE id = ? AND grade_weights IS NULL",
      [JSON.stringify({ coursework: 40, midterm: 0, practical: 0, final_exam: 60 }), cs301]
    );
  }

  const limits = {
    creditBands: [
      { minGpa: null, max: 18 },
      { minGpa: 0, max: 14 },
      { minGpa: 2, max: 18 },
      { minGpa: 3, max: 21 },
    ],
    minCredits: 12,
    retakePolicy: 'replace',
    absenceWarnPct: 15,
    absenceDeprivePct: 25,
    withdrawalDeadline: '2026-11-15',
    excusedWithdrawalDeadline: '2026-12-01',
    offerHours: 24,
    minScore: 60,
  };
  const [[activeReg]] = await db.query('SELECT id FROM regulations WHERE active = 1 LIMIT 1');
  if (!activeReg) {
    await db.query(
      'INSERT INTO regulations (faculty_id, title, body, limits_json, active) VALUES (?,?,?,?,1)',
      [facultyId, 'Undergraduate academic regulation',
        'Credit hour limits depend on the cumulative GPA. A student with no GPA may register 18 hours. Below 2.00 the cap is 14 hours. From 2.00 the cap is 18 hours. From 3.00 the cap is 21 hours. The minimum load after the schedule is complete is 12 hours. A normal withdrawal deadline is 15 November 2026. An excused withdrawal deadline is 1 December 2026. Absence of 15 percent warns the student. Absence of 25 percent deprives the student from the exam. Retaken courses replace the earlier grade in the cumulative GPA unless the faculty sets the average policy.',
        JSON.stringify(limits)]
    );
  }

  await ensureUser('SA1001', 'أ. هدى الشافعي', 'Ms. Hoda El Shafei', 'affairs', passwords.affairs);
  await ensureUser('M1001', 'أ. كريم فؤاد', 'Mr. Karim Fouad', 'management', passwords.management);

  const [[dept]] = await db.query("SELECT id FROM departments WHERE code = 'CS'");
  const nour = await ensureUser('20260002', 'نور محمود', 'Nour Mahmoud', 'student', passwords.student);
  if (dept) {
    await db.query(
      `INSERT INTO students (user_id, student_code, department_id, level, admission_year, program_id)
       VALUES (?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE program_id = COALESCE(program_id, VALUES(program_id))`,
      [nour, '20260002', dept.id, 1, 2026, programId]
    );
    await db.query(
      `INSERT INTO financial_holds (student_id, blocks_registration, hides_results, reason)
       VALUES (?,1,1,'Unpaid tuition')
       ON DUPLICATE KEY UPDATE blocks_registration = blocks_registration`,
      [nour]
    );
  }

  const [[term]] = await db.query('SELECT id FROM semesters WHERE is_current = 1 LIMIT 1');
  if (term && programId) {
    const [[plan]] = await db.query('SELECT id FROM fee_plans WHERE program_id = ? LIMIT 1', [programId]);
    if (!plan) {
      await db.query(
        "INSERT INTO fee_plans (program_id, semester_id, mode, amount, currency) VALUES (?,?, 'per_credit', 1500, 'EGP')",
        [programId, term.id]
      );
    }
    await db.query('UPDATE semesters SET drop_end = DATE_ADD(CURDATE(), INTERVAL 20 DAY) WHERE id = ? AND drop_end IS NULL', [term.id]);
  }

  const [[sara]] = await db.query("SELECT id FROM users WHERE login_id = '20260001'");
  if (sara) {
    const [[gift]] = await db.query('SELECT id FROM scholarships WHERE student_id = ? LIMIT 1', [sara.id]);
    if (!gift) {
      await db.query(
        "INSERT INTO scholarships (student_id, name, kind, value, active) VALUES (?,?, 'percent', 10, 1)",
        [sara.id, 'Merit scholarship']
      );
    }
    const [[offering]] = await db.query(
      `SELECT o.id FROM course_offerings o
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ?
       WHERE c.code = 'CS101' LIMIT 1`,
      [sara.id]
    );
    if (offering) {
      const [[sessions]] = await db.query('SELECT COUNT(*) AS n FROM attendance_sessions WHERE offering_id = ?', [offering.id]);
      const [[doctor]] = await db.query("SELECT id FROM users WHERE login_id = 'D1001'");
      if (doctor && Number(sessions.n) === 0) {
        for (let i = 0; i < 4; i += 1) {
          const [session] = await db.query(
            `INSERT INTO attendance_sessions (offering_id, session_date, opened_by, qr_secret, status, closed_at)
             VALUES (?, DATE_SUB(CURDATE(), INTERVAL ? DAY), ?, 'seed', 'closed', NOW())`,
            [offering.id, 14 - i, doctor.id]
          );
          if (i === 0) {
            await db.query(
              "INSERT INTO attendance_records (session_id, student_id, status, method) VALUES (?, ?, 'present', 'manual')",
              [session.insertId, sara.id]
            );
          }
        }
        const [[enrollment]] = await db.query(
          'SELECT id FROM enrollments WHERE student_id = ? AND offering_id = ?',
          [sara.id, offering.id]
        );
        if (enrollment) {
          await db.query(
            `INSERT INTO grades (enrollment_id, coursework, midterm, practical, final_exam, total, published)
             VALUES (?, NULL, 8, NULL, NULL, NULL, 0)
             ON DUPLICATE KEY UPDATE midterm = COALESCE(midterm, 8)`,
            [enrollment.id]
          );
        }
      }
    }
  }

  const [[amr]] = await db.query("SELECT id FROM users WHERE login_id = '20250001'");
  if (amr && sara && term) {
    const [[section]] = await db.query(
      `SELECT o.id FROM course_offerings o
       JOIN courses c ON c.id = o.course_id AND c.code = 'CS101'
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       WHERE o.section = '2' LIMIT 1`
    );
    let sectionId = section?.id;
    if (!sectionId) {
      const courseId = await idByCode('courses', 'CS101');
      const [[doctor]] = await db.query("SELECT id FROM users WHERE login_id = 'D1001'");
      const [created] = await db.query(
        'INSERT INTO course_offerings (course_id, semester_id, instructor_id, section, capacity) VALUES (?,?,?,?,1)',
        [courseId, term.id, doctor.id, '2', 1]
      );
      sectionId = created.insertId;
      await db.query(
        "INSERT INTO offering_meetings (offering_id, day_of_week, start_time, end_time, room, type) VALUES (?,?,?,?,?,?)",
        [sectionId, 'Thu', '09:00', '11:00', 'A3', 'lecture']
      );
      const [[room]] = await db.query("SELECT id FROM rooms WHERE code = 'A3'");
      if (room) await db.query('UPDATE offering_meetings SET room_id = ? WHERE offering_id = ? AND room_id IS NULL', [room.id, sectionId]);
    }
    const [[amrSeat]] = await db.query('SELECT id FROM enrollments WHERE student_id = ? AND offering_id = ?', [amr.id, sectionId]);
    if (!amrSeat) await db.query("INSERT INTO enrollments (student_id, offering_id, status, approval) VALUES (?,?, 'enrolled', 'approved')", [amr.id, sectionId]);
    const [[saraSeat]] = await db.query(
      `SELECT e.id FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id AND c.code = 'CS101'
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       WHERE e.student_id = ? AND o.section = '1' LIMIT 1`,
      [sara.id]
    );
    const [[swap]] = await db.query('SELECT id FROM section_swaps WHERE student_a = ? AND student_b = ? LIMIT 1', [amr.id, sara.id]);
    if (!swap && amrSeat === undefined) {
      /* amrSeat was just inserted; re-read below */
    }
    const [[amrEnrollment]] = await db.query('SELECT id FROM enrollments WHERE student_id = ? AND offering_id = ?', [amr.id, sectionId]);
    if (!swap && amrEnrollment && saraSeat) {
      await db.query(
        "INSERT INTO section_swaps (student_a, enrollment_a, student_b, enrollment_b, status) VALUES (?,?,?,?, 'pending')",
        [amr.id, amrEnrollment.id, sara.id, saraSeat.id]
      );
    }
    const [[full]] = await db.query(
      `SELECT o.id FROM course_offerings o
       JOIN courses c ON c.id = o.course_id AND c.code = 'CS102'
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       WHERE o.section = '9' LIMIT 1`
    );
    let fullId = full?.id;
    if (!fullId) {
      const courseId = await idByCode('courses', 'CS102');
      const [[doctor]] = await db.query("SELECT id FROM users WHERE login_id = 'D1001'");
      const [created] = await db.query(
        'INSERT INTO course_offerings (course_id, semester_id, instructor_id, section, capacity) VALUES (?,?,?,?,1)',
        [courseId, term.id, doctor.id, '9', 1]
      );
      fullId = created.insertId;
      await db.query(
        "INSERT INTO offering_meetings (offering_id, day_of_week, start_time, end_time, room, type) VALUES (?,?,?,?,?,?)",
        [fullId, 'Wed', '14:00', '16:00', 'Lab1', 'lecture']
      );
      await db.query("INSERT INTO enrollments (student_id, offering_id, status, approval) VALUES (?,?, 'enrolled', 'approved')", [sara.id, fullId]);
    }
    const [[waiting]] = await db.query('SELECT id FROM section_waitlist WHERE offering_id = ? AND student_id = ?', [fullId, amr.id]);
    if (!waiting) {
      await db.query(
        "INSERT INTO section_waitlist (offering_id, student_id, position, status, offer_expires_at) VALUES (?,?,1,'offered', DATE_ADD(NOW(), INTERVAL 24 HOUR))",
        [fullId, amr.id]
      );
    }
  }

  const skills = [
    ['PROG', 'البرمجة', 'Programming'],
    ['DATA', 'هياكل البيانات', 'Data structures'],
    ['DB', 'قواعد البيانات', 'Databases'],
    ['MATH', 'الرياضيات', 'Mathematics'],
  ];
  for (const [code, ar, en] of skills) {
    if (!(await idByCode('skills', code))) await db.query('INSERT INTO skills (code, name_ar, name_en) VALUES (?,?,?)', [code, ar, en]);
  }
  const tracks = [
    ['SE', 'هندسة البرمجيات', 'Software engineering'],
    ['DA', 'تحليل البيانات', 'Data analysis'],
  ];
  for (const [code, ar, en] of tracks) {
    if (!(await idByCode('career_tracks', code))) await db.query('INSERT INTO career_tracks (code, name_ar, name_en) VALUES (?,?,?)', [code, ar, en]);
  }
  async function linkSkill(courseCode, skillCode) {
    const courseId = await idByCode('courses', courseCode);
    const skillId = await idByCode('skills', skillCode);
    if (courseId && skillId) {
      await db.query('INSERT IGNORE INTO course_skills (course_id, skill_id, weight) VALUES (?,?,1)', [courseId, skillId]);
    }
  }
  await linkSkill('CS101', 'PROG');
  await linkSkill('CS102', 'PROG');
  await linkSkill('CS201', 'DATA');
  await linkSkill('CS230', 'DB');
  await linkSkill('MTH101', 'MATH');
  await linkSkill('MTH102', 'MATH');
  async function linkTrack(trackCode, skillCode, weight) {
    const trackId = await idByCode('career_tracks', trackCode);
    const skillId = await idByCode('skills', skillCode);
    if (trackId && skillId) {
      await db.query(
        `INSERT INTO track_skills (track_id, skill_id, weight) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE weight = weight`,
        [trackId, skillId, weight]
      );
    }
  }
  await linkTrack('SE', 'PROG', 2);
  await linkTrack('SE', 'DATA', 2);
  await linkTrack('SE', 'DB', 1);
  await linkTrack('DA', 'MATH', 2);
  await linkTrack('DA', 'DB', 2);
  await linkTrack('DA', 'PROG', 1);

  const [[apps]] = await db.query('SELECT COUNT(*) AS n FROM admission_applications');
  if (programId && Number(apps.n) === 0) {
    const [ready] = await db.query(
      `INSERT INTO admission_applications
        (full_name_ar, full_name_en, email, phone, program_id, qualification, qualification_score, status)
       VALUES (?,?,?,?,?,?,?, 'pending')`,
      ['يوسف عادل', 'Youssef Adel', 'youssef.adel@example.com', '01000000001', programId, 'Thanaweya Amma', 88]
    );
    await db.query(
      "INSERT INTO admission_documents (application_id, kind, file_name, file_mime, file_blob) VALUES (?,?,?,?,?)",
      [ready.insertId, 'id', 'id.txt', 'text/plain', Buffer.from('National ID scan')]
    );
    await db.query(
      "INSERT INTO admission_documents (application_id, kind, file_name, file_mime, file_blob) VALUES (?,?,?,?,?)",
      [ready.insertId, 'certificate', 'certificate.txt', 'text/plain', Buffer.from('Secondary certificate')]
    );
    await db.query(
      `INSERT INTO admission_applications
        (full_name_ar, full_name_en, email, program_id, qualification, qualification_score, status)
       VALUES (?,?,?,?,?,?, 'pending')`,
      ['منى سامي', 'Mona Samy', 'mona.samy@example.com', programId, 'Thanaweya Amma', 54]
    );
  }

  if (nour && term) {
    const [[invoice]] = await db.query('SELECT id FROM invoices WHERE student_id = ? AND semester_id = ?', [nour, term.id]);
    if (!invoice) {
      await db.query(
        "INSERT INTO invoices (student_id, semester_id, credits, gross, discount, net, status) VALUES (?,?,0,6000,0,6000,'open')",
        [nour, term.id]
      );
    }
  }

  console.log('Feature demo data ready. Extra accounts: SA1001, M1001, 20260002.');
}

module.exports = { featureExtras };
