// OpenAI-compatible chat. Groq gpt-oss models return a reasoning field and
// reject some request fields, so failures are logged and retried without them.

const TOOL_PARAMETERS = {
  type: 'object',
  properties: {
    offeringId: { type: 'integer', description: 'Course offering id from the current page, if any.' },
    studentId: { type: 'integer', description: 'Assigned student id. Advisors only.' },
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

async function completeWithTools({ message, tools, fetchImpl = fetch, messages }) {
  const key = process.env.LLM_API_KEY;
  if (!key) return null;
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const thread = messages || [
    {
      role: 'system',
      content: 'You are the Ahram Canadian University assistant. Reply in the user\'s language. For greetings and small talk, answer in text and do not call tools. Call a tool only when the user asks for their record. Never invent grades or students.',
    },
    { role: 'user', content: message },
  ];
  let last = null;
  for (const body of requestBodies(model, thread, tools)) {
    last = await postChat(body, fetchImpl);
    if (last.ok) break;
    if (last.status !== 400) break;
  }
  if (!last?.ok) return { ok: false, error: { status: last?.status || 0, body: last?.body } };
  const choice = last.body?.choices?.[0]?.message;
  const read = readChoice(choice);
  if (!read.text && !read.calls.length) {
    logFailure(200, model, { message: 'empty content and no tool calls', reasoning: Boolean(choice?.reasoning) });
    return { ok: false, error: { status: 200, body: 'empty content' } };
  }
  return { ok: true, ...read, message: choice };
}

module.exports = { completeWithTools, toolDefinitions, readChoice, parseArgs, requestBodies };
