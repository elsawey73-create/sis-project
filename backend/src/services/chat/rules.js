// Forgiving local answerer. Scores synonyms instead of requiring one exact phrase.
// A later LLM still replaces this whole reply when LLM_API_KEY is set.

const DAY_ORDER = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const DAY_AR = {
  Sat: 'السبت', Sun: 'الأحد', Mon: 'الاثنين', Tue: 'الثلاثاء',
  Wed: 'الأربعاء', Thu: 'الخميس', Fri: 'الجمعة',
};
const DAY_WORDS = {
  Sat: ['saturday', 'sat', 'السبت', 'سبت', 'sabt', 'el sabt'],
  Sun: ['sunday', 'sun', 'الاحد', 'الأحد', 'حد', 'had', 'elahad'],
  Mon: ['monday', 'mon', 'الاثنين', 'الاتنين', 'اثنين', 'اتنين', 'etnen', 'etnin', 'etneen'],
  Tue: ['tuesday', 'tue', 'tues', 'الثلاثاء', 'ثلاثا', 'تلات', 'talat', 'talata'],
  Wed: ['wednesday', 'wed', 'الاربعاء', 'الأربعاء', 'اربع', 'أربع', 'arba', 'arba3'],
  Thu: ['thursday', 'thu', 'thur', 'الخميس', 'خميس', 'khamis', '5amis'],
  Fri: ['friday', 'fri', 'الجمعة', 'جمعه', 'جمعه', 'gom3a', 'gomaa'],
};

const INTENTS = [
  { id: 'greeting', words: ['hi', 'hello', 'hey', 'salam', 'salaam', 'ahlan', 'marhaba', 'السلام', 'مرحبا', 'اهلا', 'اهلا', 'ازيك', 'ازيك', 'عامل', 'صباح', 'مساء', 'hiya'] },
  { id: 'thanks', words: ['thanks', 'thank', 'thx', 'ty', 'شكرا', 'متشكر', 'تسلم', 'shokran', 'shukran'] },
  { id: 'help', words: ['help', 'مساعده', 'ساعدني', 'ازاي', 'ازاى', 'how', 'ezay', 'ezzay', 'explain'] },
  { id: 'schedule_today', words: ['today', 'tonight', 'النهاردة', 'انهارده', 'النهارده', 'delwa2ty', 'ennaharda', 'elnaharda', 'naharda'] },
  { id: 'schedule_tomorrow', words: ['tomorrow', 'بكره', 'بكرة', 'بكرا', 'bukra', 'bokra'] },
  { id: 'schedule', words: ['schedule', 'timetable', 'class', 'lecture', 'جدول', 'جدولي', 'ميعاد', 'معاد', 'محاضره', 'حصة', 'gadwal', 'gadwaly', 'gdwal', 'elgadwal'] },
  { id: 'courses', words: ['courses', 'course', 'subjects', 'مواد', 'موادي', 'مقررات', 'مسجل', 'enrolled', 'mawad', 'mwad'] },
  { id: 'gpa', words: ['gpa', 'cgpa', 'معدل', 'معدلي', 'تراكمي', 'moaddal', 'mo3adal', 'mo3addal'] },
  { id: 'grades', words: ['grade', 'grades', 'score', 'result', 'درجه', 'درجات', 'درجاتي', 'نتيجه', 'نتيجتي', 'daragat', 'daraga', 'daragaty', 'natiga'] },
  { id: 'attendance', words: ['attendance', 'absent', 'absence', 'حضور', 'حضوري', 'غياب', 'غياباتي', 'غبت', 'ghiyab', 'ghyab', '7odor', '7adart', 'hadart', 'hodoor'] },
  { id: 'predictions', words: ['predict', 'prediction', 'risk', 'fail', 'pass', 'توقع', 'توقعات', 'تنبؤ', 'خطر', 'هسقط', 'هرسب', 'هعدي', 'tawaqo', 'tawaq3', 'risk'] },
  { id: 'graduation', words: ['gradu', 'graduate', 'graduation', 'تخرج', 'اتخرج', 'هتخرج', 'hatkhallas', 'hakhalas', 'takhrog', 'atkhrog', 'sa3at', 'credit hour', 'hours remaining', 'hours left', 'كام ساعه', 'ساعات متبقيه'] },
  { id: 'next', words: ['next lecture', 'next class', 'المحاضره الجايه', 'المحاضرة الجاية', 'الجايه', 'الجاية'] },
  { id: 'recommend', words: ['recommend', 'should i register', 'اسجل ايه', 'انسب مواد', 'سجل ايه', 'register for'] },
  { id: 'attendance_pct', words: ['attendance percentage', 'attendance percent', 'نسبه الحضور', 'نسبة الحضور'] },
];

