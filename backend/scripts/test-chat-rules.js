const test = require('node:test');
const assert = require('node:assert/strict');
const { answerFromContext, detectIntent, normalizeText } = require('../src/services/chat/rules');

const now = new Date('2026-06-07T09:00:00'); // Sunday

const context = {
  cgpa: 3.32,
  predictions: {
    courses: [{
      offeringId: 6,
      code: 'CS102',
      name_ar: 'برمجة شيئية',
      name_en: 'Object Oriented Programming',
      letter: 'B',
      predictedTotal: 82,
      risk: 'low',
      attendance: { attended: 8, totalSessions: 10, absentPct: 20, limitPct: 25 },
    }, {
      offeringId: 7,
      code: 'CS201',
      name_ar: 'هياكل بيانات',
      name_en: 'Data Structures',
      letter: 'C',
      predictedTotal: 71,
      risk: 'medium',
      attendance: { attended: 6, totalSessions: 10, absentPct: 40, limitPct: 25 },
    }],
    graduation: {
      creditsEarned: 11,
      creditsRequired: 174,
      remaining: 163,
      remainingTerms: 10,
      expectedDate: '2028-06-01',
    },
  },
  schedule: [
    { code: 'CS102', day: 'Sun', start: '09:00:00', end: '11:00:00', room: 'A2' },
    { code: 'CS201', day: 'Thu', start: '09:00:00', end: '12:00:00', room: 'A3' },
  ],
  published: [{ code: 'CS101', letter: 'A', total: 95, name_en: 'Intro', name_ar: 'مقدمة' }],
};

function intentOf(phrase) {
  return detectIntent(phrase).intent;
}

test('arabic letters and repeated characters normalize', () => {
  assert.equal(normalizeText('جــدولـي أإآ'), 'جدولي ا');
  assert.equal(normalizeText('غيااااب!!!'), 'غياب');
  assert.equal(normalizeText('  GadWaaal  '), 'gadwal');
});

test('egyptian, msa, english, and franco questions map to the right intent', () => {
  const cases = [
    ['جدولي انهاردة', 'schedule_today'],
    ['النهارده عندي ايه', 'schedule_today'],
    ['what do I have today', 'schedule_today'],
    ['gadwaly elnaharda', 'schedule_today'],
    ['بكرة عندي محاضرة؟', 'schedule_tomorrow'],
    ['bukra fe eh', 'schedule_tomorrow'],
    ['schedule tomorrow', 'schedule_tomorrow'],
    ['محاضرة الخميس', 'schedule_day'],
    ['khamis 3andy eh', 'schedule_day'],
    ['classes on thursday', 'schedule_day'],
    ['وريني الجدول', 'schedule'],
    ['eih el gadwal', 'schedule'],
    ['show my timetable', 'schedule'],
    ['ايه المواد اللي مسجلها', 'courses'],
    ['my courses', 'courses'],
    ['درجاتي ايه', 'grades'],
    ['daragaty eh', 'grades'],
    ['show my grades', 'grades'],
    ['درجة cs102', 'grades'],
    ['معدلي كام', 'gpa'],
    ['el mo3adal kam', 'gpa'],
    ['what is my gpa', 'gpa'],
    ['غياباتي كام', 'attendance'],
    ['فاضللي كام غياب', 'attendance'],
    ['ghiyab eh', 'attendance'],
    ['how many absences are left', 'attendance'],
    ['هسقط ولا لأ', 'predictions'],
    ['is cs201 a risk', 'predictions'],
    ['tawaq3 el daragat', 'predictions'],
    ['فاضللي كام ساعة عشان اتخرج', 'graduation'],
    ['how many hours until I graduate', 'graduation'],
    ['hatkhallas emta', 'graduation'],
    ['اهلا', 'greeting'],
    ['hello', 'greeting'],
    ['شكرا', 'thanks'],
    ['thanks', 'thanks'],
    ['ساعدني', 'help'],
    ['help', 'help'],
    ['امتى المحاضرة الجاية', 'next'],
    ['when is my next lecture', 'next'],
    ['نسبة الحضور كام', 'attendance_pct'],
    ['what is my attendance percentage', 'attendance_pct'],
    ['اسجل ايه الترم الجاي', 'recommend'],
    ['what courses should I register for', 'recommend'],
    ['how many credit hours remaining', 'graduation'],
    ['فاضللي كام ساعة', 'graduation'],
  ];
  for (const [phrase, intent] of cases) {
    assert.equal(intentOf(phrase), intent, phrase);
  }
});

test('fuzzy typos still reach the schedule and grades intents', () => {
  assert.equal(intentOf('gadwl bta3y'), 'schedule');
  assert.equal(intentOf('daragatty please'), 'grades');
  assert.equal(intentOf('ghyab kam'), 'attendance');
});

test('answers use the student record and offer another question when unsure', () => {
  const today = answerFromContext('جدولي النهاردة', context, now);
  assert.match(today.reply, /CS102/);
  assert.match(today.reply, /A2/);
  assert.doesNotMatch(today.reply, /CS201/);

  const thursday = answerFromContext('classes on thursday', context, now);
  assert.match(thursday.reply, /CS201/);
  assert.match(thursday.reply, /A3/);

  const friday = answerFromContext('جمعة عندي ايه', context, now);
  assert.match(friday.reply, /مفيش/);

  const course = answerFromContext('درجة هياكل', context, now);
  assert.match(course.reply, /CS201|C/);

  const published = answerFromContext('grade for intro', context, now);
  assert.match(published.reply, /CS101/);
  assert.match(published.reply, /A/);

  const absence = answerFromContext('فاضللي كام غياب في cs102', context, now);
  assert.match(absence.reply, /CS102/);
  assert.match(absence.reply, /left|فاضل/);

  const grad = answerFromContext('hatkhallas emta', context, now);
  assert.match(grad.reply, /163/);

  const unclear = answerFromContext('hmm xyz', context, now);
  assert.equal(unclear.intent, 'unknown');
  assert.ok(unclear.suggestions.length >= 3);
  assert.match(unclear.suggestions[0], /schedule|جدولي/i);
});
