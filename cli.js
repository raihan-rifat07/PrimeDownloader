#!/usr/bin/env node
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ytdlp = require('./src/services/ytdlp');
const gallerydl = require('./src/services/gallerydl');
const { checkAll } = require('./src/services/doctor');
function usage() {
  console.log(`Usage:
  primedownloader <url> [-q best|720|480|mp3|m4a] [-o dir] [--subs embed|file] [--sub-langs en] [--cookies cookies.txt]
  primedownloader info <url> [--json]
  primedownloader doctor
Options:
  -q, --quality   best (default), 720, 480, mp3, m4a
  -o, --output    destination folder (default: current folder)
  -s, --subs      none (default), embed, file
  --sub-langs     subtitle languages (default en)
  --cookies       cookies.txt for login-only content
  --info          show metadata without downloading
  --json          with info: print raw JSON
  doctor          check ffmpeg, yt-dlp, deno, gallery-dl and disk`);
}
function parseArgs(argv) {
  const out = { urls: [], quality: 'best', output: process.cwd(), subs: 'none', subLangs: 'en', cookies: '', info: false, json: false, doctor: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-q' || a === '--quality') out.quality = argv[++i] || 'best';
    else if (a === '-o' || a === '--output') out.output = argv[++i] || process.cwd();
    else if (a === '-s' || a === '--subs') out.subs = argv[++i] || 'none';
    else if (a === '--sub-langs') out.subLangs = argv[++i] || 'en';
    else if (a === '--cookies') out.cookies = argv[++i] || '';
    else if (a === '--info') out.info = true;
    else if (a === '--json') out.json = true;
    else if (a === 'doctor') out.doctor = true;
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
    process.exit(report.ok ? 0 : 1);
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
  const isAudio = opts.quality === 'mp3' || opts.quality === 'm4a';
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
