const defaultDb = require('../../config/db');

const DEFAULTS = {
  creditBands: null,
  minCredits: null,
  retakePolicy: 'replace',
  scale: null,
  absenceWarnPct: 15,
  absenceDeprivePct: 25,
  withdrawalDeadline: null,
  excusedWithdrawalDeadline: null,
  offerHours: 24,
  minScore: 60,
  body: '',
};

function parseLimits(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function loadLimits(q = defaultDb) {
  try {
    const [[row]] = await q.query(
      'SELECT id, title, body, limits_json, faculty_id, active FROM regulations WHERE active = 1 ORDER BY id DESC LIMIT 1'
    );
    if (!row) return { ...DEFAULTS, id: null, title: null, faculty_id: null };
    return {
      ...DEFAULTS,
      ...parseLimits(row.limits_json),
      id: row.id,
      title: row.title,
      faculty_id: row.faculty_id,
      body: row.body || '',
    };
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_FIELD_ERROR') {
      return { ...DEFAULTS, id: null, title: null, faculty_id: null };
    }
    throw err;
  }
}

async function registrationHold(q, studentId) {
  try {
    const [[row]] = await q.query(
      'SELECT blocks_registration, hides_results, reason FROM financial_holds WHERE student_id = ?',
      [studentId]
    );
    if (!row) return null;
    return {
      blocksRegistration: Number(row.blocks_registration) === 1,
      hidesResults: Number(row.hides_results) === 1,
      reason: row.reason || null,
    };
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }
}

async function resultsAreHidden(q, studentId) {
  const hold = await registrationHold(q, studentId);
  return !!(hold && hold.hidesResults);
}

module.exports = { loadLimits, registrationHold, resultsAreHidden, DEFAULTS, parseLimits };
