// Pure registration decisions. The route loads rows; this file decides.
// Dates are YYYY-MM-DD strings. The SQL layer can also pass windowOpen,
// which keeps the check on the database clock.

const HTTP = {
  FINANCIAL_HOLD: 403,
  REGISTRATION_CLOSED: 403,
  ALREADY_ENROLLED: 409,
  COURSE_ALREADY_IN_SEMESTER: 409,
  ALREADY_PASSED: 409,
  PREREQ_NOT_MET: 409,
  COREQ_NOT_MET: 409,
  SECTION_FULL: 409,
  TIME_CONFLICT: 409,
  CREDIT_LIMIT: 409,
  NOT_ENROLLED: 409,
  UNDER_MIN: 409,
};

function fail(code, details) {
  return { ok: false, code, status: HTTP[code] || 409, details: details || null };
}

function ok(details) {
  return { ok: true, code: null, status: 200, details: details || null };
}

function slot(meeting) {
  return {
    day: meeting.day || meeting.day_of_week,
    start: String(meeting.start || meeting.start_time || ''),
    end: String(meeting.end || meeting.end_time || ''),
    code: meeting.code || meeting.course || null,
  };
}

function overlaps(a, b) {
  const left = slot(a);
  const right = slot(b);
  return left.day === right.day && left.start < right.end && right.start < left.end;
}

function findConflict(target, mine) {
  for (const meeting of target || []) {
    const hit = (mine || []).find((other) => overlaps(meeting, other));
    if (hit) return slot(hit).code;
  }
  return null;
}

function isOpen(today, start, end) {
  if (!today || !start || !end) return false;
  const day = String(today).slice(0, 10);
  return day >= String(start).slice(0, 10) && day <= String(end).slice(0, 10);
}

// bands: [{ minGpa: number|null, max: number }], highest matching floor wins.
// A null floor is the cap used before the student has a GPA.
function creditCap(gpa, bands) {
  if (!Array.isArray(bands) || bands.length === 0) {
    if (gpa == null) return 18;
    if (gpa < 2) return 14;
    if (gpa < 3) return 18;
    return 21;
  }
  if (gpa == null) {
    const freshman = bands.find((band) => band.minGpa == null);
    return Number(freshman ? freshman.max : bands[0].max);
  }
  const matched = bands.filter((band) => band.minGpa != null && Number(gpa) >= Number(band.minGpa));
  if (!matched.length) {
    const freshman = bands.find((band) => band.minGpa == null);
    return Number(freshman ? freshman.max : bands[0].max);
  }
  matched.sort((a, b) => Number(a.minGpa) - Number(b.minGpa));
  return Number(matched[matched.length - 1].max);
}

function decideAdd(input) {
  const open = input.windowOpen != null
    ? !!input.windowOpen
    : isOpen(input.today, input.addStart, input.addEnd);
  if (input.hold && input.hold.blocksRegistration) {
    return fail('FINANCIAL_HOLD', { reason: input.hold.reason || null });
  }
  if (!open) return fail('REGISTRATION_CLOSED');
  if (input.already && input.already !== 'dropped') return fail('ALREADY_ENROLLED');
  if (input.sameCourse) return fail('COURSE_ALREADY_IN_SEMESTER');
  if (input.passed) return fail('ALREADY_PASSED');
  if (input.prereqMissing && input.prereqMissing.length) {
    return fail('PREREQ_NOT_MET', { courses: input.prereqMissing });
  }
  if (input.coreqMissing && input.coreqMissing.length) {
    return fail('COREQ_NOT_MET', { courses: input.coreqMissing });
  }
  if (!input.offeredSeat && Number(input.seats) >= Number(input.capacity)) return fail('SECTION_FULL');
  const conflict = findConflict(input.meetings, input.myMeetings);
  if (conflict) return fail('TIME_CONFLICT', { course: conflict });
  const current = Number(input.currentCredits) || 0;
  const next = current + Number(input.courseCredits || 0);
  const max = Number(input.maxCredits);
  if (Number.isFinite(max) && next > max) return fail('CREDIT_LIMIT', { max, current });
  const min = input.minCredits == null ? null : Number(input.minCredits);
  return ok({ creditsAfter: next, belowMin: min != null && next < min, max, min });
}

function decideDrop(input) {
  const open = input.windowOpen != null
    ? !!input.windowOpen
    : isOpen(input.today, input.dropStart, input.dropEnd);
  if (input.status !== 'enrolled') return fail('NOT_ENROLLED');
  if (!open) return fail('REGISTRATION_CLOSED');
  const current = Number(input.currentCredits) || 0;
  const after = current - Number(input.courseCredits || 0);
  const min = input.minCredits == null ? null : Number(input.minCredits);
  // A student who has not reached the minimum yet can still reshape the schedule.
  // Dropping the last course (a full withdrawal) stays allowed.
  if (min != null && current >= min && after > 0 && after < min) {
    return fail('UNDER_MIN', { min, current: after });
  }
  return ok({ creditsAfter: after });
}

module.exports = {
  overlaps,
  findConflict,
  isOpen,
  creditCap,
  decideAdd,
  decideDrop,
};
