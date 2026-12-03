const test = require('node:test');
const assert = require('node:assert/strict');
const {
  completeWithTools, readChoice, parseArgs, requestBodies, replyLanguage, systemPrompt, keepReply, buildThread,
  sanitizeMessage, toolResultMessage, resolveLlmConfig, GEMINI_BASE_URL, GEMINI_MODEL,
} = require('../src/services/chat/llm');

let envQueue = Promise.resolve();
function usingEnv(fn) {
  const next = envQueue.then(fn, fn);
  envQueue = next.then(() => {}, () => {});
  return next;
}

test('Groq-style empty tool arguments do not throw', () => {
  assert.deepEqual(parseArgs(''), {});
  assert.deepEqual(parseArgs(null), {});
  const read = readChoice({
    content: 'Hi there',
    reasoning: 'The user greeted me.',
    tool_calls: [{ id: 'call_1', function: { name: 'get_profile', arguments: '' } }],
  });
  assert.equal(read.text, 'Hi there');
  assert.equal(read.calls[0].name, 'get_profile');
  assert.deepEqual(read.calls[0].args, {});
});

test('a Groq temperature rejection is retried without that field', async () => usingEnv(async () => {
  const seen = [];
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    seen.push(Object.keys(body));
    if (body.temperature != null) {
      return {
        ok: false,
        status: 400,
        text: async () => JSON.stringify({ error: { message: 'temperature is not supported with this model' } }),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        choices: [{ message: { role: 'assistant', content: 'Hello', reasoning: 'short' } }],
      }),
    };
  };
  const previous = process.env.LLM_API_KEY;
  process.env.LLM_API_KEY = 'test-key';
  process.env.LLM_MODEL = 'openai/gpt-oss-120b';
  try {
    const result = await completeWithTools({
      message: 'hi',
      tools: [{ type: 'function', function: { name: 'get_profile', description: 'GPA', parameters: { type: 'object', properties: {} } } }],
      fetchImpl,
    });
    assert.equal(result.ok, true);
    assert.equal(result.text, 'Hello');
    assert.equal(result.calls.length, 0);
    assert.ok(seen.length >= 1);
  } finally {
    if (previous == null) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = previous;
  }
}));

test('an ID keeps the previous message language, otherwise the UI language', () => {
  const history = [{ role: 'user', content: 'هاتلي بيانات Ahmed Amr Ibrahim' }];
  assert.equal(replyLanguage({ message: 'هاتلي بيانات Ahmed', uiLang: 'en' }), 'ar');
  assert.equal(replyLanguage({ message: '51910313', history, uiLang: 'en' }), 'ar');
  assert.equal(replyLanguage({ message: 'Show at-risk students', uiLang: 'ar' }), 'en');
  assert.equal(replyLanguage({ message: '51910313', history: [], uiLang: 'ar' }), 'ar');
  assert.equal(replyLanguage({ message: '51910313', history: [], uiLang: 'en' }), 'en');
});

test('the system prompt calls the lookup tool and forbids the wrong language', () => {
  const arabic = systemPrompt('ar');
  assert.match(arabic, /REQUIRED LANGUAGE: Arabic/);
  assert.match(arabic, /find_student/);
  assert.match(arabic, /Never ask for a student ID/);
  assert.match(arabic, /French/);
  const english = systemPrompt('en');
  assert.match(english, /REQUIRED LANGUAGE: English/);
  assert.equal(english.includes('REQUIRED LANGUAGE: Arabic'), false);
  assert.equal(keepReply('Bonjour! Vous avez indiqué le numéro.', 'ar'), '');
  assert.equal(keepReply('Bonjour! Vous avez indiqué le numéro.', 'en'), '');
  assert.match(keepReply('بيانات أحمد جاهزة.', 'ar'), /أحمد/);
  assert.match(keepReply('نظام الإنذارات المبكرة يتابع الغياب. Bonjour, vous avez un ملخص.', 'ar'), /الإنذارات/);
  assert.match(keepReply('The early-warning system watches absence and GPA. Bonjour.', 'en'), /early-warning/);
  const thread = buildThread({
    message: '51910313',
    history: [{ role: 'user', content: 'هاتلي بيانات Ahmed Amr Ibrahim' }],
    lang: 'ar',
  });
  assert.equal(thread[0].role, 'system');
  assert.match(thread[0].content, /Arabic/);
  assert.equal(thread.at(-1).content, '51910313');
  assert.match(thread[1].content, /Ahmed/);
});

