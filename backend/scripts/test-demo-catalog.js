const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCatalog } = require('../src/demo/catalog');
const { splitScore } = require('../src/demo/grades');
const { computeTotal, gradeFromTotal } = require('../src/services/gpa');

test('demo catalog has faculties, prerequisite chains, and at least 150 courses', () => {
  const catalog = buildCatalog();
  assert.ok(catalog.faculties.length >= 8, catalog.faculties.length);
  assert.ok(catalog.programs.length >= 16, catalog.programs.length);
  assert.ok(catalog.courses.length >= 150, catalog.courses.length);
  const codes = new Set(catalog.courses.map((course) => course.code));
  assert.equal(codes.size, catalog.courses.length);
  for (const course of catalog.courses) {
    for (const code of course.prereq) {
      assert.ok(codes.has(code), course.code);
      assert.notEqual(code, course.code);
    }
    for (const code of course.coreq) {
      assert.ok(codes.has(code), course.code);
      assert.notEqual(code, course.code);
    }
  }
  let chained = 0;
  for (const course of catalog.courses) chained += course.prereq.length;
  assert.ok(chained >= 80, chained);
  for (const program of catalog.programs) {
    const terms = catalog.plans[program.code];
    assert.equal(terms.length, program.years * 2, program.code);
    const thin = terms.filter((term) => term.length < 3);
    assert.equal(thin.length, 0, `${program.code} has a thin term`);
    const reqs = catalog.requirements.filter((row) => row.program === program.code);
    assert.ok(reqs.some((row) => row.kind === 'required'));
    assert.ok(reqs.some((row) => row.kind === 'project'));
  }
});

test('component scores sum to the published total', () => {
  for (const total of [0, 35, 59, 60, 74, 80, 92, 97, 100]) {
    for (const practical of [false, true]) {
      const scores = splitScore(total, practical);
      assert.equal(computeTotal(scores, practical), total);
      const grade = gradeFromTotal(total);
      assert.equal(grade.points > 0, total >= 60);
    }
  }
});
