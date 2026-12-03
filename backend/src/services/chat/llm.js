// OpenAI-compatible chat. Groq gpt-oss models return a reasoning field and
// reject some request fields, so failures are logged and retried without them.

const TOOL_PARAMETERS = {
  type: 'object',
  properties: {
    offeringId: { type: 'integer', description: 'Course offering id from the current page, if any.' },
    studentId: { type: 'integer', description: 'Assigned student id. Advisors only.' },
    query: { type: 'string', description: 'Student name in Arabic or English, or the student ID, exactly as the user wrote it. Do not ask for an ID when a name was given.' },
    message: { type: 'string', description: 'The user question, used to read requested grades.' },
    transcript: { type: 'boolean', description: 'Include a transcript download link.' },
    offeringIds: {
      type: 'array',
      items: { type: 'integer' },
      description: 'Offering ids to submit after the user confirms.',
    },
  },
};

function toolDefinitions(names) {
  const descriptions = {
    get_profile: 'Cumulative GPA, earned hours out of 174, and attendance. Not for greetings.',
    get_grades: 'Published grades and grade distribution.',
    get_attendance: 'Attendance percentage for each current course.',
    get_schedule: 'Today and the next lecture, with room and building.',
    get_exams: 'Upcoming exams.',
    get_predictions: 'Predicted grade and risk for current courses.',
    recommend_courses: 'Courses the student can register for next, from prerequisites and failed courses.',
    simulate_gpa: 'What-if GPA if the student earns given letters.',
    create_registration_request: 'Submit registration. The app asks the student to confirm first.',
    create_reminder: 'Save a reminder notification. The app asks the student to confirm first.',
    generate_study_plan: 'A weekly study checklist from the schedule, exams, and at-risk courses.',
    list_courses: 'Courses this instructor teaches.',
    list_at_risk: 'At-risk students in one of this instructor\'s courses.',
    attendance_summary: 'Attendance summary for one of this instructor\'s courses.',
    list_assigned: 'Students assigned to this advisor.',
    students_needing_warnings: 'Assigned students with a low GPA or high risk.',
    pending_registrations: 'Registration requests waiting for this advisor.',
    student_plan: 'Study plan for one assigned student.',
    find_student: 'Find a student by Arabic or English name, or by student ID, inside the caller\'s own students. Returns one profile (GPA, courses, attendance) or a list of choices when several names match. Call this immediately when the user gives a name or an ID. Never ask the user for an ID if they already gave a name.',
    check_credit_limit: 'Answer whether the student may register a number of credit hours, using the active university regulation and the student GPA.',
    withdrawal_deadline: 'Answer the withdrawal or excused-withdrawal deadline from the active university regulation.',
    regulation_lookup: 'Quote the active university regulation when the question is about academic rules.',
  };
  return names.map((name) => ({
    type: 'function',
    function: {
      name,
      description: descriptions[name] || name,
      parameters: TOOL_PARAMETERS,
    },
  }));
}

function parseArgs(value) {
  if (value == null || value === '') return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    console.error('LLM tool arguments were not JSON:', String(value).slice(0, 300));
    return {};
  }
}

function readChoice(message) {
  if (!message) return { text: '', calls: [] };
  let text = '';
  if (typeof message.content === 'string') text = message.content.trim();
  else if (Array.isArray(message.content)) {
    text = message.content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('').trim();
  }
  const calls = (message.tool_calls || []).map((call) => ({
    id: call.id,
    name: call.function?.name || call.name,
    args: parseArgs(call.function?.arguments ?? call.arguments),
  })).filter((call) => call.name);
  return { text, calls };
}

function logFailure(status, model, body) {
  const detail = typeof body === 'string' ? body : JSON.stringify(body);
  console.error(`LLM request failed (${status}) model=${model}: ${detail.slice(0, 2000)}`);
}

function requestBodies(model, messages, tools) {
  const base = { model, messages };
  if (!tools?.length) return [base];
  const withTools = { ...base, tools, tool_choice: 'auto', parallel_tool_calls: false, temperature: 0.2 };
  // Groq gpt-oss and some Qwen builds reject temperature or parallel_tool_calls.
  return [
    withTools,
    { ...base, tools, tool_choice: 'auto' },
    { ...base, tools },
  ];
}

async function postChat(body, fetchImpl) {
  const key = process.env.LLM_API_KEY;
  const model = body.model;
  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const raw = await response.text();
    let parsed = raw;
    try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = raw; }
    if (!response.ok) {
      logFailure(response.status, model, parsed);
      return { ok: false, status: response.status, body: parsed };
    }
    return { ok: true, status: response.status, body: parsed };
  } catch (error) {
    logFailure(0, model, error.message || String(error));
    return { ok: false, status: 0, body: error.message || String(error) };
  } finally {
    clearTimeout(timer);
  }
}

