const config = require('../../config');
const { UpstreamError } = require('./upstream');

// Minimal LLM client for the AI features (summary, subtitle translate and
// grammar fix). Providers are keyed by env only — no key, no call, and the
// route answers 503 with setup instructions instead of failing silently.
function activeProvider() {
  const want = String(config.llmProvider || 'gemini').toLowerCase();
  if (want === 'openai' && config.openaiApiKey) return 'openai';
  if (want === 'ollama' && config.ollamaBaseUrl) return 'ollama';
  if (config.geminiApiKey) return 'gemini';
  if (config.openaiApiKey) return 'openai';
  if (config.ollamaBaseUrl) return 'ollama';
  return null;
}

function providerStatus() {
  return {
    provider: activeProvider(),
    gemini: Boolean(config.geminiApiKey),
    openai: Boolean(config.openaiApiKey),
    ollama: Boolean(config.ollamaBaseUrl)
  };
}

async function callGemini(prompt) {
  const model = config.llmModel || 'gemini-2.0-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    signal: AbortSignal.timeout(120000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new UpstreamError(502, `Gemini error: ${data.error && data.error.message ? data.error.message : `HTTP ${res.status}`}`);
  const text = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if (!text) throw new UpstreamError(502, 'Gemini returned an empty summary.');
  return String(text).trim();
}

async function callOpenAI(prompt) {
  const model = config.llmModel || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.openaiApiKey}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.3 }),
    signal: AbortSignal.timeout(120000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new UpstreamError(502, `OpenAI error: ${data.error && data.error.message ? data.error.message : `HTTP ${res.status}`}`);
  const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!text) throw new UpstreamError(502, 'OpenAI returned an empty summary.');
  return String(text).trim();
}

async function callOllama(prompt) {
  const model = config.llmModel || 'llama3.2';
  const res = await fetch(`${config.ollamaBaseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream: false }),
    signal: AbortSignal.timeout(180000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new UpstreamError(502, `Ollama error: ${data.error || `HTTP ${res.status}`}`);
  if (!data.response) throw new UpstreamError(502, 'Ollama returned an empty summary.');
  return String(data.response).trim();
}

async function complete(prompt, { provider } = {}) {
  const use = provider || activeProvider();
  if (!use) {
    const err = new UpstreamError(503, 'No AI provider is configured. Set GEMINI_API_KEY, OPENAI_API_KEY, or OLLAMA_BASE_URL.');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  if (use === 'openai') return callOpenAI(prompt);
  if (use === 'ollama') return callOllama(prompt);
  return callGemini(prompt);
}

async function summarizeTranscript({ title, transcript, lang = 'en' }) {
  const text = String(transcript || '').slice(0, 30000);
  if (!text.trim()) throw new UpstreamError(400, 'No transcript text to summarize.');
  const prompt = [
    `Summarize this video transcript in ${lang}. Title: ${title || 'Untitled'}.`,
    'Return: 1) a 3-5 sentence summary, 2) 5-8 key points as bullet lines, 3) notable quotes (if any).',
    'Transcript:',
    text
  ].join('\n\n');
  return complete(prompt);
}

module.exports = { activeProvider, providerStatus, complete, summarizeTranscript };