const SUGGESTIONS = {
  ar: [
    'جدولي النهاردة؟',
    'درجاتي ايه؟',
    'فاضللي كام غياب؟',
    'فاضللي كام ساعة على التخرج؟',
  ],
  en: [
    "What's my schedule today?",
    'What are my grades?',
    'How many absences do I have left?',
    'How many hours until I graduate?',
  ],
};

function isArabic(text) {
  return /[\u0600-\u06FF]/.test(String(text || ''));
}

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokensOf(text) {
  return normalizeText(text).split(' ').filter(Boolean).flatMap((token) => {
    const stripped = token.replace(/^(ال|el|al)(?=\p{L}{3,})/u, '');
    return stripped && stripped !== token ? [token, stripped] : [token];
  });
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = a[i - 1] === b[j - 1] ? prev : Math.min(prev, row[j - 1], row[j]) + 1;
      prev = row[j];
      row[j] = next;
    }
  }
  return row[b.length];
}

function fuzzyHit(token, keyword) {
  if (!token || !keyword || token.length < 3 || keyword.length < 4) return 0;
  if (token === keyword) return 1;
  if (Math.abs(token.length - keyword.length) > 2) return 0;
  if (token.includes(keyword)) return 0.85;
  const dist = levenshtein(token, keyword);
  const limit = keyword.length <= 5 ? 1 : 2;
  if (dist <= limit && dist / keyword.length <= 0.34) return 0.7;
  return 0;
}

function scoreWords(text, tokens, words) {
  let score = 0;
  for (const word of words) {
    const keyword = normalizeText(word);
    if (!keyword) continue;
    if (keyword.length < 4) {
      if (tokens.includes(keyword)) score += 1.5;
      continue;
    }
    if (text.includes(keyword)) {
      score += 2;
      continue;
    }
    let best = 0;
    for (const token of tokens) best = Math.max(best, fuzzyHit(token, keyword));
    score += best;
  }
  return score;
}

function detectIntent(message) {
  const text = normalizeText(message);
  const tokens = tokensOf(message);
  const arabic = isArabic(message) || /[78]/.test(message) && /[a-z]/.test(text);
  const language = isArabic(message) ? 'ar' : 'en';
  const scores = {};
  for (const intent of INTENTS) scores[intent.id] = scoreWords(text, tokens, intent.words);
  let day = null;
  let dayScore = 0;
  for (const code of DAY_ORDER) {
    const score = scoreWords(text, tokens, DAY_WORDS[code]);
    if (score > dayScore) {
      dayScore = score;
      day = code;
    }
  }
  if (dayScore > 0) scores.schedule_day = dayScore + 0.5;
  if (scores.schedule_today > 0) scores.schedule = Math.max(0, scores.schedule - scores.schedule_today);
  if (scores.schedule_tomorrow > 0) scores.schedule = Math.max(0, scores.schedule - scores.schedule_tomorrow);
  if (scores.schedule_day > 0) scores.schedule = Math.max(0, scores.schedule - 1);
  if (scores.gpa > 0 && scores.grades > 0 && scores.gpa >= scores.grades) scores.grades *= 0.6;
  if (scores.predictions >= 2 && scores.grades > 0) scores.predictions = Math.max(scores.predictions, scores.grades + 0.2);
  if (scores.attendance_pct > 0) scores.attendance = 0;
  if (scores.recommend > 0) scores.courses = 0;
  if (scores.next > 0) scores.schedule = Math.max(0, scores.schedule - scores.next);
  if (scores.attendance >= 1 && scores.graduation > 0) {
    const specific = scoreWords(text, tokens, ['تخرج', 'اتخرج', 'هتخرج', 'graduate', 'graduation', 'hatkhallas', 'takhrog']);
    if (specific < 1) scores.graduation = 0;
  }

  const ranked = Object.entries(scores).filter(([, score]) => score > 0).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < 1) {
    return { intent: 'unknown', day, language, arabic, score: 0, ambiguous: false, scores };
  }
  const [intent, score] = ranked[0];
  const second = ranked[1];
  const ambiguous = Boolean(second && second[1] >= 1.5 && score - second[1] <= 0.75);
  return { intent, day, language, arabic, score, ambiguous, scores };
}

