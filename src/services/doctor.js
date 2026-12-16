const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
function runCheck(bin, args) {
  return new Promise(resolve => {
    execFile(bin, args, { timeout: 15000 }, (err, stdout) => {
      if (!err) return resolve({ ok: true, detail: String(stdout || '').trim().split('\n')[0] || 'ok' });
      if (err.code === 'ENOENT') return resolve({ ok: false, detail: 'not found' });
      resolve({ ok: false, detail: `exit ${err.code || '?'}: ${(err.message || '').slice(0, 80)}` });
    });
  });
}
async function checkAll() {
  const checks = [];
  checks.push({ name: 'node', ok: true, detail: process.version });
  const ffmpeg = await runCheck('ffmpeg', ['-version']);
  checks.push({ name: 'ffmpeg', ok: ffmpeg.ok, detail: ffmpeg.detail });
  const ffprobe = await runCheck('ffprobe', ['-version']);
  checks.push({ name: 'ffprobe', ok: ffprobe.ok, detail: ffprobe.detail });
  const ytdlp = await runCheck(process.env.YTDLP_BIN || 'yt-dlp', ['--version']);
  checks.push({ name: 'yt-dlp', ok: ytdlp.ok, detail: ytdlp.detail });
  const deno = await runCheck('deno', ['--version']);
  checks.push({ name: 'deno', ok: deno.ok, detail: deno.detail });
  const gallerydl = await runCheck(process.env.GALLERYDL_BIN || 'gallery-dl', ['--version']);
  checks.push({ name: 'gallery-dl', ok: gallerydl.ok, detail: gallerydl.detail });
  let disk = { ok: false, detail: 'unknown' };
  try {
    const stat = fs.statfsSync(os.tmpdir());
    const freeMb = Math.round(stat.bfree * stat.bsize / 1024 / 1024);
    disk = { ok: freeMb > 100, detail: `${freeMb} MB free in ${os.tmpdir()}` };
  } catch (err) {
    disk = { ok: false, detail: err.message };
  }
  checks.push({ name: 'disk', ok: disk.ok, detail: disk.detail });
  let tmp = { ok: false, detail: 'not writable' };
  try {
    const probe = `${os.tmpdir()}/prime-doctor-${Date.now()}`;
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    tmp = { ok: true, detail: 'writable' };
  } catch (err) {
    tmp = { ok: false, detail: err.message };
  }
  checks.push({ name: 'temp-dir', ok: tmp.ok, detail: tmp.detail });
  // Feature state (informational — does not affect the overall ok).
  const features = [];
  try {
    const llm = require('./llm');
    const s = llm.providerStatus();
    features.push({ name: 'ai', ok: Boolean(s.provider), detail: s.provider ? `provider: ${s.provider}` : 'no key — set GEMINI_API_KEY, OPENAI_API_KEY, or OLLAMA_BASE_URL' });
  } catch {}
  try {
    const plugins = require('./plugins');
    const list = plugins.loadPlugins();
    features.push({ name: 'plugins', ok: true, detail: list.length ? list.map(p => p.name).join(', ') : 'none loaded' });
  } catch {}
  try {
    const remote = require('./remote');
    features.push({ name: 'telegram', ok: true, detail: remote.isEnabled() ? 'enabled' : 'off — set TELEGRAM_BOT_TOKEN' });
  } catch {}
  return { ok: checks.every(c => c.ok), generatedAt: new Date().toISOString(), checks, features };
}
module.exports = { checkAll };