test('the Gemini request keeps tools and temperature and omits Groq-only fields', () => {
  const bodies = requestBodies('gemini-2.5-flash', [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: [{ type: 'text', text: 'ok' }], reasoning: 'hidden', reasoning_effort: 'low' },
  ], [{ type: 'function', function: { name: 'get_profile' } }]);
  assert.equal(bodies[0].model, 'gemini-2.5-flash');
  assert.equal(bodies[0].temperature, 0.2);
  assert.equal(bodies[0].parallel_tool_calls, undefined);
  assert.equal(bodies[0].reasoning, undefined);
  assert.equal(bodies[0].reasoning_effort, undefined);
  assert.equal(bodies[0].messages[1].reasoning, undefined);
  assert.equal(bodies[0].messages[1].content, 'ok');
  assert.equal(bodies[2].temperature, undefined);
  assert.equal(bodies[2].tool_choice, undefined);
  assert.ok(bodies[2].tools);
});

test('Gemini text and tool calls can arrive together, and a tool result uses the tool role', () => {
  const read = readChoice({
    content: [
      { type: 'text', text: 'Looking up the profile. ' },
      { type: 'thinking', text: 'skip me' },
    ],
    tool_calls: [{ function: { name: 'get_profile', arguments: { transcript: true } } }],
  });
  assert.equal(read.text, 'Looking up the profile.');
  assert.equal(read.calls.length, 1);
  assert.equal(read.calls[0].name, 'get_profile');
  assert.equal(read.calls[0].id, 'call_1');
  assert.equal(read.calls[0].args.transcript, true);
  const fromParts = readChoice({
    content: [{ type: 'text', text: 'Hi' }, { type: 'tool_use', name: 'get_exams', input: {} }],
  });
  assert.equal(fromParts.text, 'Hi');
  assert.equal(fromParts.calls[0].name, 'get_exams');
  assert.equal(fromParts.calls[0].id, 'call_1');
  const message = toolResultMessage({ id: '', name: 'get_profile' }, { gpa: 3.2 });
  assert.equal(message.role, 'tool');
  assert.equal(message.tool_call_id, 'call_1');
  assert.equal(typeof message.content, 'string');
  assert.match(message.content, /3\.2/);
  const echoed = sanitizeMessage({ role: 'function', name: 'get_profile', content: { ok: true }, tool_call_id: 'call_9' });
  assert.equal(echoed.role, 'tool');
  assert.equal(echoed.tool_call_id, 'call_9');
  assert.equal(echoed.name, undefined);
  assert.equal(echoed.content, '{"ok":true}');
  const assistant = sanitizeMessage({
    role: 'assistant',
    content: null,
    reasoning: 'chain',
    tool_calls: [{
      id: 'call_abc',
      function: { name: 'get_profile', arguments: { offeringId: 2 } },
      extra_content: { google: { thought_signature: 'sig' } },
    }],
  });
  assert.equal(assistant.reasoning, undefined);
  assert.equal(assistant.content, null);
  assert.equal(assistant.tool_calls[0].function.arguments, '{"offeringId":2}');
  assert.equal(assistant.tool_calls[0].extra_content.google.thought_signature, 'sig');
});

