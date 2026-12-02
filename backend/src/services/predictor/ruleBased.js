// Rule-based academic predictions. predictFromSnapshot is the only function
// routes should call. A later model can replace this file and keep the same
// input and output shape.
const { gradeFromTotal, maxes } = require('../gpa');

const GRADUATION_HOURS = 174;
const TERM_MONTHS = 4;
const COMPONENTS = ['coursework', 'midterm', 'practical', 'final_exam'];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function knownRate(marks, limits) {
  let earned = 0;
  let possible = 0;
  for (const key of COMPONENTS) {
    const cap = Number(limits[key]) || 0;
    if (!cap || marks[key] == null || marks[key] === '') continue;
    earned += Number(marks[key]);
    possible += cap;
  }
  return possible > 0 ? earned / possible : null;
}

function historyRate(cgpa) {
  const n = Number(cgpa);
  if (!Number.isFinite(n)) return null;
  return Math.min(0.95, Math.max(0.5, n / 4));
}

function predictCourse(course, cgpa) {
  const limits = maxes(course.hasPractical);
  const marks = course.marks || {};
  const observed = knownRate(marks, limits);
  const history = historyRate(cgpa);
  let rate = observed == null ? (history == null ? 0.7 : history) : observed;
  if (observed != null && history != null) rate = observed * 0.7 + history * 0.3;
  if (course.quizScore != null && Number.isFinite(Number(course.quizScore))) {
    rate = rate * 0.75 + (Number(course.quizScore) / 100) * 0.25;
    if (Number(course.quizScore) < 50) reasons.push('low_quizzes');
  }
  if (course.assignmentScore != null && Number.isFinite(Number(course.assignmentScore))) {
    rate = rate * 0.8 + (Number(course.assignmentScore) / 100) * 0.2;
    if (Number(course.assignmentScore) < 50) reasons.push('low_assignments');
  }

  const reasons = [];
  const attendance = course.attendance || { totalSessions: 0, absentPct: 0, limitPct: 25 };
  if (attendance.totalSessions > 0 && attendance.absentPct > attendance.limitPct) {
    rate -= 0.15;
    reasons.push('exceeded_absence_limit');
  } else if (attendance.totalSessions > 0 && attendance.absentPct >= attendance.limitPct * 0.8) {
    rate -= 0.08;
    reasons.push('near_absence_limit');
  }
  rate = Math.max(0, Math.min(1, rate));

  let projected = 0;
  let knownWeight = 0;
  let totalWeight = 0;
  for (const key of COMPONENTS) {
    const cap = Number(limits[key]) || 0;
    if (!cap) continue;
    totalWeight += cap;
    if (marks[key] == null || marks[key] === '') projected += rate * cap;
    else {
      projected += Number(marks[key]);
      knownWeight += cap;
    }
  }
  projected = round1(Math.max(0, Math.min(100, projected)));
  const graded = gradeFromTotal(projected);
  const coverage = totalWeight ? knownWeight / totalWeight : 0;

  if (limits.coursework && marks.coursework != null && Number(marks.coursework) / limits.coursework < 0.5) {
    reasons.push('low_coursework');
  }
  if (limits.midterm && marks.midterm != null && Number(marks.midterm) / limits.midterm < 0.5) {
    reasons.push('low_midterm');
  }
  if (observed == null) reasons.push('no_marks');
  if (projected < 60) reasons.push('low_projected');

  let risk = 'low';
  if (projected < 60 || reasons.includes('exceeded_absence_limit')) risk = 'high';
  else if (projected < 70 || reasons.includes('near_absence_limit') || reasons.includes('low_coursework') || reasons.includes('low_quizzes') || reasons.includes('low_assignments')) risk = 'medium';

  let confidence = 'low';
  if (coverage >= 0.5 && attendance.totalSessions > 0) confidence = 'high';
  else if (coverage >= 0.2 || attendance.totalSessions > 0 || history != null) confidence = 'medium';

  return {
    offeringId: course.offeringId,
    enrollmentId: course.enrollmentId,
    code: course.code,
    name_ar: course.name_ar,
    name_en: course.name_en,
    creditHours: Number(course.creditHours) || 0,
    predictedTotal: projected,
    letter: graded.letter,
    points: graded.points,
    confidence,
    risk,
    reasons,
    attendance: {
      absentPct: attendance.absentPct,
      limitPct: attendance.limitPct,
      attended: attendance.attended || 0,
      totalSessions: attendance.totalSessions || 0,
    },
  };
}

function predictGraduation(snapshot) {
  const earned = Math.max(0, Number(snapshot.creditsEarned) || 0);
  const remaining = round1(Math.max(0, GRADUATION_HOURS - earned));
  const loads = [];
  if (snapshot.priorTermCount > 0 && snapshot.priorTermCredits > 0) {
    loads.push(snapshot.priorTermCredits / snapshot.priorTermCount);
  }
  if (snapshot.currentCredits > 0) loads.push(Number(snapshot.currentCredits));
  const average = loads.length ? loads.reduce((sum, n) => sum + n, 0) / loads.length : 18;
  const averageLoad = round1(Math.max(6, Math.min(21, average)));
  const remainingTerms = remaining === 0 ? 0 : Math.ceil(remaining / averageLoad);
  const start = snapshot.termEnd ? new Date(snapshot.termEnd) : new Date();
  const expected = new Date(start.getTime());
  expected.setMonth(expected.getMonth() + remainingTerms * TERM_MONTHS);
  const iso = Number.isNaN(expected.getTime()) ? null : expected.toISOString().slice(0, 10);
  return {
    creditsEarned: round1(earned),
    creditsRequired: GRADUATION_HOURS,
    remaining,
    averageLoad,
    remainingTerms,
    expectedDate: iso,
  };
}

function predictFromSnapshot(snapshot) {
  const courses = (snapshot.courses || []).map((course) => predictCourse(course, snapshot.cgpa));
  return {
    provider: 'rules',
    cgpa: snapshot.cgpa,
    courses,
    graduation: predictGraduation(snapshot),
  };
}

module.exports = { predictFromSnapshot, GRADUATION_HOURS };
