const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
function extOf(u) {
  const clean = String(u || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm')) return 'mp4';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}
function normalize(viewHtml, detected) {
  if (typeof viewHtml !== 'string' || !viewHtml) return null;
  const titleMatch = viewHtml.match(/class="response-cinema-title"[^>]*>([\s\S]*?)<\/[^>]+>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim()) : 'Reddit video';
  const items = [];
  const itemRe = /class="response-cinema-gallery-item"[\s\S]*?(?=class="response-cinema-gallery-item"|$)/gi;
  let block;
  while ((block = itemRe.exec(viewHtml)) !== null) {
    const seg = block[0];
    const thumb = (seg.match(/<img[^>]+class="thumbnail-image"[^>]+src="([^"]+)"/i) || seg.match(/<img[^>]+src="([^"]+)"[^>]+class="thumbnail-image"/i) || [])[1] || '';
    const link = (seg.match(/<a[^>]+href="([^"]*\/download\?token=[^"]*)"[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '';
    const linkText = (seg.match(/<a[^>]+href="[^"]*\/download\?token=[^"]*"[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '';
    if (!link || !link.startsWith('http')) continue;
    const isVideo = /video/i.test(linkText);
    items.push({
      type: isVideo ? 'video' : 'image',
      thumbnail: thumb,
      downloadUrl: link
    });
  }
  if (!items.length) return null;
  const id = String(detected && detected.id || 'reddit');
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  items.forEach(item => {
    if (item.type === 'video') {
      videoCount += 1;
      const formatId = `video-${videoCount - 1}`;
      formats.push({
        formatId,
        quality: videoCount === 1 ? 'Video' : `Video ${videoCount}`,
        ext: 'mp4',
        label: 'MP4 · video',
        hasAudio: true
      });
      directs[formatId] = {
        url: item.downloadUrl,
        filename: `${id}.mp4`,
        contentType: 'video/mp4'
      };
    } else {
      imageCount += 1;
      const ext = extOf(item.downloadUrl);
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext,
        label: `${ext.toUpperCase()} · photo`
      });
      directs[formatId] = {
        url: item.downloadUrl,
        filename: `${id}.${ext}`,
        contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`
      };
    }
  });
  return {
    platform: 'reddit',
    source: 'redvid',
    videoId: id,
    title,
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: items[0].thumbnail || '',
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
  const apiUrl = `https://redvid.io/fetch?_=${Date.now()}`;
  let res;
  try {
    res = await upstreamFetch(apiUrl, {
      method: 'POST',
      headers: {
        authority: 'redvid.io',
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        Origin: 'https://redvid.io',
        Referer: 'https://redvid.io/',
        'User-Agent': UA,
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: {
        url,
        lang: 'en'
      },
      timeoutMs: 20000
    });
  } catch {
    throw new UpstreamError(502, 'Redvid is unreachable.');
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Redvid could not resolve this link.'));
  const data = await res.json().catch(() => ({}));
  if (!data || data.success !== true || typeof data.view !== 'string') {
    throw new UpstreamError(502, 'Redvid returned no media for this post.');
  }
  const out = normalize(data.view, detected);
  if (!out) throw new UpstreamError(502, 'No media found in this Reddit post.');
  return out;
}
module.exports = {
  resolve,
  normalize
};