function captureErrors(fn) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.map((part) => String(part)).join(' '));
  return Promise.resolve()
    .then(fn)
    .then((value) => ({ value, lines }))
    .finally(() => { console.error = original; });
}

test('a missing key logs once and a failed call reports why it fell back', async () => usingEnv(async () => {
  const previousKey = process.env.LLM_API_KEY;
  const previousModel = process.env.LLM_MODEL;
  process.env.LLM_MODEL = 'gpt-4o-mini';
  const secret = 'secret-llm-key-do-not-log';
  try {
    delete process.env.LLM_API_KEY;
    const missing = await captureErrors(async () => {
      const first = await completeWithTools({ message: 'hi', tools: [], fetchImpl: async () => { throw new Error('should not fetch'); } });
      const second = await completeWithTools({ message: 'hi', tools: [], fetchImpl: async () => { throw new Error('should not fetch'); } });
      return { first, second };
    });
    assert.equal(missing.value.first.ok, false);
    assert.equal(missing.value.first.fallbackReason, 'no_key');
    assert.equal(missing.value.second.fallbackReason, 'no_key');
    const notes = missing.lines.filter((line) => line.includes('LLM_API_KEY not set'));
    assert.deepEqual(notes, ['LLM_API_KEY not set; assistant runs in Basic mode']);

    process.env.LLM_API_KEY = secret;
    const failed = await captureErrors(async () => completeWithTools({
      message: 'hi',
      tools: [],
      fetchImpl: async () => ({ ok: false, status: 503, text: async () => '{"error":"down"}' }),
    }));
    assert.equal(failed.value.ok, false);
    assert.equal(failed.value.degraded, true);
    assert.equal(failed.value.fallbackReason, 'http_503');
    assert.equal(failed.lines.filter((line) => line.startsWith('LLM fallback')).length, 1);
    assert.match(failed.lines.find((line) => line.startsWith('LLM fallback')), /status=503 fallbackReason=http_503 model=gpt-4o-mini/);

    const empty = await captureErrors(async () => completeWithTools({
      message: 'hi',
      tools: [],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: '', tool_calls: [] } }] }),
      }),
    }));
    assert.equal(empty.value.fallbackReason, 'empty');
    assert.match(empty.lines.find((line) => line.startsWith('LLM fallback')), /status=empty fallbackReason=empty model=gpt-4o-mini/);
    const logged = [...missing.lines, ...failed.lines, ...empty.lines].join('\n');
    assert.equal(logged.includes(secret), false);
  } finally {
    if (previousKey == null) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = previousKey;
    if (previousModel == null) delete process.env.LLM_MODEL;
    else process.env.LLM_MODEL = previousModel;
  }
}));

function restoreEnv(previous) {
  for (const [name, value] of Object.entries(previous)) {
    if (value == null) delete process.env[name];
    else process.env[name] = value;
  }
}

test('provider google calls the Gemini OpenAI-compatible endpoint', async () => usingEnv(async () => {
  const previous = {
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
  };
  process.env.LLM_PROVIDER = 'google';
  process.env.LLM_API_KEY = 'gemini-test-key';
  process.env.LLM_MODEL = GEMINI_MODEL;
  process.env.LLM_BASE_URL = GEMINI_BASE_URL;
  let seen;
  try {
    const result = await completeWithTools({
      message: 'hi',
      tools: [{ type: 'function', function: { name: 'get_profile', parameters: { type: 'object', properties: {} } } }],
      sleep: async () => {},
      fetchImpl: async (url, options) => {
        seen = { url, body: JSON.parse(options.body), auth: options.headers.Authorization };
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            choices: [{
              message: {
                content: [{ type: 'text', text: 'Hello from Gemini' }],
                tool_calls: [{ function: { name: 'get_profile', arguments: '{"offeringId":3}' } }],
              },
            }],
          }),
        };
      },
    });
    assert.equal(seen.url, `${GEMINI_BASE_URL}/chat/completions`);
    assert.equal(seen.auth, 'Bearer gemini-test-key');
    assert.equal(seen.body.model, GEMINI_MODEL);
    assert.equal(seen.body.parallel_tool_calls, undefined);
    assert.equal(seen.body.reasoning, undefined);
    assert.equal(seen.body.reasoning_effort, undefined);
    assert.equal(JSON.stringify(seen.body).includes('gemini-test-key'), false);
    assert.equal(result.ok, true);
    assert.equal(result.text, 'Hello from Gemini');
    assert.equal(result.calls[0].id, 'call_1');
    assert.deepEqual(result.calls[0].args, { offeringId: 3 });
    delete process.env.LLM_MODEL;
    delete process.env.LLM_BASE_URL;
    const config = resolveLlmConfig();
    assert.equal(config.provider, 'google');
    assert.equal(config.model, GEMINI_MODEL);
    assert.equal(config.base, GEMINI_BASE_URL);
  } finally {
    restoreEnv(previous);
  }
}));