function isIdOnly(text) {
  const value = String(text || '').trim();
  return /^\d[\d\s-]*$/.test(value);
}

function replyLanguage({ message, history, uiLang } = {}) {
  const current = String(message || '').trim();
  if (/[\u0600-\u06FF]/.test(current)) return 'ar';
  if (/[A-Za-z]/.test(current) && !isIdOnly(current)) return 'en';
  if (isIdOnly(current)) {
    const previous = [...(history || [])].reverse().find((item) => item && item.role === 'user' && !isIdOnly(item.content));
    if (previous) {
      if (/[\u0600-\u06FF]/.test(previous.content || '')) return 'ar';
      if (/[A-Za-z]/.test(previous.content || '')) return 'en';
    }
  }
  return uiLang === 'ar' ? 'ar' : 'en';
}

function systemPrompt(lang) {
  const language = lang === 'ar'
    ? 'REQUIRED LANGUAGE: Arabic. Reply only in Arabic, matching the user (Egyptian Arabic or Modern Standard Arabic). Do not reply in French, English, or any other language.'
    : 'REQUIRED LANGUAGE: English. Reply only in English. Do not reply in French, Arabic, or any other language.';
  return [
    'You are the Ahram Canadian University assistant.',
    language,
    'If the latest user message is only digits or a student ID, keep the language of the previous user message.',
    'Call tools directly. When the user asks for a student by name or ID, call find_student with that name or ID in the query argument.',
    'Never ask for a student ID when the user already gave a name. If find_student returns several matches, show those choices and do not pick one.',
    'For greetings and small talk, answer in text and do not call tools. Never invent grades or students.',
    'Grade weights: classwork is out of 60 and the final is out of 40. There is no midterm. A course with a practical is classwork 50, practical 10, and final 40.',
  ].join(' ');
}

const FRENCH_REPLY = /\b(bonjour|vous avez|num[eé]ro d|puis-je|souhaitez|indiqu[eé]|[eé]tudiant)\b/i;

function keepReply(text, lang) {
  const value = String(text || '').trim();
  if (!value) return '';
  const hasArabic = /[\u0600-\u06FF]/.test(value);
  // A real answer in the user's language stays, even if a French token slipped in.
  if (lang === 'ar' && hasArabic) return value;
  if (FRENCH_REPLY.test(value)) {
    const ascii = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const stripped = ascii.replace(/\b(bonjour|vous|avez|indiquee?|puis-je|souhaitez|numero|etudiant|le|la|un|une)\b/gi, ' ');
    if (!(lang === 'en' && /[A-Za-z]{4,}/.test(stripped))) return '';
  }
  if (lang === 'ar' && !hasArabic) return '';
  if (lang === 'en' && hasArabic && !/[A-Za-z]{3,}/.test(value)) return '';
  return value;
}

function buildThread({ message, history, lang }) {
  const thread = [{ role: 'system', content: systemPrompt(lang || 'en') }];
  for (const item of history || []) {
    if (!item || (item.role !== 'user' && item.role !== 'assistant')) continue;
    const content = String(item.content || '').trim();
    if (!content) continue;
    thread.push({ role: item.role, content: content.slice(0, 500) });
  }
  thread.push({ role: 'user', content: String(message || '') });
  return thread;
}

let missingKeyLogged = false;

function logFallback(status, model) {
  console.error(`LLM fallback status=${status} model=${model}`);
}

async function completeWithTools({ message, tools, fetchImpl = fetch, messages, history, lang }) {
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const key = process.env.LLM_API_KEY;
  if (!key) {
    if (!missingKeyLogged) {
      console.error('LLM_API_KEY not set; assistant runs in Basic mode');
      missingKeyLogged = true;
    }
    return { ok: false, fallbackReason: 'no_key' };
  }
  const thread = messages || buildThread({
    message,
    history,
    lang: lang || replyLanguage({ message, history }),
  });
  let last = null;
  for (const body of requestBodies(model, thread, tools)) {
    last = await postChat(body, fetchImpl);
    if (last.ok) break;
    if (last.status !== 400) break;
  }
  if (!last?.ok) {
    const status = last?.status || 0;
    logFallback(status, model);
    return { ok: false, fallbackReason: `http_${status}`, error: { status, body: last?.body } };
  }
  const choice = last.body?.choices?.[0]?.message;
  const read = readChoice(choice);
  if (!read.text && !read.calls.length) {
    logFallback('empty', model);
    return { ok: false, fallbackReason: 'empty', error: { status: 200, body: 'empty content' } };
  }
  return { ok: true, ...read, message: choice };
}

module.exports = {
  completeWithTools, toolDefinitions, readChoice, parseArgs, requestBodies,
  replyLanguage, systemPrompt, keepReply, buildThread, isIdOnly,
};
