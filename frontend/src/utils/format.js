export const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
export const hhmm = (t) => (t || '').slice(0, 5);

// Turn an API error into a sentence in the active language.
export function errorText(err, t) {
  const d = err?.response?.data;
  const code = d?.error || 'NETWORK';
  let msg = t('error.' + code);
  if (msg === 'error.' + code) msg = t('error.SERVER_ERROR');
  const det = d?.details;
  if (det?.courses) msg += ` (${det.courses.join(', ')})`;
  else if (det?.course) msg += ` (${det.course})`;
  else if (code === 'CREDIT_LIMIT') msg += ` (${det.current}/${det.max})`;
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
  const keys = hasPractical ? ['coursework', 'midterm', 'practical', 'final_exam'] : ['coursework', 'midterm', 'final_exam'];
  if (keys.some((k) => g[k] === '' || g[k] === null || g[k] === undefined)) return null;
  return Math.round(keys.reduce((s, k) => s + Number(g[k]), 0) * 100) / 100;
};
