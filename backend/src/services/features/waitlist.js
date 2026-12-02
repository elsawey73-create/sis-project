const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { withTx } = require('../../utils/tx');
const { occupying } = require('../../domain/enrollment');
const { offerNext, swapAllowed } = require('../../domain/waitlist');
const { overlaps } = require('../../domain/registrationRules');
const { loadLimits, registrationHold } = require('./regulationStore');
const { notify } = require('../notify');
const { registerOn } = require('../registration');

async function seatsLeft(conn, offeringId) {
  const [[row]] = await conn.query(
    `SELECT o.capacity, (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = o.id AND ${occupying('e.status')}) AS taken
     FROM course_offerings o WHERE o.id = ?`,
    [offeringId]
  );
  if (!row) return 0;
  return Math.max(0, Number(row.capacity) - Number(row.taken));
}

async function releaseSeatOn(conn, offeringId) {
  await conn.query('SELECT id FROM course_offerings WHERE id = ? FOR UPDATE', [offeringId]);
  const [queue] = await conn.query(
    `SELECT id, student_id AS studentId, position, status, offer_expires_at AS expiresAt
     FROM section_waitlist WHERE offering_id = ? FOR UPDATE`,
    [offeringId]
  );
  const limits = await loadLimits(conn);
  const decision = offerNext({
    queue,
    now: new Date(),
    offerHours: Number(limits.offerHours) || 24,
    seatsAvailable: await seatsLeft(conn, offeringId),
  });
  for (const row of decision.expired || []) {
    await conn.query("UPDATE section_waitlist SET status = 'expired' WHERE id = ? AND status = 'offered'", [row.id]);
  }
  if (decision.action !== 'offer') return decision;
  const expires = decision.expiresAt;
  const pad = (n) => String(n).padStart(2, '0');
  const sqlTime = `${expires.getFullYear()}-${pad(expires.getMonth() + 1)}-${pad(expires.getDate())} ${pad(expires.getHours())}:${pad(expires.getMinutes())}:${pad(expires.getSeconds())}`;
  await conn.query(
    "UPDATE section_waitlist SET status = 'offered', offer_expires_at = ? WHERE id = ?",
    [sqlTime, decision.waitlistId]
  );
  await notify(conn, decision.studentId, 'waitlist_offer', { offering_id: offeringId, expires_at: sqlTime });
  return decision;
}

async function releaseSeat(offeringId) {
  return withTx((conn) => releaseSeatOn(conn, offeringId));
}

async function join(studentId, offeringId) {
  return withTx(async (conn) => {
    const [[off]] = await conn.query('SELECT id, capacity FROM course_offerings WHERE id = ? FOR UPDATE', [offeringId]);
    if (!off) throw new HttpError(404, 'NOT_FOUND');
    if (await seatsLeft(conn, offeringId) > 0) throw new HttpError(409, 'SECTION_OPEN');
    const [[existing]] = await conn.query(
      'SELECT id, status FROM section_waitlist WHERE offering_id = ? AND student_id = ?',
      [offeringId, studentId]
    );
    if (existing && ['waiting', 'offered'].includes(existing.status)) throw new HttpError(409, 'ALREADY_WAITING');
    const [[pos]] = await conn.query(
      'SELECT COALESCE(MAX(position), 0) AS n FROM section_waitlist WHERE offering_id = ?',
      [offeringId]
    );
    if (existing) {
      await conn.query(
        "UPDATE section_waitlist SET status = 'waiting', position = ?, offer_expires_at = NULL WHERE id = ?",
        [Number(pos.n) + 1, existing.id]
      );
      return { id: existing.id };
    }
    const [created] = await conn.query(
      "INSERT INTO section_waitlist (offering_id, student_id, position, status) VALUES (?,?,?, 'waiting')",
      [offeringId, studentId, Number(pos.n) + 1]
    );
    return { id: created.insertId };
  });
}

async function acceptOffer(studentId, waitlistId) {
  return withTx(async (conn) => {
    const [[row]] = await conn.query(
      'SELECT id, offering_id, status, offer_expires_at FROM section_waitlist WHERE id = ? AND student_id = ?',
      [waitlistId, studentId]
    );
    if (!row) throw new HttpError(404, 'NOT_FOUND');
    await conn.query('SELECT id FROM course_offerings WHERE id = ? FOR UPDATE', [row.offering_id]);
    const [[locked]] = await conn.query(
      'SELECT id, status, offer_expires_at FROM section_waitlist WHERE id = ? FOR UPDATE',
      [row.id]
    );
    if (!locked || locked.status !== 'offered' || new Date(locked.offer_expires_at).getTime() <= Date.now()) {
      throw new HttpError(409, 'OFFER_EXPIRED');
    }
    const created = await registerOn(conn, studentId, row.offering_id);
    await conn.query("UPDATE section_waitlist SET status = 'accepted' WHERE id = ?", [row.id]);
    return created;
  });
}

async function listMine(studentId) {
  const [rows] = await db.query(
    `SELECT w.id, w.status, w.position, w.offer_expires_at, c.code, c.name_ar, c.name_en, o.section, o.id AS offering_id
     FROM section_waitlist w
     JOIN course_offerings o ON o.id = w.offering_id
     JOIN courses c ON c.id = o.course_id
     WHERE w.student_id = ?
     ORDER BY w.id DESC`,
    [studentId]
  );
  return rows;
}

