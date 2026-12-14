const db = require('../../config/db');
const { predictForStudent } = require('../predictor');
const { planFor } = require('../advisor');
const { answerFromContext } = require('./rules');
const { completeWithTools, toolDefinitions, replyLanguage, keepReply } = require('./llm');
const { selectTools, ALLOWED, allowed } = require('./selectTools');
const { extractLookupQuery } = require('./lookup');
const { executeTool, insightsFor } = require('./tools');
const { resultsAreHidden } = require('../features/regulationStore');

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

async function recentHistory(studentId) {
  try {
    const [rows] = await db.query(
      `SELECT id, role, content, payload_json, created_at FROM chat_messages
       WHERE student_id = ? ORDER BY id DESC LIMIT 30`,
      [studentId]
    );
    return rows.reverse();
  } catch (error) {
    if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;
    const [rows] = await db.query(
      `SELECT id, role, content, created_at FROM chat_messages
       WHERE student_id = ? ORDER BY id DESC LIMIT 30`,
      [studentId]
    );
    return rows.reverse();
  }
}

async function insertMessage(actor, role, content, blocks, engine, meta) {
  const payload = role === 'assistant'
    ? JSON.stringify({
      blocks: blocks || [],
      engine: engine || null,
      ...(meta?.degraded ? { degraded: true } : {}),
    })
    : null;
  if (actor.role === 'student') {
    try {
      const [created] = await db.query(
        'INSERT INTO chat_messages (student_id, role, content, payload_json) VALUES (?,?,?,?)',
        [actor.id, role, content, payload]
      );
      return created.insertId;
    } catch (error) {
      if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;
      const [created] = await db.query(
        'INSERT INTO chat_messages (student_id, role, content) VALUES (?,?,?)',
        [actor.id, role, content]
      );
      return created.insertId;
    }
  }
  const [created] = await db.query(
    'INSERT INTO assistant_messages (user_id, role, content, payload_json) VALUES (?,?,?,?)',
    [actor.id, role, content, payload]
  );
  return created.insertId;
}

function suggestionsFor(actor, page = {}) {
  const path = String(page.path || '');
  if (actor.role === 'instructor') {
    return path.includes('/doctor/offerings/')
      ? ['Show at-risk students', 'Attendance summary for this course']
      : ['Show my courses', 'Show at-risk students'];
  }
  if (actor.role === 'advisor') {
    return ['Which students need warnings?', 'Pending registrations'];
  }
  if (actor.role === 'admin' || actor.role === 'affairs' || actor.role === 'management') {
    return ['Find a student by name', 'Can I register 18 hours with my GPA?', 'What is the excused withdrawal deadline?'];
  }
  if (path.includes('grades')) return ['What is my GPA?', 'If I get B in my courses, what is my GPA?'];
  if (path.includes('attendance')) return ['What is my attendance percentage?', 'Which course is near the absence limit?'];
  return ['What is my attendance percentage?', 'Can I register 18 hours with my GPA?', 'What is the excused withdrawal deadline?', 'Build a study plan'];
}

async function actorHistory(actor) {
  try {
    if (actor.role === 'student') {
      return (await recentHistory(actor.id)).map((row) => ({ role: row.role, content: row.content }));
    }
    const [rows] = await db.query(
      'SELECT role, content FROM assistant_messages WHERE user_id = ? ORDER BY id DESC LIMIT 12',
      [actor.id]
    );
    return rows.reverse();
  } catch {
    return [];
  }
}

async function uiLanguage(actor, explicit) {
  if (explicit === 'ar' || explicit === 'en') return explicit;
  try {
    const [[row]] = await db.query('SELECT preferred_lang FROM users WHERE id = ?', [actor.id]);
    if (row?.preferred_lang === 'ar' || row?.preferred_lang === 'en') return row.preferred_lang;
  } catch {
    /* The UI language is only a default. */
  }
  return 'en';
}