function suggestionsFor(language, extra = []) {
  const base = SUGGESTIONS[language] || SUGGESTIONS.en;
  return [...new Set([...extra, ...base])].slice(0, 4);
}

function courseName(course, arabic) {
  return arabic ? (course.name_ar || course.name_en || '') : (course.name_en || course.name_ar || '');
}

function allCourses(context) {
  const current = context.predictions?.courses || [];
  const published = context.published || [];
  return [...current, ...published];
}

function findCourse(message, context) {
  const text = normalizeText(message);
  const tokens = tokensOf(message);
  let best = null;
  let bestScore = 0;
  for (const course of allCourses(context)) {
    const labels = [course.code, course.name_ar, course.name_en].filter(Boolean);
    for (const label of labels) {
      const keyword = normalizeText(label);
      if (!keyword) continue;
      if (keyword.length >= 2 && text.includes(keyword)) return course;
      for (const token of tokens) {
        const hit = fuzzyHit(token, keyword);
        if (hit > bestScore) {
          bestScore = hit;
          best = course;
        }
      }
    }
  }
  return bestScore >= 0.7 ? best : null;
}

function jsDay(date) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
}

function formatMeeting(item, arabic) {
  const day = arabic ? (DAY_AR[item.day] || item.day) : item.day;
  return `${item.code} ${day} ${String(item.start).slice(0, 5)}-${String(item.end).slice(0, 5)} ${item.room || ''}`.trim();
}

function scheduleAnswer(items, arabic, day) {
  const rows = day ? items.filter((item) => item.day === day) : items;
  if (!items.length) return arabic ? 'لا يوجد جدول مسجل هذا الترم.' : 'You have no schedule recorded for this term.';
  if (!rows.length) {
    const label = arabic ? DAY_AR[day] : day;
    return arabic ? `مفيش محاضرات يوم ${label}.` : `You have no classes on ${label}.`;
  }
  const title = day
    ? (arabic ? `جدولك يوم ${DAY_AR[day]}:` : `Your schedule on ${day}:`)
    : (arabic ? 'جدولك:' : 'Your schedule:');
  return `${title}\n${rows.map((item) => formatMeeting(item, arabic)).join('\n')}`;
}

function attendanceLines(courses, arabic) {
  return courses.map((course) => {
    const att = course.attendance || {};
    const total = Number(att.totalSessions) || 0;
    const attended = Number(att.attended) || 0;
    const absent = Math.max(0, total - attended);
    const allowed = total ? Math.floor(total * (Number(att.limitPct) || 0) / 100) : null;
    const left = allowed == null ? null : allowed - absent;
    const remain = left == null
      ? (arabic ? 'لسه مفيش حصص متقفلة' : 'no closed sessions yet')
      : (arabic ? `فاضل ${left} غياب` : `${left} absences left`);
    return `${course.code}: ${attended}/${total}, ${arabic ? 'غياب' : 'absent'} ${absent} (${att.absentPct || 0}% / ${att.limitPct || 0}%), ${remain}`;
  });
}

