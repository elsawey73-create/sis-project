const test = require('node:test');
const assert = require('node:assert/strict');
const { simulateGpa, parseHypotheticals } = require('../src/services/chat/simulate');
const { selectTools, allowed } = require('../src/services/chat/selectTools');
const { executeTool } = require('../src/services/chat/tools');

test('a what-if GPA adds the chosen letters on top of earned hours', () => {
  const result = simulateGpa({
    earnedQuality: 30,
    earnedHours: 10,
    courses: [{ code: 'CS101', credits: 3, currentPoints: null }],
    picks: { CS101: 'B' },
  });
  assert.equal(result.cgpa, 3);
  assert.equal(result.hours, 13);
});

test('hypothetical letters are read in English and Arabic phrasing', () => {
  assert.deepEqual(parseHypotheticals('if I get B in CS101 and A in ENG101', ['CS101', 'ENG101']), { CS101: 'B', ENG101: 'A' });
  assert.equal(parseHypotheticals('لو جبت A في CS101', ['CS101']).CS101, 'A');
});

test('a greeting does not load the GPA card', () => {
  assert.deepEqual(selectTools('hi', 'student'), []);
  assert.deepEqual(selectTools('hello', 'student'), []);
  assert.deepEqual(selectTools('ازيك', 'student'), []);
});

test('rules pick the same tools the assistant renders', () => {
  assert.equal(selectTools('what courses should I register for', 'student')[0].name, 'recommend_courses');
  assert.equal(selectTools('what is my attendance percentage', 'student')[0].name, 'get_attendance');
  assert.equal(selectTools('if I get B in CS101 what is my GPA', 'student')[0].name, 'simulate_gpa');
  assert.equal(selectTools('build a study plan', 'student')[0].name, 'generate_study_plan');
  assert.equal(selectTools('show at-risk students in this course', 'instructor', { offeringId: 5 })[0].name, 'list_at_risk');
  assert.equal(selectTools('show at-risk students in this course', 'instructor', { offeringId: 5 })[0].args.offeringId, 5);
  assert.equal(selectTools('pending registrations', 'advisor')[0].name, 'pending_registrations');
});

test('a student cannot call an instructor tool', async () => {
  await assert.rejects(() => executeTool({ id: 1, role: 'student' }, 'list_at_risk', { offeringId: 5 }), /FORBIDDEN/);
  assert.equal(allowed('student', 'list_at_risk'), false);
  assert.equal(allowed('instructor', 'get_grades'), false);
});

test('a registration or reminder is not written until the student confirms', async () => {
  let queries = 0;
  const db = { async query() { queries += 1; return [[]]; } };
  const result = await executeTool({ id: 4, role: 'student' }, 'create_reminder', { message: 'Exam tomorrow' }, { db });
  assert.equal(result.blocks[0].type, 'confirm');
  assert.equal(result.blocks[0].tool, 'create_reminder');
  assert.equal(queries, 0);
});

test('an instructor cannot read at-risk students for another doctor course', async () => {
  const db = {
    async query() {
      return [[{ id: 5, instructor_id: 9, code: 'CS305', name_ar: 'قواعد', name_en: 'Database' }]];
    },
  };
  await assert.rejects(
    () => executeTool({ id: 2, role: 'instructor' }, 'list_at_risk', { offeringId: 5 }, { db }),
    /FORBIDDEN/
  );
});

test('an advisor cannot open a study plan for a student they do not advise', async () => {
  const db = { async query() { return [[]]; } };
  await assert.rejects(
    () => executeTool({ id: 3, role: 'advisor' }, 'student_plan', { studentId: 99 }, { db }),
    /FORBIDDEN/
  );
});
