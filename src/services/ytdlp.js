const {
  spawn,
  execFile
} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../../config');
const {
  UpstreamError
} = require('./upstream');
const {
  friendlyError
} = require('../utils/errors');
const {
  assertPublicUrl
} = require('../utils/netguard');
const {
  getCookiesFile
} = require('../utils/runtime');
class EngineUnavailable extends Error {}
const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
function candidateBinaries() {
  const list = [];
  if (config.ytdlpBin) list.push(config.ytdlpBin);
  list.push('yt-dlp');
  list.push('/usr/local/bin/yt-dlp');
  list.push(path.join(process.cwd(), 'bin', 'yt-dlp'));
  list.push(path.join(__dirname, '..', '..', 'bin', 'yt-dlp'));
  list.push('/tmp/yt-dlp');
  list.push(path.join(os.homedir(), '.local', 'bin', 'yt-dlp'));
  return [...new Set(list)];
}
let availableCache = null;
let workingBinary = null;
function tryBinary(bin) {
  return new Promise(resolve => {
    execFile(bin, ['--version'], {
      timeout: 15000
    }, (err, stdout) => {
      if (!err) return resolve({
        ok: true,
        version: String(stdout || '').trim()
      });
      const reason = err.code === 'ENOENT' ? 'not found' : err.killed ? 'timed out' : `exit ${err.code || '?'}: ${(err.message || '').slice(0, 120)}`;
      resolve({
        ok: false,
        reason
      });
    });
  });
}
async function isAvailable() {
  if (process.env.YTDLP_DISABLE === '1') {
    availableCache = false;
    return false;
  }
  if (availableCache !== null) return availableCache;
  const failures = [];
  for (const bin of candidateBinaries()) {
    const r = await tryBinary(bin);
    if (r.ok) {
      workingBinary = bin;
      availableCache = true;
      return true;
    }
    failures.push(`${bin} (${r.reason})`);
  }
  console.warn(`[ytdlp] no working binary: ${failures.join('; ')}`);
  availableCache = false;
  return false;
}
async function downloadBinary(dest, {
  timeoutMs = 60000
} = {}) {
  const res = await fetch(YTDLP_URL, {
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`yt-dlp download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100000) throw new Error(`yt-dlp download too small (${buf.length} bytes) — likely an error page, not a binary`);
  fs.mkdirSync(path.dirname(dest), {
    recursive: true
  });
  fs.writeFileSync(dest, buf, {
    mode: 0o755
  });
  fs.chmodSync(dest, 0o755);
  const r = await tryBinary(dest);
  if (!r.ok) throw new Error(`downloaded yt-dlp at ${dest} does not run (${r.reason})`);
  return dest;
}
async function ensureBinary({
  dest = path.join(os.tmpdir(), 'yt-dlp'),
  timeoutMs = 60000
} = {}) {
  if (await isAvailable()) return true;
  console.warn(`[ytdlp] trying boot fallback download to ${dest} ...`);
  try {
    await downloadBinary(dest, {
      timeoutMs
    });
  } catch (err) {
    console.warn(`[ytdlp] boot fallback download failed: ${err.message}`);
    return false;
  }
  availableCache = null;
  workingBinary = null;
  const ok = await isAvailable();
  console.warn(ok ? `[ytdlp] boot fallback succeeded, using ${workingBinary}` : '[ytdlp] boot fallback downloaded but binary still does not run — staying proxy-only');
  return ok;
}
function findBinary() {
  return workingBinary || candidateBinaries()[0];
}
function runYtdlp(args, {
  timeoutMs = 60000
} = {}) {
  return new Promise((resolvePromise, reject) => {
    const bin = findBinary();
    const child = spawn(bin, args, {
      timeout: timeoutMs
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => {
      stdout += d;
    });
    child.stderr.on('data', d => {
      stderr += d;
    });
    child.on('error', err => {
      if (err.code === 'ENOENT') reject(new EngineUnavailable('yt-dlp binary not found'));else reject(new UpstreamError(502, `yt-dlp failed to start: ${err.message}`));
    });
    child.on('close', code => {
      if (code === 0) resolvePromise({
        stdout,
        stderr
      });else reject(new UpstreamError(502, friendlyYtdlpError(stderr)));
    });
  });
}
function friendlyYtdlpError(stderr) {
  const last = (stderr || '').trim().split('\n').filter(Boolean).pop() || 'yt-dlp failed.';
  return friendlyError(last.replace(/^ERROR:\s*/, ''), 'yt-dlp failed.');
}
function cookiesArgs() {
  const file = getCookiesFile();
  return file ? ['--cookies', file] : [];
}
async function validateUrl(url) {
  if (!url || typeof url !== 'string') throw new UpstreamError(400, 'No URL provided.');
  let checked;
  try {
    checked = await assertPublicUrl(url);
  } catch (err) {
    throw new UpstreamError(400, err.message);
  }
  return checked;
}
const {
  ytThumbnailUrl,
  decodeHtmlEntities
} = require('../utils/helpers');
function thumbnailFor(info) {
  if (typeof info.thumbnail === 'string' && info.thumbnail.startsWith('http')) return info.thumbnail;
  if (info.id) return ytThumbnailUrl(String(info.id), 'maxresdefault');
  return '';
}
function extractTags(text) {
  if (!text || typeof text !== 'string') return [];
  const tags = [...new Set([...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map(m => m[1]))];
  return tags.slice(0, 20);
}
function normalizeInfo(info, url) {
  const formats = [];
  const bestByHeight = {};
  const knownSize = f => typeof f.filesize === 'number' ? f.filesize : typeof f.filesize_approx === 'number' ? f.filesize_approx : null;
  for (const f of info.formats || []) {
    const height = f.height;
    if (!height || f.vcodec === 'none') continue;
    const tbr = f.tbr || 0;
    const cur = bestByHeight[height];
    if (!cur) {
      bestByHeight[height] = f;
      continue;
    }
    const curSized = knownSize(cur) != null;
    const newSized = knownSize(f) != null;
    if (newSized && !curSized || newSized === curSized && tbr > (cur.tbr || 0)) bestByHeight[height] = f;
  }
  for (const height of Object.keys(bestByHeight).map(Number).sort((a, b) => b - a)) {
    const f = bestByHeight[height];
    const filesize = typeof f.filesize === 'number' ? f.filesize : typeof f.filesize_approx === 'number' ? f.filesize_approx : null;
    formats.push({
      formatId: String(f.format_id),
      quality: `${height}p`,
      ext: 'mp4',
      label: `${height}p`,
      filesize,
      bitrateKbps: typeof f.tbr === 'number' ? Math.round(f.tbr) : null,
      fps: typeof f.fps === 'number' ? Math.round(f.fps) : null
    });
  }
  const durationSeconds = typeof info.duration === 'number' ? Math.round(info.duration) : null;
  if (durationSeconds !== null && durationSeconds > config.maxDurationSeconds) {
    throw new UpstreamError(400, `This video is ${Math.round(durationSeconds / 60)} minutes long (limit ${Math.round(config.maxDurationSeconds / 60)} min).`);
  }
  const description = decodeHtmlEntities(typeof info.description === 'string' ? info.description : '');
  const tags = Array.isArray(info.tags) && info.tags.length > 0 ? info.tags.slice(0, 20).map(t => decodeHtmlEntities(String(t))) : extractTags(description);
  let progressiveUrl = '';
  for (const f of info.formats || []) {
    if (f.ext === 'mp4' && !f.height && f.vcodec == null && f.acodec == null && typeof f.url === 'string' && f.url.startsWith('http') && f.url.includes('.mp4')) {
      progressiveUrl = f.url;
      break;
    }
  }
  const hasAudio = (info.formats || []).some(f => typeof f.acodec === 'string' && f.acodec !== 'none') || typeof info.acodec === 'string' && info.acodec !== 'none';
  // Audio-only tracks (e.g. SoundCloud) have no video formats — offer MP3
  // so the card has something to download. Prepare treats format 'mp3'
  // as an audio job (yt-dlp -x mp3), so this just works.
  if (formats.length === 0 && hasAudio) {
    formats.push({
      formatId: 'mp3',
      quality: 'MP3',
      ext: 'mp3',
      label: 'MP3',
      filesize: null,
      bitrateKbps: null,
      fps: null
    });
  }
  // Audio-only source (e.g. SoundCloud): video formats are empty because
  // every format has vcodec 'none' and no height. Expose the best audio
  // format so the card has a downloadable option; MP3 download extracts
  // audio with -x anyway (format 'mp3' needs no formatId).
  if (formats.length === 0 && hasAudio) {
    let bestAudio = null;
    for (const f of info.formats || []) {
      if (typeof f.acodec === 'string' && f.acodec !== 'none') {
        if (!bestAudio || (f.tbr || 0) > (bestAudio.tbr || 0)) bestAudio = f;
      }
    }
    if (bestAudio) {
      const audioSize = typeof bestAudio.filesize === 'number' ? bestAudio.filesize : typeof bestAudio.filesize_approx === 'number' ? bestAudio.filesize_approx : null;
      formats.push({
        formatId: String(bestAudio.format_id),
        quality: 'audio',
        ext: bestAudio.ext || 'm4a',
        label: 'Audio',
        filesize: audioSize,
        bitrateKbps: typeof bestAudio.tbr === 'number' ? Math.round(bestAudio.tbr) : null,
        fps: null
      });
    }
  }
  const uploaderId = typeof info.uploader_id === 'string' ? info.uploader_id : '';
  const channelName = typeof info.channel === 'string' ? info.channel : '';
  const authorHandle = uploaderId.startsWith('@') ? uploaderId : /^[\w.]{2,40}$/.test(channelName) ? `@${channelName}` : '';
  const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
  return {
    engine: 'ytdlp',
    source: 'yt-dlp',
    videoId: String(info.id || ''),
    title: decodeHtmlEntities(info.title || 'Untitled'),
    channel: decodeHtmlEntities(info.uploader || info.channel || ''),
    authorHandle,
    authorUrl: typeof info.uploader_url === 'string' ? info.uploader_url : typeof info.channel_url === 'string' ? info.channel_url : '',
    avatar: '',
    followerCount: num(info.channel_follower_count),
    verified: info.channel_is_verified === true,
    thumbnail: thumbnailFor(info),
    durationSeconds,
    viewCount: num(info.view_count),
    likeCount: num(info.like_count),
    commentCount: num(info.comment_count),
    uploadDate: typeof info.upload_date === 'string' ? info.upload_date : '',
    tags,
    description: description.slice(0, 1000),
    hasAudio,
    formats,
    ...(progressiveUrl ? {
      _progressiveUrl: progressiveUrl
    } : {})
  };
}
async function info(rawUrl) {
  if (!(await isAvailable())) throw new EngineUnavailable('yt-dlp binary not found');
  const url = await validateUrl(rawUrl);
  let avatarPromise = null;
  const igMatch = url.match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]{5,30})/);
  if (igMatch) {
    const igavatar = require('./igavatar');
    avatarPromise = igavatar.fetchAvatar(igMatch[1]).catch(() => '');
  }
  const {
    stdout
  } = await runYtdlp(['--no-playlist', '-j', '--no-warnings', ...cookiesArgs(), url], {
    timeoutMs: 30000
  });
  const firstLine = stdout.split('\n').map(l => l.trim()).find(Boolean);
  if (!firstLine) throw new UpstreamError(502, 'yt-dlp returned no data.');
  let parsed;
  try {
    parsed = JSON.parse(firstLine);
  } catch {
    throw new UpstreamError(502, 'Could not read the video info.');
  }
  const normalized = normalizeInfo(parsed, url);
  if (avatarPromise) {
    try {
      normalized.avatar = await Promise.race([avatarPromise, new Promise(r => setTimeout(() => r(''), 2000))]);
    } catch {
      normalized.avatar = '';
    }
  }
  return normalized;
}
async function fillMissingProgressive(normalized, rawUrl) {
  if (!normalized || normalized._progressiveUrl) return normalized;
  const igMatch = String(rawUrl || '').match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]{5,30})/);
  if (!igMatch) return normalized;
  try {
    const igprogressive = require('./igprogressive');
    const prog = await igprogressive.fetchProgressiveUrl(igMatch[1]);
    if (prog && prog.url) {
      normalized._progressiveUrl = prog.url;
      if (prog.hasAudio === true) normalized.hasAudio = true;
    }
  } catch {}
  return normalized;
}
async function playlist(rawUrl) {
  if (!(await isAvailable())) throw new EngineUnavailable('yt-dlp binary not found');
  const url = await validateUrl(rawUrl);
  const {
    stdout
  } = await runYtdlp(['--flat-playlist', '-J', '--no-warnings', ...cookiesArgs(), url], {
    timeoutMs: 60000
  });
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new UpstreamError(502, 'Could not read the playlist.');
  }
  const urls = (parsed.entries || []).map(e => e.url).filter(Boolean);
  return {
    urls
  };
}
// YouTube search via yt-dlp's built-in ytsearch — no API key, no login.
// Verified live 2026-12-15: `ytsearch5:lofi hip hop` returns real titles,
// uploaders and video IDs in ~5s.
async function search(q, limit = 10) {
  if (!(await isAvailable())) throw new EngineUnavailable('yt-dlp binary not found');
  const query = String(q || '').trim();
  if (!query) throw new UpstreamError(400, 'Search needs a title.');
  const n = Math.min(Math.max(limit || 10, 1), 20);
  const { stdout } = await runYtdlp(['--flat-playlist', '-J', '--no-warnings', `ytsearch${n}:${query}`], {
    timeoutMs: 60000,
  });
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new UpstreamError(502, 'Could not read the search results.');
  }
  const results = ((parsed && parsed.entries) || []).map(e => {
    if (!e || !e.id) return null;
    const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
    const thumb = thumbs.length ? (thumbs[thumbs.length - 1].url || '') : (e.thumbnail || '');
    return {
      id: `yt:${e.id}`,
      source: 'youtube',
      type: 'video',
      title: e.title || '',
      name: e.title || '',
      artist: e.uploader || e.channel || '',
      uploader: e.uploader || e.channel || '',
      duration: Math.round(e.duration || 0),
      durationSeconds: Math.round(e.duration || 0),
      viewCount: e.view_count ?? null,
      image: thumb || ytThumbnailUrl(String(e.id), 'hqdefault'),
      url: `https://www.youtube.com/watch?v=${e.id}`,
    };
  }).filter(Boolean);
  return { source: 'youtube', query, results };
}
function parseProgressLine(line) {
  const m = line.match(/\[download\]\s+([\d.]+)% of\s+([\d.]+\w+)(?:\s+at\s+([\d.]+\w+\/s))?(?:\s+ETA\s+([\d:]+))?/);
  if (m) {
    return {
      percent: Number(m[1]),
      size: m[2] || null,
      speed: m[3] || null,
      eta: m[4] || null,
      step: 'downloading'
    };
  }
  if (/\[ExtractAudio\]/.test(line)) return { step: 'extracting audio' };
  if (/\[Merger\]/.test(line)) return { step: 'merging audio and video' };
  if (/\[EmbedSubtitle\]/.test(line)) return { step: 'embedding subtitles' };
  if (/\[ffmpeg\]/.test(line)) return { step: 'converting' };
  return null;
}
function startDownload({
  jobId,
  url,
  media,
  formatId,
  title,
  audioFormat = 'mp3',
  subs = 'none',
  subLangs = 'en',
  sponsorblock = 'none',
  speedLimit = '',
  start = null,
  end = null,
  embedMetadata = true,
  embedThumbnail = true,
  live = false,
  onProgress
}) {
  const outTemplate = path.join(os.tmpdir(), `ytd-${jobId}.%(ext)s`);
  const args = ['--no-playlist', '--newline', '-o', outTemplate, ...cookiesArgs()];
  if (config.maxFilesizeBytes > 0) args.push('--max-filesize', String(config.maxFilesizeBytes));
  if (speedLimit) args.push('--limit-rate', String(speedLimit).slice(0, 20));
  const sb = String(sponsorblock || 'none').toLowerCase();
  if (sb === 'remove') args.push('--sponsorblock-remove', 'sponsor,intro,outro,selfpromo');
  else if (sb === 'remove-all') args.push('--sponsorblock-remove', 'all');
  else if (sb === 'mark') args.push('--sponsorblock-mark', 'sponsor,intro,outro,selfpromo');
  else if (sb === 'mark-all') args.push('--sponsorblock-mark', 'all');
  if (start != null && end != null && Number(end) > Number(start)) {
    args.push('--download-sections', `*${Number(start)}-${Number(end)}`);
  }
  if (embedMetadata) args.push('--embed-metadata');
  if (embedThumbnail && media !== 'audio') args.push('--embed-thumbnail');
  if (media === 'audio') {
    const fmt = audioFormat === 'm4a' ? 'm4a' : audioFormat === 'opus' ? 'opus' : 'mp3';
    args.push('-x', '--audio-format', fmt);
  } else if (formatId) {
    args.push('-f', `${formatId}+bestaudio/best[acodec!=none]`, '--merge-output-format', 'mp4');
  } else {
    args.push('-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4');
  }
  if (subs === 'embed' || subs === 'file') {
    args.push('--write-subs', '--sub-langs', String(subLangs || 'en').slice(0, 60));
    if (subs === 'embed') args.push('--embed-subs');
    else args.push('--convert-subs', 'srt');
  }
  args.push(url);
  const bin = findBinary();
  const child = spawn(bin, args, {
    timeout: config.ytdlpTimeoutMs
  });
  let stderr = '';
  const handleChunk = d => {
    const text = String(d);
    if (typeof onProgress === 'function') {
      for (const line of text.split('\n')) {
        const parsed = parseProgressLine(line);
        if (parsed) {
          try { onProgress(parsed); } catch {}
        }
      }
    }
  };
  child.stdout.on('data', handleChunk);
  child.stderr.on('data', d => {
    stderr += d;
    handleChunk(d);
  });
  return {
    child,
    outTemplate,
    getError: () => friendlyYtdlpError(stderr)
  };
}
function findFinishedFile(jobId, media, audioFormat = 'mp3') {
  const prefix = `ytd-${jobId}.`;
  const ext = media === 'audio' ? (audioFormat === 'm4a' ? '.m4a' : audioFormat === 'opus' ? '.opus' : '.mp3') : media === 'zip' ? '.zip' : '.mp4';
  const dir = os.tmpdir();
  const files = fs.readdirSync(dir).filter(f => f.startsWith(prefix));
  if (!files.length) return null;
  const preferred = files.find(f => f.endsWith(ext));
  return path.join(dir, preferred || files[0]);
}
function findSubsFile(jobId) {
  const prefix = `ytd-${jobId}.`;
  const dir = os.tmpdir();
  const files = fs.readdirSync(dir).filter(f => f.startsWith(prefix) && (f.endsWith('.srt') || f.endsWith('.vtt')));
  if (!files.length) return null;
  return path.join(dir, files[0]);
}
function fileHasAudio(file) {
  return new Promise(resolve => {
    if (!file || !fs.existsSync(file)) return resolve(null);
    execFile('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], {
      timeout: 15000
    }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(String(stdout || '').split('\n').some(l => l.trim() === 'audio'));
    });
  });
}
async function fetchDirectMedia(url, dest, {
  timeoutMs = 120000
} = {}) {
  const {
    pipeline
  } = require('node:stream/promises');
  const {
    Readable
  } = require('node:stream');
  const checkedUrl = await assertPublicUrl(url);
  const res = await fetch(checkedUrl, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
    }
  });
  if (!res.ok || !res.body) throw new Error(`direct media fetch failed: HTTP ${res.status}`);
  const ct = String(res.headers.get('content-type') || '');
  if (!ct.startsWith('video/')) throw new Error(`direct media is not video (content-type: ${ct || 'unknown'})`);
  fs.mkdirSync(path.dirname(dest), {
    recursive: true
  });
  const out = fs.createWriteStream(dest);
  await pipeline(Readable.fromWeb(res.body), out);
  const size = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (size < 10000) {
    try {
      fs.unlinkSync(dest);
    } catch {}
    throw new Error(`direct media file too small (${size} bytes)`);
  }
  return size;
}
// Flat playlist dump for channel feeds (no download). Used by the channel
// follow checker. Returns the raw yt-dlp JSON stdout.
async function runFlatPlaylist(rawUrl) {
  if (!(await isAvailable())) throw new EngineUnavailable('yt-dlp binary not found');
  const url = await validateUrl(rawUrl);
  const { stdout } = await runYtdlp(['--flat-playlist', '-J', '--no-warnings', ...cookiesArgs(), url], { timeoutMs: 60000 });
  return { stdout };
}

module.exports = {
  EngineUnavailable,
  isAvailable,
  ensureBinary,
  downloadBinary,
  YTDLP_URL,
  runYtdlp,
  cookiesArgs,
  validateUrl,
  runFlatPlaylist,
  info,
  playlist,
  search,
  startDownload,
  findFinishedFile,
  findSubsFile,
  fileHasAudio,
  fetchDirectMedia,
  fillMissingProgressive
};
