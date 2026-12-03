// Schema checks for API body, query, and params. Unknown keys are rejected.
// Values are not rewritten, so handlers keep the types the clients already send.

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const ROLES = ['student', 'instructor', 'admin', 'advisor', 'affairs', 'management'];
const PREFS = [
  'grades_published', 'message', 'marked_absent', 'absence_warning', 'announcement',
  'exam_reminder', 'registration_open', 'academic_warning', 'waitlist_offer', 'seat_swap',
];

function str(opts = {}) {
  return { type: 'string', min: 0, max: 500, ...opts };
}
function num(opts = {}) {
  return { type: 'number', min: -1e12, max: 1e12, ...opts };
}
function bool() {
  return { type: 'bool' };
}
function enu(values) {
  return { type: 'enum', values };
}
function id() {
  return { type: 'id' };
}
function arr(item, opts = {}) {
  return { type: 'array', item, max: opts.max || 100, min: opts.min || 0 };
}
function obj(shape) {
  return { type: 'object', shape: shape || {} };
}
function mapOf(value, opts = {}) {
  return { type: 'map', value, max: opts.max || 40, key: opts.key || /^[A-Za-z0-9_+-]{1,40}$/ };
}
function loose() {
  return { type: 'loose' };
}
function opt(schema) {
  return { ...schema, optional: true };
}
function nul(schema) {
  return { ...schema, nullable: true };
}

const dateStr = () => str({ max: 40, pattern: /^\d{4}-\d{2}-\d{2}([T ].*)?$/ });
const timeStr = () => str({ min: 4, max: 8, pattern: /^\d{2}:\d{2}(:\d{2})?$/ });
const text = (max) => str({ min: 1, max });
const maybeText = (max) => opt(nul(str({ max })));

function isId(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 && value <= 2147483647;
  return typeof value === 'string' && /^[1-9][0-9]{0,8}$/.test(value);
}

function isNumber(value, schema) {
  if (typeof value === 'string' && value.trim() === '') return false;
  const n = typeof value === 'number' ? value : (typeof value === 'string' ? Number(value) : NaN);
  if (!Number.isFinite(n)) return false;
  if (schema.int && !Number.isInteger(n)) return false;
  return n >= schema.min && n <= schema.max;
}

function isBool(value) {
  return typeof value === 'boolean' || value === 0 || value === 1 || value === '0' || value === '1' || value === 'true' || value === 'false';
}

function walk(schema, value, path, errors) {
  if (value === undefined) {
    if (!schema.optional) errors.push(path || 'value');
    return;
  }
  if (value === null) {
    if (schema.nullable || schema.optional) return;
    errors.push(path || 'value');
    return;
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') return errors.push(path);
    const len = schema.trim === false ? value.length : value.trim().length;
    if (len < (schema.min || 0) || value.length > schema.max) return errors.push(path);
    if (schema.pattern && value !== '' && !schema.pattern.test(value.trim())) errors.push(path);
    return;
  }
  if (schema.type === 'number') {
    if (value === '' && schema.optional) return;
    if (!isNumber(value, schema)) errors.push(path);
    return;
  }
  if (schema.type === 'bool') {
    if (!isBool(value)) errors.push(path);
    return;
  }
  if (schema.type === 'enum') {
    if (!schema.values.includes(value)) errors.push(path);
    return;
  }
  if (schema.type === 'id') {
    if (value === '' && schema.optional) return;
    if (!isId(value)) errors.push(path);
    return;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length > schema.max || value.length < schema.min) return errors.push(path);
    value.forEach((item, i) => walk(schema.item, item, `${path}[${i}]`, errors));
    return;
  }
  if (schema.type === 'map') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return errors.push(path);
    const keys = Object.keys(value);
    if (keys.length > schema.max) return errors.push(path);
    for (const key of keys) {
      if (!schema.key.test(key)) errors.push(`${path}.${key}`);
      else walk(schema.value, value[key], `${path}.${key}`, errors);
    }
    return;
  }
  if (schema.type === 'loose') {
    if (!jsonLoose(value, 0)) errors.push(path);
    return;
  }
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return errors.push(path || 'body');
    const shape = schema.shape;
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(shape, key)) errors.push(path ? `${path}.${key}` : key);
    }
    for (const [key, child] of Object.entries(shape)) {
      walk(child, value[key], path ? `${path}.${key}` : key, errors);
    }
  }
}

