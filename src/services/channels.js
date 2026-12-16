const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');

function channelsPath() {
  if (config.channelsFile) return config.channelsFile;
  return path.join(process.cwd(), 'data', 'channels.json');
}

function load() {
  try {
    const raw = fs.readFileSync(channelsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(items) {
  const file = channelsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
  fs.renameSync(tmp, file);
}

function normalizeChannelUrl(url) {
  return String(url || '').trim().replace(/\/$/, '');
}

function follow(url, { autoDownload = false } = {}) {
  const clean = normalizeChannelUrl(url);
  if (!/^https?:\/\//.test(clean)) throw new Error('Channel URL must start with http(s)://');
  const items = load();
  const existing = items.find(c => c.url === clean);
  if (existing) return existing;
  const rec = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    url: clean,
    title: '',
    autoDownload: autoDownload === true,
    lastVideoId: '',
    lastCheckedAt: null,
    newCount: 0,
    followedAt: new Date().toISOString()
  };
  items.push(rec);
  save(items);
  return rec;
}

function unfollow(id) {
  const items = load();
  const next = items.filter(c => c.id !== id);
  if (next.length === items.length) return false;
  save(next);
  return true;
}

function setAutoDownload(id, on) {
  const items = load();
  const rec = items.find(c => c.id === id);
  if (!rec) return null;
  rec.autoDownload = on === true;
  save(items);
  return rec;
}

// Check one channel for new videos via yt-dlp flat playlist (works for
// YouTube, Bilibili and Youku channel URLs). Returns the new video URLs
// (newest first) since the last check, capped at 20.
async function checkChannel(channel, { ytdlp }) {
  const { stdout } = await ytdlp.runFlatPlaylist(channel.url);
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error('Could not read the channel feed.');
  }
  const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
  const videos = entries.filter(e => e && e.id).map(e => ({
    id: String(e.id),
    title: e.title || '',
    url: e.url || (e.webpage_url || ''),
    duration: typeof e.duration === 'number' ? Math.round(e.duration) : null
  }));
  const seen = new Set();
  const fresh = [];
  for (const v of videos) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    if (channel.lastVideoId && v.id === channel.lastVideoId) break;
    fresh.push(v);
    if (fresh.length >= 20) break;
  }
  const items = load();
  const rec = items.find(c => c.id === channel.id);
  if (rec) {
    if (videos.length) rec.lastVideoId = videos[0].id;
    rec.title = parsed.title || parsed.uploader || rec.title;
    rec.lastCheckedAt = new Date().toISOString();
    rec.newCount = fresh.length;
    save(items);
  }
  return fresh;
}

module.exports = { load, follow, unfollow, setAutoDownload, checkChannel, channelsPath };
