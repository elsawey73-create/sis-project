// Completed courses against a program: required, elective groups, and the project.

function round1(value) {
  return Math.round(value * 10) / 10;
}

function hasCourse(ids, courseId) {
  return ids.has(Number(courseId));
}

function auditPlan({ requirements = [], passedIds = [], inProgressIds = [], creditsPerTerm = 15 }) {
  const passed = new Set((passedIds || []).map(Number));
  const current = new Set((inProgressIds || []).map(Number));
  const required = [];
  const project = [];
  const electives = new Map();

  for (const row of requirements) {
    const item = {
      courseId: Number(row.courseId),
      code: row.code,
      name_ar: row.name_ar || null,
      name_en: row.name_en || null,
      credits: Number(row.credits) || 0,
      status: hasCourse(passed, row.courseId) ? 'completed' : hasCourse(current, row.courseId) ? 'in_progress' : 'remaining',
    };
    if (row.kind === 'project') project.push(item);
    else if (row.kind === 'elective') {
      const group = row.group || 'elective';
      const bucket = electives.get(group) || { group, minCredits: Number(row.minCredits) || 0, options: [] };
      bucket.minCredits = Math.max(bucket.minCredits, Number(row.minCredits) || 0);
      bucket.options.push(item);
      electives.set(group, bucket);
    } else required.push(item);
  }

  const doneCredits = (items) => items.filter((item) => item.status === 'completed').reduce((sum, item) => sum + item.credits, 0);
  const requiredCredits = required.reduce((sum, item) => sum + item.credits, 0) + project.reduce((sum, item) => sum + item.credits, 0);
  const groups = [...electives.values()].map((group) => {
    const earned = doneCredits(group.options);
    return {
      ...group,
      earnedCredits: earned,
      satisfied: earned >= group.minCredits,
      remainingCredits: Math.max(0, group.minCredits - earned),
    };
  });
  const electiveTarget = groups.reduce((sum, group) => sum + group.minCredits, 0);
  const electiveEarned = groups.reduce((sum, group) => sum + Math.min(group.earnedCredits, group.minCredits), 0);
  const earned = doneCredits(required) + doneCredits(project) + electiveEarned;
  const needed = requiredCredits + electiveTarget;
  const remaining = round1(Math.max(0, needed - earned));
  const load = Number(creditsPerTerm) > 0 ? Number(creditsPerTerm) : 15;
  return {
    required,
    project,
    electives: groups,
    earnedCredits: round1(earned),
    requiredCredits: round1(needed),
    remainingCredits: remaining,
    percent: needed ? round1((earned / needed) * 100) : 0,
    remainingTerms: remaining ? Math.ceil(remaining / load) : 0,
    canGraduate: remaining === 0,
  };
}

module.exports = { auditPlan };