function jsonLoose(value, depth) {
  if (depth > 3) return false;
  if (value == null) return true;
  if (typeof value === 'string') return value.length <= 500;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.length <= 30 && value.every((item) => jsonLoose(item, depth + 1));
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    return keys.length <= 30 && keys.every((key) => key.length <= 60 && jsonLoose(value[key], depth + 1));
  }
  return false;
}

const meeting = obj({
  day_of_week: enu(DAYS),
  start_time: timeStr(),
  end_time: timeStr(),
  room: text(40),
  type: opt(enu(['lecture', 'section', 'lab'])),
  id: opt(id()),
  offering_id: opt(id()),
  building: maybeText(80),
  floor_label: maybeText(40),
});

const place = {
  latitude: opt(num({ min: -90, max: 90 })),
  longitude: opt(num({ min: -180, max: 180 })),
  accuracy: opt(nul(num({ min: 0, max: 100000 }))),
  indoor_mode: opt(bool()),
  radius_m: opt(num({ min: 0, max: 5000 })),
  auto_close_minutes: opt(num({ min: 0, max: 180, int: true })),
};

const gradeRow = obj({
  enrollment_id: id(),
  coursework: opt(nul(num({ min: 0, max: 100 }))),
  midterm: opt(nul(num({ min: 0, max: 100 }))),
  practical: opt(nul(num({ min: 0, max: 100 }))),
  final_exam: opt(nul(num({ min: 0, max: 100 }))),
});

const courseBody = obj({
  code: text(20),
  name_ar: text(200),
  name_en: text(200),
  description_ar: maybeText(4000),
  description_en: maybeText(4000),
  credit_hours: num({ min: 0.5, max: 12 }),
  has_practical: opt(bool()),
  department_id: id(),
  prerequisites: opt(arr(id(), { max: 20 })),
  id: opt(id()),
  department_code: maybeText(20),
  department_ar: maybeText(200),
  department_en: maybeText(200),
  grade_weights: opt(nul(str({ max: 200 }))),
});

const semesterBody = obj({
  name_ar: text(200),
  name_en: text(200),
  start_date: dateStr(),
  end_date: dateStr(),
  registration_start: dateStr(),
  registration_end: dateStr(),
  is_current: opt(bool()),
  id: opt(id()),
  registration_open: opt(bool()),
});

const offeringBody = obj({
  course_id: id(),
  semester_id: id(),
  instructor_id: id(),
  section: opt(str({ max: 20 })),
  capacity: opt(num({ min: 1, max: 5000, int: true })),
  meetings: opt(arr(meeting, { max: 12 })),
});

const fileFields = {
  file_name: opt(str({ max: 200 })),
  file_mime: opt(str({ max: 120 })),
  file_base64: opt(str({ max: 2200000 })),
};

const quizQuestion = obj({
  kind: opt(str({ max: 20 })),
  prompt: text(1000),
  answer: text(500),
  choices: opt(arr(str({ max: 300 }), { max: 8 })),
});

const regulationLimits = obj({
  minCredits: opt(nul(num({ min: 0, max: 40 }))),
  retakePolicy: opt(str({ max: 40 })),
  absenceWarnPct: opt(num({ min: 0, max: 100 })),
  absenceDeprivePct: opt(num({ min: 0, max: 100 })),
  withdrawalDeadline: opt(nul(str({ max: 40 }))),
  excusedWithdrawalDeadline: opt(nul(str({ max: 40 }))),
  offerHours: opt(num({ min: 1, max: 168 })),
  minScore: opt(num({ min: 0, max: 100 })),
  creditBands: opt(arr(obj({
    minGpa: opt(nul(num({ min: 0, max: 4 }))),
    max: num({ min: 1, max: 40 }),
  }), { max: 12 })),
  scale: opt(nul(loose())),
  body: maybeText(2000),
});

