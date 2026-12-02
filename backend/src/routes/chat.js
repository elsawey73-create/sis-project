const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { answerStudent, recentHistory, dailyLimit } = require('../services/chat');
const db = require('../config/db');

router.use(authenticate, authorize('student'));

router.get('/history', async (req, res) => {
  const messages = await recentHistory(req.user.id);
  const [[usage]] = await db.query(
    'SELECT message_count FROM chat_usage WHERE student_id = ? AND usage_date = CURDATE()',
    [req.user.id]
  );
  const limit = dailyLimit();
  const used = Number(usage?.message_count) || 0;
  res.json({ messages, limit, used, remaining: Math.max(0, limit - used) });
});

router.post('/feedback', async (req, res) => {
  const messageId = Number(req.body.message_id);
  const vote = Number(req.body.vote) === -1 ? -1 : 1;
  if (!messageId) throw new HttpError(400, 'MISSING_FIELDS');
  const [[row]] = await db.query(
    'SELECT id FROM chat_messages WHERE id = ? AND student_id = ? AND role = \'assistant\'',
    [messageId, req.user.id]
  );
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  await db.query(
    `INSERT INTO chat_feedback (message_id, student_id, vote) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE vote = VALUES(vote)`,
    [messageId, req.user.id, vote]
  );
  res.json({ ok: true });
});

router.post('/', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 500) throw new HttpError(400, 'MISSING_FIELDS');
  res.json(await answerStudent(req.user.id, message));
});

module.exports = router;
