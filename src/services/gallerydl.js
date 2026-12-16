const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../../config');
const { getCookiesFile } = require('../utils/runtime');
const { UpstreamError } = require('./upstream');
class EngineUnavailable extends Error {}
function candidateBinaries() {
  const list = [];
  if (config.gallerydlBin) list.push(config.gallerydlBin);
  list.push('gallery-dl');
  list.push('/usr/local/bin/gallery-dl');
  list.push(path.join(os.homedir(), '.local', 'bin', 'gallery-dl'));
  return [...new Set(list)];
}
let availableCache = null;
let workingBinary = null;
function tryBinary(bin) {
  return new Promise(resolve => {
    execFile(bin, ['--version'], { timeout: 15000 }, (err, stdout) => {
      if (!err) return resolve({ ok: true, version: String(stdout || '').trim() });
      resolve({ ok: false, reason: err.code === 'ENOENT' ? 'not found' : `exit ${err.code || '?'}` });
    });
  });
}
async function isAvailable() {
  if (availableCache !== null) return availableCache;
  for (const bin of candidateBinaries()) {
    const r = await tryBinary(bin);
    if (r.ok) {
      workingBinary = bin;
      availableCache = true;
      return true;
    }
  }
  availableCache = false;
  return false;
}
function findBinary() {
  return workingBinary || candidateBinaries()[0];
}
function runGallerydl(args, { timeoutMs = 60000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    const bin = findBinary();
    const child = spawn(bin, args, { timeout: timeoutMs });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', err => {
      if (err.code === 'ENOENT') reject(new EngineUnavailable('gallery-dl binary not found'));
      else reject(new UpstreamError(502, `gallery-dl failed to start: ${err.message}`));
    });
    child.on('close', code => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new UpstreamError(502, (stderr || '').trim().split('\n').filter(Boolean).pop() || 'gallery-dl failed.'));
    });
  });
}
function cookiesArgs() {
  const file = getCookiesFile();
  return file ? ['--cookies', file] : [];
}
async function info(rawUrl) {
  if (!(await isAvailable())) throw new EngineUnavailable('gallery-dl binary not found');
  const { stdout } = await runGallerydl(['--dump-json', '--no-download', ...cookiesArgs(), rawUrl], { timeoutMs: 60000 });
  const text = String(stdout || '').trim();
  if (!text) return null;
  let meta = null;
  let directUrl = '';
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        if (entry[0] === 2 && entry[1] && typeof entry[1] === 'object') meta = entry[1];
        if (entry[0] === 3 && typeof entry[1] === 'string' && entry[1].startsWith('http')) directUrl = entry[1];
      }
    } else if (parsed && typeof parsed === 'object') {
      meta = parsed;
      if (typeof parsed.url === 'string' && parsed.url.startsWith('http')) directUrl = parsed.url;
    }
  } catch {
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        const obj = JSON.parse(trimmed);
        if (typeof obj.url === 'string' && obj.url.startsWith('http')) {
          meta = obj;
          directUrl = obj.url;
          break;
        }
      } catch {}
    }
  }
  if (!directUrl) return null;
  const cleanUrl = directUrl.split('?')[0].split('#')[0];
  const extMatch = cleanUrl.match(/\.([a-z0-9]{2,5})$/i);
  const ext = meta && typeof meta.extension === 'string' && /^[a-z0-9]{2,5}$/.test(meta.extension) ? meta.extension : (extMatch ? extMatch[1].toLowerCase() : 'jpg');
  const title = meta && typeof meta.title === 'string' && meta.title ? meta.title : (meta && typeof meta.filename === 'string' ? meta.filename : 'media');
  return {
    engine: 'gallery-dl',
    source: 'gallery-dl',
    title,
    directUrl,
    ext,
    filename: meta && typeof meta.filename === 'string' ? meta.filename : cleanUrl.split('/').pop()
  };
}
async function download(rawUrl, destDir, { timeoutMs = 120000 } = {}) {
  if (!(await isAvailable())) throw new EngineUnavailable('gallery-dl binary not found');
  fs.mkdirSync(destDir, { recursive: true });
  try {
    await runGallerydl(['-d', destDir, '--no-mtime', ...cookiesArgs(), rawUrl], { timeoutMs });
  } catch {
    // A partial download is still useful (e.g. one file in a gallery
    // hit a rate limit while the rest landed) — collect what is there.
  }
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && fs.statSync(full).size > 0) files.push(full);
    }
  };
  walk(destDir);
  return files;
}
module.exports = { EngineUnavailable, isAvailable, info, download };
