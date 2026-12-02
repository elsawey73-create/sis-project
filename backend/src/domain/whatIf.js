const { round2 } = require('./gpaPolicy');

function addMonths(from, months) {
  const date = from ? new Date(from) : new Date();
  const next = new Date(date.getTime());
  next.setMonth(next.getMonth() + months);
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${next.getFullYear()}-${month}-${day}`;
}

// Withdraw drops in-progress courses. A new program replaces how many earned
// credits still count and how many are required. Hypothetical points, when
// present, are included in the projected GPA as if the course is passed.
function projectWhatIf({
  earnedQuality = 0,
  earnedHours = 0,
  earnedCredits = 0,
  inProgress = [],
  withdraw = [],
  requiredCredits = 0,
  creditsPerTerm = 15,
  termMonths = 6,
  fromDate = null,
} = {}) {
  const dropped = new Set(withdraw || []);
  let quality = Number(earnedQuality) || 0;
  let hours = Number(earnedHours) || 0;
  let extraEarned = 0;
  const rows = [];
  for (const course of inProgress || []) {
    const removed = dropped.has(course.code);
    const credits = Number(course.credits) || 0;
    if (!removed && course.points != null) {
      quality += Number(course.points) * credits;
      hours += credits;
      if (Number(course.points) > 0) extraEarned += credits;
    } else if (!removed && course.assumePass !== false) {
      extraEarned += credits;
    }
    rows.push({ code: course.code, credits, withdrawn: removed, points: removed ? null : course.points ?? null });
  }
  const cgpa = hours ? round2(quality / hours) : null;
  const projectedEarned = round2(Number(earnedCredits) + extraEarned);
  const remaining = round2(Math.max(0, Number(requiredCredits) - projectedEarned));
  const load = Number(creditsPerTerm) > 0 ? Number(creditsPerTerm) : 15;
  const terms = remaining ? Math.ceil(remaining / load) : 0;
  return {
    cgpa,
    projectedEarned,
    remainingCredits: remaining,
    remainingTerms: terms,
    graduationDate: addMonths(fromDate || new Date(), terms * Number(termMonths || 6)),
    rows,
  };
}

module.exports = { projectWhatIf, addMonths };
