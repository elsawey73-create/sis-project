// Pure attendance rules. Routes call these so the checks can be tested without MySQL.
// The code on screen rotates every 60 seconds. The JWT lives longer than that so the
// student can finish the face photo and GPS fix. The database, not the JWT alone,
// decides which codes are still acceptable: the current one, and the immediately
// previous one for QR_GRACE_SECONDS after it was replaced.
// The classroom fence starts at the base radius (default 60 m). Both the
// student's accuracy and the doctor's accuracy are added, each clamped to the
// accuracy cap:
//   distance <= radius + min(studentAccuracy, cap) + min(doctorAccuracy, cap)
// A laptop often has no GPS and reports a Wi-Fi or IP location that is off by
// 100 m or more. Ignoring that error made a student standing next to the
// laptop look ~100 m away. A student accuracy above the cap is still rejected
// (GPS_INACCURATE) so one very weak phone fix cannot stretch the fence without
// limit. Indoor mode skips only this distance decision and still returns the
// measured distance for the record.

const QR_TTL_SECONDS = 60;
const QR_GRACE_SECONDS = 60;
const DEFAULT_RADIUS_M = 60;
const DEFAULT_ACCURACY_CAP_M = 200;
const DEFAULT_BLE_RSSI_MIN = -80;
const DEFAULT_ABSENCE_LIMIT_PCT = 25;
const APPROACHING_RATIO = 0.8;
const PHOTO_MAX_BYTES = 900000;
const PHOTO_MIN_BYTES = 32;