const chatBody = obj({
  message: opt(str({ max: 500 })),
  lang: opt(enu(['ar', 'en'])),
  confirm: opt(nul(obj({
    tool: text(80),
    args: opt(loose()),
  }))),
  page: opt(obj({
    path: opt(str({ max: 180 })),
    offeringId: opt(nul(id())),
    studentId: opt(nul(id())),
  })),
});

const searchQuery = obj({
  q: opt(str({ max: 80 })),
  department_id: opt(id()),
  semester_id: opt(id()),
});

const semesterQuery = obj({ semester_id: opt(id()) });
const enrollmentQuery = obj({
  semester_id: opt(id()),
  approved: opt(enu(['0', '1'])),
});
const reportQuery = obj({ format: opt(enu(['pdf', 'xlsx'])) });

const empty = obj({});

function rule(method, path, spec = {}) {
  return {
    method,
    path,
    body: spec.body || null,
    query: spec.query || empty,
  };
}

function mount(prefix, rows) {
  return rows.map(([method, path, spec]) => rule(method, joinPath(prefix, path), spec));
}

function joinPath(prefix, route) {
  if (!route || route === '/') return prefix || '/';
  return `${prefix}${route.startsWith('/') ? route : `/${route}`}`.replace(/\/{2,}/g, '/');
}

