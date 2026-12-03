// OpenAI-compatible chat. Google Gemini is called at its OpenAI-compatible
// endpoint (chat/completions, Bearer key). The request omits Groq and
// OpenAI-only fields such as reasoning and parallel_tool_calls. A 400 is
// retried with a smaller body. Transient failures are retried, then reported
// as degraded so the badge can stay on AI.

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const GEMINI_MODEL = 'gemini-2.5-flash';
const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const RETRY_DELAYS_MS = [250, 500];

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

function contentToString(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (typeof content === 'number' || typeof content === 'boolean') return String(content);
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part;
      if (!part || typeof part !== 'object') return '';
      if (part.type === 'reasoning' || part.type === 'thinking' || part.thought || part.reasoning) return '';
      if (typeof part.text === 'string') return part.text;
      return '';
    }).join('');
  }
  if (typeof content === 'object' && typeof content.text === 'string') return content.text;
  return '';
}

function toolCallsFromContent(content) {
  if (!Array.isArray(content)) return [];
  const found = [];
  for (const part of content) {
    if (!part || typeof part !== 'object') continue;
    if (part.functionCall || part.function_call) {
      const call = part.functionCall || part.function_call;
      found.push({ id: call.id, name: call.name, arguments: call.args ?? call.arguments ?? call.input });
    } else if (part.type === 'tool_use' || part.type === 'function' || part.type === 'tool_call') {
      found.push(part);
    }
  }
  return found;
}

function readChoice(message) {
  if (!message) return { text: '', calls: [] };
  const text = contentToString(message.content).trim();
  const listed = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const raw = listed.length ? listed : toolCallsFromContent(message.content);
  const calls = raw.map((call, index) => ({
    id: String(call.id || '').trim() || `call_${index + 1}`,
    name: call.function?.name || call.name || call.functionCall?.name,
    args: parseArgs(call.function?.arguments ?? call.arguments ?? call.functionCall?.args ?? call.input),
  })).filter((call) => call.name);
  return { text, calls };
}

function sanitizeToolCall(call, index) {
  const name = call?.function?.name || call?.name || call?.functionCall?.name;
  if (!name) return null;
  const args = call.function?.arguments ?? call.arguments ?? call.functionCall?.args ?? {};
  const sanitized = {
    id: String(call.id || '').trim() || `call_${index + 1}`,
    type: 'function',
    function: {
      name: String(name),
      arguments: typeof args === 'string' ? args : JSON.stringify(args ?? {}),
    },
  };
  if (call.extra_content) sanitized.extra_content = call.extra_content;
  return sanitized;
}

function sanitizeMessage(message) {
  if (!message || typeof message !== 'object') return { role: 'user', content: '' };
  const role = message.role === 'function' ? 'tool' : (message.role || 'user');
  if (role === 'tool') {
    const id = String(message.tool_call_id || message.id || '').trim() || 'call_1';
    const content = message.content == null
      ? ''
      : (typeof message.content === 'string' ? message.content : JSON.stringify(message.content));
    return { role: 'tool', tool_call_id: id, content };
  }
  const out = { role, content: contentToString(message.content) };
  if (role === 'assistant' && Array.isArray(message.tool_calls) && message.tool_calls.length) {
    const calls = message.tool_calls.map(sanitizeToolCall).filter(Boolean);
    if (calls.length) {
      out.tool_calls = calls;
      if (!out.content) out.content = null;
    }
  }
  if (message.extra_content) out.extra_content = message.extra_content;
  return out;
}

function toolResultMessage(call, result) {
  const content = result == null ? '' : (typeof result === 'string' ? result : JSON.stringify(result));
  return sanitizeMessage({
    role: 'tool',
    tool_call_id: call?.id,
    content,
  });
}

function redactSecrets(value) {
  const key = process.env.LLM_API_KEY || '';
  let text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  if (!text) return '';
  if (key) text = text.split(key).join('[redacted]');
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 500);
}

function logFailure(status, model, body) {
  console.error(`LLM request failed (${status}) model=${model}: ${redactSecrets(body)}`);
}

function resolveLlmConfig() {
  const provider = String(process.env.LLM_PROVIDER || '').trim().toLowerCase();
  const google = provider === 'google';
  const base = (process.env.LLM_BASE_URL || (google ? GEMINI_BASE_URL : OPENAI_BASE_URL)).replace(/\/$/, '');
  const model = process.env.LLM_MODEL || (google ? GEMINI_MODEL : 'gpt-4o-mini');
  return {
    provider: provider || 'openai',
    google,
    base,
    model,
    key: process.env.LLM_API_KEY || '',
  };
}

