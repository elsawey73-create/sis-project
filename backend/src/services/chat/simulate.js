const LETTERS = {
  'A+': 4, A: 4, 'A-': 3.7,
  'B+': 3.3, B: 3, 'B-': 2.7,
  'C+': 2.3, C: 2, 'C-': 1.7,
  'D+': 1.3, D: 1, F: 0,
};

function letterPoints(letter) {
  if (!letter) return null;
  const key = String(letter).toUpperCase().replace('＋', '+');
  return Object.prototype.hasOwnProperty.call(LETTERS, key) ? LETTERS[key] : null;
}

function parseHypotheticals(message, codes) {
  const picks = {};
  const source = String(message || '');
  for (const code of codes) {
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const after = new RegExp(`${escaped}\\s*(?:=|:|is|in)?\\s*(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D|F)\\b`, 'i');
    const before = new RegExp(`(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D|F)\\s+(?:in|في)\\s+${escaped}\\b`, 'i');
    const match = source.match(before) || source.match(after);
    if (match) picks[code] = match[1].toUpperCase();
  }
  return picks;
}

function simulateGpa({ earnedQuality = 0, earnedHours = 0, courses = [], picks = {} }) {
  let quality = Number(earnedQuality) || 0;
  let hours = Number(earnedHours) || 0;
  const rows = courses.map((course) => {
    const chosen = picks[course.code] || null;
    const points = chosen ? letterPoints(chosen) : (course.currentPoints == null ? null : Number(course.currentPoints));
    if (points == null || !Number(course.credits)) {
      return { ...course, chosen, points: null, included: false };
    }
    quality += points * Number(course.credits);
    hours += Number(course.credits);
    return { ...course, chosen: chosen || course.letter || null, points, included: true };
  });
  return {
    cgpa: hours ? Math.round((quality / hours) * 100) / 100 : null,
    quality: Math.round(quality * 100) / 100,
    hours: Math.round(hours * 100) / 100,
    rows,
  };
}

module.exports = { LETTERS, letterPoints, parseHypotheticals, simulateGpa };
