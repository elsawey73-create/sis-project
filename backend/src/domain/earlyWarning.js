// Risk from absence, a drop in attendance, a weak midterm, and the GPA trend.

function riskScore({
  absencePct = 0,
  priorAbsencePct = null,
  midtermPct = null,
  gpa = null,
  priorGpa = null,
} = {}) {
  let score = 0;
  const reasons = [];
  const absence = Number(absencePct) || 0;
  if (absence >= 25) {
    score += 40;
    reasons.push('absence');
  } else if (absence >= 15) {
    score += 20;
    reasons.push('absence');
  }
  if (priorAbsencePct != null && absence - Number(priorAbsencePct) >= 10) {
    score += 15;
    reasons.push('attendance_drop');
  }
  if (midtermPct != null && Number(midtermPct) < 50) {
    score += 25;
    reasons.push('midterm');
  }
  if (gpa != null && priorGpa != null && Number(priorGpa) - Number(gpa) >= 0.3) {
    score += 20;
    reasons.push('gpa_trend');
  }
  if (gpa != null && Number(gpa) < 2) {
    score += 20;
    reasons.push('low_gpa');
  }
  score = Math.max(0, Math.min(100, score));
  const level = score >= 61 ? 'high' : score >= 31 ? 'medium' : 'low';
  return { score, level, reasons, notify: level === 'high' };
}

module.exports = { riskScore };
