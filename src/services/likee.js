const {
  UpstreamError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const API_URL = 'https://likeedownloader.com/process';
const UA = 'Mozilla/5.0 (Linux; Android 10)';
function pick(re, html) {
  const m = html.match(re);
  return m ? m[1] : '';
}
function normalize(template, detected) {
  if (typeof template !== 'string' || !template) return null;
  const id = String(detected && detected.id || 'likee');
  const thumbnail = pick(/<img[^>]+src="([^"]+)"/, template);
  const noWm = pick(/without_watermark[^>]+href="([^"]+)"/, template);
  const withWm = pick(/with_watermark[^>]+href="([^"]+)"/, template);
  const formats = [];
  const directs = {};
  if (noWm && noWm.startsWith('http')) {
    formats.push({
      formatId: 'nowm',
      quality: 'No watermark',
      ext: 'mp4',
      label: 'MP4 · no watermark',
      hasAudio: true
    });
    directs.nowm = {
      url: noWm,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    };
  }
  if (withWm && withWm.startsWith('http')) {
    formats.push({
      formatId: 'wm',
      quality: 'Watermark',
      ext: 'mp4',
      label: 'MP4 · with watermark',
      hasAudio: true
    });
    directs.wm = {
      url: withWm,
      filename: `${id}-wm.mp4`,
      contentType: 'video/mp4'
    };
  }
  if (!formats.length) return null;
  return {
    platform: 'likee',
    source: 'likeedownloader',
    videoId: id,
    title: 'Likee video',
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: decodeHtmlEntities(thumbnail),
    durationSeconds: null,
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
    res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        Accept: 'application/json,text/javascript,*/*',
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://likeedownloader.com',
        Referer: 'https://likeedownloader.com/en'
      },
      body: new URLSearchParams({
        id: url,
        locale: 'en'
      }).toString(),
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new UpstreamError(502, 'Likee downloader is unreachable.');
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, 'Likee downloader could not resolve this link.');
  const data = await res.json().catch(() => ({}));
  const out = normalize(data && data.template, detected);
  if (!out) throw new UpstreamError(502, 'No media found for this Likee video.');
  return out;
}
module.exports = {
  resolve,
  normalize
};
