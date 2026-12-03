const db = require('../config/db');
const { HttpError } = require('../utils/errors');
const { withTx } = require('../utils/tx');
const { getStanding } = require('./gpa');
const { occupying } = require('../domain/enrollment');
const { visibleCodesForUser } = require('../domain/visibility');
const { decideAdd, decideDrop, creditCap } = require('../domain/registrationRules');
const { loadLimits, registrationHold } = require('./features/regulationStore');

function throwDecision(decision) {
  if (!decision.ok) throw new HttpError(decision.status, decision.code, decision.details);
  return decision;
}

async function offeredSeat(conn, studentId, offeringId) {
  try {
    const [[row]] = await conn.query(
      `SELECT id FROM section_waitlist
       WHERE offering_id = ? AND student_id = ? AND status = 'offered' AND offer_expires_at > NOW()`,
      [offeringId, studentId]
    );
    return !!row;
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return false;
    throw err;
  }
}

// Register one offering on an open transaction. extra.alsoCourseIds satisfies
// corequisites that are being added in the same batch.
async function registerOn(conn, studentId, offeringId, extra = {}) {
  await conn.query('SELECT id FROM course_offerings WHERE id = ? FOR UPDATE', [offeringId]);

  const [[off]] = await conn.query(
    `SELECT o.id, o.course_id, o.semester_id, o.capacity, c.code, c.credit_hours, d.code AS department_code,
            (CURDATE() BETWEEN s.registration_start AND s.registration_end) AS reg_open
     FROM course_offerings o
     JOIN courses c ON c.id = o.course_id
     JOIN departments d ON d.id = c.department_id
     JOIN semesters s ON s.id = o.semester_id
     WHERE o.id = ?`,
    [offeringId]
  );
  if (!off) throw new HttpError(404, 'NOT_FOUND');

  const allowed = await visibleCodesForUser(conn, { id: studentId, role: 'student' });
  if (allowed && !allowed.includes(off.department_code)) throw new HttpError(403, 'OUT_OF_PROGRAM');

  const [[existing]] = await conn.query(
    'SELECT id, status FROM enrollments WHERE student_id = ? AND offering_id = ?',
    [studentId, offeringId]
  );
  const [same] = await conn.query(
    `SELECT e.id FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND o.course_id = ? AND o.semester_id = ? AND o.id <> ? AND ${occupying('e.status')}`,
    [studentId, off.course_id, off.semester_id, offeringId]
  );
  const [passedRows] = await conn.query(
    `SELECT DISTINCT o.course_id FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND e.status = 'completed'`,
    [studentId]
  );
  const passed = new Set(passedRows.map((row) => row.course_id));
  const [enrolledNow] = await conn.query(
    `SELECT DISTINCT o.course_id FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND o.semester_id = ? AND ${occupying('e.status')}`,
    [studentId, off.semester_id]
  );
  const have = new Set([...passed, ...enrolledNow.map((row) => row.course_id), ...(extra.alsoCourseIds || [])]);
  const [pre] = await conn.query(
    `SELECT pc.id, pc.code FROM course_prerequisites p
     JOIN courses pc ON pc.id = p.prerequisite_id WHERE p.course_id = ?`,
    [off.course_id]
  );
  let coreq = [];
  try {
    const [rows] = await conn.query(
      `SELECT pc.id, pc.code FROM course_corequisites q
       JOIN courses pc ON pc.id = q.corequisite_id WHERE q.course_id = ?`,
      [off.course_id]
    );
    coreq = rows;
  } catch (err) {
    if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
  }
  const [[cnt]] = await conn.query(
    `SELECT COUNT(*) AS n FROM enrollments WHERE offering_id = ? AND ${occupying('status')}`,
    [offeringId]
  );
  const [target] = await conn.query('SELECT * FROM offering_meetings WHERE offering_id = ?', [offeringId]);
  const [mine] = await conn.query(
    `SELECT m.day_of_week, m.start_time, m.end_time, c.code
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN offering_meetings m ON m.offering_id = o.id
     WHERE e.student_id = ? AND ${occupying('e.status')} AND o.semester_id = ?`,
    [studentId, off.semester_id]
  );
  const [[cr]] = await conn.query(
    `SELECT COALESCE(SUM(c.credit_hours), 0) AS credits
     FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     WHERE e.student_id = ? AND ${occupying('e.status')} AND o.semester_id = ?`,
    [studentId, off.semester_id]
  );
  const limits = await loadLimits(conn);
  const standing = await getStanding(conn, studentId);
  const hold = await registrationHold(conn, studentId);
  const decision = throwDecision(decideAdd({
    windowOpen: !!off.reg_open,
    hold,
    already: existing ? existing.status : null,
    sameCourse: same.length > 0,
    passed: passed.has(off.course_id),
    prereqMissing: pre.filter((row) => !passed.has(row.id)).map((row) => row.code),
    coreqMissing: coreq.filter((row) => !have.has(row.id)).map((row) => row.code),
    seats: Number(cnt.n),
    capacity: Number(off.capacity),
    offeredSeat: await offeredSeat(conn, studentId, offeringId),
    meetings: target,
    myMeetings: mine,
    currentCredits: Number(cr.credits),
    courseCredits: Number(off.credit_hours),
    maxCredits: creditCap(standing.cgpa, limits.creditBands),
    minCredits: limits.minCredits,
  }));

  const [[advisor]] = await conn.query('SELECT advisor_id FROM advisor_students WHERE student_id = ?', [studentId]);
  const approval = advisor ? 'pending' : 'approved';
  if (existing) {
    await conn.query(
      "UPDATE enrollments SET status = 'enrolled', approval = ?, enrolled_at = NOW() WHERE id = ?",
      [approval, existing.id]
    );
    return { id: existing.id, approval, belowMin: !!decision.details?.belowMin };
  }
  const [created] = await conn.query(
    'INSERT INTO enrollments (student_id, offering_id, approval) VALUES (?,?,?)',
    [studentId, offeringId, approval]
  );
  return { id: created.insertId, approval, belowMin: !!decision.details?.belowMin };
}

