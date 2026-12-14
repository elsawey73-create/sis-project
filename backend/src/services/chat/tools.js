const defaultDb = require('../../config/db');
const { planFor } = require('../advisor');
const { predictForStudent } = require('../predictor');
const { getStanding } = require('../gpa');
const { studentDashboard } = require('../portal');
const { register } = require('../registration');
const { notify } = require('../notify');
const { allowed } = require('./selectTools');
const { resultsAreHidden } = require('../features/regulationStore');
const { parseHypotheticals, simulateGpa, LETTERS } = require('./simulate');
const { decideMatch, rankStudents } = require('./lookup');

const MUTATING = new Set(['create_registration_request', 'create_reminder']);
const GRADE_TOOLS = new Set(['get_profile', 'get_grades', 'get_predictions', 'simulate_gpa', 'generate_study_plan']);

function forbidden() {
  const error = new Error('FORBIDDEN');
  error.code = 'FORBIDDEN';
  error.status = 403;
  return error;
}

function blockResult(reply, blocks) {
  return { reply, blocks };
}

async function offeringForInstructor(db, actor, offeringId) {
  const params = [];
  let sql = `SELECT o.id, o.instructor_id, c.code, c.name_ar, c.name_en
     FROM course_offerings o JOIN courses c ON c.id = o.course_id WHERE 1=1`;
  if (offeringId) {
    sql += ' AND o.id = ?';
    params.push(offeringId);
  } else {
    sql += ' AND o.instructor_id = ?';
    params.push(actor.id);
  }
  sql += ' ORDER BY o.id DESC LIMIT 1';
  const [[row]] = await db.query(sql, params);
  if (!row || Number(row.instructor_id) !== Number(actor.id)) throw forbidden();
  return row;
}

async function executeTool(actor, name, args = {}, options = {}) {
  if (!allowed(actor.role, name)) throw forbidden();
  const db = options.db || defaultDb;
  if (actor.role === 'student' && GRADE_TOOLS.has(name) && await resultsAreHidden(db, actor.id)) {
    const arabic = args.lang === 'ar';
    return blockResult(
      arabic ? 'النتائج مخفية بسبب مانع مالي.' : 'Results are hidden by a financial hold.',
      []
    );
  }
  if (MUTATING.has(name) && !options.confirmed) {
    return blockResult(
      actor.role === 'student' ? 'Confirm this action to continue.' : 'Confirm this action to continue.',
      [{ type: 'confirm', tool: name, args, label: name === 'create_reminder' ? 'Set reminder' : 'Submit for advisor approval' }]
    );
  }
  const handler = HANDLERS[name];
  if (!handler) throw forbidden();
  return handler(actor, args, db);
}

