// Configurable scale, component weights, term GPA, and retake policy.
// "replace" matches standingFromAttempts: the latest attempt is the cumulative one.
// "average" keeps every published attempt in its own term and uses the mean
// of the grade points, once, in the cumulative GPA.

const { standingFromAttempts, isPassOnly } = require('../services/gpa');

function round2(value) {
  return Math.round(value * 100) / 100;
}

function letterFromScale(total, scale) {
  const rows = [...(scale || [])].sort((a, b) => Number(b[0]) - Number(a[0]));
  for (const [min, letter, points] of rows) {
    if (Number(total) >= Number(min)) return { letter, points: Number(points) };
  }
  return { letter: 'F', points: 0 };
}

function weightsSum(weights) {
  return ['coursework', 'midterm', 'practical', 'final_exam']
    .reduce((sum, key) => sum + Number(weights?.[key] || 0), 0);
}

function weightsValid(weights) {
  return Math.abs(weightsSum(weights) - 100) < 0.011;
}

function totalFromComponents(scores, weights) {
  const keys = ['coursework', 'midterm', 'practical', 'final_exam'].filter((key) => Number(weights?.[key] || 0) > 0);
  if (!keys.length || keys.some((key) => scores[key] == null || scores[key] === '')) return null;
  const total = keys.reduce((sum, key) => sum + Number(scores[key]), 0);
  return round2(total);
}

function termGpa(rows) {
  let attempted = 0;
  let earned = 0;
  let quality = 0;
  for (const row of rows || []) {
    const hours = Number(row.credit_hours);
    if (isPassOnly(row.letter)) {
      earned += hours;
      continue;
    }
    const points = Number(row.points);
    attempted += hours;
    quality += hours * points;
    if (points > 0) earned += hours;
  }
  return {
    gpa: attempted ? round2(quality / attempted) : null,
    credits_attempted: attempted,
    credits_earned: earned,
  };
}

function cumulativeGpa(rows, policy = 'replace') {
  if (policy !== 'average') {
    const standing = standingFromAttempts(rows || []);
    return {
      cgpa: standing.cgpa,
      credits_attempted: standing.credits_attempted,
      credits_earned: standing.credits_earned,
      policy: 'replace',
    };
  }
  const groups = new Map();
  for (const row of rows || []) {
    const list = groups.get(row.course_id) || [];
    list.push(row);
    groups.set(row.course_id, list);
  }
  let attempted = 0;
  let earned = 0;
  let quality = 0;
  for (const list of groups.values()) {
    const hours = Number(list[0].credit_hours);
    const graded = list.filter((row) => !isPassOnly(row.letter));
    if (!graded.length) {
      earned += hours;
      continue;
    }
    const average = graded.reduce((sum, row) => sum + Number(row.points), 0) / graded.length;
    attempted += hours;
    quality += hours * average;
    if (average > 0) earned += hours;
  }
  return {
    cgpa: attempted ? round2(quality / attempted) : null,
    credits_attempted: attempted,
    credits_earned: earned,
    policy: 'average',
  };
}

module.exports = {
  round2,
  letterFromScale,
  weightsSum,
  weightsValid,
  totalFromComponents,
  termGpa,
  cumulativeGpa,
};
