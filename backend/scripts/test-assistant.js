const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/config/db');
const { simulateGpa, parseHypotheticals } = require('../src/services/chat/simulate');
const { selectTools, allowed } = require('../src/services/chat/selectTools');
const { executeTool } = require('../src/services/chat/tools');
const { decideMatch, extractLookupQuery, rankStudents } = require('../src/services/chat/lookup');
const { answerActor } = require('../src/services/chat');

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

function llmMessage({ text = '', calls = [] } = {}) {
  return {
    ok: true,
    status: 200,
    async text() {
      return JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: text,
            tool_calls: calls.map((call, index) => ({
              id: `call_${index}`,
              type: 'function',
              function: { name: call.name, arguments: JSON.stringify(call.args || {}) },
            })),
          },
        }],
      });
    },
  };
}

function assistantQuery(sql) {
  const text = String(sql);
  if (/chat_usage|assistant_usage/i.test(text)) throw new Error('chat usage counter is disabled');
  if (/INSERT/i.test(text)) return [{ insertId: 11, affectedRows: 1 }];
  if (/message_count/i.test(text)) return [[{ message_count: 1 }]];
  if (/preferred_lang/i.test(text)) return [[{ preferred_lang: 'ar' }]];
  if (/setting_value/i.test(text)) return [[{ setting_value: '25' }]];
  if (/FROM regulations/i.test(text)) return [[]];
  if (/FROM users/i.test(text) && /students/i.test(text)) {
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
  if (/g\.points|grades g/i.test(text)) {
    return [[{ enrollment_id: 1, course_id: 1, credit_hours: 3, points: 3, letter: 'B', start_date: '2024-09-01' }]];
  }
  if (/attendance_sessions/i.test(text)) return [[{ code: 'CSE302', total: 10, attended: 8 }]];
  if (/offering_meetings/i.test(text)) {
    return [[{
      code: 'CS102',
      name_ar: 'برمجة',
      name_en: 'Programming',
      day: 'Sun',
      start: '09:00:00',
      end: '11:00:00',
      room: 'A2',
      building: 'Main',
      offering_id: 6,
    }]];
  }
  if (/g\.coursework|absence_limit_pct/i.test(text)) return [[]];
  if (/FROM enrollments/i.test(text)) {
    return [[{ code: 'CSE302', name_ar: 'خوارزميات', name_en: 'Algorithms', status: 'enrolled' }]];
  }
  return [[]];
}

test('model text is kept with tool cards, and rules run only when the model fails', async () => {
  const originalQuery = db.query;
  const originalFetch = global.fetch;
  const previousKey = process.env.LLM_API_KEY;
  const previousModel = process.env.LLM_MODEL;
  const errors = [];
  const originalError = console.error;
  const inserts = [];
  db.query = async (sql, params) => {
    if (/INSERT INTO/i.test(String(sql))) inserts.push(params);
    return assistantQuery(sql);
  };
  console.error = (...args) => errors.push(args.map((part) => String(part)).join(' '));
  process.env.LLM_API_KEY = 'secret-llm-key-do-not-log';
  process.env.LLM_MODEL = 'gpt-4o-mini';
  const explanation = 'نظام الإنذارات المبكرة يتابع الغياب والمعدل وينبه المرشد قبل الحرمان.';
  try {
    global.fetch = async () => llmMessage({ text: explanation, calls: [] });
    const explained = await answerActor({ id: 4, role: 'student' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(explained.engine, 'llm');
    assert.equal(explained.provider, 'llm');
    assert.equal(explained.fallbackReason, undefined);
    assert.equal(explained.degraded, undefined);
    assert.equal(explained.remaining, undefined);
    assert.equal(explained.limit, undefined);
    assert.equal(explained.used, undefined);
    assert.equal(explained.reply, explanation);
    assert.equal(explained.blocks.length, 0);

    global.fetch = async () => llmMessage({
      text: explanation,
      calls: [{ name: 'get_schedule', args: {} }],
    });
    const withTool = await answerActor({ id: 4, role: 'student' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(withTool.engine, 'llm');
    assert.equal(withTool.fallbackReason, undefined);
    assert.equal(withTool.reply, explanation);
    assert.equal(withTool.blocks.some((block) => block.type === 'lecture' && block.code === 'CS102'), true);

    const profile = 'أحمد عمرو إبراهيم طالب في هندسة الحاسبات، وهذا ملخص سجله.';
    global.fetch = async () => llmMessage({
      text: profile,
      calls: [{ name: 'find_student', args: { query: 'Ahmed Amr Ibrahim' } }],
    });
    const looked = await answerActor({ id: 2, role: 'instructor' }, 'هاتلي بيانات Ahmed Amr Ibrahim', { lang: 'ar' });
    assert.equal(looked.engine, 'llm');
    assert.equal(looked.reply, profile);
    assert.equal(looked.reply.includes('51910313'), false);
    assert.equal(looked.blocks.some((block) => block.type === 'kpis'), true);
    assert.equal(looked.blocks.some((block) => block.type === 'courses'), true);

    global.fetch = async () => llmMessage({
      text: '',
      calls: [{ name: 'find_student', args: { query: 'Ahmed Amr Ibrahim' } }],
    });
    const canned = await answerActor({ id: 2, role: 'instructor' }, 'هاتلي بيانات Ahmed Amr Ibrahim', { lang: 'ar' });
    assert.equal(canned.engine, 'llm');
    assert.match(canned.reply, /51910313/);
    assert.equal(canned.blocks.some((block) => block.type === 'kpis'), true);

    global.fetch = async () => llmMessage({
      text: 'أقدر أشرح نظام الإنذارات من غير ما أفتح ملف طالب.',
      calls: [{ name: 'regulation_lookup', args: {} }],
    });
    const otherTool = await answerActor({ id: 2, role: 'instructor' }, 'هاتلي بيانات Ahmed Amr Ibrahim', { lang: 'ar' });
    assert.match(otherTool.reply, /نظام الإنذارات/);
    assert.equal(otherTool.reply.includes('51910313'), false);
    assert.equal(otherTool.reply.includes('لا توجد لائحة'), false);
    assert.equal(otherTool.blocks.some((block) => block.type === 'kpis'), false);

    global.fetch = async () => llmMessage({ text: 'لقيت أحمد عمرو وهذا ملخص بياناته من السجل.', calls: [] });
    const injected = await answerActor({ id: 2, role: 'instructor' }, 'هاتلي بيانات Ahmed Amr Ibrahim', { lang: 'ar' });
    assert.equal(injected.engine, 'llm');
    assert.match(injected.reply, /لقيت أحمد عمرو/);
    assert.equal(injected.reply.includes('51910313'), false);
    assert.equal(injected.blocks.some((block) => block.type === 'kpis'), true);

    global.fetch = async () => llmMessage({ text: 'من فضلك أرسل الرقم الجامعي للطالب.', calls: [] });
    const asked = await answerActor({ id: 2, role: 'instructor' }, 'هاتلي بيانات Ahmed Amr Ibrahim', { lang: 'ar' });
    assert.equal(asked.engine, 'llm');
    assert.equal(asked.reply.includes('الرقم الجامعي'), false);
    assert.match(asked.reply, /51910313/);
    assert.equal(asked.blocks.some((block) => block.type === 'kpis'), true);

    global.fetch = async () => ({ ok: false, status: 503, text: async () => '{"error":"down"}' });
    const failed = await answerActor({ id: 1, role: 'admin' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(failed.engine, 'llm');
    assert.equal(failed.provider, 'llm');
    assert.equal(failed.degraded, true);
    assert.equal(failed.fallbackReason, 'http_503');
    assert.equal(failed.remaining, undefined);
    assert.match(failed.reply, /أقدر أساعدك/);
    assert.equal(errors.some((line) => line === 'LLM fallback status=503 fallbackReason=http_503 model=gpt-4o-mini'), true);
    const degradedPayload = inserts.map((params) => String(params?.[3] || '')).find((payload) => payload.includes('"degraded":true'));
    assert.match(degradedPayload, /"engine":"llm"/);

    global.fetch = async () => ({ ok: false, status: 401, text: async () => '{"error":"unauthorized"}' });
    const denied = await answerActor({ id: 1, role: 'admin' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(denied.engine, 'rules');
    assert.equal(denied.provider, 'rules');
    assert.equal(denied.degraded, undefined);
    assert.equal(denied.fallbackReason, 'http_401');

    global.fetch = async () => llmMessage({ text: '', calls: [] });
    const empty = await answerActor({ id: 1, role: 'admin' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(empty.engine, 'rules');
    assert.equal(empty.fallbackReason, 'empty');
    assert.match(empty.reply, /أقدر أساعدك/);
    assert.equal(empty.reply.includes(explanation), false);

    delete process.env.LLM_API_KEY;
    const noKey = await answerActor({ id: 1, role: 'admin' }, 'اشرحلي نظام الإنذارات المبكرة', { lang: 'ar' });
    assert.equal(noKey.engine, 'rules');
    assert.equal(noKey.fallbackReason, 'no_key');
    assert.equal(errors.filter((line) => line.includes('LLM_API_KEY not set; assistant runs in Basic mode')).length, 1);
    assert.equal(errors.some((line) => line.includes('secret-llm-key-do-not-log')), false);
  } finally {
    db.query = originalQuery;
    global.fetch = originalFetch;
    console.error = originalError;
    if (previousKey == null) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = previousKey;
    if (previousModel == null) delete process.env.LLM_MODEL;
    else process.env.LLM_MODEL = previousModel;
  }
});