function answerFromContext(message, context, now = new Date()) {
  const detected = detectIntent(message);
  const arabic = detected.language === 'ar';
  const courses = context.predictions?.courses || [];
  const graduation = context.predictions?.graduation;
  const schedule = context.schedule || [];
  const named = findCourse(message, context);
  let intent = detected.intent;
  if (named && intent === 'unknown') intent = 'grades';
  const suggestions = suggestionsFor(detected.language);

  function pack(reply, extra = []) {
    return {
      reply,
      intent,
      ambiguous: detected.ambiguous,
      suggestions: detected.ambiguous || intent === 'unknown' || intent === 'greeting' || intent === 'help'
        ? suggestionsFor(detected.language, extra)
        : extra.slice(0, 3),
    };
  }

  if (intent === 'greeting') {
    return pack(arabic ? 'اهلاً. اسألني عن جدولك أو درجاتك أو غيابك أو التخرج.' : 'Hi. Ask me about your schedule, grades, absences, or graduation.');
  }
  if (intent === 'thanks') {
    return pack(arabic ? 'العفو. لو محتاج حاجة تانية اسأل.' : 'You are welcome. Ask if you need anything else.');
  }
  if (intent === 'help') {
    return pack(arabic
      ? 'أقدر أجاوب عن جدولك النهاردة أو بكره، موادك، درجاتك، معدلك، غيابك، توقعاتك، وساعات التخرج. الدرجات: أعمال السنة من 60 والنهائي من 40، بدون ميدتيرم. المادة العملية: أعمال السنة 50 والعملي 10 والنهائي 40.'
      : 'I can answer about today or tomorrow\'s schedule, your courses, grades, GPA, absences, predictions, and graduation hours. Grades are classwork out of 60 and a final out of 40, with no midterm. A practical course is classwork 50, practical 10, and final 40.');
  }
  if (intent === 'schedule_today' || intent === 'schedule_tomorrow' || intent === 'schedule_day' || intent === 'schedule') {
    const day = intent === 'schedule_today'
      ? jsDay(now)
      : intent === 'schedule_tomorrow'
        ? jsDay(new Date(now.getTime() + 86400000))
        : intent === 'schedule_day'
          ? detected.day
          : null;
    return pack(scheduleAnswer(schedule, arabic, day));
  }
  if (intent === 'courses') {
    const list = courses.length ? courses : (context.published || []);
    if (!list.length) return pack(arabic ? 'لا توجد مواد مسجلة حالياً.' : 'You have no current courses.');
    const lines = list.map((course) => `${course.code} ${courseName(course, arabic)}`.trim());
    return pack((arabic ? 'موادك:\n' : 'Your courses:\n') + lines.join('\n'));
  }
  if (intent === 'gpa') {
    const cgpa = context.cgpa == null ? '—' : context.cgpa;
    return pack(arabic ? `معدلك التراكمي ${cgpa}.` : `Your cumulative GPA is ${cgpa}.`);
  }
  if (intent === 'grades') {
    if (named) {
      const published = (context.published || []).find((row) => row.code === named.code);
      if (published) {
        return pack(arabic
          ? `${named.code}: ${published.letter || '—'} (${published.total ?? '—'})`
          : `${named.code}: ${published.letter || '—'} (${published.total ?? '—'})`);
      }
      if (named.letter) {
        return pack(`${named.code} ${courseName(named, arabic)}: ${named.letter} (${named.predictedTotal})`);
      }
    }
    const published = context.published || [];
    const cgpa = context.cgpa == null ? '—' : context.cgpa;
    const head = arabic ? `معدلك التراكمي ${cgpa}.` : `Your cumulative GPA is ${cgpa}.`;
    if (!published.length && !courses.length) return pack(head);
    const lines = published.length
      ? published.map((row) => `${row.code} ${row.letter || '—'} ${row.total ?? ''}`)
      : courses.map((course) => `${course.code} ${course.letter} (${course.predictedTotal})`);
    return pack(`${head}\n${lines.join('\n')}`);
  }
  if (intent === 'attendance') {
    const rows = named ? courses.filter((course) => course.code === named.code) : courses;
    if (!rows.length) return pack(arabic ? 'لا يوجد حضور مرتبط بمواد حالية.' : 'No attendance is recorded for current courses.');
    return pack((arabic ? 'حضورك وغيابك:\n' : 'Your attendance and absences:\n') + attendanceLines(rows, arabic).join('\n'));
  }
  if (intent === 'predictions') {
    const rows = named ? courses.filter((course) => course.code === named.code) : courses;
    if (!rows.length) return pack(arabic ? 'لا توجد مواد مسجلة للتنبؤ.' : 'You have no current courses to predict.');
    const riskWord = { low: 'منخفض', medium: 'متوسط', high: 'مرتفع' };
    const lines = rows.map((course) => {
      const risk = arabic ? riskWord[course.risk] : course.risk;
      return `${course.code} ${courseName(course, arabic)}: ${course.letter} (${course.predictedTotal}) — ${arabic ? 'الخطر' : 'risk'} ${risk}`;
    });
    return pack((arabic ? 'توقعات موادك:\n' : 'Predictions for your courses:\n') + lines.join('\n'));
  }
  if (intent === 'next') {
    const order = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const today = jsDay(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const ranked = schedule
      .map((item) => {
        const start = String(item.start || '00:00').slice(0, 5).split(':').map(Number);
        const startMin = start[0] * 60 + start[1];
        let delta = order.indexOf(item.day) - order.indexOf(today);
        if (delta < 0 || (delta === 0 && startMin <= nowMin)) delta += 7;
        return { item, delta, startMin };
      })
      .sort((a, b) => a.delta - b.delta || a.startMin - b.startMin);
    if (!ranked.length) return pack(arabic ? 'لا توجد محاضرات قادمة.' : 'You have no upcoming lectures.');
    return pack((arabic ? 'المحاضرة الجاية:\n' : 'Your next lecture:\n') + formatMeeting(ranked[0].item, arabic));
  }
  if (intent === 'attendance_pct') {
    const pct = context.attendancePct;
    return pack(pct == null
      ? (arabic ? 'لا توجد حصص حضور مغلقة بعد.' : 'No closed attendance sessions yet.')
      : (arabic ? `نسبة حضورك ${pct}%.` : `Your attendance is ${pct}%.`));
  }
  if (intent === 'recommend') {
    const rows = context.recommendations || [];
    if (!rows.length) return pack(arabic ? 'لا توجد مواد مقترحة الآن. راجع المتطلبات المتبقية.' : 'No course recommendations right now. Check the remaining plan.');
    const lines = rows.map((course) => `${course.code} ${arabic ? course.name_ar : course.name_en}${course.retake ? (arabic ? ' (إعادة)' : ' (retake)') : ''}`);
    return pack((arabic ? 'مواد مناسبة للتسجيل:\n' : 'Courses you can register for:\n') + lines.join('\n'));
  }
  if (intent === 'graduation') {
    if (!graduation) return pack(arabic ? 'لا تتوفر بيانات التخرج بعد.' : 'Graduation data is not available yet.');
    return pack(arabic
      ? `أنجزت ${graduation.creditsEarned} من ${graduation.creditsRequired} ساعة. المتبقي ${graduation.remaining} ساعة، حوالي ${graduation.remainingTerms} فصول، والتخرج المتوقع ${graduation.expectedDate || '—'}.`
      : `You have completed ${graduation.creditsEarned} of ${graduation.creditsRequired} hours. ${graduation.remaining} hours remain, about ${graduation.remainingTerms} terms, expected around ${graduation.expectedDate || '—'}.`);
  }
  const guess = pack(arabic
    ? 'مش متأكد من السؤال. أقدر أساعدك في الجدول والدرجات والغياب والتخرج.'
    : 'I am not sure what you need. I can help with your schedule, grades, absences, and graduation.');
  guess.ambiguous = true;
  return guess;
}

module.exports = { answerFromContext, detectIntent, normalizeText, isArabic, tokensOf, fuzzyHit };