function completionsUrl(base) {
  const trimmed = String(base || '').replace(/\/$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

function requestBodies(model, messages, tools) {
  const clean = (messages || []).map(sanitizeMessage);
  const base = { model, messages: clean };
  if (!tools?.length) return [base];
  // Temperature is valid on Gemini. parallel_tool_calls and reasoning fields are not.
  const withTools = { ...base, tools, tool_choice: 'auto', temperature: 0.2 };
  return [
    withTools,
    { ...base, tools, tool_choice: 'auto' },
    { ...base, tools },
  ];
}

function failureKind(result) {
  const status = Number(result?.status) || 0;
  if (status === 401 || status === 403) return 'auth';
  if (result?.kind === 'timeout' || status === 408) return 'timeout';
  if (status === 429 || (status >= 500 && status <= 599)) return 'transient';
  if (status === 0 || result?.kind === 'network') return 'network';
  return 'other';
}

function isTimeoutError(error) {
  const name = String(error?.name || '');
  const code = String(error?.cause?.code || error?.code || '');
  const message = String(error?.message || '');
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return true;
  return /aborted|timeout/i.test(message);
}

async function postChat(body, fetchImpl) {
  const { key, base } = resolveLlmConfig();
  const model = body.model;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetchImpl(completionsUrl(base), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${String(key).trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const raw = await response.text();
    let parsed = raw;
    try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = raw; }
    if (!response.ok) {
      logFailure(response.status, model, parsed);
      return { ok: false, status: response.status, body: redactSecrets(parsed) };
    }
    return { ok: true, status: response.status, body: parsed };
  } catch (error) {
    const timeout = isTimeoutError(error);
    logFailure(timeout ? 408 : 0, model, error.message || String(error));
    return {
      ok: false,
      status: timeout ? 408 : 0,
      kind: timeout ? 'timeout' : 'network',
      body: redactSecrets(error.message || String(error)),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function delay(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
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

function logFallback(status, model, fallbackReason) {
  console.error(`LLM fallback status=${status} fallbackReason=${fallbackReason} model=${model}`);
}

function fallbackFrom(last, model) {
  const kind = failureKind(last);
  const status = last?.status || 0;
  if (kind === 'auth') {
    const fallbackReason = `http_${status}`;
    logFallback(status, model, fallbackReason);
    return { ok: false, fallbackReason, error: { status, body: last?.body } };
  }
  if (kind === 'network') {
    logFallback('network', model, 'network');
    return { ok: false, fallbackReason: 'network', error: { status: 0, body: last?.body } };
  }
  if (kind === 'timeout') {
    logFallback('timeout', model, 'timeout');
    return { ok: false, degraded: true, fallbackReason: 'timeout', error: { status: 408, body: last?.body } };
  }
  if (kind === 'transient') {
    const fallbackReason = `http_${status}`;
    logFallback(status, model, fallbackReason);
    return { ok: false, degraded: true, fallbackReason, error: { status, body: last?.body } };
  }
  const fallbackReason = status ? `http_${status}` : 'http_0';
  logFallback(status || 0, model, fallbackReason);
  return { ok: false, degraded: true, fallbackReason, error: { status, body: last?.body } };
}

async function completeWithTools({ message, tools, fetchImpl = fetch, messages, history, lang, sleep = delay }) {
  const { model, key } = resolveLlmConfig();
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
  let retries = 0;
  for (;;) {
    for (const body of requestBodies(model, thread, tools)) {
      last = await postChat(body, fetchImpl);
      if (last.ok) break;
      if (last.status !== 400) break;
    }
    if (last?.ok) break;
    const kind = failureKind(last);
    const retryable = kind === 'transient' || kind === 'timeout' || kind === 'network';
    if (!retryable || retries >= 2) break;
    retries += 1;
    await sleep(RETRY_DELAYS_MS[retries - 1] || RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);
  }
  if (!last?.ok) return fallbackFrom(last, model);
  const choice = last.body?.choices?.[0]?.message;
  const read = readChoice(choice);
  if (!read.text && !read.calls.length) {
    logFallback('empty', model, 'empty');
    return { ok: false, fallbackReason: 'empty', error: { status: 200, body: 'empty content' } };
  }
  return { ok: true, ...read, message: choice };
}

module.exports = {
  completeWithTools, toolDefinitions, readChoice, parseArgs, requestBodies,
  replyLanguage, systemPrompt, keepReply, buildThread, isIdOnly,
  sanitizeMessage, toolResultMessage, resolveLlmConfig, failureKind,
  GEMINI_BASE_URL, GEMINI_MODEL,
};
