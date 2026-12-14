const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { isProduction } = require('./config/env');
const { assertSigningSecrets } = require('./config/secrets');
const { authenticate, authorize } = require('./middleware/auth');
const { HttpError } = require('./utils/errors');
const { warnIfNoResendKey } = require('./services/mail');
const { startSchedulers } = require('./services/scheduler');
const { apiLimiter, trustProxySetting } = require('./utils/rateLimit');
const { validateRequest } = require('./validation/request');

function assertRuntimeConfig() {
  assertSigningSecrets();
}

// Capacitor's WebView origin is not the deployed site. Android uses
// https://localhost (server.androidScheme) and iOS uses capacitor://localhost.
// Appended only when CORS_ORIGINS is a real allowlist, so dev's open CORS and
// the production empty-list exit stay as they are.
const CAPACITOR_ORIGINS = ['https://localhost', 'capacitor://localhost'];

function corsMiddleware() {
  const list = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (isProduction() && list.length === 0) {
    console.error('Set CORS_ORIGINS (comma-separated) when NODE_ENV=production.');
    process.exit(1);
  }
  if (list.some((origin) => origin === '*')) {
    console.error('CORS_ORIGINS must list explicit origins. A wildcard is not allowed.');
    process.exit(1);
  }
  if (list.length === 0) {
    console.warn('CORS is open to every origin so a phone on the LAN can call the API. Set CORS_ORIGINS before a shared deployment.');
    // credentials stay off. An open origin list must not be paired with cookies.
    return cors({ origin: true, credentials: false });
  }
  const origins = [...list];
  for (const origin of CAPACITOR_ORIGINS) {
    if (!origins.includes(origin)) origins.push(origin);
  }
  return cors({ origin: origins, credentials: false });
}

function jsonLimit(path) {
  if (path === '/api/attendance/scan') return '4mb';
  if (path === '/api/features/admissions/apply') return '5mb';
  if (/\/api\/coursework\/(offerings\/\d+\/materials|assignments\/\d+\/submit)$/.test(path)) return '3mb';
  return '512kb';
}

assertRuntimeConfig();
warnIfNoResendKey();

const app = express();
// Railway terminates TLS at one proxy hop. Production trusts that hop so req.ip
// is the client. Development ignores X-Forwarded-For unless TRUST_PROXY is set.
app.set('trust proxy', trustProxySetting());
app.disable('x-powered-by');
app.use(helmet({
  // The API does not serve the web app. A locked CSP is safe here.
  // cross-origin resource policy stays open so the Vite/Capacitor origins can read JSON.
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
    },
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: false },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
}));
app.use((req, res, next) => {
  // This header applies only to documents served by the API. The website's
  // SpeechRecognition button is governed by the page at frontend/server.mjs.
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), bluetooth=()');
  next();
});
app.use(corsMiddleware());
app.use((req, res, next) => {
  express.json({ limit: jsonLimit(req.path) })(req, res, next);
});
app.use('/api', apiLimiter);
app.use(validateRequest);

app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'ACU' }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/catalog')); // departments, courses, semesters, instructors
app.use('/api/offerings', require('./routes/offerings'));
app.use('/api/enrollments', require('./routes/enrollments'));
app.use('/api/instructor', require('./routes/instructor'));
app.use('/api/student', require('./routes/student'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/predictions', require('./routes/predictions'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/coursework', require('./routes/coursework'));
app.use('/api/advisor', require('./routes/advisor'));
app.use('/api/search', require('./routes/search'));
app.use('/api/calendar', require('./routes/calendar'));
const { messages, notifications } = require('./routes/messages');
app.use('/api/messages', messages);
app.use('/api/notifications', notifications);

app.get('/api/admin/ping', authenticate, authorize('admin'), (req, res) => res.json({ message: 'Hello admin' }));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/features'));

// Turn thrown errors into { error: CODE }. The frontend translates the code.
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.code, details: err.details });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'MISSING_FIELDS' });
  if (err.status === 413 || err.type === 'entity.too.large') {
    if (req.path === '/api/attendance/scan') return res.status(413).json({ error: 'PHOTO_TOO_LARGE' });
    return res.status(400).json({ error: 'PAYLOAD_TOO_LARGE' });
  }
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'DUPLICATE' });
  if (err.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ error: 'IN_USE' });
  if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'INVALID_REFERENCE' });
  console.error(err);
  res.status(500).json({ error: 'SERVER_ERROR' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => console.log(`ACU API running on http://localhost:${PORT}`));
startSchedulers();