const HANDLERS = {
  async get_profile(actor, args, db) {
    const dash = await studentDashboard(actor.id);
    const blocks = [{
      type: 'kpis',
      cgpa: dash.standing?.cgpa ?? null,
      earned: dash.creditsEarned,
      required: dash.creditsRequired,
      remaining: dash.creditsRemaining,
      attendancePct: dash.attendancePct,
      passed: dash.passed,
      failed: dash.failed,
      registered: dash.registered,
    }];
    if (args.transcript) {
      blocks.push({ type: 'links', links: [{ to: '/student/transcript', label: 'Open transcript', download: '/student/transcript.pdf', filename: 'transcript.pdf' }] });
    }
    return blockResult(
      `Cumulative GPA ${dash.standing?.cgpa ?? '—'}, ${dash.creditsEarned} of ${dash.creditsRequired} hours, ${dash.creditsRemaining} remaining.`,
      blocks
    );
  },

  async get_grades(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT c.code, c.name_ar, c.name_en, g.letter, g.total, s.name_ar AS term_ar, s.name_en AS term_en
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id
       JOIN grades g ON g.enrollment_id = e.id AND g.published = 1
       WHERE e.student_id = ? AND e.status IN ('completed','failed')
       ORDER BY s.start_date, c.code`,
      [actor.id]
    );
    const letters = {};
    const terms = [];
    rows.forEach((row) => {
      const letter = row.letter || '—';
      letters[letter] = (letters[letter] || 0) + 1;
      let term = terms.find((item) => item.label === row.term_en);
      if (!term) {
        term = { label: row.term_en || row.term_ar, gpa: null, count: 0 };
        terms.push(term);
      }
      term.count += 1;
    });
    return blockResult('Published grades.', [
      { type: 'courses', courses: rows.map((row) => ({ code: row.code, name_ar: row.name_ar, name_en: row.name_en, letter: row.letter, risk: null, reasons: [] })) },
      { type: 'distribution', letters },
      { type: 'gpa_chart', terms },
    ]);
  },

  async get_attendance(actor, _args, db) {
    const prediction = await predictForStudent(actor.id);
    const courses = (prediction.courses || []).map((course) => {
      const sessions = course.attendance?.totalSessions || 0;
      const attended = course.attendance?.attended || 0;
      const pct = sessions ? Math.round((attended / sessions) * 1000) / 10 : null;
      return {
        code: course.code,
        pct,
        absentPct: course.attendance?.absentPct ?? null,
        limitPct: course.attendance?.limitPct ?? null,
        near: (course.reasons || []).some((reason) => reason.includes('absence')),
      };
    });
    return blockResult('Attendance by course.', [{ type: 'attendance', courses }]);
  },

  async get_schedule(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT c.code, c.name_ar, c.name_en, m.day_of_week AS day, m.start_time AS start, m.end_time AS end,
              m.room, r.building, o.id AS offering_id
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       JOIN offering_meetings m ON m.offering_id = o.id
       LEFT JOIN rooms r ON r.id = m.room_id
       WHERE e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
       ORDER BY FIELD(m.day_of_week,'Sat','Sun','Mon','Tue','Wed','Thu'), m.start_time`,
      [actor.id]
    );
    const order = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    const today = order[now.getDay()];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const ranked = rows.map((item) => {
      const parts = String(item.start || '00:00').slice(0, 5).split(':').map(Number);
      const startMin = parts[0] * 60 + parts[1];
      let delta = order.indexOf(item.day) - order.indexOf(today);
      if (delta < 0 || (delta === 0 && startMin <= nowMin)) delta += 7;
      return { ...item, delta, startMin };
    }).sort((a, b) => a.delta - b.delta || a.startMin - b.startMin);
    const next = ranked[0] ? [{
      type: 'lecture',
      code: ranked[0].code,
      name_ar: ranked[0].name_ar,
      name_en: ranked[0].name_en,
      day: ranked[0].day,
      start: String(ranked[0].start).slice(0, 5),
      end: String(ranked[0].end).slice(0, 5),
      room: ranked[0].room,
      building: ranked[0].building,
      offeringId: ranked[0].offering_id,
      to: '/student/schedule',
    }] : [];
    const todayRows = rows.filter((item) => item.day === today).map((item) => ({
      type: 'lecture',
      code: item.code,
      name_ar: item.name_ar,
      name_en: item.name_en,
      day: item.day,
      start: String(item.start).slice(0, 5),
      end: String(item.end).slice(0, 5),
      room: item.room,
      building: item.building,
      offeringId: item.offering_id,
      to: '/student/schedule',
    }));
    return blockResult(next[0] ? `Next lecture is ${next[0].code}.` : 'No upcoming lectures.', [...next, ...todayRows]);
  },

  async get_exams(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT x.id, x.title, x.exam_at, c.code, c.name_ar, c.name_en
       FROM course_exams x
       JOIN course_offerings o ON o.id = x.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN enrollments e ON e.offering_id = o.id AND e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved'
       WHERE x.exam_at >= NOW()
       ORDER BY x.exam_at LIMIT 8`,
      [actor.id]
    );
    return blockResult(rows.length ? 'Upcoming exams.' : 'No upcoming exams.', [{
      type: 'exams',
      exams: rows.map((row) => ({ ...row, exam_at: row.exam_at })),
    }]);
  },

  async get_predictions(actor, _args, db) {
    const prediction = await predictForStudent(actor.id);
    return blockResult('Course predictions.', [{
      type: 'courses',
      courses: (prediction.courses || []).map((course) => ({
        code: course.code,
        name_ar: course.name_ar,
        name_en: course.name_en,
        letter: course.letter,
        risk: course.risk,
        reasons: course.reasons || [],
        to: '/student/predictions',
      })),
    }]);
  },

  async recommend_courses(actor, _args, db) {
    const plan = await planFor(actor.id);
    const recommendations = plan?.recommendations || [];
    let offerings = [];
    if (recommendations.length) {
      const [rows] = await db.query(
        `SELECT o.id, c.code FROM course_offerings o
         JOIN courses c ON c.id = o.course_id
         JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
         WHERE c.code IN (?)`,
        [recommendations.map((course) => course.code)]
      );
      offerings = rows;
    }
    let courses = recommendations.slice(0, 6).map((course) => ({
      ...course,
      offeringId: offerings.find((row) => row.code === course.code)?.id || null,
    }));
    if (await resultsAreHidden(db, actor.id)) {
      courses = courses.map((course) => {
        const copy = { ...course };
        delete copy.retake;
        return copy;
      }).sort((a, b) => String(a.code).localeCompare(String(b.code)));
    }
    const blocks = [{ type: 'recommendations', courses }];
    const offeringIds = courses.map((course) => course.offeringId).filter(Boolean);
    if (offeringIds.length) {
      blocks.push({
        type: 'confirm',
        tool: 'create_registration_request',
        args: { offeringIds },
        label: 'Submit for advisor approval',
      });
    }
    return blockResult(courses.length ? 'Courses you can register for.' : 'No course recommendations right now.', blocks);
  },

  async simulate_gpa(actor, args, db) {
    const standing = await getStanding(db, actor.id);
    const prediction = await predictForStudent(actor.id);
    const courses = (prediction.courses || []).map((course) => ({
      code: course.code,
      name_ar: course.name_ar,
      name_en: course.name_en,
      credits: course.creditHours || 3,
      letter: course.letter,
      currentPoints: null,
    }));
    const picks = parseHypotheticals(args.message || '', courses.map((course) => course.code));
    const quality = standing.cgpa == null ? 0 : standing.cgpa * standing.credits_attempted;
    const result = simulateGpa({
      earnedQuality: quality,
      earnedHours: standing.credits_attempted,
      courses,
      picks,
    });
    return blockResult(
      result.cgpa == null ? 'Not enough grades to simulate yet.' : `Simulated GPA is ${result.cgpa}.`,
      [{
        type: 'gpa_simulator',
        earnedQuality: quality,
        earnedHours: standing.credits_attempted,
        letters: Object.keys(LETTERS),
        courses: result.rows,
        cgpa: result.cgpa,
      }]
    );
  },

  async create_registration_request(actor, args, db) {
    const ids = Array.isArray(args.offeringIds) ? args.offeringIds.map(Number).filter(Boolean) : [];
    const results = [];
    for (const offeringId of ids) {
      try {
        const created = await register(actor.id, offeringId);
        results.push({ offeringId, approval: created.approval || 'approved' });
      } catch (error) {
        results.push({ offeringId, error: error.code || 'FAILED' });
      }
    }
    return blockResult('Registration request submitted.', [{ type: 'registration_result', results }]);
  },

  async create_reminder(actor, args, db) {
    const title = String(args.message || 'Reminder').slice(0, 180);
    await notify(db, actor.id, 'exam_reminder', { title, source: 'assistant' });
    return blockResult('Reminder saved in your notifications.', [{ type: 'links', links: [{ to: '/notifications', label: 'Open notifications' }] }]);
  },

  async generate_study_plan(actor, _args, db) {
    const schedule = await HANDLERS.get_schedule(actor, {}, db);
    const prediction = await predictForStudent(actor.id);
    const exams = await HANDLERS.get_exams(actor, {}, db);
    const items = [];
    (prediction.courses || []).filter((course) => course.risk !== 'low').forEach((course) => {
      items.push({ id: `risk-${course.code}`, text: `Review ${course.code} (${course.risk} risk)`, tag: course.risk });
    });
    schedule.blocks.filter((block) => block.type === 'lecture').slice(0, 4).forEach((lecture) => {
      items.push({ id: `lec-${lecture.code}-${lecture.day}`, text: `${lecture.day} ${lecture.start} ${lecture.code} · ${lecture.room || ''}`, tag: 'lecture' });
    });
    (exams.blocks[0]?.exams || []).forEach((exam) => {
      items.push({ id: `exam-${exam.id}`, text: `Study for ${exam.code} ${exam.title}`, tag: 'exam' });
    });
    return blockResult(items.length ? 'A weekly study checklist.' : 'Nothing urgent on the study plan.', [{ type: 'checklist', title: 'Study plan', items }]);
  },

  async list_courses(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT o.id, c.code, c.name_ar, c.name_en, o.section
       FROM course_offerings o JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       WHERE o.instructor_id = ? ORDER BY c.code`,
      [actor.id]
    );
    return blockResult('Your courses.', [{
      type: 'links',
      links: rows.map((row) => ({ to: `/doctor/offerings/${row.id}`, label: `${row.code} ${row.name_en || row.name_ar}` })),
    }]);
  },

  async list_at_risk(actor, args, db) {
    const offering = await offeringForInstructor(db, actor, args.offeringId);
    const [students] = await db.query(
      `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code
       FROM enrollments e JOIN users u ON u.id = e.student_id JOIN students st ON st.user_id = u.id
       WHERE e.offering_id = ? AND e.status = 'enrolled'`,
      [offering.id]
    );
    const courses = [];
    for (const student of students) {
      const prediction = await predictForStudent(student.id);
      const course = (prediction.courses || []).find((item) => Number(item.offeringId) === Number(offering.id));
      if (course && course.risk !== 'low') {
        courses.push({
          code: student.student_code,
          name_ar: student.full_name_ar,
          name_en: student.full_name_en,
          letter: course.letter,
          risk: course.risk,
          reasons: course.reasons || [],
        });
      }
    }
    return blockResult(`At-risk students in ${offering.code}.`, [{ type: 'courses', courses }]);
  },

  async attendance_summary(actor, args, db) {
    const offering = await offeringForInstructor(db, actor, args.offeringId);
    const [[row]] = await db.query(
      `SELECT
         SUM(s.status = 'closed') AS sessions,
         (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = ? AND e.status = 'enrolled') AS students
       FROM attendance_sessions s WHERE s.offering_id = ?`,
      [offering.id, offering.id]
    );
    return blockResult(`Attendance summary for ${offering.code}.`, [{
      type: 'kpis',
      cgpa: null,
      earned: Number(row?.sessions) || 0,
      required: Number(row?.students) || 0,
      remaining: null,
      attendancePct: null,
      passed: null,
      failed: null,
      registered: Number(row?.students) || 0,
      caption: offering.code,
    }]);
  },

  async list_assigned(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code
       FROM advisor_students a JOIN users u ON u.id = a.student_id JOIN students st ON st.user_id = u.id
       WHERE a.advisor_id = ?`,
      [actor.id]
    );
    return blockResult('Assigned students.', [{
      type: 'links',
      links: rows.map((row) => ({ to: `/advisor/students/${row.id}`, label: `${row.student_code} ${row.full_name_en || row.full_name_ar}` })),
    }]);
  },

  async students_needing_warnings(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT u.id FROM advisor_students a JOIN users u ON u.id = a.student_id WHERE a.advisor_id = ?`,
      [actor.id]
    );
    const courses = [];
    for (const row of rows) {
      const standing = await getStanding(db, row.id);
      const prediction = await predictForStudent(row.id);
      const high = (prediction.courses || []).filter((course) => course.risk === 'high').length;
      if ((standing.cgpa != null && standing.cgpa < 2) || high > 0) {
        courses.push({
          code: String(row.id),
          name_en: `GPA ${standing.cgpa ?? '—'}`,
          letter: standing.cgpa ?? '—',
          risk: high > 0 || (standing.cgpa != null && standing.cgpa < 2) ? 'high' : 'medium',
          reasons: high ? ['low_projected'] : [],
          to: `/advisor/students/${row.id}`,
        });
      }
    }
    return blockResult('Students who may need a warning.', [{ type: 'courses', courses }]);
  },

  async pending_registrations(actor, _args, db) {
    const [rows] = await db.query(
      `SELECT e.id, st.student_code, c.code, c.name_en
       FROM enrollments e
       JOIN advisor_students a ON a.student_id = e.student_id AND a.advisor_id = ?
       JOIN students st ON st.user_id = e.student_id
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       WHERE e.approval = 'pending' AND e.status = 'enrolled'`,
      [actor.id]
    );
    return blockResult(rows.length ? 'Pending registrations.' : 'No pending registrations.', [{
      type: 'links',
      links: rows.map((row) => ({ to: '/advisor', label: `${row.student_code} · ${row.code}` })),
    }]);
  },

  async find_student(actor, args, db) {
    const query = String(args.query || '').trim();
    const lang = args.lang === 'ar' ? 'ar' : 'en';
    const say = (ar, en) => (lang === 'ar' ? ar : en);
    if (!query) {
      return blockResult(say('اكتب اسم الطالب أو رقمه.', 'Type a student name or ID.'), []);
    }
    const scope = actor.role === 'admin' || actor.role === 'affairs' || actor.role === 'management'
      ? ''
      : actor.role === 'advisor'
        ? ' AND u.id IN (SELECT student_id FROM advisor_students WHERE advisor_id = ?)'
        : ' AND u.id IN (SELECT e.student_id FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id WHERE o.instructor_id = ?)';
    const params = actor.role === 'admin' || actor.role === 'affairs' || actor.role === 'management' ? [] : [actor.id];
    const [candidates] = await db.query(
      `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code, st.level,
              d.name_ar AS department_ar, d.name_en AS department_en
       FROM users u
       JOIN students st ON st.user_id = u.id
       LEFT JOIN departments d ON d.id = st.department_id
       WHERE u.role = 'student'${scope}
       ORDER BY st.student_code
       LIMIT 500`,
      params
    );
    const decision = decideMatch(rankStudents(query, candidates));
    if (decision.kind === 'none') {
      return blockResult(say('مفيش طالب بالاسم أو الرقم ده ضمن الطلاب المتاحين ليك.', 'No student with that name or ID is in your list.'), []);
    }
    if (decision.kind === 'many') {
      const lines = decision.rows.map((row) => `${row.student_code} ${lang === 'ar' ? (row.full_name_ar || row.full_name_en) : (row.full_name_en || row.full_name_ar)}`);
      return blockResult(
        say(`لقيت أكتر من طالب. اختار واحد:\n${lines.join('\n')}`, `Several students match. Choose one:\n${lines.join('\n')}`),
        [{
          type: 'courses',
          courses: decision.rows.map((row) => ({
            code: row.student_code,
            name_ar: row.full_name_ar,
            name_en: row.full_name_en,
            letter: null,
            risk: null,
            reasons: [],
          })),
        }]
      );
    }
    const student = decision.row;
    const standing = await getStanding(db, student.id);
    const [courses] = await db.query(
      `SELECT c.code, c.name_ar, c.name_en, e.status
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id
       WHERE e.student_id = ? AND e.status IN ('enrolled','completed','failed')
       ORDER BY s.is_current DESC, s.start_date DESC, c.code
       LIMIT 12`,
      [student.id]
    );
    const [attendance] = await db.query(
      `SELECT c.code,
              SUM(sess.status = 'closed') AS total,
              SUM(sess.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       JOIN attendance_sessions sess ON sess.offering_id = o.id
       LEFT JOIN attendance_records ar ON ar.session_id = sess.id AND ar.student_id = e.student_id
       WHERE e.student_id = ? AND e.status = 'enrolled'
       GROUP BY c.code`,
      [student.id]
    );
    const totals = attendance.reduce((sum, row) => ({
      total: sum.total + (Number(row.total) || 0),
      attended: sum.attended + (Number(row.attended) || 0),
    }), { total: 0, attended: 0 });
    const attendancePct = totals.total ? Math.round((totals.attended / totals.total) * 1000) / 10 : null;
    const name = lang === 'ar' ? (student.full_name_ar || student.full_name_en) : (student.full_name_en || student.full_name_ar);
    const dept = lang === 'ar' ? (student.department_ar || student.department_en) : (student.department_en || student.department_ar);
    const gpa = standing.cgpa ?? '—';
    const earned = standing.credits_earned ?? 0;
    const reply = say(
      `بيانات ${name} (${student.student_code})${dept ? `، ${dept}` : ''}${student.level ? `، المستوى ${student.level}` : ''}. المعدل ${gpa}، الساعات المنجزة ${earned} من 174${attendancePct == null ? '' : `، الحضور ${attendancePct}%`}.`,
      `${name} (${student.student_code})${dept ? `, ${dept}` : ''}${student.level ? `, level ${student.level}` : ''}. GPA ${gpa}, ${earned} of 174 credits earned${attendancePct == null ? '' : `, attendance ${attendancePct}%`}.`
    );
    return blockResult(reply, [
      {
        type: 'kpis',
        cgpa: standing.cgpa ?? null,
        earned,
        required: 174,
        remaining: Math.max(0, 174 - Number(earned || 0)),
        attendancePct,
      },
      {
        type: 'courses',
        courses: courses.map((course) => ({
          code: course.code,
          name_ar: course.name_ar,
          name_en: course.name_en,
          letter: course.status,
          risk: null,
          reasons: [],
        })),
      },
      {
        type: 'attendance',
        courses: attendance.map((row) => ({
          code: row.code,
          pct: Number(row.total) ? Math.round((Number(row.attended) / Number(row.total)) * 1000) / 10 : null,
          absentPct: null,
          limitPct: null,
          near: false,
        })),
      },
    ]);
  },

  async student_plan(actor, args, db) {
    const studentId = Number(args.studentId);
    const [[link]] = await db.query(
      'SELECT student_id FROM advisor_students WHERE advisor_id = ? AND student_id = ?',
      [actor.id, studentId]
    );
    if (!link) throw forbidden();
    const plan = await planFor(studentId);
    return blockResult('Study plan.', [{
      type: 'recommendations',
      courses: plan?.recommendations || [],
    }]);
  },

  async check_credit_limit(actor, args, db) {
    return regulationReply(actor, args, db, 'credits');
  },

  async withdrawal_deadline(actor, args, db) {
    return regulationReply(actor, args, db, 'withdrawal');
  },

  async regulation_lookup(actor, args, db) {
    return regulationReply(actor, args, db, 'general');
  },
};

