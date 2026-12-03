const db = require('../../config/db');
const { HttpError } = require('../../utils/errors');
const { weightsValid } = require('../../domain/gpaPolicy');

function required(body, keys) {
  if (keys.some((key) => body[key] == null || String(body[key]).trim() === '')) throw new HttpError(400, 'MISSING_FIELDS');
}

async function listFaculties() {
  const [rows] = await db.query(
    `SELECT f.*, (SELECT COUNT(*) FROM departments d WHERE d.faculty_id = f.id) AS departments
     FROM faculties f ORDER BY f.code`
  );
  return rows;
}

async function saveFaculty(body) {
  required(body, ['code', 'name_ar', 'name_en']);
  const code = String(body.code).trim().toUpperCase();
  if (body.id) {
    await db.query('UPDATE faculties SET code = ?, name_ar = ?, name_en = ? WHERE id = ?', [code, body.name_ar.trim(), body.name_en.trim(), body.id]);
    return { id: Number(body.id) };
  }
  const [created] = await db.query('INSERT INTO faculties (code, name_ar, name_en) VALUES (?,?,?)', [code, body.name_ar.trim(), body.name_en.trim()]);
  return { id: created.insertId };
}

async function assignDepartment(departmentId, facultyId) {
  await db.query('UPDATE departments SET faculty_id = ? WHERE id = ?', [facultyId || null, departmentId]);
}

async function listPrograms() {
  const [rows] = await db.query(
    `SELECT p.*, d.code AS department_code, d.name_ar AS department_ar, d.name_en AS department_en,
            f.code AS faculty_code
     FROM programs p
     JOIN departments d ON d.id = p.department_id
     LEFT JOIN faculties f ON f.id = p.faculty_id
     ORDER BY p.code`
  );
  return rows;
}

async function saveProgram(body) {
  required(body, ['code', 'name_ar', 'name_en', 'department_id']);
  const code = String(body.code).trim().toUpperCase();
  const credits = Number(body.total_credits || 140);
  if (body.id) {
    await db.query(
      'UPDATE programs SET code=?, name_ar=?, name_en=?, department_id=?, faculty_id=?, total_credits=? WHERE id=?',
      [code, body.name_ar.trim(), body.name_en.trim(), body.department_id, body.faculty_id || null, credits, body.id]
    );
    return { id: Number(body.id) };
  }
  const [created] = await db.query(
    'INSERT INTO programs (code, name_ar, name_en, department_id, faculty_id, total_credits) VALUES (?,?,?,?,?,?)',
    [code, body.name_ar.trim(), body.name_en.trim(), body.department_id, body.faculty_id || null, credits]
  );
  return { id: created.insertId };
}

async function requirements(programId) {
  const [rows] = await db.query(
    `SELECT r.id, r.kind, r.elective_group, r.min_credits, c.id AS course_id, c.code, c.name_ar, c.name_en, c.credit_hours
     FROM program_requirements r JOIN courses c ON c.id = r.course_id
     WHERE r.program_id = ? ORDER BY r.kind, c.code`,
    [programId]
  );
  return rows;
}

async function addRequirement(programId, body) {
  required(body, ['course_id', 'kind']);
  if (!['required', 'elective', 'project'].includes(body.kind)) throw new HttpError(400, 'MISSING_FIELDS');
  const [created] = await db.query(
    'INSERT INTO program_requirements (program_id, course_id, kind, elective_group, min_credits) VALUES (?,?,?,?,?)',
    [programId, body.course_id, body.kind, body.elective_group || null, body.min_credits == null ? null : Number(body.min_credits)]
  );
  return { id: created.insertId };
}

async function removeRequirement(id) {
  await db.query('DELETE FROM program_requirements WHERE id = ?', [id]);
}

async function setCoreqs(courseId, coreqIds) {
  const ids = [...new Set((coreqIds || []).map(Number))].filter((id) => id && id !== Number(courseId));
  await db.query('DELETE FROM course_corequisites WHERE course_id = ?', [courseId]);
  for (const id of ids) {
    await db.query('INSERT INTO course_corequisites (course_id, corequisite_id) VALUES (?,?)', [courseId, id]);
  }
  return ids;
}

async function setWeights(courseId, weights) {
  if (weights == null || weights === '') {
    await db.query('UPDATE courses SET grade_weights = NULL WHERE id = ?', [courseId]);
    return null;
  }
  if (!weightsValid(weights)) throw new HttpError(400, 'INVALID_WEIGHTS');
  const stored = JSON.stringify({
    coursework: Number(weights.coursework) || 0,
    midterm: Number(weights.midterm) || 0,
    practical: Number(weights.practical) || 0,
    final_exam: Number(weights.final_exam) || 0,
  });
  await db.query('UPDATE courses SET grade_weights = ? WHERE id = ?', [stored, courseId]);
  return stored;
}

async function graph() {
  const [courses] = await db.query('SELECT id, code, name_ar, name_en, credit_hours, department_id, grade_weights FROM courses ORDER BY code');
  const [prereq] = await db.query('SELECT course_id, prerequisite_id FROM course_prerequisites');
  const [coreq] = await db.query('SELECT course_id, corequisite_id FROM course_corequisites');
  return { courses, prerequisites: prereq, corequisites: coreq };
}

async function saveRegulation(body) {
  required(body, ['title', 'body']);
  const limits = body.limits && typeof body.limits === 'object' ? body.limits : {};
  if (body.id) {
    await db.query(
      'UPDATE regulations SET title=?, body=?, limits_json=?, active=?, faculty_id=? WHERE id=?',
      [body.title.trim(), body.body, JSON.stringify(limits), body.active === false ? 0 : 1, body.faculty_id || null, body.id]
    );
    if (body.active !== false) await db.query('UPDATE regulations SET active = 0 WHERE id <> ?', [body.id]);
    return { id: Number(body.id) };
  }
  if (body.active !== false) await db.query('UPDATE regulations SET active = 0');
  const [created] = await db.query(
    'INSERT INTO regulations (title, body, limits_json, active, faculty_id) VALUES (?,?,?,?,?)',
    [body.title.trim(), body.body, JSON.stringify(limits), body.active === false ? 0 : 1, body.faculty_id || null]
  );
  return { id: created.insertId };
}

async function listRegulations() {
  const [rows] = await db.query('SELECT id, title, body, limits_json, active, faculty_id, updated_at FROM regulations ORDER BY id DESC');
  return rows.map((row) => ({ ...row, limits: JSON.parse(row.limits_json || '{}') }));
}

module.exports = {
  listFaculties, saveFaculty, assignDepartment, listPrograms, saveProgram,
  requirements, addRequirement, removeRequirement, setCoreqs, setWeights, graph,
  saveRegulation, listRegulations,
};
