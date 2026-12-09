const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const API_URL = 'https://vidomon.com/api/extract/';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/148.0.0.0 Mobile Safari/537.36';
function qualityNum(f) {
  const n = parseInt(String(f && f.quality || ''), 10);
  return Number.isFinite(n) ? n : 0;
}
function normalize(data, detected) {
  if (!data || !Array.isArray(data.formats) || !data.formats.length) return null;
  const id = String(detected && detected.id || 'dailymotion');
  const list = data.formats.filter(f => f && f.ext === 'mp4' && typeof f.downloadUrl === 'string' && f.downloadUrl);
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => qualityNum(b) - qualityNum(a));
  const formats = [];
  const directs = {};
  sorted.forEach((f, i) => {
    const formatId = `video-${i}`;
    const q = String(f.quality || 'Video');
    const url = f.downloadUrl.startsWith('http') ? f.downloadUrl : `https://vidomon.com${f.downloadUrl}`;
    formats.push({
      formatId,
      quality: q,
      ext: 'mp4',
      label: `MP4 · ${q}`,
      filesize: typeof f.size === 'number' ? f.size : null,
      hasAudio: true
    });
    directs[formatId] = {
      url,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    };
  });
  return {
    platform: 'dailymotion',
    source: 'vidomon',
    videoId: id,
    title: decodeHtmlEntities(typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Dailymotion video'),
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: typeof data.thumbnail === 'string' ? data.thumbnail : '',
    durationSeconds: typeof data.duration === 'number' ? data.duration : null,
    viewCount: null,
    description: '',
    tags: [],
    formats,
    hasAudio: true,
    _direct: directs
  };
}
async function resolve(url, detected) {
  let res;
  try {
    res = await upstreamFetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        Referer: 'https://vidomon.com/dailymotion-video-downloader/'
      },
      body: {
        url
      },
      timeoutMs: 30000
    });
  } catch {
    throw new UpstreamError(502, 'Vidomon is unreachable.');
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (res.status === 404) throw new UpstreamError(502, 'Vidomon found no media for this video.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Vidomon could not resolve this link.'));
  const data = await res.json().catch(() => ({}));
  if (data && data.error) throw new UpstreamError(502, 'Vidomon found no media for this video.');
  const out = normalize(data, detected);
  if (!out) throw new UpstreamError(502, 'No media found for this Dailymotion video.');
  return out;
}
module.exports = {
  resolve,
  normalize
};
