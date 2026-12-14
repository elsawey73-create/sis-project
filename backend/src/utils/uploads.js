const crypto = require('crypto');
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

const EXTENSION = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'text/plain': '.txt',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

function isZip(buf) {
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) return false;
  return (buf[2] === 0x03 && buf[3] === 0x04)
    || (buf[2] === 0x05 && buf[3] === 0x06)
    || (buf[2] === 0x07 && buf[3] === 0x08);
}

function isOleCompound(buf) {
  return buf.length >= 8
    && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0
    && buf[4] === 0xa1 && buf[5] === 0xb1 && buf[6] === 0x1a && buf[7] === 0xe1;
}

function storedFileName(mime) {
  return crypto.randomBytes(16).toString('hex') + (EXTENSION[mime] || '.bin');
}

function displayFileName(name, mime) {
  const ext = EXTENSION[mime] || '';
  let base = String(name || 'upload').split(/[\r\n]/)[0].split(/[/\\]/).pop();
  base = base.replace(/[\u0000-\u001f\u007f"\\;]/g, '').replace(/^\.+/, '').trim();
  if (!base || base === '.' || base === '..') base = 'upload';
  if (ext) {
    base = base.replace(/\.[A-Za-z0-9]{1,8}$/, '');
    if (!base) base = 'upload';
    return base.slice(0, 200 - ext.length) + ext;
  }
  return base.slice(0, 200);
}

function asciiFallback(name) {
  const match = String(name).match(/(\.[A-Za-z0-9]{1,8})$/);
  const ext = match ? match[1].toLowerCase() : '';
  const stem = String(name).slice(0, name.length - (match ? match[1].length : 0))
    .replace(/[^\u0020-\u007e]/g, '')
    .replace(/["\\]/g, '')
    .trim();
  const safeStem = (stem || 'download').slice(0, 180 - ext.length);
  return `${safeStem}${ext}`;
}

function rfc5987(name) {
  return encodeURIComponent(name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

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
  const base = displayFileName(name, '');
  return base || 'upload';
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
  if (mime === 'application/msword') {
    if (!isOleCompound(buf)) throw new HttpError(400, 'FILE_TYPE');
  } else if (mime.startsWith('application/vnd.openxmlformats-officedocument.')) {
    if (!isZip(buf)) throw new HttpError(400, 'FILE_TYPE');
  } else if (mime === 'text/plain') {
    if (sniffed || buf.includes(0)) throw new HttpError(400, 'FILE_TYPE');
  } else if (!sniffed || sniffed !== mime) {
    throw new HttpError(400, 'FILE_TYPE');
  }
  if (sniffed && declared && declared !== 'application/octet-stream' && sniffed !== declared && !declared.startsWith('application/vnd.')) {
    throw new HttpError(400, 'FILE_TYPE');
  }
  return {
    file_name: displayFileName(body.file_name, mime),
    stored_name: storedFileName(mime),
    file_mime: mime,
    file_blob: buf,
  };
}

function contentDisposition(name, mime) {
  const display = displayFileName(name, mime || '');
  return `attachment; filename="${asciiFallback(display)}"; filename*=UTF-8''${rfc5987(display)}`;
}

module.exports = { ALLOWED_MIME, decodeUpload, safeFileName, contentDisposition, sniffMime };
