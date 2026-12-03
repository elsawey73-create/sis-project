const test = require('node:test');
const assert = require('node:assert/strict');
const { decideAdd, decideDrop, creditCap, isOpen, overlaps } = require('../src/domain/registrationRules');
const { letterFromScale, totalFromComponents, cumulativeGpa, termGpa, weightsValid } = require('../src/domain/gpaPolicy');
const { gradeFromTotal } = require('../src/services/gpa');
const { auditPlan } = require('../src/domain/degreeAudit');
const { buildSchedules } = require('../src/domain/scheduleBuilder');
const { offerNext, offerStillValid, swapAllowed } = require('../src/domain/waitlist');
const { signTranscript, verifyTranscript } = require('../src/domain/transcriptVerify');
const { riskScore } = require('../src/domain/earlyWarning');
const { readiness } = require('../src/domain/skillPassport');
const { roomHeatmap } = require('../src/domain/heatmap');
const { answerQuestion } = require('../src/domain/regulations');
const { qualificationDecision, nextStudentCode } = require('../src/domain/admissions');
const { priceInvoice, ledgerHold } = require('../src/domain/billing');
const { deprivation } = require('../src/domain/deprivation');
const { projectWhatIf } = require('../src/domain/whatIf');

const bands = [
  { minGpa: null, max: 18 },
  { minGpa: 0, max: 14 },
  { minGpa: 2, max: 18 },
  { minGpa: 3, max: 21 },
];

const baseAdd = {
  windowOpen: true,
  already: null,
  sameCourse: false,
  passed: false,
  prereqMissing: [],
  coreqMissing: [],
  seats: 1,
  capacity: 30,
  meetings: [{ day: 'Sun', start: '09:00', end: '11:00' }],
  myMeetings: [],
  currentCredits: 12,
  courseCredits: 3,
  maxCredits: 18,
  minCredits: 12,
};

test('credit cap follows the GPA bands and the legacy scale', () => {
  assert.equal(creditCap(null, bands), 18);
  assert.equal(creditCap(1.9, bands), 14);
  assert.equal(creditCap(2, bands), 18);
  assert.equal(creditCap(3.2, bands), 21);
  assert.equal(creditCap(null, null), 18);
  assert.equal(creditCap(1.5, null), 14);
  assert.equal(creditCap(3, null), 21);
});

test('add is rejected for a closed window, a hold, missing requisites, conflicts, and the cap', () => {
  assert.equal(isOpen('2026-10-01', '2026-09-01', '2026-10-15'), true);
  assert.equal(isOpen('2026-11-01', '2026-09-01', '2026-10-15'), false);
  assert.equal(decideAdd({ ...baseAdd, windowOpen: false }).code, 'REGISTRATION_CLOSED');
  assert.equal(decideAdd({ ...baseAdd, hold: { blocksRegistration: true, reason: 'fees' } }).code, 'FINANCIAL_HOLD');
  assert.equal(decideAdd({ ...baseAdd, prereqMissing: ['CS101'] }).code, 'PREREQ_NOT_MET');
  assert.equal(decideAdd({ ...baseAdd, coreqMissing: ['CS102L'] }).code, 'COREQ_NOT_MET');
  assert.equal(overlaps({ day: 'Sun', start: '09:00', end: '11:00' }, { day: 'Sun', start: '10:00', end: '12:00' }), true);
  assert.equal(decideAdd({
    ...baseAdd,
    myMeetings: [{ day: 'Sun', start: '10:00', end: '12:00', code: 'MTH101' }],
  }).code, 'TIME_CONFLICT');
  const over = decideAdd({ ...baseAdd, currentCredits: 16, courseCredits: 3, maxCredits: 18 });
  assert.equal(over.code, 'CREDIT_LIMIT');
  assert.deepEqual(over.details, { max: 18, current: 16 });
  assert.equal(decideAdd({ ...baseAdd, seats: 30, capacity: 30, offeredSeat: true }).ok, true);
  assert.equal(decideAdd({ ...baseAdd, seats: 30, capacity: 30 }).code, 'SECTION_FULL');
  const added = decideAdd(baseAdd);
  assert.equal(added.ok, true);
  assert.equal(added.details.creditsAfter, 15);
});

