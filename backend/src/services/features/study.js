const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { occupying } = require('../../domain/enrollment');
const { auditPlan } = require('../../domain/degreeAudit');
const { buildSchedules } = require('../../domain/scheduleBuilder');
const { projectWhatIf } = require('../../domain/whatIf');
const { readiness } = require('../../domain/skillPassport');
const { deprivation } = require('../../domain/deprivation');
const { roomHeatmap } = require('../../domain/heatmap');
const { riskScore } = require('../../domain/earlyWarning');
const { letterPoints } = require('../chat/simulate');
const { getStanding } = require('../gpa');
const { loadLimits, resultsAreHidden } = require('./regulationStore');
const { notifyOnce } = require('../notify');
const { registerMany } = require('../registration');
const { creditCap } = require('../../domain/registrationRules');

async function passedAndCurrent(studentId) {
  const [passed] = await db.query(
    `SELECT DISTINCT o.course_id FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND e.status = 'completed'`,
    [studentId]
  );
  const [current] = await db.query(
    `SELECT DISTINCT o.course_id FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     WHERE e.student_id = ? AND e.status = 'enrolled'`,
    [studentId]
  );
  return {
    passedIds: passed.map((row) => row.course_id),
    inProgressIds: current.map((row) => row.course_id),
  };
}

async function programOf(studentId) {
  const [[row]] = await db.query(
    `SELECT p.*, s.user_id FROM students s LEFT JOIN programs p ON p.id = s.program_id WHERE s.user_id = ?`,
    [studentId]
  );
  return row || null;
}

async function auditFor(studentId, programId) {
  const student = await programOf(studentId);
  const id = programId || student?.id;
  if (!id) return { assigned: false, plan: null };
  const [rows] = await db.query(
    `SELECT r.kind, r.elective_group AS \`group\`, r.min_credits AS minCredits,
            c.id AS courseId, c.code, c.name_ar, c.name_en, c.credit_hours AS credits
     FROM program_requirements r JOIN courses c ON c.id = r.course_id WHERE r.program_id = ?`,
    [id]
  );
  const sets = await passedAndCurrent(studentId);
  const limits = await loadLimits(db);
  const plan = auditPlan({ ...sets, requirements: rows, creditsPerTerm: limits.minCredits || 15 });
  return { assigned: true, programId: id, plan };
}

async function sectionRows(courseIds) {
  const params = [];
  let filter = '';
  if (courseIds && courseIds.length) {
    filter = `AND c.id IN (${courseIds.map(() => '?').join(',')})`;
    params.push(...courseIds);
  }
  const [rows] = await db.query(
    `SELECT o.id AS offering_id, o.section, o.capacity, c.id AS course_id, c.code, c.name_ar, c.name_en, c.credit_hours,
            m.day_of_week AS day, m.start_time AS start, m.end_time AS end, m.room,
            (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = o.id AND ${occupying('e.status')}) AS taken
     FROM course_offerings o
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     LEFT JOIN offering_meetings m ON m.offering_id = o.id
     WHERE 1=1 ${filter}
     ORDER BY c.code, o.section, m.day_of_week, m.start_time`,
    params
  );
  return rows;
}

function groupSections(rows) {
  const courses = new Map();
  for (const row of rows) {
    const course = courses.get(row.course_id) || {
      courseId: row.course_id,
      code: row.code,
      name_ar: row.name_ar,
      name_en: row.name_en,
      credits: Number(row.credit_hours),
      sections: new Map(),
    };
    const section = course.sections.get(row.offering_id) || {
      offeringId: row.offering_id,
      section: row.section,
      seats: Number(row.capacity) - Number(row.taken),
      meetings: [],
    };
    if (row.day) section.meetings.push({ day: row.day, start: String(row.start).slice(0, 5), end: String(row.end).slice(0, 5), room: row.room });
    course.sections.set(row.offering_id, section);
    courses.set(row.course_id, course);
  }
  return [...courses.values()].map((course) => ({ ...course, sections: [...course.sections.values()] }));
}

async function scheduleOptions(studentId) {
  const sets = await passedAndCurrent(studentId);
  const passed = new Set(sets.passedIds);
  const hidden = await resultsAreHidden(db, studentId);
  const courses = groupSections(await sectionRows()).filter((course) => hidden || !passed.has(course.courseId));
  const limits = await loadLimits(db);
  const standing = await getStanding(db, studentId);
  return {
    courses,
    maxCredits: creditCap(standing.cgpa, limits.creditBands),
    minCredits: limits.minCredits,
    gpa: hidden ? null : standing.cgpa,
    results_hidden: hidden,
  };
}

async function buildFor(studentId, body) {
  const ids = (body.courseIds || []).map(Number).filter(Boolean);
  if (!ids.length) throw new HttpError(400, 'MISSING_FIELDS');
  const options = await scheduleOptions(studentId);
  const wanted = new Set(ids);
  const courses = options.courses.filter((course) => wanted.has(course.courseId));
  const schedules = buildSchedules({
    courses,
    preferences: {
      noBefore: body.noBefore || null,
      freeDay: body.freeDay || null,
      maxGapMinutes: body.maxGapMinutes,
    },
  }).filter((plan) => {
    const credits = plan.credits;
    return credits <= options.maxCredits;
  });
  return { schedules, maxCredits: options.maxCredits, minCredits: options.minCredits };
}

