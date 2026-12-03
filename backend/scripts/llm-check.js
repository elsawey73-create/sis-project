// Calls the configured LLM once with a single tool and prints the outcome.
// Usage: npm run llm:check
require('dotenv').config();
const { completeWithTools, toolDefinitions } = require('../src/services/chat/llm');

(async () => {
  if (!process.env.LLM_API_KEY) {
    console.error('LLM_API_KEY is not set. The assistant will stay in basic mode.');
    process.exit(1);
  }
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const base = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
  console.log(`Checking ${model} at ${base}`);
  const result = await completeWithTools({
    message: 'Say hello in one short sentence and do not call a tool.',
    tools: toolDefinitions(['get_profile']),
  });
  if (!result?.ok) {
    console.error('LLM check failed.');
    console.error(JSON.stringify(result?.error || result, null, 2));
    process.exit(1);
  }
  console.log('LLM check succeeded.');
  console.log(JSON.stringify({ text: result.text, tools: result.calls.map((call) => call.name) }, null, 2));
})();