test('drop stays inside the window and cannot fall under the minimum once it was met', () => {
  assert.equal(decideDrop({ windowOpen: false, status: 'enrolled', currentCredits: 15, courseCredits: 3, minCredits: 12 }).code, 'REGISTRATION_CLOSED');
  assert.equal(decideDrop({ windowOpen: true, status: 'completed', currentCredits: 15, courseCredits: 3, minCredits: 12 }).code, 'NOT_ENROLLED');
  const under = decideDrop({ windowOpen: true, status: 'enrolled', currentCredits: 15, courseCredits: 6, minCredits: 12 });
  assert.equal(under.code, 'UNDER_MIN');
  assert.equal(under.details.current, 9);
  assert.equal(decideDrop({ windowOpen: true, status: 'enrolled', currentCredits: 9, courseCredits: 3, minCredits: 12 }).ok, true);
  assert.equal(decideDrop({ windowOpen: true, status: 'enrolled', currentCredits: 3, courseCredits: 3, minCredits: 12 }).ok, true);
});

test('the default letter scale matches published grades, and weights must sum to 100', () => {
  const scale = [
    [97, 'A+', 4], [93, 'A', 4], [89, 'A-', 3.7],
    [84, 'B+', 3.3], [80, 'B', 3], [76, 'B-', 2.7],
    [73, 'C+', 2.3], [70, 'C', 2], [67, 'C-', 1.7],
    [64, 'D+', 1.3], [60, 'D', 1], [0, 'F', 0],
  ];
  for (const total of [100, 95, 90, 85, 70, 59, 0]) {
    assert.deepEqual(letterFromScale(total, scale), gradeFromTotal(total));
  }
  assert.equal(weightsValid({ coursework: 40, midterm: 0, practical: 0, final_exam: 60 }), true);
  assert.equal(weightsValid({ coursework: 40, final_exam: 50 }), false);
  assert.equal(totalFromComponents({ coursework: 30, final_exam: null }, { coursework: 40, final_exam: 60 }), null);
  assert.equal(totalFromComponents({ coursework: 32, final_exam: 50 }, { coursework: 40, midterm: 0, practical: 0, final_exam: 60 }), 82);
});

test('retake policy replaces or averages, while term GPA keeps each attempt', () => {
  const rows = [
    { course_id: 1, credit_hours: 3, points: 1, letter: 'D', enrollment_id: 1, start_date: '2026-02-01' },
    { course_id: 1, credit_hours: 3, points: 3, letter: 'B', enrollment_id: 2, start_date: '2026-09-01' },
    { course_id: 2, credit_hours: 2, points: 4, letter: 'A', enrollment_id: 3, start_date: '2026-02-01' },
  ];
  const replaced = cumulativeGpa(rows, 'replace');
  assert.equal(replaced.cgpa, 3.4);
  assert.equal(replaced.credits_attempted, 5);
  const averaged = cumulativeGpa(rows, 'average');
  assert.equal(averaged.cgpa, 2.8);
  assert.equal(averaged.credits_earned, 5);
  const firstTerm = termGpa([rows[0], rows[2]]);
  assert.equal(firstTerm.gpa, 2.2);
  assert.equal(termGpa([rows[1]]).gpa, 3);
});

test('degree audit splits required courses, electives, and the project', () => {
  const requirements = [
    { kind: 'required', courseId: 1, code: 'CS101', credits: 3 },
    { kind: 'required', courseId: 2, code: 'CS102', credits: 3 },
    { kind: 'elective', courseId: 3, code: 'IS101', credits: 3, group: 'general', minCredits: 3 },
    { kind: 'elective', courseId: 4, code: 'IS210', credits: 3, group: 'general', minCredits: 3 },
    { kind: 'project', courseId: 5, code: 'CS499', credits: 3 },
  ];
  const plan = auditPlan({ requirements, passedIds: [1, 3], inProgressIds: [2], creditsPerTerm: 15 });
  assert.equal(plan.required.find((row) => row.code === 'CS102').status, 'in_progress');
  assert.equal(plan.project[0].status, 'remaining');
  assert.equal(plan.electives[0].satisfied, true);
  assert.equal(plan.earnedCredits, 6);
  assert.equal(plan.requiredCredits, 12);
  assert.equal(plan.remainingCredits, 6);
  assert.equal(plan.canGraduate, false);
  assert.equal(plan.percent, 50);
});

