const test = require('node:test');
const assert = require('node:assert/strict');
const { predictFromSnapshot } = require('../src/services/predictor/ruleBased');
const { recommendFromPlan } = require('../src/services/advisor');
const { answerFromContext } = require('../src/services/chat/rules');

function course(overrides = {}) {
  return {
    offeringId: 6,
    enrollmentId: 1,
    code: 'CS102',
    name_ar: 'برمجة',
    name_en: 'Programming',
    creditHours: 3,
    hasPractical: false,
    marks: { coursework: null, midterm: null, practical: null, final_exam: null },
    attendance: { attended: 8, totalSessions: 10, absentPct: 20, limitPct: 25 },
    ...overrides,
  };
}

test('a student with solid marks and attendance is predicted to pass', () => {
  const result = predictFromSnapshot({
    cgpa: 3.2,
    creditsEarned: 11,
    priorTermCount: 1,
    priorTermCredits: 11,
    currentCredits: 6,
    termEnd: '2026-06-01',
    courses: [course({
      marks: { coursework: 24, midterm: 16, practical: null, final_exam: null },
      attendance: { attended: 9, totalSessions: 10, absentPct: 10, limitPct: 25 },
    })],
  });
  const row = result.courses[0];
  assert.equal(result.provider, 'rules');
  assert.ok(row.predictedTotal >= 70, row.predictedTotal);
  assert.notEqual(row.letter, 'F');
  assert.equal(row.risk, 'low');
  assert.equal(row.confidence, 'high');
  assert.equal(result.graduation.creditsRequired, 174);
  assert.equal(result.graduation.remaining, 163);
  assert.ok(result.graduation.remainingTerms >= 8);
  assert.equal(result.graduation.expectedDate > '2026-06-01', true);
});

test('a low quiz score is a reason and does not throw', () => {
  const result = predictFromSnapshot({
    cgpa: 3,
    creditsEarned: 30,
    priorTermCount: 2,
    priorTermCredits: 30,
    currentCredits: 6,
    termEnd: '2026-06-01',
    courses: [course({ quizScore: 40, assignmentScore: 42 })],
  });
  assert.ok(result.courses[0].reasons.includes('low_quizzes'));
  assert.ok(result.courses[0].reasons.includes('low_assignments'));
});

test('low coursework and absence over the limit is high risk', () => {
  const result = predictFromSnapshot({
    cgpa: 2.1,
    creditsEarned: 40,
    priorTermCount: 2,
    priorTermCredits: 40,
    currentCredits: 15,
    termEnd: '2026-06-01',
    courses: [course({
      marks: { coursework: 8, midterm: 6, practical: null, final_exam: null },
      attendance: { attended: 5, totalSessions: 10, absentPct: 50, limitPct: 25 },
    })],
  });
  const row = result.courses[0];
  assert.equal(row.risk, 'high');
  assert.ok(row.reasons.includes('exceeded_absence_limit'));
  assert.ok(row.reasons.includes('low_coursework'));
  assert.ok(row.predictedTotal < 60, row.predictedTotal);
});

test('advisor recommendations prefer a failed course whose prerequisites are done', () => {
  const rows = recommendFromPlan({
    courses: [
      { id: 1, code: 'CS101', name_ar: 'أ', name_en: 'A', credit_hours: 3, prereqIds: [] },
      { id: 2, code: 'CS102', name_ar: 'ب', name_en: 'B', credit_hours: 3, prereqIds: [1] },
      { id: 3, code: 'CS201', name_ar: 'ج', name_en: 'C', credit_hours: 3, prereqIds: [2] },
    ],
    passedIds: [1],
    failedIds: [2],
    enrolledIds: [],
  });
  assert.equal(rows[0].code, 'CS102');
  assert.equal(rows[0].retake, true);
  assert.equal(rows.find((row) => row.code === 'CS201'), undefined);
});

test('the rule chatbot answers only from the student context, in both languages', () => {
  const context = {
    cgpa: 3.32,
    predictions: predictFromSnapshot({
      cgpa: 3.32,
      creditsEarned: 11,
      priorTermCount: 1,
      priorTermCredits: 11,
      currentCredits: 6,
      termEnd: '2026-06-01',
      courses: [course({ marks: { coursework: 24, midterm: 16, practical: null, final_exam: null } })],
    }),
    schedule: [{ code: 'CS102', day: 'Sun', start: '09:00:00', end: '11:00:00', room: 'A2' }],
    published: [{ code: 'CS101', letter: 'A', total: 95 }],
  };
  const english = answerFromContext('what is my schedule?', context).reply;
  assert.match(english, /CS102/);
  assert.match(english, /A2/);
  const arabic = answerFromContext('كام ساعة فاضلة على التخرج؟', context).reply;
  assert.match(arabic, /174/);
  const grades = answerFromContext('show my grades', context).reply;
  assert.match(grades, /3\.32/);
  assert.match(grades, /CS101/);
  assert.doesNotMatch(english, /other student/i);
});
