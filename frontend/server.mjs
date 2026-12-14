// Static host for the Vite build. Start it with `npm start` from frontend/.
// Paths that look like env files, git metadata, keys, or database dumps answer
// 404. Other unknown paths return index.html so client routes keep working.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function siteRoot() {
  return process.env.STATIC_ROOT || join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
}
const port = Number(process.env.PORT || 4173);
const host = '0.0.0.0';
const API_ORIGIN = 'https://sis-project-production-8d2536d4.up.railway.app';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function connectSrc() {
  const extra = String(process.env.CONNECT_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return ["'self'", API_ORIGIN, ...extra].join(' ');
}

export function contentSecurityPolicy() {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    `connect-src ${connectSrc()}`,
    "manifest-src 'self'",
  ].join('; ');
}

export function isSensitivePath(urlPath) {
  let decoded = String(urlPath || '/');
  try { decoded = decodeURIComponent(decoded); } catch { return true; }
  const lowered = decoded.toLowerCase();
  if (lowered.includes('\0') || lowered.includes('..')) return true;
  const segments = lowered.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.'))) return true;
  const base = segments[segments.length - 1] || '';
  if (/^(id_rsa|id_ed25519|wp-config\.php|web\.config)$/.test(base)) return true;
  if (/\.(sql|dump|bak|pem|key|p12|pfx|jks)(\.gz)?$/.test(base)) return true;
  return false;
}

function securityHeaders() {
  const headers = {
    'Content-Security-Policy': contentSecurityPolicy(),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
  };
  if (process.env.NODE_ENV === 'production') {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

function safeFile(urlPath) {
  const root = siteRoot();
  const relative = String(urlPath || '').split('?')[0].replace(/^\/+/, '');
  if (!relative) return null;
  const file = normalize(join(root, relative));
  const base = normalize(root.endsWith(sep) ? root : root + sep);
  if (file !== normalize(root) && !file.startsWith(base)) return null;
  return file;
}

function writeHead(res, status, extra) {
  res.writeHead(status, { ...securityHeaders(), ...extra });
}

function serveFile(req, res, file) {
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  writeHead(res, 200, {
    'Content-Type': type,
    'Content-Length': statSync(file).size,
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
}

function serveIndex(req, res) {
  const index = join(siteRoot(), 'index.html');
  if (!existsSync(index)) {
    writeHead(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  serveFile(req, res, index);
}

export function start(listenPort = port) {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      writeHead(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    const urlPath = (req.url || '/').split('?')[0];
    if (isSensitivePath(urlPath)) {
      writeHead(res, 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not found');
      return;
    }
    const requested = urlPath === '/' ? 'index.html' : urlPath;
    const file = safeFile(requested);
    if (file && existsSync(file) && statSync(file).isFile()) {
      serveFile(req, res, file);
      return;
    }
    serveIndex(req, res);
  });
  return new Promise((resolve) => {
    server.listen(listenPort, host, () => resolve(server));
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  start().then((server) => {
    console.log(`frontend listening on ${server.address().port}`);
  });
}
