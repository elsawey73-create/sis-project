// Calls the configured LLM once with a single tool and prints the outcome.
// Usage: npm run llm:check
require('dotenv').config();
const { completeWithTools, toolDefinitions, resolveLlmConfig, GEMINI_BASE_URL, GEMINI_MODEL } = require('../src/services/chat/llm');

function geminiHint() {
  return `LLM_PROVIDER=google LLM_MODEL=${GEMINI_MODEL} LLM_BASE_URL=${GEMINI_BASE_URL}`;
}

(async () => {
  if (!process.env.LLM_API_KEY) {
    console.error('LLM_API_KEY is not set. The assistant will stay in basic mode.');
    console.error(`Gemini OpenAI-compatible settings: ${geminiHint()}. Do not commit a real key.`);
    process.exit(1);
  }
  const { provider, model, base } = resolveLlmConfig();
  console.log(`Checking provider=${provider} model=${model} at ${base}`);
  console.log(`Gemini OpenAI-compatible endpoint: ${geminiHint()}`);
  const result = await completeWithTools({
    message: 'Say hello in one short sentence and do not call a tool.',
    tools: toolDefinitions(['get_profile']),
  });
  if (!result?.ok) {
    console.error('LLM check failed.');
    console.error(JSON.stringify(result?.error || { fallbackReason: result?.fallbackReason }, null, 2));
    process.exit(1);
  }
  console.log('LLM check succeeded.');
  console.log(JSON.stringify({ text: result.text, tools: result.calls.map((call) => call.name) }, null, 2));
})();
