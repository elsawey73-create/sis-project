const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { answerActor, recentHistory, dailyLimit, suggestionsFor } = require('../services/chat');
const { insightsFor } = require('../services/chat/tools');
const db = require('../config/db');

router.use(authenticate, authorize('student', 'instructor', 'advisor', 'admin'));

function actor(req) {
  return { id: req.user.id, role: req.user.role };
}

function pageOf(body) {
  const page = body?.page || {};
  return {
    path: String(page.path || '').slice(0, 180),
    offeringId: page.offeringId ? Number(page.offeringId) : null,
    studentId: page.studentId ? Number(page.studentId) : null,
  };
}

router.get('/history', async (req, res) => {
  const messages = req.user.role === 'student'
    ? (await recentHistory(req.user.id)).map((row) => ({ ...row, ...unpack(row.payload_json) }))
    : await staffHistory(req.user.id);
  const usageSql = req.user.role === 'student'
    ? 'SELECT message_count FROM chat_usage WHERE student_id = ? AND usage_date = CURDATE()'
    : 'SELECT message_count FROM assistant_usage WHERE user_id = ? AND usage_date = CURDATE()';
  const [[usage]] = await db.query(usageSql, [req.user.id]);
  const limit = dailyLimit();
  const used = Number(usage?.message_count) || 0;
  res.json({
    messages,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    suggestions: suggestionsFor(actor(req), {}),
    insights: await insightsFor(actor(req)),
  });
});

router.get('/insights', async (req, res) => {
  res.json({ insights: await insightsFor(actor(req)), suggestions: suggestionsFor(actor(req), pageOf(req.query)) });
});

router.post('/feedback', async (req, res) => {
  const messageId = Number(req.body.message_id);
  const vote = Number(req.body.vote) === -1 ? -1 : 1;
  if (!messageId) throw new HttpError(400, 'MISSING_FIELDS');
  const [[row]] = req.user.role === 'student'
    ? await db.query('SELECT id FROM chat_messages WHERE id = ? AND student_id = ? AND role = \'assistant\'', [messageId, req.user.id])
    : await db.query('SELECT id FROM assistant_messages WHERE id = ? AND user_id = ? AND role = \'assistant\'', [messageId, req.user.id]);
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  if (req.user.role !== 'student') return res.json({ ok: true });
  await db.query(
    `INSERT INTO chat_feedback (message_id, student_id, vote) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE vote = VALUES(vote)`,
    [messageId, req.user.id, vote]
  );
  res.json({ ok: true });
});

router.post('/stream', async (req, res) => {
  const payload = await runTurn(req);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.write(`data: ${JSON.stringify({ type: 'typing' })}\n\n`);
  const text = payload.reply || '';
  for (let i = 0; i < text.length; i += 48) {
    res.write(`data: ${JSON.stringify({ type: 'delta', text: text.slice(i, i + 48) })}\n\n`);
  }
  res.write(`data: ${JSON.stringify({ type: 'done', ...payload })}\n\n`);
  res.end();
});

router.post('/', async (req, res) => {
  res.json(await runTurn(req));
});

async function runTurn(req) {
  const message = String(req.body?.message || '').trim();
  const confirm = req.body?.confirm;
  if (!confirm && (!message || message.length > 500)) throw new HttpError(400, 'MISSING_FIELDS');
  const lang = req.body?.lang === 'ar' || req.body?.lang === 'en' ? req.body.lang : null;
  return answerActor(actor(req), message, { page: pageOf(req.body), confirm, lang });
}

async function staffHistory(userId) {
  const [rows] = await db.query(
    `SELECT id, role, content, payload_json, created_at FROM assistant_messages
     WHERE user_id = ? ORDER BY id DESC LIMIT 30`,
    [userId]
  );
  return rows.reverse().map((row) => ({ ...row, ...unpack(row.payload_json) }));
}

function unpack(value) {
  if (!value) return { blocks: [] };
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return { blocks: parsed };
    return { blocks: parsed.blocks || [], engine: parsed.engine || undefined };
  } catch {
    return { blocks: [] };
  }
}

module.exports = router;