function asksForId(text) {
  return /student\s*id|رقم جامعي|الرقم الجامعي|معرف الطالب|id الخاص/i.test(String(text || ''));
}

async function answerActor(actor, message, options = {}) {
  if (options.confirm?.tool) {
    const result = await executeTool(actor, options.confirm.tool, options.confirm.args || {}, { confirmed: true });
    const messageId = await insertMessage(actor, 'assistant', result.reply, result.blocks, 'rules');
    return { ...result, message_id: messageId, suggestions: suggestionsFor(actor, options.page), provider: 'rules', engine: 'rules', insights: [] };
  }
  const history = await actorHistory(actor);
  const uiLang = await uiLanguage(actor, options.lang);
  const lang = replyLanguage({ message, history, uiLang });
  const llm = await completeWithTools({
    message,
    history,
    lang,
    tools: toolDefinitions(ALLOWED[actor.role] || []),
  });
  const modelOk = llm?.ok === true;
  const degraded = !modelOk && llm?.degraded === true;
  const engine = modelOk || degraded ? 'llm' : 'rules';
  const fallbackReason = modelOk ? null : (llm?.fallbackReason || 'empty');
  let calls = modelOk
    ? (llm.calls || []).filter((call) => allowed(actor.role, call.name))
    : selectTools(message, actor.role, options.page || {});
  // A name with no model tool call still looks the student up. Any model tool call is left as-is.
  if (modelOk && calls.length === 0) {
    const ruledLookup = selectTools(message, actor.role, options.page || {}).filter((call) => call.name === 'find_student');
    if (ruledLookup.length) calls = ruledLookup;
  }
  calls = calls.map((call) => {
    if (call.name !== 'find_student' || call.args?.query) return call;
    return { ...call, args: { ...(call.args || {}), query: extractLookupQuery(message) || message } };
  });
  const blocks = [];
  const replies = [];
  const modelText = modelOk ? keepReply(llm.text, lang) : '';
  let lookedUp = false;
  for (const call of calls) {
    try {
      const result = await executeTool(actor, call.name, { ...(call.args || {}), message, lang }, {});
      if (call.name === 'find_student') lookedUp = true;
      blocks.push(...(result.blocks || []));
      if (result.reply) replies.push(result.reply);
    } catch (error) {
      if (error.code === 'FORBIDDEN') replies.push(lang === 'ar' ? 'ده خارج صلاحياتك.' : 'That is outside your access.');
      else throw error;
    }
  }
  const modelUseful = Boolean(modelText) && !(lookedUp && asksForId(modelText));
  // Model prose first. Cards stay on `blocks`. The tool's canned sentence is only a stand-in when the model wrote nothing.
  let reply = modelUseful ? modelText : replies.filter(Boolean).join('\n');
  if (!reply && actor.role === 'student') {
    let context = await studentContext(actor.id);
    if (await resultsAreHidden(db, actor.id)) {
      context = {
        ...context,
        cgpa: null,
        published: [],
        recommendations: [],
        predictions: { courses: [], cgpa: null },
      };
    }
    const ruled = answerFromContext(message, context);
    reply = typeof ruled === 'string' ? ruled : ruled.reply;
  }
  if (!reply) reply = lang === 'ar' ? 'أقدر أساعدك في السجلات المسموح لك تشوفها.' : 'I can help with the records you are allowed to see.';
  await insertMessage(actor, 'user', message, null);
  const messageId = await insertMessage(actor, 'assistant', reply, blocks, engine, degraded ? { degraded: true } : undefined);
  return {
    reply,
    blocks,
    message_id: messageId,
    suggestions: suggestionsFor(actor, options.page),
    insights: await insightsFor(actor),
    provider: engine,
    engine,
    ...(fallbackReason ? { fallbackReason } : {}),
    ...(degraded ? { degraded: true } : {}),
  };
}

async function answerStudent(studentId, message) {
  return answerActor({ id: studentId, role: 'student' }, message, {});
}

module.exports = { answerStudent, answerActor, recentHistory, studentContext, suggestionsFor };
