const { computeTotal, gradeFromTotal, maxes } = require('../services/gpa');

// Split a mark out of 100 into the component caps the GPA service expects.
// Classwork 60 and final 40, with no midterm. A practical course is 50 / 10 / 40.
// The parts sum back to the same total, so published letters stay consistent.
function splitScore(total, practical) {
  const target = Math.round(Number(total) * 100);
  const caps = Object.entries(maxes(!!practical))
    .filter(([, cap]) => Number(cap) > 0)
    .map(([key, cap]) => [key, Math.round(Number(cap) * 100)]);
  const capSum = caps.reduce((sum, part) => sum + part[1], 0);
  let used = 0;
  const parts = caps.map(([key, cap], index) => {
    if (index === caps.length - 1) return [key, cap, 0];
    const cents = Math.max(0, Math.min(cap, Math.round((target * cap) / capSum)));
    used += cents;
    return [key, cap, cents];
  });
  parts[parts.length - 1][2] = Math.max(0, Math.min(parts[parts.length - 1][1], target - used));
  let drift = target - parts.reduce((sum, part) => sum + part[2], 0);
  for (let i = parts.length - 1; i >= 0 && drift !== 0; i -= 1) {
    const room = drift > 0 ? parts[i][1] - parts[i][2] : parts[i][2];
    const step = Math.sign(drift) * Math.min(Math.abs(drift), room);
    parts[i][2] += step;
    drift -= step;
  }
  const scores = { coursework: null, midterm: null, practical: practical ? 0 : null, final_exam: null };
  for (const [key, , cents] of parts) scores[key] = cents / 100;
  const computed = computeTotal(scores, practical);
  if (computed !== target / 100) {
    throw new Error(`Grade split for ${total} drifted to ${computed}`);
  }
  return scores;
}

function splitWeighted(total, weights) {
  const keys = ['coursework', 'midterm', 'practical', 'final_exam'];
  const active = keys.filter((key) => Number(weights[key]) > 0);
  const capSum = active.reduce((sum, key) => sum + Number(weights[key]), 0);
  const scores = { coursework: null, midterm: null, practical: null, final_exam: null };
  let used = 0;
  active.forEach((key, index) => {
    if (index === active.length - 1) {
      const cents = Math.round(total * 100) - Math.round(used * 100);
      scores[key] = Math.max(0, Math.min(Number(weights[key]), cents / 100));
      return;
    }
    const part = Math.round((total * Number(weights[key]) / capSum) * 100) / 100;
    scores[key] = Math.min(Number(weights[key]), part);
    used += scores[key];
  });
  const sum = active.reduce((totalSum, key) => totalSum + scores[key], 0);
  const rounded = Math.round(sum * 100) / 100;
  if (rounded !== Math.round(total * 100) / 100) {
    const last = active[active.length - 1];
    scores[last] = Math.round((scores[last] + (total - rounded)) * 100) / 100;
  }
  return scores;
}

function publishedGrade(total, practical) {
  const scores = splitScore(total, practical);
  const graded = gradeFromTotal(total);
  return {
    ...scores,
    total,
    letter: graded.letter,
    points: graded.points,
    published: 1,
    status: graded.points > 0 ? 'completed' : 'failed',
  };
}

module.exports = { splitScore, splitWeighted, publishedGrade };
