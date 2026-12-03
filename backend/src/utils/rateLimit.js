// In-memory fixed window. Enough for a single API process. Restarts clear it.

const buckets = new Map();

function positiveInt(name, fallback) {
  const n = Number(process.env[name]);
  if (Number.isInteger(n) && n > 0) return n;
  return fallback;
}

function authLimit() {
  return positiveInt('AUTH_RATE_LIMIT', 10);
}

function authWindowMs() {
  return positiveInt('AUTH_RATE_WINDOW_MS', 15 * 60 * 1000);
}

function apiLimit() {
  return positiveInt('API_RATE_LIMIT', 300);
}

function apiWindowMs() {
  return positiveInt('API_RATE_WINDOW_MS', 60 * 1000);
}

function chatLimit() {
  return positiveInt('CHAT_RATE_LIMIT', 20);
}

function chatWindowMs() {
  return positiveInt('CHAT_RATE_WINDOW_MS', 60 * 1000);
}

function prune(now, windowMs) {
  if (buckets.size < 5000) return;
  for (const [key, times] of buckets) {
    const fresh = times.filter((t) => now - t < windowMs);
    if (fresh.length === 0) buckets.delete(key);
    else buckets.set(key, fresh);
  }
}

// Returns true when the caller is still inside the limit and records the hit.
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const fresh = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (fresh.length >= limit) {
    buckets.set(key, fresh);
    prune(now, windowMs);
    return false;
  }
  fresh.push(now);
  buckets.set(key, fresh);
  prune(now, windowMs);
  return true;
}

function clearRateLimits() {
  buckets.clear();
}

function clientIp(req) {
  // req.ip follows `trust proxy`. Do not read X-Forwarded-For here: a client
  // can spoof that header when the proxy hop count is not trusted.
  const ip = req && (req.ip || req.socket?.remoteAddress);
  return String(ip || 'unknown').slice(0, 80);
}

function rateLimitMessage(windowMs) {
  const minutes = Math.max(1, Math.round(Number(windowMs) / 60000));
  return `Too many attempts. Try again in ${minutes} minutes. / محاولات كثيرة. حاول مرة أخرى بعد ${minutes} دقيقة.`;
}

function sendRateLimited(res, windowMs) {
  return res.status(429).json({
    error: 'RATE_LIMITED',
    message: rateLimitMessage(windowMs),
  });
}

// Counts one auth attempt for the IP and, when present, the account identifier.
// Returns true when the response has already been sent.
function limitAuthAttempt(req, res, scope, identifier) {
  const limit = authLimit();
  const windowMs = authWindowMs();
  const ip = clientIp(req);
  if (!rateLimit(`${scope}:ip:${ip}`, limit, windowMs)) {
    sendRateLimited(res, windowMs);
    return true;
  }
  const id = String(identifier || '').trim().toLowerCase().slice(0, 255);
  if (id && !rateLimit(`${scope}:id:${id}`, limit, windowMs)) {
    sendRateLimited(res, windowMs);
    return true;
  }
  return false;
}

function apiLimiter(req, res, next) {
  if (!rateLimit(`api:${clientIp(req)}`, apiLimit(), apiWindowMs())) {
    return sendRateLimited(res, apiWindowMs());
  }
  next();
}

function isChatTurn(req) {
  const base = req.baseUrl || '';
  const path = req.path || '';
  let rel = path.startsWith(base) ? path.slice(base.length) : path;
  if (!rel) rel = '/';
  return rel === '/' || rel === '/stream';
}

// Burst limit only. No daily cap and no remaining/limit/used counter.
function chatBurst(req, res, next) {
  if (req.method !== 'POST' || !isChatTurn(req)) return next();
  const windowMs = chatWindowMs();
  if (!rateLimit(`chat:${req.user.id}`, chatLimit(), windowMs)) {
    return sendRateLimited(res, windowMs);
  }
  next();
}

function trustProxySetting() {
  const raw = process.env.TRUST_PROXY;
  if (raw == null || String(raw).trim() === '') {
    return process.env.NODE_ENV === 'production' ? 1 : false;
  }
  const text = String(raw).trim();
  if (text === 'true') return true;
  if (text === 'false') return false;
  const n = Number(text);
  if (Number.isInteger(n) && n >= 0) return n;
  return text;
}

module.exports = {
  rateLimit,
  clearRateLimits,
  clientIp,
  authLimit,
  authWindowMs,
  apiLimit,
  apiWindowMs,
  chatLimit,
  chatWindowMs,
  rateLimitMessage,
  sendRateLimited,
  limitAuthAttempt,
  apiLimiter,
  chatBurst,
  isChatTurn,
  trustProxySetting,
};