function round1(n) {
  return Math.round(n * 10) / 10;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function finiteAccuracy(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function locationResult(fields) {
  return {
    ok: false,
    code: null,
    indoor: false,
    distanceM: null,
    studentAccuracyM: null,
    doctorAccuracyM: null,
    accuracyM: null,
    capM: null,
    radiusM: null,
    allowedM: null,
    ...fields,
  };
}

// doctor* and student* are numbers. radiusM and accuracyCapM are the active limits.
// doctorAccuracy is the accuracy stored when the session opened. indoorMode records
// the distance and does not reject the scan for being far or poorly fixed.
function evaluateLocation({
  doctorLat, doctorLng, studentLat, studentLng, studentAccuracy, doctorAccuracy,
  radiusM, accuracyCapM, indoorMode = false,
}) {
  const radius = Number(radiusM);
  const cap = Number(accuracyCapM);
  const indoor = !!indoorMode;
  const coords = [doctorLat, doctorLng, studentLat, studentLng].map((value) => {
    if (value == null || value === '') return NaN;
    return Number(value);
  });
  const studentAcc = finiteAccuracy(studentAccuracy);
  const doctorAcc = finiteAccuracy(doctorAccuracy);
  const base = {
    indoor,
    studentAccuracyM: studentAcc == null ? null : round1(studentAcc),
    doctorAccuracyM: doctorAcc == null ? null : round1(doctorAcc),
    accuracyM: studentAcc == null ? null : round1(studentAcc),
    capM: Number.isFinite(cap) ? cap : null,
    radiusM: Number.isFinite(radius) ? radius : null,
  };
  const coordsOk = Number.isFinite(radius) && radius > 0
    && coords.every((n) => Number.isFinite(n))
    && Math.abs(coords[0]) <= 90 && Math.abs(coords[2]) <= 90
    && Math.abs(coords[1]) <= 180 && Math.abs(coords[3]) <= 180;
  if (!coordsOk) {
    return locationResult({ ...base, ok: indoor, code: indoor ? null : 'LOCATION_REQUIRED' });
  }
  const distance = haversineMeters(coords[0], coords[1], coords[2], coords[3]);
  const studentPart = studentAcc == null || !Number.isFinite(cap) ? 0 : Math.min(studentAcc, cap);
  const doctorPart = doctorAcc == null || !Number.isFinite(cap) ? 0 : Math.min(doctorAcc, cap);
  const allowed = Number.isFinite(cap) ? round1(radius + studentPart + doctorPart) : null;
  const measured = {
    ...base,
    distanceM: round1(distance),
    allowedM: allowed,
  };
  if (indoor) return locationResult({ ...measured, ok: true, code: null });
  if (studentAcc == null || !Number.isFinite(cap)) {
    return locationResult({ ...measured, code: 'GPS_INACCURATE' });
  }
  if (studentAcc > cap) return locationResult({ ...measured, code: 'GPS_INACCURATE' });
  const ok = distance <= allowed + 0.05;
  return locationResult({ ...measured, ok, code: ok ? null : 'TOO_FAR' });
}

// The presented token must be one of the stored rows that has not expired yet.
// That set is the current code plus, during the grace window, the code it replaced.
function acceptedStoredToken({ presentedToken, stored, nowMs }) {
  if (!presentedToken || !Array.isArray(stored)) return false;
  const now = Number(nowMs);
  if (!Number.isFinite(now)) return false;
  return stored.some((row) => row && row.token === presentedToken && Number(row.expiresAtMs) > now);
}

// Kept for callers that still check a single active row.
function currentQrAccepts({ presentedToken, activeToken, expiresAtMs, nowMs }) {
  return acceptedStoredToken({
    presentedToken,
    stored: [{ token: activeToken, expiresAtMs }],
    nowMs,
  });
}

// One device records one student per session. The same device may be used again next session.
function deviceDecision({ existingStudentId, studentId }) {
  if (existingStudentId == null || existingStudentId === '') return { ok: true, code: null };
  if (Number(existingStudentId) === Number(studentId)) return { ok: false, code: 'ALREADY_RECORDED' };
  return { ok: false, code: 'DEVICE_ALREADY_USED' };
}

function absenceStanding({ attended, totalSessions, limitPct }) {
  const total = Number(totalSessions) || 0;
  const present = Number(attended) || 0;
  const absent = Math.max(0, total - present);
  const absentPct = total ? Math.round((absent / total) * 1000) / 10 : 0;
  const limit = Number(limitPct);
  const cap = Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_ABSENCE_LIMIT_PCT;
  const warning = total > 0 && absentPct > cap;
  const approaching = total > 0 && !warning && absentPct >= cap * APPROACHING_RATIO;
  return {
    absent,
    absent_pct: absentPct,
    absence_limit_pct: cap,
    warning,
    approaching,
  };
}

// A beacon token is 8 hex characters and rotates with the QR code. RSSI is
// negative; a stronger signal is a number closer to zero. rssi >= rssiMin passes.
// A weak signal is not a forgery, so the caller can fall back to GPS. An unknown
// or expired token is rejected because a static beacon app must not pass.
function evaluateBeacon({ presentedToken, stored, rssi, rssiMin, nowMs }) {
  const token = typeof presentedToken === 'string' ? presentedToken.trim().toLowerCase() : '';
  if (!/^[0-9a-f]{8}$/.test(token)) return { ok: false, code: 'BEACON_INVALID', rssi: null };
  const rows = Array.isArray(stored) ? stored : [];
  const match = rows.find((row) => row && String(row.token || '').toLowerCase() === token);
  if (!match) return { ok: false, code: 'BEACON_INVALID', rssi: null };
  const now = Number(nowMs);
  if (!Number.isFinite(now) || !(Number(match.expiresAtMs) > now)) {
    return { ok: false, code: 'BEACON_EXPIRED', rssi: null };
  }
  const level = Number(rssi);
  const min = Number(rssiMin);
  if (!Number.isFinite(level) || level > 0 || level < -120) {
    return { ok: false, code: 'BEACON_INVALID', rssi: null };
  }
  if (!Number.isFinite(min) || level < min) return { ok: false, code: 'BEACON_WEAK', rssi: level };
  return { ok: true, code: null, rssi: level };
}

function decodePhoto(input) {
  if (input == null || input === '') {
    return { ok: false, code: 'PHOTO_REQUIRED' };
  }
  const raw = String(input).trim();
  const base64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64)) return { ok: false, code: 'PHOTO_REQUIRED' };
  let buf;
  try {
    buf = Buffer.from(base64.replace(/\s/g, ''), 'base64');
  } catch {
    return { ok: false, code: 'PHOTO_REQUIRED' };
  }
  if (buf.length > PHOTO_MAX_BYTES) return { ok: false, code: 'PHOTO_TOO_LARGE' };
  if (buf.length < PHOTO_MIN_BYTES) return { ok: false, code: 'PHOTO_REQUIRED' };
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return { ok: false, code: 'PHOTO_REQUIRED' };
  return { ok: true, buffer: buf, mime: 'image/jpeg' };
}

module.exports = {
  QR_TTL_SECONDS,
  QR_GRACE_SECONDS,
  DEFAULT_RADIUS_M,
  DEFAULT_ACCURACY_CAP_M,
  DEFAULT_BLE_RSSI_MIN,
  DEFAULT_ABSENCE_LIMIT_PCT,
  APPROACHING_RATIO,
  PHOTO_MAX_BYTES,
  haversineMeters,
  evaluateLocation,
  evaluateBeacon,
  currentQrAccepts,
  acceptedStoredToken,
  deviceDecision,
  absenceStanding,
  decodePhoto,
};
