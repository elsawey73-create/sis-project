const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../config/db');
const { gradeFromTotal } = require('../services/gpa');
const { standingFromAttempts } = require('../services/gpa');
const { signTranscript } = require('../domain/transcriptVerify');
const { riskScore } = require('../domain/earlyWarning');
const { buildCatalog } = require('./catalog');
const { createRng } = require('./rng');
const { person, nationalId, phone } = require('./names');
const { publishedGrade, splitWeighted } = require('./grades');
const { insertRows } = require('./batch');
const { cleanDemo } = require('./cleanDemo');
const {
  USER_PREFIX,
  SEMESTER_PREFIX,
  EMAIL_DOMAIN,
  SERIAL_PREFIX,
  SETTING_KEY,
  REGULATION_PREFIX,
  assertNotProduction,
} = require('./prefixes');
const { demoPasswords, credentialFileNote } = require('./credentials');

const SIZES = {
  small: { students: 180, doctors: 24, advisors: 4, affairs: 2, management: 1, admins: 1, pastYears: 2, sessions: 10, admissions: 24, chats: 8, transcripts: 6 },
  medium: { students: 1000, doctors: 60, advisors: 10, affairs: 5, management: 2, admins: 2, pastYears: 4, sessions: 10, admissions: 72, chats: 24, transcripts: 18 },
  large: { students: 1450, doctors: 72, advisors: 12, affairs: 6, management: 2, admins: 2, pastYears: 4, sessions: 12, admissions: 110, chats: 36, transcripts: 28 },
};

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const PERIODS = [
  ['08:00:00', '09:15:00'],
  ['09:15:00', '10:30:00'],
  ['10:30:00', '11:45:00'],
  ['11:45:00', '13:00:00'],
  ['13:00:00', '14:15:00'],
  ['14:15:00', '15:30:00'],
  ['15:30:00', '16:45:00'],
  ['16:45:00', '18:00:00'],
];

const PROGRAM_WEIGHT = { CSE: 3, CS: 2.2, PHR: 2, ACC: 1.6, ECE: 1.5 };

function iso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(value, days) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return iso(date);
}

function currentTerm(now) {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  if (month >= 9) return { season: 'fall', year };
  if (month >= 2) return { season: 'spring', year };
  return { season: 'fall', year: year - 1 };
}

function termDates(season, year) {
  if (season === 'fall') {
    return { start: `${year}-09-20`, end: `${year + 1}-01-20`, regStart: `${year}-09-01`, regEnd: `${year}-10-05` };
  }
  return { start: `${year}-02-15`, end: `${year}-06-20`, regStart: `${year}-01-25`, regEnd: `${year}-03-05` };
}

function buildSemesters(pastYears, today) {
  const current = currentTerm(today);
  const chain = [];
  let season = current.season;
  let year = current.year;
  const total = pastYears * 2 + 1;
  for (let i = 0; i < total; i += 1) {
    chain.push({ season, year });
    if (season === 'spring') {
      season = 'fall';
      year -= 1;
    } else season = 'spring';
  }
  chain.reverse();
  const todayIso = iso(today);
  return chain.map((item, index) => {
    const dates = termDates(item.season, item.year);
    const isCurrent = index === chain.length - 1;
    if (isCurrent) {
      dates.regStart = addDays(todayIso, -30);
      dates.regEnd = addDays(todayIso, 50);
      dates.dropEnd = addDays(todayIso, 20);
      if (dates.start > todayIso) dates.start = addDays(todayIso, -60);
      if (dates.end < todayIso) dates.end = addDays(todayIso, 60);
    } else dates.dropEnd = dates.regEnd;
    const label = item.season === 'fall' ? 'Fall' : 'Spring';
    const labelAr = item.season === 'fall' ? 'خريف' : 'ربيع';
    const nameYear = item.season === 'fall' ? item.year : item.year;
    return {
      ...item,
      ...dates,
      key: `${item.season}-${item.year}`,
      current: isCurrent,
      name_en: `${SEMESTER_PREFIX}${label} ${nameYear}`,
      name_ar: `تجريبي ${labelAr} ${nameYear}`,
    };
  });
}

function sessionDates(count, today, termStart) {
  const dates = [];
  const end = new Date(today);
  end.setDate(end.getDate() - 1);
  for (let i = count - 1; i >= 0; i -= 1) {
    const day = new Date(end);
    day.setDate(end.getDate() - i * 7);
    let value = iso(day);
    if (value < termStart) value = termStart;
    if (!dates.includes(value) && value <= iso(end)) dates.push(value);
  }
  let cursor = new Date(`${termStart}T00:00:00`);
  while (dates.length < count && iso(cursor) < iso(today)) {
    const value = iso(cursor);
    if (!dates.includes(value)) dates.push(value);
    cursor.setDate(cursor.getDate() + 3);
  }
  return dates.slice(0, count);
}

function absentCount(sessions, profile, rng) {
  if (profile === 'deprived') {
    for (let k = 0; k <= sessions; k += 1) if (k / sessions >= 0.3) return k;
  }
  if (profile === 'warning') {
    for (let k = 0; k <= sessions; k += 1) {
      const pct = k / sessions;
      if (pct >= 0.15 && pct < 0.25) return k;
    }
  }
  return (1 / sessions) < 0.15 && rng.chance(0.45) ? 1 : 0;
}

function rollTotal(rng, ability, retake) {
  if (ability >= 90) return 90 + rng.int(0, 8);
  let total = Math.round(ability + rng.int(-8, 8));
  if (retake) total += rng.int(10, 18);
  return Math.max(30, Math.min(99, total));
}

function componentsFor(total, course) {
  if (course.grade_weights) {
    const weights = JSON.parse(course.grade_weights);
    const scores = splitWeighted(total, weights);
    const active = ['coursework', 'midterm', 'practical', 'final_exam'].filter((key) => Number(weights[key]) > 0);
    const sum = Math.round(active.reduce((value, key) => value + Number(scores[key] || 0), 0) * 100) / 100;
    return { ...scores, total: sum };
  }
  const graded = publishedGrade(total, !!course.has_practical);
  return graded;
}

function planStudent(student, semesters, courseByCode, plans, rng) {
  const start = semesters.findIndex((term) => term.season === 'fall' && term.year === student.admissionYear);
  const attended = semesters.slice(start < 0 ? 0 : start);
  const plan = plans[student.programCode] || [];
  const passed = new Set();
  const failed = [];
  const records = [];
  let forcedFails = 0;
  let forcedDrops = 0;
  const met = (code) => (courseByCode.get(code)?.prereq || []).every((item) => passed.has(item));

  attended.forEach((term, index) => {
    const isCurrent = index === attended.length - 1;
    const offered = plan[index] || [];
    const load = [];
    const push = (code, retake) => {
      if (!code || load.some((item) => item.code === code)) return;
      if (!met(code) && !retake) return;
      load.push({ code, retake });
    };
    if (failed.length && rng.chance(isCurrent ? 0.85 : 0.8)) push(failed[0], true);
    for (const code of offered) push(code, false);
    const cap = student.ability < 58 ? 4 : 5;
    while (load.length > cap) {
      const dropAt = load.findLastIndex((item) => !item.retake);
      if (dropAt < 0) break;
      load.splice(dropAt, 1);
    }
    for (const item of [...load]) {
      for (const partner of courseByCode.get(item.code)?.coreq || []) {
        if (offered.includes(partner)) push(partner, false);
      }
    }
    for (const item of load) {
      const course = courseByCode.get(item.code);
      if (!course) continue;
      if (item.retake) {
        const queueAt = failed.indexOf(item.code);
        if (queueAt >= 0) failed.splice(queueAt, 1);
      }
      if (!isCurrent && !item.retake && course.kind !== 'project' && (student.persona === 'withdraw' && forcedDrops < 1 || rng.chance(student.withdrawBias || 0.035))) {
        if (student.persona === 'withdraw') forcedDrops += 1;
        records.push({ semesterKey: term.key, courseCode: item.code, status: 'dropped', approval: 'approved' });
        continue;
      }
      if (isCurrent) {
        const projected = rollTotal(rng, student.ability, item.retake);
        const pending = student.persona === 'pending' && item === load[load.length - 1];
        records.push({
          semesterKey: term.key,
          courseCode: item.code,
          status: 'enrolled',
          approval: pending ? 'pending' : 'approved',
          projected,
          current: true,
        });
        continue;
      }
      let total = rollTotal(rng, student.ability, item.retake);
      if (student.persona === 'retake' && forcedFails < 2 && !item.retake) {
        total = 48;
        forcedFails += 1;
      }
      const graded = gradeFromTotal(total);
      const status = graded.points > 0 ? 'completed' : 'failed';
      records.push({
        semesterKey: term.key,
        courseCode: item.code,
        status,
        approval: 'approved',
        total,
        letter: graded.letter,
        points: graded.points,
      });
      if (status === 'completed') passed.add(item.code);
      else if (!failed.includes(item.code)) failed.push(item.code);
    }
  });
  return records;
}

function colorCourses(groups) {
  const neighbors = new Map();
  const touch = (code) => {
    if (!neighbors.has(code)) neighbors.set(code, new Set());
  };
  for (const group of groups) {
    const unique = [...new Set(group)];
    unique.forEach(touch);
    for (let i = 0; i < unique.length; i += 1) {
      for (let j = i + 1; j < unique.length; j += 1) {
        neighbors.get(unique[i]).add(unique[j]);
        neighbors.get(unique[j]).add(unique[i]);
      }
    }
  }
  const order = [...neighbors.keys()].sort((a, b) => neighbors.get(b).size - neighbors.get(a).size);
  const color = new Map();
  let max = 0;
  for (const code of order) {
    const used = new Set();
    for (const other of neighbors.get(code)) if (color.has(other)) used.add(color.get(other));
    let slot = 0;
    while (used.has(slot)) slot += 1;
    color.set(code, slot);
    if (slot > max) max = slot;
  }
  return { color, max };
}