async function regulationReply(actor, args, db, topic) {
  const { loadLimits } = require('../features/regulationStore');
  const { answerQuestion } = require('../../domain/regulations');
  const limits = await loadLimits(db);
  let gpa = null;
  if (actor.role === 'student' && !await resultsAreHidden(db, actor.id)) {
    const standing = await getStanding(db, actor.id);
    gpa = standing.cgpa;
  }
  const answer = answerQuestion({ question: args.message || '', limits, student: { gpa } });
  const lang = args.lang === 'ar' ? 'ar' : 'en';
  let reply;
  if (topic === 'withdrawal' || answer.topic === 'withdrawal') {
    reply = lang === 'ar'
      ? `موعد ${answer.excused ? 'الانسحاب بعذر' : 'الانسحاب'} هو ${answer.deadline || 'غير محدد في اللائحة'}.`
      : `The ${answer.excused ? 'excused withdrawal' : 'withdrawal'} deadline is ${answer.deadline || 'not set in the regulations'}.`;
  } else if (answer.topic === 'credits' || topic === 'credits') {
    const gpaText = answer.gpa == null ? (lang === 'ar' ? 'بدون معدل بعد' : 'no GPA yet') : `GPA ${answer.gpa}`;
    const decision = answer.asked == null
      ? ''
      : answer.allowed
        ? (lang === 'ar' ? ` ${answer.asked} ساعة مسموحة.` : ` ${answer.asked} hours is allowed.`)
        : (lang === 'ar' ? ` ${answer.asked} ساعة أعلى من الحد.` : ` ${answer.asked} hours is above the limit.`);
    reply = lang === 'ar'
      ? `الحد الأقصى للتسجيل هو ${answer.max} ساعة (${gpaText}). الحد الأدنى ${answer.min ?? '—'} ساعة.${decision}`
      : `The registration cap is ${answer.max} hours (${gpaText}). The minimum is ${answer.min ?? '—'} hours.${decision}`;
  } else {
    reply = answer.excerpt || (lang === 'ar' ? 'لا توجد لائحة مفعّلة.' : 'No active regulation is stored.');
  }
  if (answer.excerpt && topic !== 'general') reply = `${reply}\n${answer.excerpt}`;
  return blockResult(reply, []);
}

async function insightsFor(actor, db = defaultDb) {
  if (actor.role !== 'student') return [];
  if (await resultsAreHidden(db, actor.id)) return [];
  try {
    const prediction = await predictForStudent(actor.id);
    const items = [];
    (prediction.courses || []).forEach((course) => {
      if ((course.reasons || []).some((reason) => String(reason).includes('absence'))) {
        items.push({ tone: 'warn', kind: 'absence', code: course.code });
      } else if (course.risk === 'high') {
        items.push({ tone: 'high', kind: 'risk', code: course.code, letter: course.letter });
      }
    });
    return items.slice(0, 3);
  } catch {
    return [];
  }
}

module.exports = { executeTool, insightsFor, MUTATING, forbidden };
