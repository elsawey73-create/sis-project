const test = require('node:test');
const assert = require('node:assert/strict');
const { completeWithTools, readChoice, parseArgs, requestBodies, replyLanguage, systemPrompt, keepReply, buildThread } = require('../src/services/chat/llm');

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

test('a Groq temperature rejection is retried without that field', async () => {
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
});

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
  assert.match(keepReply('بيانات أحمد جاهزة.', 'ar'), /أحمد/);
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

test('the first Groq body includes tools and drops them on the plain retry shape', () => {
  const bodies = requestBodies('openai/gpt-oss-20b', [{ role: 'user', content: 'hi' }], [{ type: 'function', function: { name: 'get_profile' } }]);
  assert.equal(bodies[0].temperature, 0.2);
  assert.equal(bodies[0].parallel_tool_calls, false);
  assert.equal(bodies[2].temperature, undefined);
  assert.equal(bodies[2].tool_choice, undefined);
  assert.ok(bodies[2].tools);
});