test('the schedule builder drops conflicts and a blocked day, then ranks the rest', () => {
  const courses = [
    {
      courseId: 1, code: 'CS102', credits: 3,
      sections: [
        { offeringId: 11, section: '1', meetings: [{ day: 'Sun', start: '09:00', end: '11:00' }] },
        { offeringId: 12, section: '2', meetings: [{ day: 'Tue', start: '14:00', end: '16:00' }] },
      ],
    },
    {
      courseId: 2, code: 'MTH102', credits: 3,
      sections: [
        { offeringId: 21, section: '1', meetings: [{ day: 'Sun', start: '10:00', end: '12:00' }] },
        { offeringId: 22, section: '2', meetings: [{ day: 'Thu', start: '09:00', end: '11:00' }] },
      ],
    },
  ];
  const ranked = buildSchedules({ courses, preferences: { noBefore: '11:00', freeDay: 'Thu', maxGapMinutes: 60 } });
  assert.equal(ranked.length, 1);
  assert.deepEqual(ranked[0].sections.map((row) => row.offeringId).sort(), [12, 21]);
  assert.ok(ranked[0].reasons.some((reason) => reason.code === 'early'));
  const open = buildSchedules({ courses, preferences: { noBefore: '08:00', maxGapMinutes: 180 } });
  assert.ok(open.length >= 2);
  assert.ok(open[0].score >= open[open.length - 1].score);
});

test('a freed seat is offered to the next waiting student for a limited time', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const queue = [
    { id: 1, studentId: 9, position: 1, status: 'offered', expiresAt: '2026-12-02T09:00:00Z' },
    { id: 2, studentId: 4, position: 2, status: 'waiting' },
    { id: 3, studentId: 5, position: 3, status: 'waiting' },
  ];
  const next = offerNext({ queue, now, offerHours: 24, seatsAvailable: 0 });
  assert.equal(next.action, 'offer');
  assert.equal(next.studentId, 4);
  assert.equal(next.expiresAt.toISOString(), '2026-12-03T10:00:00.000Z');
  const kept = offerNext({
    queue: [{ id: 7, studentId: 4, position: 1, status: 'offered', expiresAt: '2026-12-03T10:00:00Z' }],
    now,
    seatsAvailable: 1,
  });
  assert.equal(kept.action, 'keep');
  assert.equal(offerStillValid(kept.offer, now), true);
  assert.equal(offerStillValid(queue[0], now), false);
  assert.equal(swapAllowed({
    left: { studentId: 1, courseId: 8, offeringId: 3, status: 'enrolled' },
    right: { studentId: 2, courseId: 8, offeringId: 4, status: 'enrolled' },
  }).ok, true);
  assert.equal(swapAllowed({
    left: { studentId: 1, courseId: 8, offeringId: 3, status: 'enrolled' },
    right: { studentId: 2, courseId: 9, offeringId: 4, status: 'enrolled' },
  }).code, 'DIFFERENT_COURSE');
});

test('a transcript signature fails when the payload changes', () => {
  const payload = { serial: 'ACU-1', student: '20250001', cgpa: 3.4, courses: [{ code: 'CS101', letter: 'A' }] };
  const signed = signTranscript(payload, 'secret');
  assert.equal(verifyTranscript(payload, signed.hash, signed.signature, 'secret'), true);
  assert.equal(verifyTranscript({ ...payload, cgpa: 4 }, signed.hash, signed.signature, 'secret'), false);
  assert.equal(verifyTranscript(payload, signed.hash, signed.signature, 'other'), false);
});

