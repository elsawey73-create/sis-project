const test = require('node:test');
const assert = require('node:assert/strict');
const { completeWithTools, readChoice, parseArgs, requestBodies } = require('../src/services/chat/llm');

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

test('the first Groq body includes tools and drops them on the plain retry shape', () => {
  const bodies = requestBodies('openai/gpt-oss-20b', [{ role: 'user', content: 'hi' }], [{ type: 'function', function: { name: 'get_profile' } }]);
  assert.equal(bodies[0].temperature, 0.2);
  assert.equal(bodies[0].parallel_tool_calls, false);
  assert.equal(bodies[2].temperature, undefined);
  assert.equal(bodies[2].tool_choice, undefined);
  assert.ok(bodies[2].tools);
});
