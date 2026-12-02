const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { predictForStudent } = require('../predictor');
const { planFor } = require('../advisor');
const { answerFromContext } = require('./rules');
const { completeChat, systemPrompt } = require('./llm');

function dailyLimit() {
  const n = Number(process.env.CHAT_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 30;
}

async function studentContext(studentId) {
  const prediction = await predictForStudent(studentId);
  const [schedule] = await db.query(
    `SELECT c.code, m.day_of_week AS day, m.start_time AS start, m.end_time AS end, m.room, m.type
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN semesters s ON s.id = o.semester_id AND s.is_current = 1
     LEFT JOIN offering_meetings m ON m.offering_id = o.id
     WHERE e.student_id = ? AND e.status = 'enrolled' AND e.approval = 'approved' AND m.id IS NOT NULL
     ORDER BY c.code, m.day_of_week, m.start_time`,
    [studentId]
  );
  const [published] = await db.query(
    `SELECT c.code, g.total, g.letter
     FROM enrollments e
     JOIN course_offerings o ON o.id = e.offering_id
     JOIN courses c ON c.id = o.course_id
     JOIN grades g ON g.enrollment_id = e.id AND g.published = 1
     WHERE e.student_id = ? AND e.status IN ('completed','failed')
     ORDER BY c.code`,
    [studentId]
  );
  let recommendations = [];
  try {
    const plan = await planFor(studentId);
    recommendations = plan?.recommendations?.slice(0, 6) || [];
  } catch {
    recommendations = [];
  }
  const withSessions = (prediction.courses || []).filter((course) => course.attendance?.totalSessions);
  const attended = withSessions.reduce((sum, course) => sum + course.attendance.attended, 0);
  const sessions = withSessions.reduce((sum, course) => sum + course.attendance.totalSessions, 0);
  return {
    cgpa: prediction.cgpa,
    predictions: prediction,
    schedule,
    published,
    recommendations,
    attendancePct: sessions ? Math.round((attended / sessions) * 1000) / 10 : null,
  };
}

async function reserveMessage(studentId) {
  const limit = dailyLimit();
  const [[before]] = await db.query(
    'SELECT message_count FROM chat_usage WHERE student_id = ? AND usage_date = CURDATE()',
    [studentId]
  );
  if (before && Number(before.message_count) >= limit) {
    throw new HttpError(429, 'CHAT_LIMIT', { limit, used: Number(before.message_count) });
  }
  await db.query(
    `INSERT INTO chat_usage (student_id, usage_date, message_count) VALUES (?, CURDATE(), 1)
     ON DUPLICATE KEY UPDATE message_count = message_count + 1`,
    [studentId]
  );
  const [[after]] = await db.query(
    'SELECT message_count FROM chat_usage WHERE student_id = ? AND usage_date = CURDATE()',
    [studentId]
  );
  return { limit, used: Number(after.message_count), remaining: Math.max(0, limit - Number(after.message_count)) };
}

async function recentHistory(studentId) {
  const [rows] = await db.query(
    `SELECT id, role, content, created_at FROM chat_messages
     WHERE student_id = ? ORDER BY id DESC LIMIT 30`,
    [studentId]
  );
  return rows.reverse();
}

async function answerStudent(studentId, message) {
  const usage = await reserveMessage(studentId);
  const context = await studentContext(studentId);
  const history = await recentHistory(studentId);
  const llm = await completeChat({
    system: systemPrompt(context),
    history: history.filter((row) => row.role === 'user' || row.role === 'assistant').map((row) => ({
      role: row.role,
      content: row.content,
    })),
    message,
  });
  const ruled = llm ? null : answerFromContext(message, context);
  const reply = llm || ruled.reply;
  await db.query('INSERT INTO chat_messages (student_id, role, content) VALUES (?,?,?)', [studentId, 'user', message]);
  const [assistant] = await db.query(
    'INSERT INTO chat_messages (student_id, role, content) VALUES (?,?,?)',
    [studentId, 'assistant', reply]
  );
  return {
    reply,
    message_id: assistant.insertId,
    suggestions: ruled ? ruled.suggestions : [],
    provider: llm ? 'llm' : 'rules',
    ...usage,
  };
}

module.exports = { answerStudent, recentHistory, dailyLimit, studentContext };
