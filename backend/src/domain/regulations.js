const { creditCap } = require('./registrationRules');

function askedHours(question) {
  const match = String(question || '').match(/(\d+(?:\.\d+)?)\s*(?:hours|hour|ساعات|ساعة|ساعه)/i);
  return match ? Number(match[1]) : null;
}

function excerpt(body, needle) {
  const text = String(body || '');
  const index = text.toLowerCase().indexOf(String(needle || '').toLowerCase());
  if (index < 0) return text.slice(0, 320);
  return text.slice(Math.max(0, index - 80), index + 220);
}

function answerQuestion({ question = '', limits = {}, student = {} } = {}) {
  const text = String(question).toLowerCase();
  const bands = limits.creditBands;
  if (/withdraw|انسحاب|اعتذار/.test(text)) {
    const excused = /excus|عذر|بعذر/.test(text);
    return {
      topic: 'withdrawal',
      excused,
      deadline: excused ? limits.excusedWithdrawalDeadline || null : limits.withdrawalDeadline || null,
      excerpt: excerpt(limits.body, excused ? 'excused' : 'withdrawal'),
    };
  }
  if (/hour|credit|ساعة|ساعه|ساعات|تسجيل|register|gpa|معدل/.test(text)) {
    const max = creditCap(student.gpa == null ? null : Number(student.gpa), bands);
    const asked = askedHours(question);
    return {
      topic: 'credits',
      max,
      min: limits.minCredits == null ? null : Number(limits.minCredits),
      gpa: student.gpa == null ? null : Number(student.gpa),
      asked,
      allowed: asked == null ? null : asked <= max,
      excerpt: excerpt(limits.body, 'credit'),
    };
  }
  return { topic: 'general', excerpt: excerpt(limits.body, ''), max: creditCap(student.gpa == null ? null : Number(student.gpa), bands) };
}

module.exports = { answerQuestion, askedHours };
