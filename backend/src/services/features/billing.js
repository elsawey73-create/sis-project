const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { occupying } = require('../../domain/enrollment');
const { priceInvoice, round2 } = require('../../domain/billing');

async function currentSemester() {
  const [[row]] = await db.query('SELECT id, name_ar, name_en FROM semesters WHERE is_current = 1 LIMIT 1');
  return row || null;
}

async function planFor(studentId, semesterId) {
  const [[student]] = await db.query('SELECT program_id FROM students WHERE user_id = ?', [studentId]);
  const [plans] = await db.query(
    `SELECT * FROM fee_plans
     WHERE (program_id = ? OR program_id IS NULL) AND (semester_id = ? OR semester_id IS NULL)
     ORDER BY (program_id IS NOT NULL) DESC, (semester_id IS NOT NULL) DESC, id DESC LIMIT 1`,
    [student?.program_id || 0, semesterId]
  );
  return plans[0] || null;
}

async function creditLoad(studentId, semesterId) {
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(c.credit_hours), 0) AS credits
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     WHERE e.student_id = ? AND o.semester_id = ? AND ${occupying('e.status')}`,
    [studentId, semesterId]
  );
  return Number(row.credits);
}

async function ensureInvoice(studentId) {
  const semester = await currentSemester();
  if (!semester) return null;
  const [[existing]] = await db.query(
    'SELECT * FROM invoices WHERE student_id = ? AND semester_id = ?',
    [studentId, semester.id]
  );
  if (existing) return { ...existing, semester };
  const plan = await planFor(studentId, semester.id);
  if (!plan) return null;
  const credits = await creditLoad(studentId, semester.id);
  const [scholarships] = await db.query(
    'SELECT kind, value, active FROM scholarships WHERE student_id = ? AND active = 1',
    [studentId]
  );
  const priced = priceInvoice({ credits, plan, scholarships });
  const [created] = await db.query(
    `INSERT INTO invoices (student_id, semester_id, credits, gross, discount, net, status)
     VALUES (?,?,?,?,?,?, 'open')`,
    [studentId, semester.id, credits, priced.gross, priced.discount, priced.net]
  );
  return { id: created.insertId, student_id: studentId, semester_id: semester.id, credits, ...priced, status: 'open', semester };
}

async function withPayments(invoice) {
  if (!invoice) return null;
  const [payments] = await db.query(
    'SELECT id, amount, method, note, paid_at FROM payments WHERE invoice_id = ? ORDER BY id',
    [invoice.id]
  );
  const paid = round2(payments.reduce((sum, row) => sum + Number(row.amount), 0));
  const balance = round2(Number(invoice.net) - paid);
  const [[hold]] = await db.query(
    'SELECT blocks_registration, hides_results, reason FROM financial_holds WHERE student_id = ?',
    [invoice.student_id]
  );
  return { ...invoice, payments, paid, balance, hold: hold || null };
}

async function statement(studentId) {
  const invoice = await ensureInvoice(studentId);
  const [history] = await db.query(
    `SELECT i.*, s.name_ar AS semester_ar, s.name_en AS semester_en
     FROM invoices i JOIN semesters s ON s.id = i.semester_id
     WHERE i.student_id = ? ORDER BY i.id DESC`,
    [studentId]
  );
  const [scholarships] = await db.query('SELECT id, name, kind, value, active FROM scholarships WHERE student_id = ?', [studentId]);
  return { current: await withPayments(invoice), invoices: history, scholarships };
}

async function recordPayment(studentId, { amount, method, note }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new HttpError(400, 'MISSING_FIELDS');
  const invoice = await ensureInvoice(studentId);
  if (!invoice) throw new HttpError(404, 'NOT_FOUND');
  await db.query(
    'INSERT INTO payments (invoice_id, amount, method, note) VALUES (?,?,?,?)',
    [invoice.id, value, String(method || 'cash').slice(0, 40), note ? String(note).slice(0, 200) : null]
  );
  const view = await withPayments({ ...invoice, student_id: studentId });
  const status = view.balance <= 0 ? 'paid' : 'partial';
  await db.query('UPDATE invoices SET status = ? WHERE id = ?', [status, invoice.id]);
  return { ...view, status };
}

async function setHold(studentId, { blocks_registration, hides_results, reason }) {
  const [[student]] = await db.query('SELECT user_id FROM students WHERE user_id = ?', [studentId]);
  if (!student) throw new HttpError(404, 'NOT_FOUND');
  await db.query(
    `INSERT INTO financial_holds (student_id, blocks_registration, hides_results, reason)
     VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE blocks_registration = VALUES(blocks_registration), hides_results = VALUES(hides_results), reason = VALUES(reason)`,
    [studentId, blocks_registration ? 1 : 0, hides_results ? 1 : 0, reason ? String(reason).slice(0, 300) : null]
  );
  return { student_id: studentId, blocks_registration: !!blocks_registration, hides_results: !!hides_results };
}

async function clearHold(studentId) {
  await db.query('DELETE FROM financial_holds WHERE student_id = ?', [studentId]);
}

module.exports = { statement, recordPayment, setHold, clearHold, ensureInvoice };