const RULES = [
  rule('GET', '/api/health'),
  rule('GET', '/api/admin/ping'),
  ...mount('/api/auth', [
    ['POST', '/login', { body: obj({ login_id: text(64), password: text(200) }) }],
    ['POST', '/refresh', { body: obj({ refresh_token: text(4000) }) }],
    ['POST', '/forgot-password', { body: obj({
      identifier: opt(str({ max: 255 })),
      login_id: opt(str({ max: 255 })),
      email: opt(str({ max: 255 })),
    }) }],
    ['POST', '/reset-password', { body: obj({ token: text(500), password: text(200) }) }],
    ['POST', '/change-password', { body: obj({ current_password: text(200), password: text(200) }) }],
    ['GET', '/me'],
    ['POST', '/logout', { body: empty }],
    ['PATCH', '/language', { body: obj({ lang: enu(['ar', 'en']) }) }],
  ]),
  ...mount('/api', [
    ['GET', '/departments'],
    ['POST', '/departments', { body: obj({ code: text(20), name_ar: text(200), name_en: text(200) }) }],
    ['PUT', '/departments/:id', { body: obj({ code: text(20), name_ar: text(200), name_en: text(200) }) }],
    ['DELETE', '/departments/:id'],
    ['GET', '/courses', { query: obj({ department_id: opt(id()), q: opt(str({ max: 80 })) }) }],
    ['GET', '/courses/:id'],
    ['POST', '/courses', { body: courseBody }],
    ['PUT', '/courses/:id', { body: courseBody }],
    ['DELETE', '/courses/:id'],
    ['GET', '/semesters'],
    ['POST', '/semesters', { body: semesterBody }],
    ['PUT', '/semesters/:id', { body: semesterBody }],
    ['GET', '/instructors'],
  ]),
  ...mount('/api/offerings', [
    ['GET', '/', { query: searchQuery }],
    ['POST', '/', { body: offeringBody }],
    ['PUT', '/:id', { body: offeringBody }],
    ['DELETE', '/:id'],
  ]),
  ...mount('/api/enrollments', [
    ['GET', '/me', { query: enrollmentQuery }],
    ['GET', '/me/schedule.ics', { query: semesterQuery }],
    ['GET', '/me/schedule.pdf', { query: semesterQuery }],
    ['POST', '/', { body: obj({ offering_id: id() }) }],
    ['DELETE', '/:id'],
  ]),
  ...mount('/api/instructor', [
    ['GET', '/offerings', { query: semesterQuery }],
    ['GET', '/offerings/:id/roster'],
    ['PUT', '/offerings/:id/grades', { body: obj({ grades: arr(gradeRow, { max: 500, min: 0 }) }) }],
    ['POST', '/offerings/:id/grades/publish', { body: empty }],
    ['GET', '/stats'],
    ['GET', '/offerings/:id/announcements'],
    ['POST', '/offerings/:id/announcements', { body: obj({ title: text(150), body: opt(str({ max: 5000 })) }) }],
    ['GET', '/offerings/:id/exams'],
    ['POST', '/offerings/:id/exams', { body: obj({ title: text(150), exam_at: text(40) }) }],
    ['DELETE', '/offerings/:id/exams/:examId'],
    ['GET', '/offerings/:id/evaluation'],
  ]),
  ...mount('/api/student', [
    ['GET', '/dashboard'], ['GET', '/plan'], ['GET', '/exams'], ['GET', '/summary'],
    ['GET', '/grades'], ['GET', '/transcript'], ['GET', '/transcript.pdf'], ['GET', '/terms'],
    ['GET', '/export.xlsx'], ['GET', '/evaluations'], ['GET', '/profile'],
    ['POST', '/evaluations', { body: obj({
      offering_id: id(),
      rating: num({ min: 1, max: 5, int: true }),
      comment: opt(str({ max: 1000 })),
    }) }],
    ['PATCH', '/profile', { body: obj({ email: str({ max: 255 }) }) }],
  ]),
  ...mount('/api/attendance', [
    ['POST', '/sessions', { body: obj({ offering_id: id(), meeting_id: opt(nul(id())), ...place }) }],
    ['GET', '/sessions/:id/token'],
    ['GET', '/sessions/:id/qr'],
    ['POST', '/sessions/:id/qr', { body: obj({ ...place }) }],
    ['POST', '/sessions/:id/qr/refresh', { body: empty }],
    ['POST', '/qr', { body: obj({
      class_id: opt(id()),
      offering_id: opt(id()),
      meeting_id: opt(nul(id())),
      ...place,
    }) }],
    ['GET', '/sessions/:id'],
    ['GET', '/sessions/:id/students/:studentId/photo'],
    ['GET', '/sessions/:id/report', { query: reportQuery }],
    ['POST', '/sessions/:id/location', { body: obj({ ...place }) }],
    ['PUT', '/sessions/:id/indoor', { body: obj({ indoor_mode: bool() }) }],
    ['POST', '/sessions/:id/close', { body: empty }],
    ['PUT', '/sessions/:id/students/:studentId', { body: obj({ status: enu(['present', 'late', 'excused', 'absent']) }) }],
    ['GET', '/offering/:id/sessions'],
    ['GET', '/offerings/:id/report', { query: reportQuery }],
    ['PUT', '/offerings/:id/absence-limit', { body: obj({ absence_limit_pct: nul(num({ min: 1, max: 100 })) }) }],
    ['GET', '/settings'],
    ['POST', '/scan', { body: obj({
      session_id: id(),
      token: text(2000),
      photo: opt(str({ max: 3500000 })),
      device_id: opt(str({ max: 128 })),
      device_signals: opt(str({ max: 128 })),
      beacon_token: opt(str({ max: 32 })),
      beacon_rssi: opt(nul(num({ min: -120, max: 0 }))),
      latitude: opt(nul(num({ min: -90, max: 90 }))),
      longitude: opt(nul(num({ min: -180, max: 180 }))),
      accuracy: opt(nul(num({ min: 0, max: 100000 }))),
    }) }],
    ['GET', '/me', { query: semesterQuery }],
    ['GET', '/me/history', { query: semesterQuery }],
  ]),
  ...mount('/api/predictions', [
    ['GET', '/me'],
    ['GET', '/students/:id'],
    ['GET', '/offerings/:id/at-risk'],
  ]),
  ...mount('/api/chat', [
    ['GET', '/history'],
    ['GET', '/insights', { query: obj({
      page: opt(obj({
        path: opt(str({ max: 180 })),
        offeringId: opt(nul(id())),
        studentId: opt(nul(id())),
      })),
    }) }],
    ['POST', '/feedback', { body: obj({ message_id: id(), vote: num({ min: -1, max: 1, int: true }) }) }],
    ['POST', '/stream', { body: chatBody }],
    ['POST', '/', { body: chatBody }],
  ]),
  ...mount('/api/coursework', [
    ['GET', '/mine'],
    ['GET', '/quizzes/:id'],
    ['POST', '/quizzes/:id/submit', { body: obj({ answers: opt(arr(str({ max: 500 }), { max: 50 })) }) }],
    ['POST', '/assignments/:id/submit', { body: obj({ note: opt(str({ max: 2000 })), ...fileFields }) }],
    ['GET', '/materials/:id/file'],
    ['GET', '/offerings/:id/overview'],
    ['GET', '/offerings/:id/assignments'],
    ['POST', '/offerings/:id/assignments', { body: obj({
      title: text(200),
      body: maybeText(5000),
      due_at: opt(nul(str({ max: 40 }))),
    }) }],
    ['GET', '/assignments/:id/submissions'],
    ['PUT', '/submissions/:id/grade', { body: obj({ grade: num({ min: 0, max: 100 }) }) }],
    ['POST', '/offerings/:id/quizzes', { body: obj({
      title: text(200),
      questions: arr(quizQuestion, { min: 1, max: 40 }),
      opens_at: opt(nul(str({ max: 40 }))),
      closes_at: opt(nul(str({ max: 40 }))),
    }) }],
    ['GET', '/offerings/:id/quizzes'],
    ['POST', '/offerings/:id/materials', { body: obj({ title: text(200), ...fileFields }) }],
    ['GET', '/offerings/:id/materials'],
  ]),
  ...mount('/api/advisor', [
    ['GET', '/students'],
    ['GET', '/students/:id'],
    ['POST', '/students/:id/warnings', { body: obj({
      message: text(500),
      level: opt(enu(['watch', 'warning', 'probation'])),
    }) }],
    ['GET', '/registrations'],
    ['POST', '/registrations/:id', { body: obj({ approval: enu(['approved', 'rejected']) }) }],
  ]),
  ...mount('/api/search', [['GET', '/', { query: obj({ q: opt(str({ max: 80 })) }) }]]),
  ...mount('/api/calendar', [['GET', '/', { query: semesterQuery }]]),
  ...mount('/api/messages', [
    ['GET', '/contacts'],
    ['GET', '/threads', { query: obj({ q: opt(str({ max: 80 })) }) }],
    ['GET', '/threads/:id'],
    ['POST', '/threads', { body: obj({
      receiver_id: id(),
      offering_id: opt(nul(id())),
      subject: text(150),
      body: text(5000),
    }) }],
    ['POST', '/threads/:id/reply', { body: obj({ body: text(5000) }) }],
  ]),
  ...mount('/api/notifications', [
    ['GET', '/'],
    ['GET', '/summary'],
    ['POST', '/read-all', { body: empty }],
    ['POST', '/:id/read', { body: empty }],
    ['GET', '/preferences'],
    ['PUT', '/preferences', { body: obj(Object.fromEntries(PREFS.map((type) => [type, opt(bool())]))) }],
  ]),
  ...mount('/api/admin', [
    ['GET', '/stats'],
    ['GET', '/activity', { query: obj({ limit: opt(num({ min: 1, max: 200, int: true })) }) }],
    ['GET', '/settings'],
    ['PUT', '/settings', { body: obj({
      attendance_radius_m: opt(num({ min: 5, max: 500 })),
      attendance_accuracy_cap_m: opt(num({ min: 20, max: 500 })),
      attendance_indoor_default: opt(num({ min: 0, max: 1 })),
      attendance_ble_rssi_min: opt(num({ min: -100, max: -40 })),
      absence_limit_pct: opt(num({ min: 1, max: 100 })),
    }) }],
    ['GET', '/backup'],
    ['GET', '/users', { query: obj({ role: opt(enu(ROLES)), q: opt(str({ max: 80 })) }) }],
    ['POST', '/users', { body: obj({
      login_id: text(30),
      password: text(200),
      full_name_ar: text(200),
      full_name_en: maybeText(200),
      email: opt(str({ max: 255 })),
      role: enu(ROLES),
      department_id: opt(nul(id())),
      level: opt(nul(num({ min: 1, max: 8, int: true }))),
    }) }],
    ['PUT', '/users/:id/password', { body: obj({ password: text(200) }) }],
    ['GET', '/rooms'],
    ['POST', '/rooms', { body: obj({
      code: text(40),
      building: text(80),
      floor_label: maybeText(40),
      name_ar: maybeText(200),
      name_en: maybeText(200),
    }) }],
    ['DELETE', '/rooms/:id'],
    ['POST', '/advisors/assign', { body: obj({ advisor_id: id(), student_id: id() }) }],
  ]),
  ...mount('/api', [
    ['GET', '/features/verify/:serial'],
    ['GET', '/features/admissions/programs'],
    ['POST', '/features/admissions/apply', { body: obj({
      full_name_ar: text(200),
      full_name_en: maybeText(200),
      email: text(200),
      phone: maybeText(40),
      national_id: maybeText(40),
      program_id: id(),
      qualification: maybeText(200),
      qualification_score: opt(nul(num({ min: 0, max: 100 }))),
      documents: opt(arr(obj({
        kind: text(40),
        file_name: text(200),
        file_mime: opt(str({ max: 80 })),
        data: str({ min: 1, max: 1000000 }),
      }), { max: 6 })),
    }) }],
    ['GET', '/features/registration/status'],
    ['GET', '/features/schedules/options'],
    ['POST', '/features/schedules/build', { body: obj({
      courseIds: arr(id(), { min: 1, max: 20 }),
      noBefore: opt(str({ max: 8 })),
      freeDay: opt(str({ max: 12 })),
      maxGapMinutes: opt(num({ min: 0, max: 600 })),
    }) }],
    ['POST', '/features/schedules/commit', { body: obj({
      offeringIds: arr(id(), { min: 1, max: 20 }),
      confirm: bool(),
    }) }],
    ['GET', '/features/audit/me'],
    ['GET', '/features/audit/:studentId'],
    ['POST', '/features/what-if', { body: obj({
      withdraw: opt(arr(str({ max: 20 }), { max: 40 })),
      programId: opt(nul(id())),
      picks: opt(mapOf(str({ min: 1, max: 3, pattern: /^[A-F][+-]?$/ }), { max: 40, key: /^[A-Za-z0-9][A-Za-z0-9-]{1,20}$/ })),
    }) }],
    ['GET', '/features/passport/me'],
    ['GET', '/features/attendance/me'],
    ['GET', '/features/billing/me'],
    ['GET', '/features/billing/:studentId'],
    ['POST', '/features/billing/:studentId/payments', { body: obj({
      amount: num({ min: 0.01, max: 1000000 }),
      method: opt(str({ max: 40 })),
      note: maybeText(200),
    }) }],
    ['PUT', '/features/billing/:studentId/hold', { body: obj({
      blocks_registration: opt(bool()),
      hides_results: opt(bool()),
      reason: maybeText(300),
    }) }],
    ['DELETE', '/features/billing/:studentId/hold'],
    ['GET', '/features/waitlist/me'],
    ['POST', '/features/waitlist', { body: obj({ offering_id: id() }) }],
    ['POST', '/features/waitlist/:id/accept', { body: empty }],
    ['POST', '/features/swaps', { body: obj({ enrollment_id: id(), their_enrollment_id: id() }) }],
    ['POST', '/features/swaps/:id', { body: obj({ accept: opt(bool()) }) }],
    ['POST', '/features/documents', { body: obj({
      kind: opt(str({ max: 40 })),
      format: opt(enu(['json'])),
    }) }],
    ['GET', '/features/faculties'],
    ['POST', '/features/faculties', { body: obj({
      id: opt(id()),
      code: text(20),
      name_ar: text(200),
      name_en: text(200),
    }) }],
    ['PUT', '/features/departments/:id/faculty', { body: obj({ faculty_id: opt(nul(id())) }) }],
    ['GET', '/features/programs'],
    ['POST', '/features/programs', { body: obj({
      id: opt(id()),
      code: text(20),
      name_ar: text(200),
      name_en: text(200),
      department_id: id(),
      faculty_id: opt(nul(id())),
      total_credits: opt(num({ min: 1, max: 300 })),
    }) }],
    ['GET', '/features/programs/:id/requirements'],
    ['POST', '/features/programs/:id/requirements', { body: obj({
      course_id: id(),
      kind: enu(['required', 'elective', 'project']),
      elective_group: maybeText(40),
      min_credits: opt(nul(num({ min: 0, max: 40 }))),
    }) }],
    ['DELETE', '/features/requirements/:id'],
    ['PUT', '/features/courses/:id/coreqs', { body: obj({ corequisite_ids: opt(arr(id(), { max: 20 })) }) }],
    ['PUT', '/features/courses/:id/weights', { body: obj({
      weights: opt(nul(obj({
        coursework: opt(num({ min: 0, max: 100 })),
        midterm: opt(num({ min: 0, max: 100 })),
        practical: opt(num({ min: 0, max: 100 })),
        final_exam: opt(num({ min: 0, max: 100 })),
      }))),
    }) }],
    ['GET', '/features/curriculum/graph'],
    ['GET', '/features/regulations'],
    ['POST', '/features/regulations', { body: obj({
      id: opt(id()),
      title: text(200),
      body: str({ min: 1, max: 20000 }),
      limits: opt(regulationLimits),
      active: opt(bool()),
      faculty_id: opt(nul(id())),
    }) }],
    ['GET', '/features/admissions', { query: obj({ status: opt(enu(['pending', 'accepted', 'rejected'])) }) }],
    ['POST', '/features/admissions/:id/review', { body: obj({
      status: enu(['accepted', 'rejected', 'pending']),
      note: maybeText(500),
      override: opt(bool()),
    }) }],
    ['GET', '/features/radar'],
    ['GET', '/features/heatmap'],
    ['GET', '/features/overview'],
    ['GET', '/features/affairs/summary'],
  ]),
];