async function register(studentId, offeringId) {
  return withTx((conn) => registerOn(conn, studentId, offeringId));
}

async function registerMany(studentId, offeringIds) {
  const ids = [...new Set((offeringIds || []).map(Number))].filter((id) => id > 0).sort((a, b) => a - b);
  if (!ids.length) throw new HttpError(400, 'MISSING_FIELDS');
  return withTx(async (conn) => {
    const courseIds = [];
    for (const id of ids) {
      const [[row]] = await conn.query('SELECT course_id FROM course_offerings WHERE id = ?', [id]);
      if (row) courseIds.push(row.course_id);
    }
    const created = [];
    for (const id of ids) {
      const [[row]] = await conn.query('SELECT course_id FROM course_offerings WHERE id = ?', [id]);
      const also = courseIds.filter((courseId) => courseId !== row?.course_id);
      created.push(await registerOn(conn, studentId, id, { alsoCourseIds: also }));
    }
    return created;
  });
}

async function drop(studentId, enrollmentId) {
  return withTx(async (conn) => {
    const [[row]] = await conn.query(
      `SELECT e.id, e.status, e.offering_id, c.credit_hours,
              (CURDATE() BETWEEN s.registration_start AND COALESCE(s.drop_end, s.registration_end)) AS drop_open,
              o.semester_id
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id
       WHERE e.id = ? AND e.student_id = ?`,
      [enrollmentId, studentId]
    );
    if (!row) throw new HttpError(404, 'NOT_FOUND');
    const [[cr]] = await conn.query(
      `SELECT COALESCE(SUM(c.credit_hours), 0) AS credits
       FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       WHERE e.student_id = ? AND ${occupying('e.status')} AND o.semester_id = ?`,
      [studentId, row.semester_id]
    );
    const limits = await loadLimits(conn);
    throwDecision(decideDrop({
      windowOpen: !!row.drop_open,
      status: row.status,
      currentCredits: Number(cr.credits),
      courseCredits: Number(row.credit_hours),
      minCredits: limits.minCredits,
    }));
    await conn.query("UPDATE enrollments SET status = 'dropped' WHERE id = ?", [enrollmentId]);
    try {
      const { releaseSeatOn } = require('./features/waitlist');
      await releaseSeatOn(conn, row.offering_id);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
  });
}

module.exports = { register, registerOn, registerMany, drop };