function slotOf(index) {
  const count = DAYS.length * PERIODS.length;
  const wrapped = index % count;
  const day = DAYS[wrapped % DAYS.length];
  const period = PERIODS[Math.floor(wrapped / DAYS.length)];
  return { day, start: period[0], end: period[1], index: wrapped };
}

async function ensureColumn(table, column, definition) {
  const [rows] = await db.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (!rows.length) {
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Added ${table}.${column}`);
  }
}

async function seedDemo(argv = process.argv) {
  assertNotProduction(argv);
  const sizeName = String(process.env.SIZE || 'medium').toLowerCase();
  const size = SIZES[sizeName];
  if (!size) {
    console.error('SIZE must be small, medium, or large.');
    process.exit(1);
  }
  const rng = createRng(process.env.SEED || '20261202');
  const started = Date.now();
  console.log(`Demo seed ${sizeName}, seed ${rng.seed}.`);

  try {
    await ensureColumn('students', 'phone', 'VARCHAR(40) NULL');
    await ensureColumn('students', 'national_id', 'VARCHAR(40) NULL');
    if (argv.includes('--replace')) {
      console.log('Removing the previous demo rows.');
      await cleanDemo();
    }
    const [[marker]] = await db.query('SELECT setting_value FROM app_settings WHERE setting_key = ?', [SETTING_KEY]);
    const [[demoUsers]] = await db.query(
      `SELECT COUNT(*) AS n FROM users WHERE login_id LIKE ?`,
      [`${USER_PREFIX}%`]
    );
    if (marker) {
      console.log('Demo data is already loaded. Run npm run seed:demo:clean before loading it again.');
      return;
    }
    if (Number(demoUsers.n) > 0) {
      throw new Error('Partial demo rows exist. Run npm run seed:demo:clean before seeding again.');
    }

    const catalog = buildCatalog();
    const courseByCode = new Map(catalog.courses.map((course) => [course.code, course]));
    const today = new Date();
    const semesters = buildSemesters(size.pastYears, today);
    const current = semesters[semesters.length - 1];
    const [[otherCurrent]] = await db.query(
      `SELECT id FROM semesters WHERE is_current = 1 AND name_en NOT LIKE ? LIMIT 1`,
      [`${SEMESTER_PREFIX}%`]
    );
    const markCurrent = !otherCurrent;

    const hashes = {};
    for (const [role, password] of Object.entries(demoPasswords())) hashes[role] = await bcrypt.hash(password, 12);

    await insertRows(db, 'faculties', ['code', 'name_ar', 'name_en'], catalog.faculties);
    const facultyId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM faculties WHERE code LIKE 'Z9F%'`))[0]) {
      facultyId.set(row.code, row.id);
    }

    const deptRows = catalog.departments.map((dept) => ({
      code: dept.code,
      name_ar: dept.name_ar,
      name_en: dept.name_en,
      faculty_id: facultyId.get(dept.faculty) || null,
    }));
    await insertRows(db, 'departments', ['code', 'name_ar', 'name_en', 'faculty_id'], deptRows);
    const deptId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM departments WHERE code LIKE 'Z9D%'`))[0]) deptId.set(row.code, row.id);

    const programRows = catalog.programs.map((program) => ({
      faculty_id: facultyId.get(program.faculty),
      department_id: deptId.get(program.dept),
      code: program.code,
      name_ar: program.name_ar,
      name_en: program.name_en,
      total_credits: program.totalCredits,
    }));
    await insertRows(db, 'programs', ['faculty_id', 'department_id', 'code', 'name_ar', 'name_en', 'total_credits'], programRows);
    const programId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM programs WHERE code LIKE 'Z9P%'`))[0]) programId.set(row.code, row.id);
    const programByCode = new Map(catalog.programs.map((program) => [program.code, program]));

    const courseRows = catalog.courses.map((course) => ({
      code: course.code,
      name_ar: course.name_ar,
      name_en: course.name_en,
      description_ar: course.description_ar,
      description_en: course.description_en,
      credit_hours: course.credit_hours,
      has_practical: course.has_practical,
      department_id: deptId.get(course.dept),
      grade_weights: course.grade_weights,
    }));
    await insertRows(db, 'courses', ['code', 'name_ar', 'name_en', 'description_ar', 'description_en', 'credit_hours', 'has_practical', 'department_id', 'grade_weights'], courseRows);
    const courseId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM courses WHERE code LIKE 'Z9%'`))[0]) courseId.set(row.code, row.id);

    const prereq = [];
    const coreq = [];
    for (const course of catalog.courses) {
      for (const code of course.prereq) {
        if (courseId.has(code)) prereq.push({ course_id: courseId.get(course.code), prerequisite_id: courseId.get(code) });
      }
      for (const code of course.coreq) {
        if (courseId.has(code)) coreq.push({ course_id: courseId.get(course.code), corequisite_id: courseId.get(code) });
      }
    }
    await insertRows(db, 'course_prerequisites', ['course_id', 'prerequisite_id'], prereq);
    await insertRows(db, 'course_corequisites', ['course_id', 'corequisite_id'], coreq);
    await insertRows(db, 'program_requirements', ['program_id', 'course_id', 'kind', 'elective_group', 'min_credits'], catalog.requirements.map((row) => ({
      program_id: programId.get(row.program),
      course_id: courseId.get(row.course),
      kind: row.kind,
      elective_group: row.group,
      min_credits: row.minCredits,
    })));

    await insertRows(db, 'semesters', ['name_ar', 'name_en', 'start_date', 'end_date', 'registration_start', 'registration_end', 'is_current', 'drop_end'], semesters.map((term) => ({
      name_ar: term.name_ar,
      name_en: term.name_en,
      start_date: term.start,
      end_date: term.end,
      registration_start: term.regStart,
      registration_end: term.regEnd,
      is_current: markCurrent && term.current ? 1 : 0,
      drop_end: term.dropEnd,
    })));
    const semesterId = new Map();
    for (const row of (await db.query(`SELECT id, name_en FROM semesters WHERE name_en LIKE ?`, [`${SEMESTER_PREFIX}%`]))[0]) {
      semesterId.set(row.name_en, row.id);
    }
    for (const term of semesters) term.id = semesterId.get(term.name_en);

    const roomSeed = [];
    const buildings = [
      ['Engineering', 'الهندسة', 'busy', 6],
      ['Computer Science', 'علوم الحاسب', 'normal', 6],
      ['Business', 'إدارة الأعمال', 'normal', 4],
      ['Pharmacy', 'الصيدلة', 'normal', 4],
      ['Dentistry', 'طب الأسنان', 'normal', 3],
      ['Media', 'الإعلام', 'normal', 3],
      ['Languages', 'اللغات', 'normal', 3],
      ['Annex', 'الملحق', 'quiet', 4],
    ];
    let roomOrder = 0;
    for (const [building, buildingAr, tier, count] of buildings) {
      for (let i = 1; i <= count; i += 1) {
        roomOrder += 1;
        const code = `Z9R-${building.slice(0, 3).toUpperCase()}-${String(i).padStart(2, '0')}`;
        roomSeed.push({
          code,
          building,
          floor_label: String((i % 3) + 1),
          name_ar: `قاعة ${buildingAr} ${i}`,
          name_en: `${building} ${i}`,
          tier,
          assigned: 0,
          order: roomOrder,
        });
      }
    }
    await insertRows(db, 'rooms', ['code', 'building', 'floor_label', 'name_ar', 'name_en'], roomSeed);
    const roomId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM rooms WHERE code LIKE 'Z9R-%'`))[0]) roomId.set(row.code, row.id);

    const maxLevelFor = (program) => Math.min(program.years, size.pastYears + 1);
    const personas = [
      { key: 'honors', program: 'CSE', level: 3, ability: 94, attendance: 'ok', scholarship: 'merit', transcript: true },
      { key: 'warning', program: 'ECE', level: 2, ability: 78, attendance: 'warning' },
      { key: 'deprived', program: 'PHR', level: 3, ability: 72, attendance: 'deprived' },
      { key: 'hold', program: 'ACC', level: 1, ability: 80, attendance: 'ok', hold: true },
      { key: 'retake', program: 'CSE', level: 4, ability: 54, attendance: 'ok' },
      { key: 'senior', program: 'DNT', level: 5, ability: 92, attendance: 'ok', scholarship: 'dean', transcript: true },
      { key: 'pending', program: 'CS', level: 2, ability: 74, attendance: 'warning' },
      { key: 'withdraw', program: 'JRN', level: 3, ability: 76, attendance: 'ok', withdrawBias: 0.2 },
    ].map((persona) => {
      const program = catalog.programs.find((item) => item.key === persona.program);
      return { ...persona, level: Math.min(persona.level, maxLevelFor(program)), programCode: program.code };
    });

    const counts = new Map(catalog.programs.map((program) => [program.code, 0]));
    personas.forEach((persona) => counts.set(persona.programCode, counts.get(persona.programCode) + 1));
    const remaining = size.students - personas.length;
    const weights = catalog.programs.map((program) => PROGRAM_WEIGHT[program.key] || 1);
    const weightSum = weights.reduce((sum, value) => sum + value, 0);
    const extras = catalog.programs.map((program, index) => Math.floor((remaining * weights[index]) / weightSum));
    let short = remaining - extras.reduce((sum, value) => sum + value, 0);
    for (let i = 0; short > 0; i += 1, short -= 1) extras[i % extras.length] += 1;

    const students = [];
    const named = (index) => person(rng, index);
    personas.forEach((persona, index) => {
      const name = named(index);
      const program = programByCode.get(persona.programCode);
      students.push({
        ...persona,
        ...name,
        login: `${USER_PREFIX}stu${String(index + 1).padStart(4, '0')}`,
        programKey: program.key,
        dept: program.dept,
        facultyKey: program.facultyKey,
        admissionYear: current.year - (persona.level - 1),
        persona: persona.key,
        pin: true,
      });
    });
    let serial = personas.length;
    catalog.programs.forEach((program, index) => {
      const maxLevel = maxLevelFor(program);
      for (let n = 0; n < extras[index]; n += 1, serial += 1) {
        const level = 1 + (n % maxLevel);
        const roll = rng.next();
        let attendance = 'ok';
        if (roll < 0.07) attendance = 'deprived';
        else if (roll < 0.18) attendance = 'warning';
        const ability = roll < 0.08 ? rng.int(90, 98) : roll < 0.2 ? rng.int(46, 58) : rng.int(64, 86);
        const name = named(serial);
        students.push({
          ...name,
          login: `${USER_PREFIX}stu${String(serial + 1).padStart(4, '0')}`,
          programCode: program.code,
          programKey: program.key,
          dept: program.dept,
          facultyKey: program.facultyKey,
          level,
          admissionYear: current.year - (level - 1),
          ability,
          attendance,
          scholarship: ability >= 93 ? 'dean' : ability >= 88 ? 'merit' : null,
          hold: false,
          transcript: false,
          persona: null,
          pin: false,
        });
      }
    });

    const staff = [];
    const pushStaff = (role, count, label) => {
      for (let i = 1; i <= count; i += 1) {
        const name = named(8000 + staff.length);
        const suffix = role === 'admin' && i === 1 ? 'admin' : `${label}${String(i).padStart(2, '0')}`;
        staff.push({ ...name, role, login: `${USER_PREFIX}${suffix}`, index: i });
      }
    };
    pushStaff('admin', size.admins, 'admin');
    pushStaff('instructor', size.doctors, 'doc');
    pushStaff('advisor', size.advisors, 'adv');
    pushStaff('affairs', size.affairs, 'aff');
    pushStaff('management', size.management, 'mgm');
    const doctors = staff.filter((user) => user.role === 'instructor');
    const deptKeys = [...new Set(catalog.programs.map((program) => program.deptKey))];
    doctors.forEach((doctor, index) => {
      const deptKey = index === 0 ? 'CSE' : deptKeys[index % deptKeys.length];
      const dept = catalog.departments.find((item) => item.key === deptKey);
      doctor.dept = dept.code;
      doctor.titleAr = index < Math.floor(doctors.length * 0.7) ? 'د. ' : 'م.م ';
      doctor.titleEn = index < Math.floor(doctors.length * 0.7) ? 'Dr. ' : 'TA ';
    });

    const advisors = staff.filter((user) => user.role === 'advisor');
    let pinned = 0;
    let round = 0;
    for (const student of students) {
      if (advisors.length === 1 || student.pin || (student.programKey === 'CSE' && pinned < 28)) {
        student.advisor = advisors[0].login;
        if (!student.pin && student.programKey === 'CSE') pinned += 1;
      } else {
        const pool = advisors.slice(1);
        student.advisor = pool[round % pool.length].login;
        round += 1;
      }
      student.phone = phone(rng, students.indexOf(student) + 1);
      student.nationalId = nationalId(rng, student.admissionYear - 18, students.indexOf(student) + 1);
    }

    const userRows = [];
    for (const member of staff) {
      userRows.push({
        login_id: member.login,
        password_hash: hashes[member.role],
        full_name_ar: `${member.titleAr || ''}${member.full_name_ar}`,
        full_name_en: `${member.titleEn || ''}${member.full_name_en}`,
        email: `${member.login}${EMAIL_DOMAIN}`,
        role: member.role,
        preferred_lang: member.index % 3 === 0 ? 'en' : 'ar',
      });
    }
    for (const student of students) {
      userRows.push({
        login_id: student.login,
        password_hash: hashes.student,
        full_name_ar: student.full_name_ar,
        full_name_en: student.full_name_en,
        email: `${student.login}${EMAIL_DOMAIN}`,
        role: 'student',
        preferred_lang: student.level % 4 === 0 ? 'en' : 'ar',
      });
    }
    await insertRows(db, 'users', ['login_id', 'password_hash', 'full_name_ar', 'full_name_en', 'email', 'role', 'preferred_lang'], userRows);
    const userId = new Map();
    for (const row of (await db.query(`SELECT id, login_id FROM users WHERE login_id LIKE ?`, [`${USER_PREFIX}%`]))[0]) {
      userId.set(row.login_id, row.id);
    }

    const minorOf = new Map();
    for (const student of students) {
      if (student.level >= 3 && rng.chance(0.04)) {
        const options = catalog.programs.filter((program) => program.facultyKey === student.facultyKey && program.code !== student.programCode);
        if (options.length) minorOf.set(student.login, programId.get(rng.pick(options).code));
      }
    }
    await insertRows(db, 'students', ['user_id', 'student_code', 'department_id', 'level', 'admission_year', 'program_id', 'minor_program_id', 'phone', 'national_id'], students.map((student) => ({
      user_id: userId.get(student.login),
      student_code: student.login,
      department_id: deptId.get(student.dept),
      level: student.level,
      admission_year: student.admissionYear,
      program_id: programId.get(student.programCode),
      minor_program_id: minorOf.get(student.login) || null,
      phone: student.phone,
      national_id: student.nationalId,
    })));
    await insertRows(db, 'instructors', ['user_id', 'department_id'], doctors.map((doctor) => ({
      user_id: userId.get(doctor.login),
      department_id: deptId.get(doctor.dept),
    })));
    await insertRows(db, 'advisor_students', ['advisor_id', 'student_id'], students.map((student) => ({
      advisor_id: userId.get(student.advisor),
      student_id: userId.get(student.login),
    })));

    console.log(`Planning ${students.length} transcripts.`);
    const records = [];
    for (const student of students) {
      const planned = planStudent(student, semesters, courseByCode, catalog.plans, rng);
      for (const record of planned) {
        records.push({ ...record, login: student.login, attendance: student.attendance });
      }
    }

    const currentGroups = new Map();
    for (const record of records) {
      if (!record.current || record.status !== 'enrolled') continue;
      if (!currentGroups.has(record.login)) currentGroups.set(record.login, []);
      currentGroups.get(record.login).push(record.courseCode);
    }
    const { color, max } = colorCourses([...currentGroups.values()]);
    if (max >= DAYS.length * PERIODS.length) {
      throw new Error(`The current timetable needs ${max + 1} slots and only ${DAYS.length * PERIODS.length} exist.`);
    }

    const doctorsByDept = new Map();
    for (const doctor of doctors) {
      if (!doctorsByDept.has(doctor.dept)) doctorsByDept.set(doctor.dept, []);
      doctorsByDept.get(doctor.dept).push(doctor);
    }
    const doc01 = doctors[0];
    const instructorBusy = new Set();
    const roomBusy = new Set();
    const pickInstructor = (deptCode, slot, prefer) => {
      const pool = [...(doctorsByDept.get(deptCode) || []), ...doctors];
      if (prefer) pool.unshift(doc01);
      const found = pool.find((doctor) => !instructorBusy.has(`${doctor.login}:${slot}`));
      if (!found) return null;
      instructorBusy.add(`${found.login}:${slot}`);
      return found;
    };
    const pickRoom = (slot) => {
      const free = roomSeed.filter((room) => room.tier !== 'quiet' && !roomBusy.has(`${room.code}:${slot}`));
      const preferred = free.filter((room) => room.tier === 'busy' && room.assigned < 36);
      const pool = preferred.length ? preferred : free.filter((room) => room.tier === 'normal');
      const room = (pool.length ? pool : free).sort((a, b) => a.assigned - b.assigned || a.order - b.order)[0];
      if (!room) return null;
      roomBusy.add(`${room.code}:${slot}`);
      room.assigned += 1;
      return room;
    };

    const cse = catalog.programs.find((program) => program.key === 'CSE');
    const featured = new Set((catalog.plans[cse.code] || [])[Math.min(4, (catalog.plans[cse.code] || []).length - 1)] || []);
    const offeringKey = (semesterKey, courseCode, section) => `${semesterKey}:${courseCode}:${section}`;
    const offeringPlan = new Map();
    const ensureOffering = (semesterKey, courseCode, section, meeting) => {
      const key = offeringKey(semesterKey, courseCode, section);
      if (offeringPlan.has(key)) return offeringPlan.get(key);
      const course = courseByCode.get(courseCode);
      const term = semesters.find((item) => item.key === semesterKey);
      let instructor = doctorsByDept.get(course.dept)?.[0] || doctors[0];
      let room = null;
      if (meeting) {
        const chosen = pickInstructor(course.dept, meeting.index, featured.has(courseCode));
        room = chosen ? pickRoom(meeting.index) : null;
        if (chosen && room) instructor = chosen;
        else room = null;
      } else {
        const pool = doctorsByDept.get(course.dept) || doctors;
        instructor = pool[Math.abs(courseCode.length) % pool.length];
      }
      const created = {
        key,
        semesterKey,
        courseCode,
        section,
        instructor: instructor.login,
        capacity: 40,
        meeting: meeting && room ? { ...meeting, room } : null,
        termId: term.id,
      };
      offeringPlan.set(key, created);
      return created;
    };

    let edgeCourse = null;
    let swapCourse = null;
    for (const record of records) {
      record.section = '1';
      if (!record.current) {
        ensureOffering(record.semesterKey, record.courseCode, '1', null);
        continue;
      }
      const slot = color.get(record.courseCode) || 0;
      const meeting = slotOf(slot);
      ensureOffering(record.semesterKey, record.courseCode, '1', meeting);
    }

    const byCourse = new Map();
    for (const record of records) {
      if (!record.current || record.status !== 'enrolled') continue;
      if (!byCourse.has(record.courseCode)) byCourse.set(record.courseCode, []);
      byCourse.get(record.courseCode).push(record);
    }
    const slotCount = DAYS.length * PERIODS.length;
    for (const [code, list] of byCourse) {
      if (list.length <= 34) continue;
      const chunks = [];
      for (let index = 0; index < list.length; index += 32) chunks.push(list.slice(index, index + 32));
      for (let section = 1; section < chunks.length; section += 1) {
        const used = new Set();
        for (const record of chunks[section]) {
          for (const other of byCourse.get(code) ? records : []) {
            if (other.login === record.login && other.current && other.courseCode !== code && color.has(other.courseCode)) {
              used.add(color.get(other.courseCode));
            }
          }
        }
        let free = null;
        for (let slot = 0; slot < slotCount; slot += 1) if (!used.has(slot)) { free = slot; break; }
        if (free == null) continue;
        ensureOffering(current.key, code, String(section + 1), slotOf(free));
        for (const record of chunks[section]) record.section = String(section + 1);
        swapCourse = swapCourse || code;
      }
    }
    const sectionCounts = [];
    for (const [code, list] of byCourse) {
      const counts = new Map();
      for (const record of list) counts.set(record.section || '1', (counts.get(record.section || '1') || 0) + 1);
      for (const [section, count] of counts) {
        const offer = offeringPlan.get(offeringKey(current.key, code, section));
        if (!offer) continue;
        offer.capacity = count < 12 ? 40 : count + 6;
        sectionCounts.push({ code, section, count, offer });
      }
    }
    sectionCounts.sort((a, b) => b.count - a.count);
    if (sectionCounts[0]) {
      sectionCounts[0].offer.capacity = sectionCounts[0].count;
      edgeCourse = sectionCounts[0].code;
    }
    if (sectionCounts[1]) sectionCounts[1].offer.capacity = sectionCounts[1].count + 1;

    console.log(`Writing ${offeringPlan.size} sections and ${records.length} enrollments.`);
    const offeringRows = [...offeringPlan.values()].map((offer) => ({
      course_id: courseId.get(offer.courseCode),
      semester_id: offer.termId,
      instructor_id: userId.get(offer.instructor),
      section: offer.section,
      capacity: offer.capacity,
      absence_limit_pct: 25,
    }));
    await insertRows(db, 'course_offerings', ['course_id', 'semester_id', 'instructor_id', 'section', 'capacity', 'absence_limit_pct'], offeringRows);
    const offeringId = new Map();
    for (const row of (await db.query(
      `SELECT o.id, o.section, c.code AS course_code, s.name_en
       FROM course_offerings o
       JOIN courses c ON c.id = o.course_id
       JOIN semesters s ON s.id = o.semester_id
       WHERE c.code LIKE 'Z9%' AND s.name_en LIKE ?`,
      [`${SEMESTER_PREFIX}%`]
    ))[0]) {
      const term = semesters.find((item) => item.name_en === row.name_en);
      offeringId.set(offeringKey(term.key, row.course_code, row.section), row.id);
    }

    const meetings = [];
    for (const offer of offeringPlan.values()) {
      if (!offer.meeting || !offer.meeting.room) continue;
      meetings.push({
        offering_id: offeringId.get(offer.key),
        day_of_week: offer.meeting.day,
        start_time: offer.meeting.start,
        end_time: offer.meeting.end,
        room: offer.meeting.room.code,
        type: courseByCode.get(offer.courseCode).has_practical ? 'lab' : 'lecture',
        room_id: roomId.get(offer.meeting.room.code),
      });
    }
    await insertRows(db, 'offering_meetings', ['offering_id', 'day_of_week', 'start_time', 'end_time', 'room', 'type', 'room_id'], meetings);

    const dates = sessionDates(size.sessions, today, current.start);
    const enrollmentRows = records.map((record) => {
      const absent = record.current ? absentCount(dates.length, record.attendance, rng) : 0;
      record.absent = absent;
      record.deprived = record.current && dates.length > 0 && absent / dates.length >= 0.25 ? 1 : 0;
      return {
        student_id: userId.get(record.login),
        offering_id: offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1')),
        status: record.status,
        approval: record.approval || 'approved',
        deprived: record.deprived,
      };
    }).filter((row) => row.offering_id && row.student_id);
    await insertRows(db, 'enrollments', ['student_id', 'offering_id', 'status', 'approval', 'deprived'], enrollmentRows);
    const enrollmentId = new Map();
    for (const row of (await db.query(
      `SELECT e.id, e.student_id, e.offering_id
       FROM enrollments e JOIN users u ON u.id = e.student_id
       WHERE u.login_id LIKE ?`,
      [`${USER_PREFIX}%`]
    ))[0]) enrollmentId.set(`${row.student_id}:${row.offering_id}`, row.id);

    const gradeRows = [];
    for (const record of records) {
      const offering = offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1'));
      const enrollment = enrollmentId.get(`${userId.get(record.login)}:${offering}`);
      if (!enrollment || record.status === 'dropped') continue;
      const course = courseByCode.get(record.courseCode);
      if (record.current) {
        const full = componentsFor(record.projected, course);
        gradeRows.push({
          enrollment_id: enrollment,
          coursework: full.coursework,
          midterm: course.grade_weights ? null : full.midterm,
          practical: course.has_practical ? full.practical : null,
          final_exam: null,
          total: null,
          letter: null,
          points: null,
          published: 0,
        });
        continue;
      }
      const full = componentsFor(record.total, course);
      const graded = gradeFromTotal(full.total);
      gradeRows.push({
        enrollment_id: enrollment,
        coursework: full.coursework,
        midterm: full.midterm,
        practical: full.practical,
        final_exam: full.final_exam,
        total: full.total,
        letter: graded.letter,
        points: graded.points,
        published: 1,
      });
      record.letter = graded.letter;
      record.points = graded.points;
      record.total = full.total;
    }
    await insertRows(db, 'grades', ['enrollment_id', 'coursework', 'midterm', 'practical', 'final_exam', 'total', 'letter', 'points', 'published'], gradeRows);

    const sessions = [];
    const currentOffers = [...offeringPlan.values()].filter((offer) => offer.semesterKey === current.key && offer.meeting);
    for (const offer of currentOffers) {
      const id = offeringId.get(offer.key);
      dates.forEach((day) => {
        sessions.push({
          offering_id: id,
          session_date: day,
          opened_by: userId.get(offer.instructor),
          qr_secret: crypto.randomBytes(24).toString('hex'),
          status: 'closed',
          closed_at: `${day} 10:00:00`,
          latitude: 29.9615,
          longitude: 30.918,
          indoor_mode: 1,
        });
      });
    }
    const openOffer = currentOffers.find((offer) => offer.instructor === doc01.login) || currentOffers[0];
    if (openOffer) {
      sessions.push({
        offering_id: offeringId.get(openOffer.key),
        session_date: iso(today),
        opened_by: userId.get(openOffer.instructor),
        qr_secret: crypto.randomBytes(24).toString('hex'),
        status: 'open',
        closed_at: null,
        latitude: 29.9615,
        longitude: 30.918,
        indoor_mode: 1,
      });
    }
    await insertRows(db, 'attendance_sessions', ['offering_id', 'session_date', 'opened_by', 'qr_secret', 'status', 'closed_at', 'latitude', 'longitude', 'indoor_mode'], sessions, 300);
    const sessionId = new Map();
    for (const row of (await db.query(
      `SELECT s.id, s.offering_id, s.session_date, s.status
       FROM attendance_sessions s
       JOIN course_offerings o ON o.id = s.offering_id
       JOIN courses c ON c.id = o.course_id
       WHERE c.code LIKE 'Z9%' AND s.status = 'closed'`
    ))[0]) sessionId.set(`${row.offering_id}:${String(row.session_date).slice(0, 10)}`, row.id);

    const attendance = [];
    const currentRecords = records.filter((record) => record.current && record.status === 'enrolled');
    for (const record of currentRecords) {
      const offering = offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1'));
      dates.forEach((day, index) => {
        if (index < record.absent) return;
        const sid = sessionId.get(`${offering}:${day}`);
        if (!sid) return;
        const late = rng.chance(0.08);
        attendance.push({
          session_id: sid,
          student_id: userId.get(record.login),
          status: late ? 'late' : 'present',
          method: late ? 'manual' : 'qr',
          verify_method: rng.chance(0.15) ? 'ble' : 'gps',
          latitude: 29.9615,
          longitude: 30.918,
        });
      });
    }
    await insertRows(db, 'attendance_records', ['session_id', 'student_id', 'status', 'method', 'verify_method', 'latitude', 'longitude'], attendance, 600);
    if (openOffer) {
      const [[openSession]] = await db.query(
        `SELECT id FROM attendance_sessions WHERE offering_id = ? AND status = 'open' LIMIT 1`,
        [offeringId.get(openOffer.key)]
      );
      if (openSession) {
        await db.query(
          `INSERT INTO qr_attendance_sessions (session_id, class_id, doctor_id, qr_token, expires_at)
           VALUES (?,?,?,?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
          [openSession.id, offeringId.get(openOffer.key), userId.get(openOffer.instructor), crypto.randomBytes(16).toString('hex')]
        );
      }
    }

    const assignments = [];
    const quizzes = [];
    const announcements = [];
    const exams = [];
    const materials = [];
    currentOffers.forEach((offer, index) => {
      const id = offeringId.get(offer.key);
      const author = userId.get(offer.instructor);
      assignments.push({
        offering_id: id,
        title: index % 2 === 0 ? 'Problem set' : 'Lab report',
        body: 'Solve the weekly exercises and submit before the due date.',
        due_at: `${addDays(iso(today), 12)} 23:59:00`,
        created_by: author,
      });
      quizzes.push({
        offering_id: id,
        title: 'Weekly check',
        opens_at: `${addDays(iso(today), -2)} 08:00:00`,
        closes_at: `${addDays(iso(today), 14)} 23:59:00`,
        created_by: author,
      });
      announcements.push({
        offering_id: id,
        author_id: author,
        title: 'Office hours this week',
        body: 'Office hours are Sunday and Tuesday from 12:00 to 13:00. Bring your questions on the last lecture.',
      });
      exams.push({
        offering_id: id,
        title: 'Final exam',
        exam_at: `${addDays(current.end, -10)} 09:00:00`,
        created_by: author,
      });
      if (index % 4 === 0) {
        materials.push({
          offering_id: id,
          title: 'Week notes',
          file_name: 'notes.txt',
          file_mime: 'text/plain',
          file_blob: Buffer.from('Z9DEMO lecture notes placeholder.'),
          created_by: author,
        });
      }
    });
    await insertRows(db, 'assignments', ['offering_id', 'title', 'body', 'due_at', 'created_by'], assignments);
    await insertRows(db, 'quizzes', ['offering_id', 'title', 'opens_at', 'closes_at', 'created_by'], quizzes);
    await insertRows(db, 'announcements', ['offering_id', 'author_id', 'title', 'body'], announcements);
    await insertRows(db, 'course_exams', ['offering_id', 'title', 'exam_at', 'created_by'], exams);
    await insertRows(db, 'lecture_materials', ['offering_id', 'title', 'file_name', 'file_mime', 'file_blob', 'created_by'], materials);

    const assignmentId = new Map();
    for (const row of (await db.query(
      `SELECT a.id, a.offering_id FROM assignments a
       JOIN course_offerings o ON o.id = a.offering_id
       JOIN courses c ON c.id = o.course_id WHERE c.code LIKE 'Z9%'`
    ))[0]) assignmentId.set(row.offering_id, row.id);
    const quizId = new Map();
    for (const row of (await db.query(
      `SELECT q.id, q.offering_id FROM quizzes q
       JOIN course_offerings o ON o.id = q.offering_id
       JOIN courses c ON c.id = o.course_id WHERE c.code LIKE 'Z9%'`
    ))[0]) quizId.set(row.offering_id, row.id);

    const questions = [];
    for (const id of quizId.values()) {
      questions.push({ quiz_id: id, kind: 'tf', prompt: 'Attendance is part of the course standing.', choices_json: null, answer: 'true' });
      questions.push({ quiz_id: id, kind: 'mcq', prompt: 'Which mark is a pass?', choices_json: JSON.stringify(['50', '60', '40']), answer: '60' });
    }
    await insertRows(db, 'quiz_questions', ['quiz_id', 'kind', 'prompt', 'choices_json', 'answer'], questions);

    const submissions = [];
    const attempts = [];
    const seenSubmission = new Set();
    currentRecords.forEach((record, index) => {
      if (record.approval !== 'approved') return;
      const offering = offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1'));
      const studentId = userId.get(record.login);
      const skip = record.login === `${USER_PREFIX}stu0001` && record.courseCode === edgeCourse;
      if (!skip && index % 3 !== 0) {
        const key = `${assignmentId.get(offering)}:${studentId}`;
        if (assignmentId.get(offering) && !seenSubmission.has(key)) {
          seenSubmission.add(key);
          submissions.push({
            assignment_id: assignmentId.get(offering),
            student_id: studentId,
            note: 'Submitted on time.',
            grade: rng.int(12, 20),
          });
        }
      }
      if (index % 3 !== 2 && quizId.get(offering)) {
        attempts.push({
          quiz_id: quizId.get(offering),
          student_id: studentId,
          score: record.attendance === 'deprived' ? rng.int(35, 55) : rng.int(60, 98),
          answers_json: JSON.stringify({ 1: 'true', 2: '60' }),
        });
      }
    });
    await insertRows(db, 'assignment_submissions', ['assignment_id', 'student_id', 'note', 'grade'], submissions);
    await insertRows(db, 'quiz_attempts', ['quiz_id', 'student_id', 'score', 'answers_json'], attempts);

    const evaluations = [];
    const seenEval = new Set();
    for (const record of currentRecords) {
      if (!rng.chance(0.25) || record.approval !== 'approved') continue;
      const offering = offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1'));
      const studentId = userId.get(record.login);
      const key = `${offering}:${studentId}`;
      if (seenEval.has(key)) continue;
      seenEval.add(key);
      evaluations.push({
        offering_id: offering,
        student_id: studentId,
        rating: rng.int(3, 5),
        comment: rng.chance(0.5) ? 'Clear lectures and useful examples.' : null,
      });
    }
    await insertRows(db, 'course_evaluations', ['offering_id', 'student_id', 'rating', 'comment'], evaluations);

    const examRows = (await db.query(
      `SELECT e.id, e.offering_id FROM course_exams e
       JOIN course_offerings o ON o.id = e.offering_id
       JOIN courses c ON c.id = o.course_id
       WHERE c.code LIKE 'Z9%' LIMIT 40`
    ))[0];
    const reminders = [];
    for (const exam of examRows) {
      const enrolled = currentRecords.filter((record) => offeringId.get(offeringKey(record.semesterKey, record.courseCode, record.section || '1')) === exam.offering_id).slice(0, 8);
      for (const record of enrolled) reminders.push({ exam_id: exam.id, user_id: userId.get(record.login) });
    }
    await insertRows(db, 'exam_reminder_sent', ['exam_id', 'user_id'], reminders);

    const feeRows = catalog.programs.map((program) => ({
      program_id: programId.get(program.code),
      semester_id: current.id,
      mode: program.feeMode,
      amount: program.feeAmount,
      currency: 'EGP',
    }));
    await insertRows(db, 'fee_plans', ['program_id', 'semester_id', 'mode', 'amount', 'currency'], feeRows);
    const feeByProgram = new Map(catalog.programs.map((program) => [program.code, program]));
    const scholarships = [];
    const invoices = [];
    const holds = [];
    for (const student of students) {
      const sid = userId.get(student.login);
      if (student.scholarship === 'dean') scholarships.push({ student_id: sid, name: "Dean's honors scholarship", kind: 'percent', value: 50, active: 1 });
      else if (student.scholarship === 'merit') scholarships.push({ student_id: sid, name: 'Merit scholarship', kind: 'percent', value: 25, active: 1 });
      else if (rng.chance(0.02)) scholarships.push({ student_id: sid, name: 'Need-based grant', kind: 'amount', value: 2000, active: 1 });
    }
    await insertRows(db, 'scholarships', ['student_id', 'name', 'kind', 'value', 'active'], scholarships);
    const scholarshipOf = new Map();
    for (const row of scholarships) {
      const list = scholarshipOf.get(row.student_id) || [];
      list.push(row);
      scholarshipOf.set(row.student_id, list);
    }
    const creditsOf = new Map();
    for (const record of currentRecords) {
      if (!['enrolled', 'completed', 'failed'].includes(record.status)) continue;
      const hours = Number(courseByCode.get(record.courseCode).credit_hours);
      const sid = userId.get(record.login);
      creditsOf.set(sid, (creditsOf.get(sid) || 0) + hours);
    }
    for (const student of students) {
      const sid = userId.get(student.login);
      const credits = Math.round((creditsOf.get(sid) || 0) * 10) / 10;
      const program = feeByProgram.get(student.programCode);
      const gross = program.feeMode === 'flat' ? program.feeAmount : Math.round(credits * program.feeAmount * 100) / 100;
      let discount = 0;
      for (const gift of scholarshipOf.get(sid) || []) {
        discount += gift.kind === 'percent' ? gross * Number(gift.value) / 100 : Number(gift.value);
      }
      discount = Math.min(gross, Math.round(discount * 100) / 100);
      const net = Math.round((gross - discount) * 100) / 100;
      const unpaid = student.hold || student.ability < 58 && rng.chance(0.45);
      const paidRatio = unpaid ? 0 : student.ability >= 88 || rng.chance(0.7) ? 1 : 0.5;
      const status = paidRatio === 1 ? 'paid' : paidRatio === 0 ? 'open' : 'partial';
      invoices.push({ student_id: sid, semester_id: current.id, credits, gross, discount, net, status, pay: Math.round(net * paidRatio * 100) / 100 });
      if (student.hold || (unpaid && net > 1000 && rng.chance(0.7))) {
        holds.push({
          student_id: sid,
          blocks_registration: 1,
          hides_results: student.hold ? 1 : 0,
          reason: 'Unpaid tuition balance',
        });
      }
    }
    await insertRows(db, 'invoices', ['student_id', 'semester_id', 'credits', 'gross', 'discount', 'net', 'status'], invoices.map(({ pay, ...row }) => row));
    const invoiceId = new Map();
    for (const row of (await db.query(
      `SELECT i.id, i.student_id FROM invoices i JOIN users u ON u.id = i.student_id WHERE u.login_id LIKE ? AND i.semester_id = ?`,
      [`${USER_PREFIX}%`, current.id]
    ))[0]) invoiceId.set(row.student_id, row.id);
    const payments = [];
    for (const invoice of invoices) {
      if (invoice.pay > 0) {
        payments.push({
          invoice_id: invoiceId.get(invoice.student_id),
          amount: invoice.pay,
          method: invoice.pay > 5000 ? 'transfer' : 'cash',
          note: 'Z9DEMO tuition payment',
        });
      }
    }
    await insertRows(db, 'payments', ['invoice_id', 'amount', 'method', 'note'], payments);
    await insertRows(db, 'financial_holds', ['student_id', 'blocks_registration', 'hides_results', 'reason'], holds);

    const pastTerms = semesters.filter((term) => !term.current);
    const pastInvoices = [];
    for (const student of students) {
      if (student.level < 2) continue;
      const term = pastTerms[pastTerms.length - 1];
      const program = feeByProgram.get(student.programCode);
      const credits = 15;
      const gross = program.feeMode === 'flat' ? program.feeAmount : credits * program.feeAmount;
      pastInvoices.push({ student_id: userId.get(student.login), semester_id: term.id, credits, gross, discount: 0, net: gross, status: 'paid' });
    }
    await insertRows(db, 'invoices', ['student_id', 'semester_id', 'credits', 'gross', 'discount', 'net', 'status'], pastInvoices);

    const applicantNames = Array.from({ length: size.admissions }, (_, index) => person(rng, 5000 + index));
    const statuses = ['pending', 'accepted', 'rejected'];
    const applications = applicantNames.map((name, index) => {
      const program = catalog.programs[index % catalog.programs.length];
      const status = index < Math.round(size.admissions * 0.45) ? 'pending' : index < Math.round(size.admissions * 0.75) ? 'accepted' : 'rejected';
      return {
        full_name_ar: name.full_name_ar,
        full_name_en: name.full_name_en,
        email: `applicant${String(index + 1).padStart(4, '0')}${EMAIL_DOMAIN}`,
        phone: phone(rng, 7000 + index),
        national_id: nationalId(rng, current.year - 18, 7000 + index),
        program_id: programId.get(program.code),
        qualification: 'Thanaweya Amma',
        qualification_score: status === 'rejected' ? rng.int(45, 59) : rng.int(62, 99),
        status,
        review_note: status === 'pending' ? null : status === 'accepted' ? 'Meets the faculty minimum.' : 'Below the minimum score.',
        reviewed_by: status === 'pending' ? null : userId.get(staff.find((user) => user.role === 'affairs').login),
        student_user_id: null,
      };
    });
    const acceptedLevel1 = students.filter((student) => student.level === 1).slice(0, 8);
    applications.forEach((application, index) => {
      if (application.status === 'accepted' && acceptedLevel1[index]) {
        application.student_user_id = userId.get(acceptedLevel1[index].login);
      }
    });
    void statuses;
    await insertRows(db, 'admission_applications', ['full_name_ar', 'full_name_en', 'email', 'phone', 'national_id', 'program_id', 'qualification', 'qualification_score', 'status', 'review_note', 'reviewed_by', 'student_user_id'], applications);
    const applicationIds = (await db.query(
      `SELECT id, email, status FROM admission_applications WHERE email LIKE ? ORDER BY id`,
      [`%${EMAIL_DOMAIN}`]
    ))[0];
    const documents = [];
    const placeholder = Buffer.from('Z9DEMO document placeholder');
    for (const application of applicationIds) {
      documents.push({ application_id: application.id, kind: 'id', file_name: 'national-id.txt', file_mime: 'text/plain', file_blob: placeholder });
      if (application.status !== 'pending' || application.id % 2 === 0) {
        documents.push({ application_id: application.id, kind: 'certificate', file_name: 'certificate.txt', file_mime: 'text/plain', file_blob: placeholder });
      }
    }
    await insertRows(db, 'admission_documents', ['application_id', 'kind', 'file_name', 'file_mime', 'file_blob'], documents);

    const limits = {
      creditBands: [
        { minGpa: null, max: 18 },
        { minGpa: 0, max: 14 },
        { minGpa: 2, max: 18 },
        { minGpa: 3, max: 21 },
      ],
      minCredits: 12,
      retakePolicy: 'replace',
      absenceWarnPct: 15,
      absenceDeprivePct: 25,
      withdrawalDeadline: addDays(iso(today), 10),
      excusedWithdrawalDeadline: addDays(iso(today), 24),
      offerHours: 24,
      minScore: 60,
    };
    const [[realRegulation]] = await db.query(
      `SELECT id FROM regulations WHERE active = 1 AND title NOT LIKE ? LIMIT 1`,
      [`${REGULATION_PREFIX}%`]
    );
    const regulationRows = catalog.faculties.map((faculty, index) => ({
      faculty_id: facultyId.get(faculty.code),
      title: `${REGULATION_PREFIX}${faculty.name_en}`,
      body: `${faculty.name_en} follows the university credit-hour regulation. Absence of 15 percent warns the student. Absence of 25 percent deprives the student from the exam. Retaken courses replace the earlier grade.`,
      limits_json: JSON.stringify(limits),
      active: 0,
    }));
    regulationRows.push({
      faculty_id: null,
      title: `${REGULATION_PREFIX}Undergraduate academic regulation`,
      body: 'Credit hour limits depend on the cumulative GPA. A student with no GPA may register 18 hours. Below 2.00 the cap is 14 hours. From 2.00 the cap is 18 hours. From 3.00 the cap is 21 hours. The minimum load is 12 hours. Absence of 15 percent warns the student and absence of 25 percent deprives the student from the exam. A retake replaces the earlier grade. The pass mark is 60.',
      limits_json: JSON.stringify(limits),
      active: realRegulation ? 0 : 1,
    });
    await insertRows(db, 'regulations', ['faculty_id', 'title', 'body', 'limits_json', 'active'], regulationRows);

    const skillDefs = [
      ['Z9SK-PROG', 'البرمجة', 'Programming', ['Programming', 'Object-Oriented', 'Data Structures', 'Algorithms']],
      ['Z9SK-DATA', 'البيانات', 'Data', ['Database', 'Data Science', 'Business Intelligence', 'Data Governance']],
      ['Z9SK-WEB', 'الويب', 'Web', ['Web']],
      ['Z9SK-AI', 'الذكاء الاصطناعي', 'Artificial intelligence', ['Artificial Intelligence', 'Machine Learning']],
      ['Z9SK-SEC', 'الأمن', 'Security', ['Security', 'Assurance']],
      ['Z9SK-NET', 'الشبكات', 'Networks', ['Networks', 'Communications']],
      ['Z9SK-CIRC', 'الدوائر', 'Circuits', ['Circuit', 'Electronic', 'Power']],
      ['Z9SK-BUILD', 'الإنشاء', 'Construction', ['Concrete', 'Structural', 'Construction', 'Architectural']],
      ['Z9SK-CLIN', 'المهارة الإكلينيكية', 'Clinical care', ['Clinical', 'Pharmacy', 'Dental', 'Operative']],
      ['Z9SK-WRITE', 'الكتابة', 'Writing', ['Writing', 'Journal', 'Translation', 'Reporting']],
      ['Z9SK-LEAD', 'القيادة', 'Leadership', ['Management', 'Marketing', 'Campaign']],
      ['Z9SK-FIN', 'التحليل المالي', 'Financial analysis', ['Accounting', 'Finance', 'Audit']],
    ];
    await insertRows(db, 'skills', ['code', 'name_ar', 'name_en'], skillDefs.map(([code, name_ar, name_en]) => ({ code, name_ar, name_en })));
    const skillId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM skills WHERE code LIKE 'Z9SK-%'`))[0]) skillId.set(row.code, row.id);
    const courseSkills = [];
    for (const course of catalog.courses) {
      for (const [code, , , words] of skillDefs) {
        if (words.some((word) => course.name_en.includes(word))) {
          courseSkills.push({ course_id: courseId.get(course.code), skill_id: skillId.get(code), weight: 1 });
        }
      }
    }
    await insertRows(db, 'course_skills', ['course_id', 'skill_id', 'weight'], courseSkills);
    const tracks = [
      ['Z9TR-SWE', 'هندسة البرمجيات', 'Software engineering', ['Z9SK-PROG', 'Z9SK-WEB', 'Z9SK-DATA']],
      ['Z9TR-AI', 'الذكاء الاصطناعي', 'Artificial intelligence', ['Z9SK-AI', 'Z9SK-PROG', 'Z9SK-DATA']],
      ['Z9TR-SEC', 'الأمن السيبراني', 'Cybersecurity', ['Z9SK-SEC', 'Z9SK-NET']],
      ['Z9TR-PWR', 'هندسة القوى', 'Power engineering', ['Z9SK-CIRC']],
      ['Z9TR-CIV', 'الهندسة المدنية', 'Civil engineering', ['Z9SK-BUILD']],
      ['Z9TR-CLN', 'الرعاية الصحية', 'Clinical practice', ['Z9SK-CLIN']],
      ['Z9TR-MED', 'الإعلام', 'Media practice', ['Z9SK-WRITE', 'Z9SK-LEAD']],
      ['Z9TR-ACC', 'المحاسبة', 'Accounting practice', ['Z9SK-FIN', 'Z9SK-DATA']],
    ];
    await insertRows(db, 'career_tracks', ['code', 'name_ar', 'name_en'], tracks.map(([code, name_ar, name_en]) => ({ code, name_ar, name_en })));
    const trackId = new Map();
    for (const row of (await db.query(`SELECT id, code FROM career_tracks WHERE code LIKE 'Z9TR-%'`))[0]) trackId.set(row.code, row.id);
    const trackSkills = [];
    for (const [code, , , skills] of tracks) {
      skills.forEach((skill) => trackSkills.push({ track_id: trackId.get(code), skill_id: skillId.get(skill), weight: 1 }));
    }
    await insertRows(db, 'track_skills', ['track_id', 'skill_id', 'weight'], trackSkills);

    const secret = process.env.TRANSCRIPT_SECRET || process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
    const transcriptStudents = students.filter((student) => student.transcript || student.level >= 3).slice(0, size.transcripts);
    for (let index = 0; index < transcriptStudents.length; index += 1) {
      const student = transcriptStudents[index];
      const sid = userId.get(student.login);
      const standing = standingFromAttempts((await db.query(
        `SELECT e.id AS enrollment_id, c.id AS course_id, c.credit_hours, g.points, g.letter, s.start_date
         FROM enrollments e
         JOIN course_offerings o ON o.id = e.offering_id
         JOIN semesters s ON s.id = o.semester_id
         JOIN courses c ON c.id = o.course_id
         JOIN grades g ON g.enrollment_id = e.id AND g.published = 1
         WHERE e.student_id = ? AND e.status IN ('completed','failed')`,
        [sid]
      ))[0]);
      const courses = (await db.query(
        `SELECT s.name_en AS term, c.code, c.name_en AS name, c.credit_hours AS credits, g.letter, g.points
         FROM enrollments e
         JOIN course_offerings o ON o.id = e.offering_id
         JOIN semesters s ON s.id = o.semester_id
         JOIN courses c ON c.id = o.course_id
         JOIN grades g ON g.enrollment_id = e.id AND g.published = 1
         WHERE e.student_id = ? AND e.status IN ('completed','failed')
         ORDER BY s.start_date, c.code`,
        [sid]
      ))[0];
      const program = programByCode.get(student.programCode);
      const payload = {
        serial: `${SERIAL_PREFIX}TR-${String(index + 1).padStart(6, '0')}`,
        kind: 'transcript',
        student_code: student.login,
        name_en: student.full_name_en,
        name_ar: student.full_name_ar,
        program: program.code,
        department: catalog.departments.find((dept) => dept.code === student.dept).name_en,
        level: student.level,
        admission_year: student.admissionYear,
        cgpa: standing.cgpa,
        credits_earned: standing.credits_earned,
        courses: courses.map((row) => ({
          term: row.term,
          code: row.code,
          name: row.name,
          credits: Number(row.credits),
          letter: row.letter,
          points: Number(row.points),
        })),
      };
      const signed = signTranscript(payload, secret);
      await db.query(
        `INSERT INTO issued_documents (student_id, kind, serial, payload_hash, signature, payload_json)
         VALUES (?,?,?,?,?,?)`,
        [sid, 'transcript', payload.serial, signed.hash, signed.signature, JSON.stringify(payload)]
      );
    }

    const warnings = [];
    const academic = [];
    for (const student of students) {
      const sid = userId.get(student.login);
      const mine = currentRecords.filter((record) => record.login === student.login && record.status === 'enrolled');
      const sessions = mine.length * dates.length;
      const absent = mine.reduce((sum, record) => sum + record.absent, 0);
      const absencePct = sessions ? Math.round((absent / sessions) * 1000) / 10 : 0;
      const standing = standingFromAttempts(records.filter((record) => record.login === student.login && record.points != null).map((record, order) => ({
        enrollment_id: order + 1,
        course_id: record.courseCode,
        credit_hours: courseByCode.get(record.courseCode).credit_hours,
        points: record.points,
        letter: record.letter,
        start_date: semesters.find((term) => term.key === record.semesterKey).start,
      })));
      const midterms = mine.map((record) => record.projected).filter((value) => value != null);
      const mid = midterms.length ? (midterms.reduce((sum, value) => sum + value, 0) / midterms.length) * 0.2 : null;
      const score = riskScore({
        absencePct,
        midtermPct: mid == null ? null : (mid / 20) * 100,
        gpa: standing.cgpa,
      });
      if (score.level !== 'low') {
        warnings.push({ student_id: sid, score: score.score, level: score.level, reasons_json: JSON.stringify(score.reasons) });
      }
      if (score.level === 'high' && academic.length < 40) {
        academic.push({
          student_id: sid,
          advisor_id: userId.get(student.advisor),
          level: standing.cgpa != null && standing.cgpa < 2 ? 'probation' : 'warning',
          message: 'Please meet your advisor. Attendance or grades need attention this term.',
        });
      }
    }
    await insertRows(db, 'early_warnings', ['student_id', 'score', 'level', 'reasons_json'], warnings);
    await insertRows(db, 'academic_warnings', ['student_id', 'advisor_id', 'level', 'message'], academic);

    const enrolledInEdge = new Set(records.filter((record) => record.current && record.courseCode === edgeCourse).map((record) => record.login));
    const waitStudents = students.filter((student) => edgeCourse && !enrolledInEdge.has(student.login)).slice(0, 7);
    const waitOffer = edgeCourse ? offeringPlan.get(offeringKey(current.key, edgeCourse, '1')) : null;
    if (waitOffer && waitStudents.length) {
      const waitRows = waitStudents.map((student, index) => ({
        offering_id: offeringId.get(waitOffer.key),
        student_id: userId.get(student.login),
        position: index + 1,
        status: index < 4 ? 'waiting' : index === 4 ? 'offered' : index === 5 ? 'expired' : 'cancelled',
        offer_expires_at: index === 4 ? `${addDays(iso(today), 2)} 18:00:00` : index === 5 ? `${addDays(iso(today), -2)} 18:00:00` : null,
      }));
      await insertRows(db, 'section_waitlist', ['offering_id', 'student_id', 'position', 'status', 'offer_expires_at'], waitRows);
    }
    if (swapCourse) {
      const section1Student = records.find((record) => record.current && record.courseCode === swapCourse && record.section === '1' && record.status === 'enrolled');
      const section2Student = records.find((record) => record.current && record.courseCode === swapCourse && record.section === '2' && record.status === 'enrolled');
      if (section1Student && section2Student) {
        const left = enrollmentId.get(`${userId.get(section1Student.login)}:${offeringId.get(offeringKey(current.key, swapCourse, '1'))}`);
        const right = enrollmentId.get(`${userId.get(section2Student.login)}:${offeringId.get(offeringKey(current.key, swapCourse, '2'))}`);
        if (left && right) {
          await db.query(
            `INSERT INTO section_swaps (student_a, enrollment_a, student_b, enrollment_b, status) VALUES (?,?,?,?, 'pending')`,
            [userId.get(section1Student.login), left, userId.get(section2Student.login), right]
          );
          await db.query(
            `INSERT INTO section_swaps (student_a, enrollment_a, student_b, enrollment_b, status) VALUES (?,?,?,?, 'rejected')`,
            [userId.get(section2Student.login), right, userId.get(section1Student.login), left]
          );
        }
      }
    }

    const chatLines = [
      ['user', 'What is my GPA and how many credits do I still need?'],
      ['assistant', 'Your cumulative GPA is on the dashboard. The degree audit lists the remaining required courses.'],
      ['user', 'هل يمكنني إضافة مقرر آخر هذا الفصل؟'],
      ['assistant', 'يمكنك الإضافة إذا كان التسجيل مفتوحا ولم تتجاوز الحد الأقصى للساعات.'],
    ];
    const chatStudents = students.filter((student) => student.level > 1).slice(0, size.chats);
    for (const student of chatStudents) {
      for (const [role, content] of chatLines) {
        await db.query('INSERT INTO chat_messages (student_id, role, content) VALUES (?,?,?)', [userId.get(student.login), role, content]);
      }
      await db.query(
        'INSERT INTO chat_usage (student_id, usage_date, message_count) VALUES (?,?,?)',
        [userId.get(student.login), iso(today), chatLines.length]
      );
    }
    const [[sampleMessage]] = await db.query(
      `SELECT id, student_id FROM chat_messages WHERE role = 'assistant' AND student_id IN (?) ORDER BY id DESC LIMIT 1`,
      [chatStudents.map((student) => userId.get(student.login))]
    );
    if (sampleMessage) {
      await db.query('INSERT INTO chat_feedback (message_id, student_id, vote) VALUES (?,?,1)', [sampleMessage.id, sampleMessage.student_id]);
    }
    const assistantUsers = staff.filter((user) => ['instructor', 'advisor', 'admin', 'affairs', 'management'].includes(user.role)).slice(0, 8);
    for (const user of assistantUsers) {
      await db.query('INSERT INTO assistant_messages (user_id, role, content) VALUES (?,?,?)', [userId.get(user.login), 'user', 'Who is closest to the absence limit this week?']);
      await db.query('INSERT INTO assistant_messages (user_id, role, content) VALUES (?,?,?)', [userId.get(user.login), 'assistant', 'Students above 15 percent absence are on the early-warning list. Open the radar to review them.']);
      await db.query('INSERT INTO assistant_usage (user_id, usage_date, message_count) VALUES (?,?,2)', [userId.get(user.login), iso(today)]);
    }

    const notices = [];
    const prefs = [];
    for (const student of students.slice(0, 80)) {
      const sid = userId.get(student.login);
      notices.push({ user_id: sid, type: 'exam_reminder', data: JSON.stringify({ title: 'Final exams begin next month' }), is_read: 0 });
      notices.push({ user_id: sid, type: 'grades_published', data: JSON.stringify({ term: current.name_en }), is_read: 1 });
      if (student.attendance !== 'ok') {
        notices.push({ user_id: sid, type: 'absence_warning', data: JSON.stringify({ level: student.attendance }), is_read: 0 });
      }
    }
    for (const user of staff) {
      prefs.push({ user_id: userId.get(user.login), type: 'announcement', enabled: 1 });
      if (user.role === 'advisor') prefs.push({ user_id: userId.get(user.login), type: 'academic_warning', enabled: 1 });
    }
    await insertRows(db, 'notifications', ['user_id', 'type', 'data', 'is_read'], notices);
    await insertRows(db, 'notification_preferences', ['user_id', 'type', 'enabled'], prefs);
    await insertRows(db, 'notification_dedup', ['user_id', 'dedup_key'], students.slice(0, 20).map((student) => ({
      user_id: userId.get(student.login),
      dedup_key: `z9demo:welcome:${student.login}`,
    })));

    const messages = [];
    const docByDept = new Map(doctors.map((doctor) => [doctor.dept, doctor]));
    for (const student of students.filter((item) => item.persona).concat(students.slice(8, 20))) {
      const doctor = docByDept.get(student.dept) || doc01;
      messages.push({
        sender_id: userId.get(student.login),
        receiver_id: userId.get(doctor.login),
        subject: 'Question about the assignment',
        body: 'I would like to confirm the submission time for this week.',
        is_read: 0,
      });
    }
    await insertRows(db, 'messages', ['sender_id', 'receiver_id', 'subject', 'body', 'is_read'], messages);

    const resetUsers = students.slice(0, 4);
    for (let i = 0; i < resetUsers.length; i += 1) {
      const tokenHash = crypto.randomBytes(32).toString('hex');
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at)
         VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 2 DAY), NOW())`,
        [userId.get(resetUsers[i].login), tokenHash]
      );
    }
    const admin = staff.find((user) => user.role === 'admin');
    const activity = [
      ['user.create', 'users', 'Loaded the demo directory'],
      ['offering.create', 'course_offerings', 'Opened the current demo timetable'],
      ['grade.publish', 'grades', 'Published previous-term demo grades'],
      ['regulation.save', 'regulations', 'Saved the demo undergraduate regulation'],
      ['admission.review', 'admission_applications', 'Reviewed the demo admissions queue'],
    ];
    await insertRows(db, 'activity_log', ['actor_id', 'action', 'entity', 'detail'], activity.map(([action, entity, detail]) => ({
      actor_id: userId.get(admin.login),
      action,
      entity,
      detail,
    })));
    await db.query('INSERT INTO app_settings (setting_key, setting_value, updated_by) VALUES (?,?,?)', [
      SETTING_KEY,
      `${sizeName}:${rng.seed}`,
      userId.get(admin.login),
    ]);

    await verifyDemo({ students, userId, current, dates, secret });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`Demo data ready in ${seconds}s.`);
    console.log(credentialFileNote());
    await printCounts();
    console.log('Sample logins:');
    console.log(`  admin        ${USER_PREFIX}admin`);
    console.log(`  instructor   ${doc01.login}`);
    console.log(`  advisor      ${advisors[0].login}`);
    console.log(`  affairs      ${staff.find((user) => user.role === 'affairs').login}`);
    console.log(`  management   ${staff.find((user) => user.role === 'management').login}`);
    console.log(`  student      ${USER_PREFIX}stu0001`);
    if (!markCurrent) console.log('A non-demo semester is already current. The demo semester was left inactive.');
    const [[featuredOffering]] = await db.query(
      `SELECT o.id, c.code, c.name_en
       FROM course_offerings o
       JOIN courses c ON c.id = o.course_id
       JOIN users u ON u.id = o.instructor_id
       JOIN semesters s ON s.id = o.semester_id
       WHERE u.login_id = ? AND s.name_en = ?
       ORDER BY o.id LIMIT 1`,
      [doc01.login, current.name_en]
    );
    if (featuredOffering) console.log(`Instructor course: /doctor/offerings/${featuredOffering.id} ${featuredOffering.code} ${featuredOffering.name_en}`);
    const [[issuedSerial]] = await db.query(
      `SELECT serial FROM issued_documents WHERE serial LIKE ? ORDER BY id LIMIT 1`,
      [`${SERIAL_PREFIX}%`]
    );
    if (issuedSerial) console.log(`Verify code: ${issuedSerial.serial}`);
  } finally {
    await db.end();
  }
}

async function verifyDemo({ students, userId, current, dates, secret }) {
  const { verifyTranscript } = require('../domain/transcriptVerify');
  const honors = userId.get(`${USER_PREFIX}stu0001`);
  const warned = userId.get(`${USER_PREFIX}stu0002`);
  const deprived = userId.get(`${USER_PREFIX}stu0003`);
  const held = userId.get(`${USER_PREFIX}stu0004`);
  const { getStanding } = require('../services/gpa');
  const standing = await getStanding(db, honors);
  if (standing.cgpa == null || standing.cgpa < 3.4) throw new Error(`Expected an honors GPA for stu0001, got ${standing.cgpa}`);

  const [grades] = await db.query(
    `SELECT g.total, g.letter, g.points, e.status
     FROM grades g JOIN enrollments e ON e.id = g.enrollment_id
     JOIN users u ON u.id = e.student_id
     WHERE g.published = 1 AND u.login_id LIKE ?`,
    [`${USER_PREFIX}%`]
  );
  for (const row of grades) {
    const expected = gradeFromTotal(Number(row.total));
    if (expected.letter !== row.letter || Number(expected.points) !== Number(row.points)) {
      throw new Error(`Grade ${row.total} stored as ${row.letter}/${row.points}`);
    }
    const status = expected.points > 0 ? 'completed' : 'failed';
    if (row.status !== status) throw new Error(`Enrollment status ${row.status} does not match ${row.letter}`);
  }

  const [[retake]] = await db.query(
    `SELECT c.code FROM enrollments a
     JOIN enrollments b ON b.student_id = a.student_id AND b.id <> a.id
     JOIN course_offerings oa ON oa.id = a.offering_id
     JOIN course_offerings ob ON ob.id = b.offering_id AND ob.course_id = oa.course_id
     JOIN courses c ON c.id = oa.course_id
     JOIN users u ON u.id = a.student_id
     WHERE u.login_id LIKE ? AND a.status = 'failed' AND b.status IN ('completed','enrolled')
     LIMIT 1`,
    [`${USER_PREFIX}%`]
  );
  if (!retake) throw new Error('Expected at least one retake after a failed attempt.');
  const [[dropped]] = await db.query(
    `SELECT e.id FROM enrollments e JOIN users u ON u.id = e.student_id
     WHERE u.login_id LIKE ? AND e.status = 'dropped' LIMIT 1`,
    [`${USER_PREFIX}%`]
  );
  if (!dropped) throw new Error('Expected at least one withdrawal.');

  const absenceFor = async (studentId) => {
    const [[row]] = await db.query(
      `SELECT SUM(sess.status = 'closed') AS total,
              SUM(sess.status = 'closed' AND ar.student_id IS NOT NULL) AS attended
       FROM enrollments e
       JOIN course_offerings o ON o.id = e.offering_id AND o.semester_id = ?
       JOIN attendance_sessions sess ON sess.offering_id = o.id
       LEFT JOIN attendance_records ar ON ar.session_id = sess.id AND ar.student_id = e.student_id
         AND ar.status IN ('present','late','excused')
       WHERE e.student_id = ? AND e.status = 'enrolled'`,
      [current.id, studentId]
    );
    const total = Number(row.total) || 0;
    const attended = Number(row.attended) || 0;
    return total ? ((total - attended) / total) * 100 : 0;
  };
  const warnedPct = await absenceFor(warned);
  if (warnedPct < 15 || warnedPct >= 25) throw new Error(`Warning student absence is ${warnedPct}%`);
  const [[deprivedRow]] = await db.query(
    `SELECT COUNT(*) AS n FROM enrollments WHERE student_id = ? AND deprived = 1 AND status = 'enrolled'`,
    [deprived]
  );
  if (Number(deprivedRow.n) < 1) throw new Error('Deprived student has no deprived enrollment.');
  const [[hold]] = await db.query('SELECT blocks_registration FROM financial_holds WHERE student_id = ?', [held]);
  if (!hold || Number(hold.blocks_registration) !== 1) throw new Error('Expected a financial hold on stu0004.');

  const [[clash]] = await db.query(
    `SELECT e.student_id
     FROM enrollments e
     JOIN offering_meetings m1 ON m1.offering_id = e.offering_id
     JOIN enrollments e2 ON e2.student_id = e.student_id AND e2.id > e.id AND e2.status = 'enrolled'
     JOIN offering_meetings m2 ON m2.offering_id = e2.offering_id AND m2.day_of_week = m1.day_of_week
     JOIN course_offerings o1 ON o1.id = e.offering_id AND o1.semester_id = ?
     JOIN course_offerings o2 ON o2.id = e2.offering_id AND o2.semester_id = o1.semester_id
     WHERE e.status = 'enrolled' AND m1.start_time < m2.end_time AND m2.start_time < m1.end_time
     LIMIT 1`,
    [current.id]
  );
  if (clash) throw new Error(`Student ${clash.student_id} has a timetable clash.`);
  const [[roomClash]] = await db.query(
    `SELECT m1.room FROM offering_meetings m1
     JOIN offering_meetings m2 ON m2.id > m1.id AND m2.room = m1.room AND m2.day_of_week = m1.day_of_week
     JOIN course_offerings o1 ON o1.id = m1.offering_id AND o1.semester_id = ?
     JOIN course_offerings o2 ON o2.id = m2.offering_id AND o2.semester_id = o1.semester_id
     WHERE m1.start_time < m2.end_time AND m2.start_time < m1.end_time
     LIMIT 1`,
    [current.id]
  );
  if (roomClash) throw new Error(`Room ${roomClash.room} is double booked.`);
  const [[doctorClash]] = await db.query(
    `SELECT u.login_id
     FROM offering_meetings m1
     JOIN offering_meetings m2 ON m2.id > m1.id AND m2.day_of_week = m1.day_of_week
     JOIN course_offerings o1 ON o1.id = m1.offering_id AND o1.semester_id = ?
     JOIN course_offerings o2 ON o2.id = m2.offering_id AND o2.semester_id = o1.semester_id AND o2.instructor_id = o1.instructor_id
     JOIN users u ON u.id = o1.instructor_id
     WHERE m1.start_time < m2.end_time AND m2.start_time < m1.end_time
     LIMIT 1`,
    [current.id]
  );
  if (doctorClash) throw new Error(`Instructor ${doctorClash.login_id} is double booked.`);

  const [[issued]] = await db.query(
    `SELECT payload_json, payload_hash, signature FROM issued_documents WHERE student_id = ? LIMIT 1`,
    [honors]
  );
  if (!issued || !verifyTranscript(JSON.parse(issued.payload_json), issued.payload_hash, issued.signature, secret)) {
    throw new Error('The sample transcript does not verify.');
  }
  void students;
  void dates;
  console.log(`Checks passed. stu0001 GPA ${standing.cgpa}. Warning absence ${warnedPct.toFixed(1)}%.`);
}

async function printCounts() {
  const [tables] = await db.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`
  );
  console.log('Rows per table:');
  for (const table of tables) {
    const [[row]] = await db.query(`SELECT COUNT(*) AS n FROM \`${table.name}\``);
    console.log(`  ${table.name}\t${row.n}`);
  }
}

module.exports = { seedDemo };

if (require.main === module) {
  seedDemo(process.argv).catch((error) => {
    console.error(error.stack || error.message);
    process.exit(1);
  });
}
