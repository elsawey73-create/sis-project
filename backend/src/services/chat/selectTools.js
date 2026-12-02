const { detectIntent, normalizeText } = require('./rules');
const { extractLookupQuery } = require('./lookup');

const ALLOWED = {
  student: [
    'get_profile', 'get_grades', 'get_attendance', 'get_schedule', 'get_exams',
    'get_predictions', 'recommend_courses', 'simulate_gpa', 'check_credit_limit',
    'withdrawal_deadline', 'regulation_lookup', 'create_registration_request',
    'create_reminder', 'generate_study_plan',
  ],
  instructor: ['list_courses', 'list_at_risk', 'attendance_summary', 'find_student', 'check_credit_limit', 'withdrawal_deadline', 'regulation_lookup'],
  advisor: ['list_assigned', 'students_needing_warnings', 'pending_registrations', 'student_plan', 'find_student', 'check_credit_limit', 'withdrawal_deadline', 'regulation_lookup'],
  admin: ['find_student', 'check_credit_limit', 'withdrawal_deadline', 'regulation_lookup'],
  affairs: ['find_student', 'check_credit_limit', 'withdrawal_deadline', 'regulation_lookup'],
  management: ['check_credit_limit', 'withdrawal_deadline', 'regulation_lookup'],
};

const STUDENT_INTENT = {
  gpa: 'get_profile',
  graduation: 'get_profile',
  grades: 'get_grades',
  attendance: 'get_attendance',
  attendance_pct: 'get_attendance',
  schedule: 'get_schedule',
  schedule_today: 'get_schedule',
  schedule_tomorrow: 'get_schedule',
  schedule_day: 'get_schedule',
  next: 'get_schedule',
  predictions: 'get_predictions',
  recommend: 'recommend_courses',
  courses: 'get_predictions',
};

function allowed(role, name) {
  return (ALLOWED[role] || []).includes(name);
}

function regulationTool(message) {
  const text = normalizeText(message);
  if (/withdraw|انسحاب|اعتذار/.test(text)) return { name: 'withdrawal_deadline', args: { message } };
  if (/\d+\s*(?:hours|hour|ساعات|ساعه)|credit limit|الحد الاقصي|اقدر اسجل|أقدر أسجل|can i register/.test(text)) {
    return { name: 'check_credit_limit', args: { message } };
  }
  if (/regulation|اللائحه/.test(text)) return { name: 'regulation_lookup', args: { message } };
  return null;
}

function selectTools(message, role = 'student', page = {}) {
  const text = normalizeText(message);
  if (['instructor', 'advisor', 'admin', 'affairs'].includes(role)) {
    const query = extractLookupQuery(message);
    if (query) return [{ name: 'find_student', args: { query } }];
  }
  const regulation = regulationTool(message);
  if (regulation && allowed(role, regulation.name)) return [regulation];
  if (role === 'admin' || role === 'affairs' || role === 'management') return [];
  if (role === 'instructor') {
    const offeringId = page.offeringId || null;
    if (/at risk|atrisk|خطر|معرض/.test(text)) return [{ name: 'list_at_risk', args: { offeringId } }];
    if (/attendance|حضور|غياب|session|حصه|حصة/.test(text)) return [{ name: 'attendance_summary', args: { offeringId } }];
    return [{ name: 'list_courses', args: {} }];
  }
  if (role === 'advisor') {
    if (/pending|registr|تسجيل|موافق/.test(text)) return [{ name: 'pending_registrations', args: {} }];
    if (/warn|انذار|إنذار|struggl|خطر|gpa/.test(text)) return [{ name: 'students_needing_warnings', args: {} }];
    if (page.studentId) return [{ name: 'student_plan', args: { studentId: Number(page.studentId) } }];
    return [{ name: 'list_assigned', args: {} }];
  }
  if (/if i get|what if|لو جبت|لو اخد|لو أخد|simulate|محاك/.test(text)) {
    return [{ name: 'simulate_gpa', args: { message } }];
  }
  if (/study plan|weekly plan|خطة مذاكر|مذاكره|مذاكرة/.test(text)) {
    return [{ name: 'generate_study_plan', args: {} }];
  }
  if (/remind|فكرني|reminder|نبه|نبّه/.test(text)) {
    return [{ name: 'create_reminder', args: { message, offeringId: page.offeringId || null } }];
  }
  if (/transcript|بيان درجات|حمل البيان|download transcript/.test(text)) {
    return [{ name: 'get_profile', args: { transcript: true } }];
  }
  if (/exam|امتحان|اختبار/.test(text)) return [{ name: 'get_exams', args: {} }];
  const detected = detectIntent(message);
  if (['greeting', 'thanks', 'help'].includes(detected.intent)) return [];
  let name = STUDENT_INTENT[detected.intent];
  const path = String(page.path || '');
  if (!name && detected.intent === 'unknown' && path.includes('grades')) name = 'get_grades';
  if (!name && detected.intent === 'unknown' && path.includes('attendance')) name = 'get_attendance';
  if (!name) return [];
  return [{ name, args: { message } }];
}

module.exports = { ALLOWED, allowed, selectTools };