function compile(path) {
  const names = [];
  const source = path.split('/').map((seg) => {
    if (seg.startsWith(':')) {
      names.push(seg.slice(1));
      return '([^/]+)';
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/');
  return { re: new RegExp(`^${source}$`), names };
}

const COMPILED = RULES.map((ruleRow) => ({ ...ruleRow, ...compile(ruleRow.path) }));

function paramSchema(name) {
  if (name === 'serial') return str({ min: 1, max: 80, pattern: /^[A-Za-z0-9._:-]+$/ });
  if (name === 'id' || /Id$/.test(name)) return id();
  return str({ min: 1, max: 80, pattern: /^[A-Za-z0-9._:-]+$/ });
}

function findRule(method, path) {
  const verb = String(method || '').toUpperCase();
  let best = null;
  for (const ruleRow of COMPILED) {
    if (ruleRow.method !== verb) continue;
    const match = ruleRow.re.exec(path);
    if (!match) continue;
    if (!best || ruleRow.names.length < best.rule.names.length || (ruleRow.names.length === best.rule.names.length && ruleRow.path.length > best.rule.path.length)) {
      best = { rule: ruleRow, match };
    }
  }
  return best;
}

function samplePath(path) {
  return path
    .replace(/:serial/g, 'Z9DEMO-1')
    .replace(/:[A-Za-z]+/g, '1');
}

function validateRequest(req, res, next) {
  const found = findRule(req.method, req.path);
  if (!found) return next();
  const errors = [];
  const { rule: ruleRow, match } = found;
  ruleRow.names.forEach((name, index) => {
    walk(paramSchema(name), match[index + 1], name, errors);
  });
  walk(ruleRow.query, req.query || {}, '', errors);
  const writes = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH';
  if (writes && ruleRow.body) {
    const body = req.body == null ? {} : req.body;
    walk(ruleRow.body, body, '', errors);
  }
  if (!errors.length) return next();
  return res.status(400).json({ error: 'VALIDATION_ERROR', details: { fields: errors.slice(0, 8) } });
}

module.exports = {
  RULES,
  findRule,
  samplePath,
  validateRequest,
  walk,
  str,
  obj,
  id,
  text,
};
