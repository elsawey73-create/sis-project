const crypto = require('crypto');

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((out, key) => {
      out[key] = sortValue(value[key]);
      return out;
    }, {});
  }
  return value;
}

function canonical(payload) {
  return JSON.stringify(sortValue(payload));
}

function signTranscript(payload, secret) {
  const body = canonical(payload);
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  const signature = crypto.createHmac('sha256', String(secret)).update(hash).digest('hex');
  return { hash, signature, body };
}

function verifyTranscript(payload, hash, signature, secret) {
  if (!hash || !signature || !secret) return false;
  const next = signTranscript(payload, secret);
  const left = Buffer.from(String(hash));
  const right = Buffer.from(next.hash);
  const sigLeft = Buffer.from(String(signature));
  const sigRight = Buffer.from(next.signature);
  if (left.length !== right.length || sigLeft.length !== sigRight.length) return false;
  return crypto.timingSafeEqual(left, right) && crypto.timingSafeEqual(sigLeft, sigRight);
}

function makeSerial() {
  return `ACU-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

module.exports = { canonical, signTranscript, verifyTranscript, makeSerial };
