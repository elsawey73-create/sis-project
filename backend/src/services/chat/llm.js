// OpenAI-compatible chat completion. Returns null when no key is configured
// or the provider call fails, so the rule-based answerer can take over.
async function completeChat({ system, history, message }) {
  const key = process.env.LLM_API_KEY;
  if (!key) return null;
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          ...history,
          { role: 'user', content: message },
        ],
      }),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const text = body?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function systemPrompt(context) {
  return [
    'You are the Unidex student assistant.',
    'Answer only from the JSON context. Never invent other students or grades.',
    'If the question is outside this student\'s data or how to use Unidex, say you can only help with their own record.',
    'Reply in the same language as the question, Arabic or English.',
    `Context: ${JSON.stringify(context)}`,
  ].join('\n');
}

async function completeWithTools({ message, tools }) {
  const key = process.env.LLM_API_KEY;
  if (!key) return null;
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: 'You are the Unidex assistant. Call only the tools you need. Reply in the user language. Never invent records.' },
          { role: 'user', content: message },
        ],
        tools,
        tool_choice: 'auto',
      }),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const choice = body?.choices?.[0]?.message;
    if (!choice) return null;
    if (Array.isArray(choice.tool_calls) && choice.tool_calls.length) {
      return {
        calls: choice.tool_calls.map((call) => ({
          name: call.function?.name,
          args: JSON.parse(call.function?.arguments || '{}'),
        })).filter((call) => call.name),
        text: choice.content || '',
      };
    }
    return { calls: [], text: typeof choice.content === 'string' ? choice.content : '' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { completeChat, completeWithTools, systemPrompt };
