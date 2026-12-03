export const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
export const hhmm = (t) => (t || '').slice(0, 5);

const HONORIFIC = new Set([
  'dr', 'mr', 'mrs', 'ms', 'miss', 'prof', 'professor', 'eng',
  'د', 'أ', 'م', 'أستاذ', 'الدكتور', 'الدكتورة', 'المهندس', 'المهندسة',
]);

// First personal name, skipping Dr. / Ms. / د. and the same titles in Arabic.
export function givenName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const plain = (part) => part.replace(/^[\s.]+|[\s.]+$/g, '').toLowerCase();
  return parts.find((part) => part && !HONORIFIC.has(plain(part))) || parts[0] || '';
}

// Turn an API error into a sentence in the active language.
export function errorText(err, t) {
  const d = err?.response?.data;
  const code = d?.error || 'NETWORK';
  if (code === 'RATE_LIMITED' && typeof d?.message === 'string' && d.message) return d.message;
  let msg = t('error.' + code);
  if (msg === 'error.' + code) msg = t('error.SERVER_ERROR');
  const det = d?.details;
  if (det?.courses) msg += ` (${det.courses.join(', ')})`;
  else if (det?.course) msg += ` (${det.course})`;
  else if (code === 'CREDIT_LIMIT') msg += ` (${det.current}/${det.max})`;
  else if (code === 'UNDER_MIN' && det) msg += ` (${det.current}/${det.min})`;
  else if (code === 'FINANCIAL_HOLD' && det?.reason) msg += ` (${det.reason})`;
  else if (code === 'INVALID_GRADE') msg += ` (${det.field} ≤ ${det.max})`;
  else if ((code === 'TOO_FAR' || code === 'GPS_INACCURATE') && det) {
    const studentAcc = det.student_accuracy_m ?? det.accuracy_m;
    const parts = [
      det.distance_m == null ? null : `${t('error.detailDistance')}: ${det.distance_m} m`,
      det.allowed_m == null ? null : `${t('error.detailAllowed')}: ${det.allowed_m} m`,
      studentAcc == null ? null : `${t('error.detailStudentAccuracy')}: ${studentAcc} m`,
      det.doctor_accuracy_m == null ? null : `${t('error.detailDoctorAccuracy')}: ${det.doctor_accuracy_m} m`,
      code === 'GPS_INACCURATE' && det.cap_m != null ? `${t('error.detailCap')}: ${det.cap_m} m` : null,
    ].filter(Boolean);
    if (parts.length) msg += ` (${parts.join(' / ')})`;
  }
  return msg;
}

export const gradeTotal = (g, hasPractical) => {
  const keys = hasPractical ? ['coursework', 'practical', 'final_exam'] : ['coursework', 'final_exam'];
  if (keys.some((k) => g[k] === '' || g[k] === null || g[k] === undefined)) return null;
  return Math.round(keys.reduce((s, k) => s + Number(g[k]), 0) * 100) / 100;
};