test('early warning, skills, billing, admissions, and deprivation stay deterministic', () => {
  const risk = riskScore({ absencePct: 30, priorAbsencePct: 10, midtermPct: 40, gpa: 1.8, priorGpa: 2.4 });
  assert.equal(risk.level, 'high');
  assert.equal(risk.notify, true);
  assert.ok(risk.reasons.includes('attendance_drop'));
  const tracks = readiness([{
    code: 'SE',
    name_en: 'Software',
    skills: [{ code: 'prog', weight: 2, earned: 1 }, { code: 'db', weight: 2, earned: 0.5 }],
  }]);
  assert.equal(tracks[0].percent, 75);
  const bill = priceInvoice({
    credits: 5,
    plan: { mode: 'per_credit', amount: 1000 },
    scholarships: [{ kind: 'percent', value: 10, active: true }],
  });
  assert.deepEqual(bill, { gross: 5000, discount: 500, net: 4500 });
  assert.equal(ledgerHold({ net: 4500, paid: 1000, threshold: 0, hideResults: true }).hidesResults, true);
  assert.equal(priceInvoice({ credits: 12, plan: { mode: 'flat', amount: 8000 } }).net, 8000);
  assert.equal(qualificationDecision({ score: 70, documents: ['id', 'certificate'] }).ok, true);
  assert.equal(qualificationDecision({ score: 50, documents: ['id'] }).code, 'QUALIFICATION_FAILED');
  assert.equal(nextStudentCode(2026, ['20250001', '20260007', '20260012']), '20260013');
  const absent = deprivation({ attended: 1, total: 4, warnPct: 15, deprivePct: 25 });
  assert.equal(absent.deprived, true);
  assert.equal(absent.warning, false);
  assert.equal(deprivation({ attended: 8, total: 10, warnPct: 15, deprivePct: 25 }).warning, true);
});

test('what-if withdrawal and a new program move the GPA and the graduation date', () => {
  const stayed = projectWhatIf({
    earnedQuality: 30,
    earnedHours: 10,
    earnedCredits: 10,
    inProgress: [{ code: 'CS102', credits: 3, points: 4 }, { code: 'MTH102', credits: 3, points: 2 }],
    requiredCredits: 36,
    creditsPerTerm: 15,
    fromDate: '2026-12-02',
  });
  assert.equal(stayed.cgpa, 3);
  assert.equal(stayed.projectedEarned, 16);
  const left = projectWhatIf({
    earnedQuality: 30,
    earnedHours: 10,
    earnedCredits: 10,
    inProgress: [{ code: 'CS102', credits: 3, points: 4 }, { code: 'MTH102', credits: 3, points: 2 }],
    withdraw: ['MTH102'],
    requiredCredits: 48,
    creditsPerTerm: 15,
    fromDate: '2026-12-02',
  });
  assert.equal(left.cgpa, 3.23);
  assert.equal(left.projectedEarned, 13);
  assert.ok(left.remainingCredits > stayed.remainingCredits);
  assert.ok(left.graduationDate > stayed.graduationDate);
});

test('room heatmap marks empty rooms and suggests a move off a busy one', () => {
  const map = roomHeatmap({
    rooms: [{ id: 1, code: 'A1' }, { id: 2, code: 'B1' }],
    meetings: [
      { roomId: 1, day: 'Sun', start: '09:00', end: '13:00' },
      { roomId: 1, day: 'Mon', start: '09:00', end: '13:00' },
      { roomId: 1, day: 'Tue', start: '09:00', end: '13:00' },
      { roomId: 1, day: 'Wed', start: '09:00', end: '13:00' },
    ],
    days: ['Sun', 'Mon', 'Tue', 'Wed'],
    startHour: 9,
    endHour: 13,
  });
  assert.equal(map.rooms.find((room) => room.code === 'B1').underused, true);
  assert.ok(map.suggestions.some((item) => item.from === 'A1' && item.to === 'B1'));
  assert.equal(map.peak.used > 0, true);
});

test('regulation answers use the student GPA and the stored deadlines', () => {
  const limits = {
    creditBands: bands,
    minCredits: 12,
    withdrawalDeadline: '2026-11-15',
    excusedWithdrawalDeadline: '2026-12-01',
    body: 'Credit hour limits depend on GPA. Excused withdrawal ends later than a normal withdrawal.',
  };
  const hours = answerQuestion({ question: 'Can I register 18 hours with my GPA?', limits, student: { gpa: 1.5 } });
  assert.equal(hours.topic, 'credits');
  assert.equal(hours.max, 14);
  assert.equal(hours.allowed, false);
  const deadline = answerQuestion({ question: 'What is the excused withdrawal deadline?', limits, student: { gpa: 3 } });
  assert.equal(deadline.topic, 'withdrawal');
  assert.equal(deadline.deadline, '2026-12-01');
  assert.match(deadline.excerpt, /Excused withdrawal/);
});
