function isArabic(text) {
  return /[\u0600-\u06FF]/.test(text);
}

function has(text, words) {
  const value = text.toLowerCase();
  return words.some((word) => value.includes(word));
}

function courseLine(course, arabic) {
  const name = arabic ? course.name_ar : course.name_en;
  return `${course.code} ${name}: ${course.letter} (${course.predictedTotal})`;
}

function answerFromContext(message, context) {
  const arabic = isArabic(message);
  const courses = context.predictions?.courses || [];
  const graduation = context.predictions?.graduation;
  const schedule = context.schedule || [];

  if (has(message, ['جدول', 'ميعاد', 'محاضرة', 'schedule', 'timetable', 'when is'])) {
    if (!schedule.length) return arabic ? 'لا يوجد جدول مسجل هذا الترم.' : 'You have no schedule recorded for this term.';
    const lines = schedule.map((item) => `${item.code} ${arabic ? item.day : item.day} ${String(item.start).slice(0, 5)}-${String(item.end).slice(0, 5)} ${item.room}`);
    return (arabic ? 'جدولك:\n' : 'Your schedule:\n') + lines.join('\n');
  }
  if (has(message, ['تخرج', 'graduation', 'graduate', 'متبقي', 'ساعات'])) {
    if (!graduation) return arabic ? 'لا تتوفر بيانات التخرج بعد.' : 'Graduation data is not available yet.';
    return arabic
      ? `أنجزت ${graduation.creditsEarned} من ${graduation.creditsRequired} ساعة. المتبقي ${graduation.remaining} ساعة، حوالي ${graduation.remainingTerms} فصول، والتخرج المتوقع ${graduation.expectedDate || '—'}.`
      : `You have completed ${graduation.creditsEarned} of ${graduation.creditsRequired} hours. ${graduation.remaining} hours remain, about ${graduation.remainingTerms} terms, expected around ${graduation.expectedDate || '—'}.`;
  }
  if (has(message, ['توقع', 'تنبؤ', 'predict', 'risk', 'خطر', 'هسقط', 'هعدي'])) {
    if (!courses.length) return arabic ? 'لا توجد مواد مسجلة للتنبؤ.' : 'You have no current courses to predict.';
    const lines = courses.map((course) => {
      const risk = arabic
        ? { low: 'منخفض', medium: 'متوسط', high: 'مرتفع' }[course.risk]
        : course.risk;
      return `${courseLine(course, arabic)} — ${arabic ? 'الخطر' : 'risk'} ${risk}`;
    });
    return (arabic ? 'توقعات موادك:\n' : 'Predictions for your courses:\n') + lines.join('\n');
  }
  if (has(message, ['حضور', 'غياب', 'attendance', 'absent'])) {
    if (!courses.length) return arabic ? 'لا يوجد حضور مرتبط بمواد حالية.' : 'No attendance is recorded for current courses.';
    const lines = courses.map((course) => `${course.code}: ${course.attendance.attended}/${course.attendance.totalSessions} (${arabic ? 'غياب' : 'absent'} ${course.attendance.absentPct}% / ${course.attendance.limitPct}%)`);
    return (arabic ? 'حضورك:\n' : 'Your attendance:\n') + lines.join('\n');
  }
  if (has(message, ['درجة', 'درجات', 'grade', 'grades', 'gpa', 'معدل'])) {
    const cgpa = context.cgpa == null ? '—' : context.cgpa;
    const published = (context.published || []).map((row) => `${row.code} ${row.letter || '—'} ${row.total ?? ''}`);
    const head = arabic ? `معدلك التراكمي ${cgpa}.` : `Your cumulative GPA is ${cgpa}.`;
    if (!published.length) return head;
    return `${head}\n${published.join('\n')}`;
  }
  if (has(message, ['مساعدة', 'help', 'كيف', 'how do i', 'ازاي', 'إزاي'])) {
    return arabic
      ? 'أقدر أجاوب عن جدولك ودرجاتك وحضورك وتوقعاتك وساعات التخرج. اسأل عن مادة أو عن "التخرج".'
      : 'I can answer about your schedule, grades, attendance, predictions, and graduation hours. Ask about a course or about graduation.';
  }
  const named = courses.find((course) => message.toLowerCase().includes(String(course.code).toLowerCase()));
  if (named) return courseLine(named, arabic);
  return arabic
    ? 'أقدر أساعدك في جدولك ودرجاتك وحضورك والتوقعات والتخرج. جرّب تسأل: "إيه جدولى؟" أو "هل أنا معرض للرسوب؟".'
    : 'I can help with your schedule, grades, attendance, predictions, and graduation. Try "what is my schedule?" or "am I at risk?".';
}

module.exports = { answerFromContext, isArabic };
