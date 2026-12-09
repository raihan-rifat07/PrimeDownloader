const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities: decodeEntities
} = require('../utils/helpers');
function metaContent(html, property) {
  const m = html.match(new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}
async function resolve(url, detected) {
  const res = await upstreamFetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml'
    }
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, 'Failed to load the Pinterest pin.');
  let html = await res.text();
  html = html.replace(/\\\//g, '/');
  const found = [...new Set([...html.matchAll(/https:\/\/v1\.pinimg\.com\/videos\/[^"'\s<>]+\.mp4/g)].map(m => decodeEntities(m[0])))];
  if (!found.length) throw new UpstreamError(502, 'No video found in this pin.');
  const byQuality = new Map();
  for (const mediaUrl of found) {
    const q = (mediaUrl.match(/\/(\d+)p\//) || [])[1];
    const quality = q ? `${q}p` : mediaUrl.includes('hevc') ? 'HEVC' : 'Video';
    if (!byQuality.has(quality)) byQuality.set(quality, mediaUrl);
  }
  const sorted = [...byQuality.entries()].sort(([a], [b]) => {
    if (a === '720p') return -1;
    if (b === '720p') return 1;
    return parseInt(b, 10) - parseInt(a, 10);
  });
  const id = detected && detected.id || 'pinterest';
  const formats = [];
  const directs = {};
  sorted.forEach(([quality, mediaUrl], i) => {
    const formatId = i === 0 ? 'video' : `video-${i}`;
    formats.push({
      formatId,
      quality,
      ext: 'mp4',
      label: `MP4 · ${quality}`
    });
    directs[formatId] = {
      url: mediaUrl,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    };
  });
  const title = metaContent(html, 'og:title') || (html.match(/<title>([^<]+)<\/title>/i) || [])[1] || 'Pinterest video';
  const thumbnail = metaContent(html, 'og:image') || '';
  return {
    platform: 'pinterest',
    source: 'pin-page',
    videoId: String(id),
    title: decodeEntities(title).trim(),
    channel: '',
    thumbnail,
    durationSeconds: null,
    viewCount: null,
    formats,
    _direct: directs
  };
}
module.exports = {
  resolve
};