function conflicts(target, mine) {
  return target.some((left) => mine.some((right) => overlaps(left, right)));
}

async function meetingsExcept(conn, studentId, enrollmentId, semesterId) {
  const [rows] = await conn.query(
    `SELECT m.day_of_week AS day, m.start_time AS start, m.end_time AS end
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN offering_meetings m ON m.offering_id = o.id
     WHERE e.student_id = ? AND e.id <> ? AND ${occupying('e.status')} AND o.semester_id = ?`,
    [studentId, enrollmentId, semesterId]
  );
  return rows;
}

async function loadSide(conn, enrollmentId) {
  const [[row]] = await conn.query(
    `SELECT e.id AS enrollmentId, e.student_id AS studentId, e.status, o.id AS offeringId, o.course_id AS courseId, o.semester_id AS semesterId
     FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id WHERE e.id = ?`,
    [enrollmentId]
  );
  if (!row) return null;
  const [meetings] = await conn.query(
    'SELECT day_of_week AS day, start_time AS start, end_time AS end FROM offering_meetings WHERE offering_id = ?',
    [row.offeringId]
  );
  return { ...row, meetings };
}

async function requestSwap(studentId, myEnrollmentId, theirEnrollmentId) {
  const left = await loadSide(db, myEnrollmentId);
  const right = await loadSide(db, theirEnrollmentId);
  if (!left || Number(left.studentId) !== Number(studentId)) throw new HttpError(404, 'NOT_FOUND');
  const decision = swapAllowed({ left, right });
  if (!decision.ok) throw new HttpError(409, decision.code);
  const [created] = await db.query(
    "INSERT INTO section_swaps (student_a, enrollment_a, student_b, enrollment_b, status) VALUES (?,?,?,?, 'pending')",
    [left.studentId, left.enrollmentId, right.studentId, right.enrollmentId]
  );
  await notify(db, right.studentId, 'seat_swap', { swap_id: created.insertId, enrollment_id: right.enrollmentId });
  return { id: created.insertId };
}

async function confirmSwap(studentId, swapId, accept) {
  return withTx(async (conn) => {
    const [[swap]] = await conn.query('SELECT * FROM section_swaps WHERE id = ? FOR UPDATE', [swapId]);
    if (!swap || Number(swap.student_b) !== Number(studentId)) throw new HttpError(404, 'NOT_FOUND');
    if (swap.status !== 'pending') throw new HttpError(409, 'NOT_PENDING');
    if (!accept) {
      await conn.query("UPDATE section_swaps SET status = 'rejected' WHERE id = ?", [swapId]);
      return { status: 'rejected' };
    }
    const left = await loadSide(conn, swap.enrollment_a);
    const right = await loadSide(conn, swap.enrollment_b);
    const decision = swapAllowed({ left, right });
    if (!decision.ok) throw new HttpError(409, decision.code);
    const holdA = await registrationHold(conn, left.studentId);
    const holdB = await registrationHold(conn, right.studentId);
    if (holdA?.blocksRegistration || holdB?.blocksRegistration) throw new HttpError(403, 'FINANCIAL_HOLD');
    await conn.query('SELECT id FROM enrollments WHERE id IN (?, ?) ORDER BY id FOR UPDATE', [left.enrollmentId, right.enrollmentId]);
    const mineA = await meetingsExcept(conn, left.studentId, left.enrollmentId, left.semesterId);
    const mineB = await meetingsExcept(conn, right.studentId, right.enrollmentId, right.semesterId);
    if (conflicts(right.meetings, mineA) || conflicts(left.meetings, mineB)) {
      throw new HttpError(409, 'TIME_CONFLICT');
    }
    await conn.query('UPDATE enrollments SET offering_id = ? WHERE id = ?', [right.offeringId, left.enrollmentId]);
    await conn.query('UPDATE enrollments SET offering_id = ? WHERE id = ?', [left.offeringId, right.enrollmentId]);
    await conn.query("UPDATE section_swaps SET status = 'confirmed' WHERE id = ?", [swapId]);
    await notify(conn, left.studentId, 'seat_swap', { swap_id: swapId, status: 'confirmed' });
    return { status: 'confirmed' };
  });
}

async function listSwaps(studentId) {
  const [rows] = await db.query(
    `SELECT s.id, s.status, s.student_a, s.student_b, s.enrollment_a, s.enrollment_b, s.created_at,
            ca.code, ua.full_name_ar AS from_ar, ua.full_name_en AS from_en,
            ub.full_name_ar AS to_ar, ub.full_name_en AS to_en
     FROM section_swaps s
     JOIN enrollments ea ON ea.id = s.enrollment_a
     JOIN course_offerings oa ON oa.id = ea.offering_id
     JOIN courses ca ON ca.id = oa.course_id
     JOIN users ua ON ua.id = s.student_a
     JOIN users ub ON ub.id = s.student_b
     WHERE s.student_a = ? OR s.student_b = ?
     ORDER BY s.id DESC`,
    [studentId, studentId]
  );
  return rows;
}

async function expireDue() {
  const [rows] = await db.query(
    "SELECT DISTINCT offering_id FROM section_waitlist WHERE status = 'offered' AND offer_expires_at <= NOW()"
  );
  for (const row of rows) await releaseSeat(row.offering_id);
}

module.exports = {
  releaseSeatOn,
  releaseSeat,
  join,
  acceptOffer,
  listMine,
  requestSwap,
  confirmSwap,
  listSwaps,
  expireDue,
};
