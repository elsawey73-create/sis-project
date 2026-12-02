const test = require('node:test');
const assert = require('node:assert/strict');
const { simulateGpa, parseHypotheticals } = require('../src/services/chat/simulate');
const { selectTools, allowed } = require('../src/services/chat/selectTools');
const { executeTool } = require('../src/services/chat/tools');
const { decideMatch, extractLookupQuery, rankStudents } = require('../src/services/chat/lookup');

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
  assert.equal(selectTools('can I register 18 hours with my GPA', 'student')[0].name, 'check_credit_limit');
  assert.equal(selectTools('what is the excused withdrawal deadline', 'admin')[0].name, 'withdrawal_deadline');
  assert.equal(selectTools('what is the excused withdrawal deadline', 'student')[0].name, 'withdrawal_deadline');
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

test('staff name and id questions call the student lookup', () => {
  const arabic = selectTools('هاتلي بيانات Ahmed Amr Ibrahim', 'instructor');
  assert.equal(arabic[0].name, 'find_student');
  assert.equal(arabic[0].args.query, 'Ahmed Amr Ibrahim');
  assert.equal(selectTools('51910313', 'advisor')[0].name, 'find_student');
  assert.equal(selectTools('51910313', 'advisor')[0].args.query, '51910313');
  assert.equal(selectTools('احمد عمرو ابراهيم', 'admin')[0].name, 'find_student');
  assert.equal(selectTools('show at-risk students in this course', 'instructor', { offeringId: 5 })[0].name, 'list_at_risk');
  assert.equal(selectTools('51910313', 'student').length, 0);
  assert.equal(extractLookupQuery('show at-risk students'), null);
});

test('a name matches in Arabic or English, and several Ahmeds stay as choices', () => {
  const rows = [
    { id: 6, student_code: '51910313', full_name_en: 'Ahmed Amr Ibrahim Ahmed', full_name_ar: 'أحمد عمرو إبراهيم أحمد' },
    { id: 8, student_code: '20260001', full_name_en: 'Sara Hassan', full_name_ar: 'سارة حسن' },
    { id: 9, student_code: '20250002', full_name_en: 'Ahmed Mohamed', full_name_ar: 'أحمد محمد' },
  ];
  assert.equal(decideMatch(rankStudents('Ahmad Amr Ibrahim', rows)).row.student_code, '51910313');
  assert.equal(decideMatch(rankStudents('احمد عمرو', rows)).row.student_code, '51910313');
  assert.equal(decideMatch(rankStudents('51910313', rows)).row.id, 6);
  assert.equal(decideMatch(rankStudents('Ahmed', rows)).kind, 'many');
  assert.equal(decideMatch(rankStudents('Sara Hassan', rows)).row.student_code, '20260001');
});

test('lookup stays inside the caller scope and returns the profile in the user language', async () => {
  const seen = [];
  const db = {
    async query(sql) {
      const text = String(sql);
      seen.push(text);
      if (text.includes('FROM users')) {
        return [[{
          id: 6,
          student_code: '51910313',
          full_name_en: 'Ahmed Amr Ibrahim Ahmed',
          full_name_ar: 'أحمد عمرو إبراهيم أحمد',
          level: 4,
          department_en: 'Computer Engineering',
          department_ar: 'هندسة الحاسبات',
        }]];
      }
      if (text.includes('g.points')) {
        return [[{ enrollment_id: 1, course_id: 1, credit_hours: 3, points: 3.5, letter: 'A-', start_date: '2024-09-01' }]];
      }
      if (text.includes('attendance_sessions')) return [[{ code: 'CSE302', total: 10, attended: 8 }]];
      if (text.includes('FROM enrollments')) return [[{ code: 'CSE302', name_ar: 'خوارزميات', name_en: 'Algorithms', status: 'enrolled' }]];
      return [[]];
    },
  };
  const result = await executeTool(
    { id: 2, role: 'instructor' },
    'find_student',
    { query: 'Ahmed Amr Ibrahim', lang: 'ar' },
    { db }
  );
  assert.match(seen[0], /instructor_id/);
  assert.match(result.reply, /51910313/);
  assert.match(result.reply, /[\u0600-\u06FF]/);
  assert.equal(result.blocks.some((block) => block.type === 'kpis'), true);
  assert.equal(result.blocks.some((block) => block.type === 'attendance'), true);
  const advisorSql = [];
  await executeTool({ id: 4, role: 'advisor' }, 'find_student', { query: '51910313', lang: 'en' }, {
    db: {
      async query(sql) {
        advisorSql.push(String(sql));
        if (String(sql).includes('FROM users')) return [[]];
        return [[]];
      },
    },
  });
  assert.match(advisorSql[0], /advisor_id/);
  const adminSql = [];
  await executeTool({ id: 1, role: 'admin' }, 'find_student', { query: '51910313', lang: 'en' }, {
    db: {
      async query(sql) {
        adminSql.push(String(sql));
        return [[]];
      },
    },
  });
  assert.equal(/instructor_id|advisor_id/.test(adminSql[0]), false);
});

test('an advisor cannot open a study plan for a student they do not advise', async () => {
  const db = { async query() { return [[]]; } };
  await assert.rejects(
    () => executeTool({ id: 3, role: 'advisor' }, 'student_plan', { studentId: 99 }, { db }),
    /FORBIDDEN/
  );
});
