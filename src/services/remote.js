const config = require('../../config');

// Telegram remote control: polls getUpdates and maps commands to the local
// server API. Runs only when TELEGRAM_BOT_TOKEN is set. Commands:
//   /add <url> [quality] — resolve + prepare a download
//   /status <job> — job status
//   /queue — active + queued job counts
//   /stop <job> — stop a running yt-dlp job
//   /library — last 5 library entries
//   /help
// When TELEGRAM_CHAT_IDS is set, only those chat IDs may use the bot.
const BASE = 'http://127.0.0.1:';
let running = false;
let offset = 0;
let pollTimer = null;
let serverPort = 3000;

function isEnabled() {
  return Boolean(config.telegramBotToken);
}

function chatAllowed(chatId) {
  if (!config.telegramChatIds.length) return true;
  return config.telegramChatIds.includes(String(chatId));
}

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${config.telegramBotToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(30000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.description || `Telegram HTTP ${res.status}`);
  return data.result;
}

async function send(chatId, text) {
  try {
    await tg('sendMessage', { chat_id: chatId, text: String(text).slice(0, 4000) });
  } catch {}
}

async function local(path, opts = {}) {
  const res = await fetch(`${BASE}${serverPort}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(120000)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function handleCommand(chatId, text) {
  const parts = String(text || '').trim().split(/\s+/);
  const cmd = (parts[0] || '').replace(/@\w+$/, '').toLowerCase();
  const arg = parts[1] || '';
  if (cmd === '/help' || cmd === '/start') {
    return 'PrimeDownloader remote:\n/add <url> [quality] — download\n/status <job> — job status\n/queue — active + queued counts\n/stop <job> — stop a running download\n/library — last 5 downloads\n/help — this list';
  }
  if (cmd === '/queue') {
    const { data } = await local('/api/doctor');
    return `Server: ${data && data.ok ? 'ok' : 'degraded'} — yt-dlp ${data && data.checks && data.checks['yt-dlp'] ? data.checks['yt-dlp'].version || 'available' : 'unknown'}`;
  }
  if (cmd === '/library') {
    const { data } = await local('/api/library?limit=5');
    const items = Array.isArray(data) ? data : (data && data.items) || [];
    if (!items.length) return 'Library is empty.';
    return items.map(i => `• ${i.title || i.url}`).join('\n');
  }
  if (cmd === '/status') {
    if (!arg) return 'Usage: /status <job-id>';
    const { status, data } = await local(`/api/prepare?job=${encodeURIComponent(arg)}`);
    if (status === 404) return 'Job not found.';
    return `Job ${arg}: ${data.status}${data.progress != null ? ` ${data.progress}%` : ''}${data.step ? ` (${data.step})` : ''}${data.downloadUrl ? `\n${data.downloadUrl}` : ''}`;
  }
  if (cmd === '/stop') {
    if (!arg) return 'Usage: /stop <job-id>';
    const { status, data } = await local(`/api/jobs/${encodeURIComponent(arg)}/stop`, { method: 'POST' });
    if (status === 404) return 'Job not found.';
    return data.stopped ? `Stopped ${arg}.` : (data.error || 'Could not stop the job.');
  }
  if (cmd === '/add') {
    if (!arg) return 'Usage: /add <url> [quality]';
    const quality = parts[2] || 'best';
    const { status, data } = await local('/api/prepare', { method: 'POST', body: JSON.stringify({ url: arg, format: quality }) });
    if (status !== 200) return `Failed: ${data.error || `HTTP ${status}`}`;
    if (data.status === 'ready') return `Ready: ${data.downloadUrl}`;
    return `Queued: job ${data.job}\nCheck with /status ${data.job}`;
  }
  return 'Unknown command. Send /help.';
}

async function pollOnce() {
  if (!isEnabled()) return;
  let updates;
  try {
    updates = await tg('getUpdates', { offset: offset + 1, timeout: 0 });
  } catch {
    return;
  }
  for (const u of Array.isArray(updates) ? updates : []) {
    offset = Math.max(offset, u.update_id || 0);
    const msg = u.message;
    if (!msg || !msg.text) continue;
    const chatId = msg.chat && msg.chat.id;
    if (!chatAllowed(chatId)) {
      await send(chatId, 'This bot is private.');
      continue;
    }
    const reply = await handleCommand(chatId, msg.text).catch(err => `Error: ${err.message}`);
    await send(chatId, reply);
  }
}

function start(port) {
  if (!isEnabled() || running) return false;
  serverPort = port || config.port || 3000;
  running = true;
  const loop = async () => {
    if (!running) return;
    await pollOnce().catch(() => {});
    pollTimer = setTimeout(loop, 3000);
    if (pollTimer.unref) pollTimer.unref();
  };
  loop();
  return true;
}

function stop() {
  running = false;
  if (pollTimer) clearTimeout(pollTimer);
}

module.exports = { isEnabled, start, stop, handleCommand, chatAllowed, get running() { return running; } };
