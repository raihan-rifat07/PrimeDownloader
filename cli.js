#!/usr/bin/env node
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ytdlp = require('./src/services/ytdlp');
const gallerydl = require('./src/services/gallerydl');
const { checkAll } = require('./src/services/doctor');
function usage() {
  console.log(`Usage:
  primedownloader <url> [-q best|720|480|mp3|m4a|opus] [-o dir] [--subs embed|file] [--sub-langs en] [--cookies cookies.txt]
  primedownloader info <url> [--json]
  primedownloader summary <url> [--lang en]
  primedownloader library
  primedownloader doctor
Options:
  -q, --quality   best (default), 720, 480, mp3, m4a, opus
  -o, --output    destination folder (default: current folder)
  -s, --subs      none (default), embed, file
  --sub-langs     subtitle languages (default en)
  --cookies       cookies.txt for login-only content
  --info          show metadata without downloading
  --json          with info: print raw JSON
  summary         AI summary of a video (needs GEMINI_API_KEY, OPENAI_API_KEY, or OLLAMA_BASE_URL)
  library         list the download library
  doctor          check ffmpeg, yt-dlp, deno, gallery-dl and disk`);
}
function parseArgs(argv) {
  const out = { urls: [], quality: 'best', output: process.cwd(), subs: 'none', subLangs: 'en', cookies: '', info: false, json: false, doctor: false, summary: false, library: false, lang: 'en' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-q' || a === '--quality') out.quality = argv[++i] || 'best';
    else if (a === '-o' || a === '--output') out.output = argv[++i] || process.cwd();
    else if (a === '-s' || a === '--subs') out.subs = argv[++i] || 'none';
    else if (a === '--sub-langs') out.subLangs = argv[++i] || 'en';
    else if (a === '--cookies') out.cookies = argv[++i] || '';
    else if (a === '--lang') out.lang = argv[++i] || 'en';
    else if (a === '--info') out.info = true;
    else if (a === '--json') out.json = true;
    else if (a === 'doctor') out.doctor = true;
    else if (a === 'summary') out.summary = true;
    else if (a === 'library') out.library = true;
    else if (a === 'info') out.info = true;
    else if (!a.startsWith('-')) out.urls.push(a);
  }
  return out;
}
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.doctor) {
    const report = await checkAll();
    for (const c of report.checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name.padEnd(10)} ${c.detail}`);
    for (const f of report.features || []) console.log(`info ${f.name.padEnd(10)} ${f.detail}`);
    process.exit(report.ok ? 0 : 1);
  }
  if (opts.library) {
    const library = require('./src/services/library');
    const items = library.list({ limit: 50 });
    if (!items.length) { console.log('Library is empty.'); return; }
    for (const i of items) console.log(`- ${i.title || i.url} [${i.platform || ''} ${i.media || ''}] ${i.addedAt || ''}`);
    return;
  }
  if (opts.summary) {
    if (!opts.urls.length) { console.error('summary needs a URL.'); process.exit(1); }
    const yts = require('./src/services/ytsdownloader');
    const llm = require('./src/services/llm');
    const data = await yts.transcript(opts.urls[0], opts.lang);
    const segments = (data && (data.segments || data.lines)) || [];
    const text = segments.map(s => typeof s === 'string' ? s : (s.text || '')).join(' ');
    if (!text.trim()) { console.error('No transcript is available for this video.'); process.exit(1); }
    const summary = await llm.summarizeTranscript({ title: (data && data.title) || opts.urls[0], transcript: text, lang: opts.lang });
    console.log(summary);
    return;
  }
  if (!opts.urls.length) {
    usage();
    process.exit(1);
  }
  if (opts.cookies) {
    const { setCookiesFile } = require('./src/utils/runtime');
    const abs = path.resolve(opts.cookies);
    if (!fs.existsSync(abs)) {
      console.error(`Cookies file not found: ${abs}`);
      process.exit(1);
    }
    setCookiesFile(abs);
  }
  const url = opts.urls[0];
  if (opts.info) {
    let info;
    try {
      info = await ytdlp.info(url);
    } catch (err) {
      const platforms = require('./src/services/platforms');
      const detected = platforms.detectPlatform(url);
      if (detected && detected.platform === 'youtube') info = await platforms.resolveYoutubeMerged(url, detected, 'video');
      else info = await platforms.resolveAny(url);
      if (!info || !Array.isArray(info.formats) || !info.formats.length) throw err;
    }
    try {
      if (opts.json) console.log(JSON.stringify(info, null, 2));
      else {
        console.log(`Title: ${info.title}`);
        console.log(`Channel: ${info.channel || ''}`);
        console.log(`Duration: ${info.durationSeconds ? `${Math.floor(info.durationSeconds / 60)}:${String(info.durationSeconds % 60).padStart(2, '0')}` : 'unknown'}`);
        for (const f of info.formats || []) console.log(`  ${f.formatId}  ${f.label}  ${f.ext}${f.filesize ? `  ${Math.round(f.filesize / 1024 / 1024)} MB` : ''}`);
      }
    } catch (err) {
      console.error(`Failed: ${err.message}`);
      process.exit(1);
    }
    return;
  }
  const isAudio = opts.quality === 'mp3' || opts.quality === 'm4a' || opts.quality === 'opus';
  fs.mkdirSync(opts.output, { recursive: true });
  const outTemplate = path.join(opts.output, `%(title)s.%(ext)s`);
  const { spawn } = require('node:child_process');
  const bin = process.env.YTDLP_BIN || 'yt-dlp';
  const args = ['--no-playlist', '--newline', '-o', outTemplate];
  if (opts.cookies) args.push('--cookies', path.resolve(opts.cookies));
  if (isAudio) args.push('-x', '--audio-format', opts.quality);
  else if (opts.quality !== 'best') args.push('-f', `bestvideo[height<=${opts.quality}]+bestaudio/best[height<=${opts.quality}]`, '--merge-output-format', 'mp4');
  else args.push('-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4');
  if (opts.subs === 'embed' || opts.subs === 'file') {
    args.push('--write-subs', '--sub-langs', opts.subLangs);
    if (opts.subs === 'embed') args.push('--embed-subs');
    else args.push('--convert-subs', 'srt');
  }
  args.push(url);
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  const onLine = line => {
    const m = line.match(/\[download\]\s+([\d.]+)% of\s+([\d.]+\w+)(?:\s+at\s+([\d.]+\w+\/s))?(?:\s+ETA\s+([\d:]+))?/);
    if (m) process.stdout.write(`\r${m[1]}% of ${m[2]}${m[3] ? ` at ${m[3]}` : ''}${m[4] ? ` ETA ${m[4]}` : ''}   `);
  };
  child.stdout.on('data', d => String(d).split('\n').forEach(onLine));
  child.stderr.on('data', d => {
    stderr += d;
    String(d).split('\n').forEach(onLine);
  });
  child.on('error', err => {
    console.error(`\nFailed to start yt-dlp: ${err.message}`);
    process.exit(1);
  });
  child.on('close', async code => {
    process.stdout.write('\n');
    if (code === 0) {
      console.log(`Saved to ${opts.output}`);
      return;
    }
    console.error('yt-dlp failed. Trying the gallery fallback …');
    try {
      const files = await gallerydl.download(url, opts.output, { timeoutMs: 120000 });
      if (files.length) {
        console.log(`Saved ${files.length} file(s) to ${opts.output}`);
        return;
      }
    } catch {}
    console.error((stderr || '').trim().split('\n').filter(Boolean).pop() || 'Download failed.');
    process.exit(1);
  });
}
main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