async function commitSchedule(studentId, offeringIds, confirm) {
  if (!confirm) throw new HttpError(400, 'CONFIRM_REQUIRED');
  return registerMany(studentId, offeringIds);
}

async function whatIf(studentId, body) {
  const standing = await getStanding(db, studentId);
  const hours = Number(standing.credits_attempted) || 0;
  const quality = standing.cgpa == null ? 0 : standing.cgpa * hours;
  const [current] = await db.query(
    `SELECT c.code, c.credit_hours
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     WHERE e.student_id = ? AND e.status = 'enrolled'`,
    [studentId]
  );
  const picks = body.picks || {};
  const inProgress = current.map((row) => ({
    code: row.code,
    credits: Number(row.credit_hours),
    points: picks[row.code] ? letterPoints(picks[row.code]) : null,
    assumePass: body.assumePass !== false,
  }));
  const baseAudit = await auditFor(studentId);
  let requiredCredits = baseAudit.plan ? baseAudit.plan.requiredCredits : 0;
  let earnedCredits = standing.credits_earned;
  if (body.programId) {
    const target = await auditFor(studentId, Number(body.programId));
    if (target.plan) {
      requiredCredits = target.plan.requiredCredits;
      earnedCredits = target.plan.earnedCredits;
    }
  }
  const limits = await loadLimits(db);
  const projected = projectWhatIf({
    earnedQuality: quality,
    earnedHours: hours,
    earnedCredits,
    inProgress,
    withdraw: body.withdraw || [],
    requiredCredits,
    creditsPerTerm: Number(limits.minCredits) > 0 ? Number(limits.minCredits) : 15,
    fromDate: new Date(),
  });
  const baseline = projectWhatIf({
    earnedQuality: quality,
    earnedHours: hours,
    earnedCredits: standing.credits_earned,
    inProgress: current.map((row) => ({ code: row.code, credits: Number(row.credit_hours), points: null })),
    requiredCredits: baseAudit.plan ? baseAudit.plan.requiredCredits : requiredCredits,
    creditsPerTerm: Number(limits.minCredits) > 0 ? Number(limits.minCredits) : 15,
    fromDate: new Date(),
  });
  return { baseline, projected, gpaNow: standing.cgpa };
}

async function passport(studentId) {
  const [tracks] = await db.query('SELECT id, code, name_ar, name_en FROM career_tracks ORDER BY code');
  const [links] = await db.query(
    `SELECT ts.track_id, s.id AS skill_id, s.code, s.name_ar, s.name_en, ts.weight
     FROM track_skills ts JOIN skills s ON s.id = ts.skill_id`
  );
  const [mapped] = await db.query('SELECT course_id, skill_id, weight FROM course_skills');
  const sets = await passedAndCurrent(studentId);
  const passed = new Set(sets.passedIds.map(Number));
  const current = new Set(sets.inProgressIds.map(Number));
  const built = tracks.map((track) => ({
    ...track,
    skills: links.filter((link) => link.track_id === track.id).map((skill) => {
      const courses = mapped.filter((row) => row.skill_id === skill.skill_id);
      const earned = courses.some((row) => passed.has(Number(row.course_id)))
        ? 1
        : courses.some((row) => current.has(Number(row.course_id))) ? 0.5 : 0;
      return { ...skill, earned };
    }),
  }));
  return readiness(built);
}

async function attendanceMe(studentId) {
  const limits = await loadLimits(db);
  const [rows] = await db.query(
    `SELECT e.id AS enrollment_id, o.id AS offering_id, c.code, c.name_ar, c.name_en,
            SUM(sess.status = 'closed') AS total,
            SUM(sess.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     LEFT JOIN attendance_sessions sess ON sess.offering_id = o.id
     LEFT JOIN attendance_records ar ON ar.session_id = sess.id AND ar.student_id = e.student_id AND ar.status IN ('present','late','excused')
     WHERE e.student_id = ? AND e.status = 'enrolled'
     GROUP BY e.id, o.id, c.code, c.name_ar, c.name_en`,
    [studentId]
  );
  const courses = [];
  for (const row of rows) {
    const state = deprivation({
      attended: Number(row.attended) || 0,
      total: Number(row.total) || 0,
      warnPct: limits.absenceWarnPct,
      deprivePct: limits.absenceDeprivePct,
    });
    await db.query('UPDATE enrollments SET deprived = ? WHERE id = ?', [state.deprived ? 1 : 0, row.enrollment_id]);
    if (state.warning) {
      await notifyOnce(db, studentId, 'absence_warning', `absence:${row.offering_id}:warn`, { course: row.code, absent_pct: state.absentPct });
    }
    if (state.deprived) {
      await notifyOnce(db, studentId, 'absence_warning', `absence:${row.offering_id}:deprived`, { course: row.code, absent_pct: state.absentPct, deprived: true });
    }
    courses.push({ ...row, ...state });
  }
  return courses;
}