test('transient Gemini errors retry twice, and auth or a dead network do not stay on AI', async () => usingEnv(async () => {
  const previous = {
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
  };
  const secret = 'gemini-test-key';
  process.env.LLM_PROVIDER = 'google';
  process.env.LLM_API_KEY = secret;
  process.env.LLM_MODEL = GEMINI_MODEL;
  const quiet = async () => {};
  try {
    let calls = 0;
    const limited = await captureErrors(async () => completeWithTools({
      message: 'hi',
      tools: [],
      sleep: quiet,
      fetchImpl: async () => {
        calls += 1;
        return { ok: false, status: 429, text: async () => JSON.stringify({ error: { message: 'slow down' } }) };
      },
    }));
    assert.equal(calls, 3);
    assert.equal(limited.value.degraded, true);
    assert.equal(limited.value.fallbackReason, 'http_429');
    assert.equal(limited.lines.filter((line) => line.startsWith('LLM fallback')).length, 1);
    assert.equal(limited.lines.join('\n').includes(secret), false);

    calls = 0;
    const recovered = await completeWithTools({
      message: 'hi',
      tools: [],
      sleep: quiet,
      fetchImpl: async () => {
        calls += 1;
        if (calls < 3) return { ok: false, status: 503, text: async () => '{"error":"down"}' };
        return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'back' } }] }) };
      },
    });
    assert.equal(calls, 3);
    assert.equal(recovered.ok, true);
    assert.equal(recovered.text, 'back');

    calls = 0;
    const denied = await completeWithTools({
      message: 'hi',
      tools: [],
      sleep: async () => { throw new Error('auth must not be retried'); },
      fetchImpl: async () => {
        calls += 1;
        return { ok: false, status: 403, text: async () => '{"error":"forbidden"}' };
      },
    });
    assert.equal(calls, 1);
    assert.equal(denied.fallbackReason, 'http_403');
    assert.equal(denied.degraded, undefined);

    calls = 0;
    const offline = await completeWithTools({
      message: 'hi',
      tools: [],
      sleep: quiet,
      fetchImpl: async () => {
        calls += 1;
        const error = new TypeError('fetch failed');
        error.cause = { code: 'ENOTFOUND' };
        throw error;
      },
    });
    assert.equal(calls, 3);
    assert.equal(offline.fallbackReason, 'network');
    assert.equal(offline.degraded, undefined);

    calls = 0;
    const timed = await completeWithTools({
      message: 'hi',
      tools: [],
      sleep: quiet,
      fetchImpl: async () => {
        calls += 1;
        const error = new Error('The operation was aborted');
        error.name = 'AbortError';
        throw error;
      },
    });
    assert.equal(calls, 3);
    assert.equal(timed.fallbackReason, 'timeout');
    assert.equal(timed.degraded, true);
    assert.equal(timed.error.body.includes(secret), false);
  } finally {
    restoreEnv(previous);
  }
}));
