const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const API_URL = 'https://rednote.savevideodown.com/api/download';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
function extOf(u) {
  const clean = String(u || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm')) return 'mp4';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}
function normalize(data, detected) {
  if (!data || data.success !== true) return null;
  const id = String(detected && detected.id || 'rednote');
  const title = decodeHtmlEntities(typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'RedNote post');
  const author = decodeHtmlEntities(typeof data.author === 'string' ? data.author : '');
  const formats = [];
  const directs = {};
  if (data.type === 'video') {
    const videoUrl = data.directVideoUrl || data.downloadUrl || '';
    if (!videoUrl || typeof videoUrl !== 'string' || !videoUrl.startsWith('http')) return null;
    formats.push({
      formatId: 'video',
      quality: 'Video',
      ext: 'mp4',
      label: 'MP4 · video',
      hasAudio: true
    });
    directs.video = {
      url: videoUrl,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    };
  } else {
    const images = Array.isArray(data.directImages) ? data.directImages : [];
    const list = images.filter(u => typeof u === 'string' && u.startsWith('http'));
    if (!list.length) return null;
    list.forEach((u, i) => {
      const ext = extOf(u);
      const formatId = `image-${i}`;
      formats.push({
        formatId,
        quality: list.length === 1 ? 'Photo' : `Photo ${i + 1}`,
        ext,
        label: `${ext.toUpperCase()} · photo`
      });
      directs[formatId] = {
        url: u,
        filename: `${id}.${ext}`,
        contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`
      };
    });
  }
  return {
    platform: 'rednote',
    source: 'savevideodown',
    videoId: id,
    title,
    channel: author,
    authorHandle: '',
    avatar: '',
    thumbnail: '',
    durationSeconds: null,
    viewCount: null,
    description: '',
    tags: [],
    formats,
    hasAudio: formats.some(f => f.hasAudio === true),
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
        Referer: 'https://rednote.savevideodown.com/',
        Origin: 'https://rednote.savevideodown.com'
      },
      body: {
        url
      },
      timeoutMs: 20000
    });
  } catch {
    throw new UpstreamError(502, 'RedNote downloader is unreachable.');
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'RedNote downloader could not resolve this link.'));
  const data = await res.json().catch(() => ({}));
  const out = normalize(data, detected);
  if (!out) throw new UpstreamError(502, data && typeof data.error === 'string' && data.error || 'No media found for this RedNote post.');
  return out;
}
module.exports = {
  resolve,
  normalize
};