async function heatmap() {
  const [rooms] = await db.query('SELECT id, code, building, name_ar, name_en FROM rooms ORDER BY code');
  const [meetings] = await db.query(
    `SELECT m.room_id AS roomId, m.day_of_week AS day, m.start_time AS start, m.end_time AS end
     FROM offering_meetings m
     JOIN course_offerings o ON o.id = m.offering_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     WHERE m.room_id IS NOT NULL`
  );
  return roomHeatmap({ rooms, meetings });
}

async function radar(scopeSql, params) {
  const limits = await loadLimits(db);
  const [students] = await db.query(
    `SELECT u.id, u.full_name_ar, u.full_name_en, st.student_code, st.level
     FROM users u JOIN students st ON st.user_id = u.id
     WHERE u.role = 'student' ${scopeSql}
     ORDER BY st.student_code LIMIT 300`,
    params
  );
  const rows = [];
  for (const student of students) {
    const standing = await getStanding(db, student.id);
    const [absence] = await db.query(
      `SELECT SUM(sess.status = 'closed') AS total,
              SUM(sess.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       LEFT JOIN attendance_sessions sess ON sess.offering_id = o.id
       LEFT JOIN attendance_records ar ON ar.session_id = sess.id AND ar.student_id = e.student_id AND ar.status IN ('present','late','excused')
       WHERE e.student_id = ? AND e.status = 'enrolled'`,
      [student.id]
    );
    const total = Number(absence[0]?.total) || 0;
    const attended = Number(absence[0]?.attended) || 0;
    const absentPct = total ? Math.round(((total - attended) / total) * 1000) / 10 : 0;
    const [[mid]] = await db.query(
      `SELECT AVG(g.midterm / NULLIF(
          CASE WHEN c.has_practical = 1 THEN 20 ELSE 20 END, 0)) AS ratio
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
       JOIN grades g ON g.enrollment_id = e.id AND g.midterm IS NOT NULL
       WHERE e.student_id = ?`,
      [student.id]
    );
    const score = riskScore({
      absencePct: absentPct,
      midtermPct: mid?.ratio == null ? null : Number(mid.ratio) * 100,
      gpa: standing.cgpa,
    });
    if (score.level !== 'low') {
      const [[recent]] = await db.query(
        'SELECT id FROM early_warnings WHERE student_id = ? AND level = ? AND created_at >= CURDATE() LIMIT 1',
        [student.id, score.level]
      );
      if (!recent) {
        await db.query(
          'INSERT INTO early_warnings (student_id, score, level, reasons_json) VALUES (?,?,?,?)',
          [student.id, score.score, score.level, JSON.stringify(score.reasons)]
        );
      }
    }
    if (score.notify) {
      const [[advisor]] = await db.query('SELECT advisor_id FROM advisor_students WHERE student_id = ?', [student.id]);
      if (advisor) {
        const sent = await notifyOnce(db, advisor.advisor_id, 'academic_warning', `radar:${student.id}:${score.level}`, {
          student_id: student.id,
          student_code: student.student_code,
          score: score.score,
          reasons: score.reasons,
        });
        if (sent) await db.query('UPDATE early_warnings SET notified_at = NOW() WHERE student_id = ? ORDER BY id DESC LIMIT 1', [student.id]);
      }
    }
    rows.push({
      ...student,
      absencePct: absentPct,
      gpa: standing.cgpa,
      score: score.score,
      level: score.level,
      academicLevel: student.level,
      reasons: score.reasons,
      notify: score.notify,
    });
  }
  return rows.sort((a, b) => b.score - a.score);
}

async function overview() {
  const [[students]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'student'");
  const [[open]] = await db.query(
    `SELECT COUNT(*) AS n FROM course_offerings o JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1`
  );
  const [[balance]] = await db.query(
    `SELECT COALESCE(SUM(i.net),0) AS net, COALESCE(SUM(p.amount),0) AS paid
     FROM invoices i LEFT JOIN payments p ON p.invoice_id = i.id`
  );
  const [[risk]] = await db.query("SELECT COUNT(*) AS n FROM early_warnings WHERE level = 'high' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)");
  const [[pending]] = await db.query("SELECT COUNT(*) AS n FROM admission_applications WHERE status = 'pending'");
  const heat = await heatmap();
  return {
    students: Number(students.n),
    sections: Number(open.n),
    balance: Number(balance.net) - Number(balance.paid),
    highRisk: Number(risk.n),
    pendingApplications: Number(pending.n),
    underusedRooms: heat.underused.length,
    peak: heat.peak,
  };
}

module.exports = {
  auditFor, scheduleOptions, buildFor, commitSchedule, whatIf, passport, attendanceMe, heatmap, radar, overview,
};
