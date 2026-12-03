const { HttpError } = require('./errors');

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function sniffMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 6 && buf.slice(0, 6).toString('ascii') === 'GIF87a') return 'image/gif';
  if (buf.length >= 6 && buf.slice(0, 6).toString('ascii') === 'GIF89a') return 'image/gif';
  if (buf.length >= 5 && buf.slice(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

function safeFileName(name) {
  const base = String(name || 'upload').split(/[/\\]/).pop().replace(/["\r\n]/g, '');
  return base.slice(0, 200) || 'upload';
}

function decodeUpload(body, { maxBytes, required = false } = {}) {
  if (!body || !body.file_base64 && !body.data) {
    if (required) throw new HttpError(400, 'FILE_TYPE');
    return null;
  }
  const raw = String(body.file_base64 || body.data);
  const base64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64)) throw new HttpError(400, 'FILE_TYPE');
  const buf = Buffer.from(base64.replace(/\s/g, ''), 'base64');
  if (!buf.length || (maxBytes && buf.length > maxBytes)) throw new HttpError(400, 'PAYLOAD_TOO_LARGE');
  const declared = String(body.file_mime || '').trim().toLowerCase();
  const sniffed = sniffMime(buf);
  let mime = declared;
  if (!mime || mime === 'application/octet-stream') mime = sniffed || '';
  if (!ALLOWED_MIME.has(mime)) throw new HttpError(400, 'FILE_TYPE');
  if (sniffed && declared && declared !== 'application/octet-stream' && sniffed !== declared && !declared.startsWith('application/vnd.')) {
    throw new HttpError(400, 'FILE_TYPE');
  }
  return {
    file_name: safeFileName(body.file_name),
    file_mime: mime,
    file_blob: buf,
  };
}

function contentDisposition(name) {
  return `attachment; filename="${safeFileName(name)}"`;
}

module.exports = { ALLOWED_MIME, decodeUpload, safeFileName, contentDisposition, sniffMime };
