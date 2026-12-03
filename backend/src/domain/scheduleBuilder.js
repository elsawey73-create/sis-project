// Ranked conflict-free schedules. One section is chosen per requested course.
// A free day is a hard constraint. Early meetings and long gaps lower the score.

function minutes(value) {
  const [hour, minute] = String(value || '00:00').slice(0, 5).split(':').map(Number);
  return hour * 60 + (minute || 0);
}

function overlaps(a, b) {
  return a.day === b.day && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);
}

function sectionConflicts(section, chosen) {
  for (const other of chosen) {
    for (const left of section.meetings || []) {
      for (const right of other.meetings || []) {
        if (overlaps(left, right)) return true;
      }
    }
  }
  return false;
}

function onFreeDay(section, freeDay) {
  if (!freeDay) return false;
  return (section.meetings || []).some((meeting) => meeting.day === freeDay);
}

function scoreSchedule(sections, preferences) {
  let score = 100;
  const reasons = [];
  let credits = 0;
  const byDay = {};
  for (const section of sections) {
    credits += Number(section.credits) || 0;
    for (const meeting of section.meetings || []) {
      if (preferences.noBefore && minutes(meeting.start) < minutes(preferences.noBefore)) {
        score -= 12;
        reasons.push({ code: 'early', course: section.code, day: meeting.day, start: String(meeting.start).slice(0, 5) });
      }
      const list = byDay[meeting.day] || [];
      list.push(meeting);
      byDay[meeting.day] = list;
    }
  }
  for (const [day, meetings] of Object.entries(byDay)) {
    const ordered = [...meetings].sort((a, b) => minutes(a.start) - minutes(b.start));
    score += 4;
    for (let i = 1; i < ordered.length; i += 1) {
      const gap = minutes(ordered[i].start) - minutes(ordered[i - 1].end);
      if (gap < 0) continue;
      if (preferences.maxGapMinutes != null && gap > Number(preferences.maxGapMinutes)) {
        score -= Math.min(24, Math.round(gap / 30));
        reasons.push({ code: 'gap', day, minutes: gap });
      } else if (gap <= 30) score += 2;
    }
  }
  return {
    score,
    credits,
    reasons,
    sections: sections.map((section) => ({
      offeringId: section.offeringId,
      courseId: section.courseId,
      code: section.code,
      name_ar: section.name_ar || null,
      name_en: section.name_en || null,
      credits: section.credits,
      section: section.section || null,
      meetings: section.meetings || [],
    })),
  };
}

function buildSchedules({ courses = [], preferences = {}, limit = 8 }) {
  const prefs = {
    noBefore: preferences.noBefore || null,
    freeDay: preferences.freeDay || null,
    maxGapMinutes: preferences.maxGapMinutes == null || preferences.maxGapMinutes === ''
      ? null
      : Number(preferences.maxGapMinutes),
  };
  const found = [];
  const chosen = [];
  function walk(index) {
    if (found.length >= 80) return;
    if (index === courses.length) {
      if (chosen.length) found.push(scoreSchedule(chosen, prefs));
      return;
    }
    const course = courses[index];
    const sections = course.sections || [];
    if (!sections.length) return;
    for (const section of sections) {
      if (onFreeDay(section, prefs.freeDay)) continue;
      if (sectionConflicts(section, chosen)) continue;
      chosen.push({
        ...section,
        courseId: course.courseId,
        code: course.code,
        name_ar: course.name_ar,
        name_en: course.name_en,
        credits: course.credits,
      });
      walk(index + 1);
      chosen.pop();
    }
  }
  walk(0);
  return found.sort((a, b) => b.score - a.score || b.credits - a.credits).slice(0, limit);
}

module.exports = { minutes, overlaps, buildSchedules, scoreSchedule };
