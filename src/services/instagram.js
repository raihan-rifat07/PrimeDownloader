const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const VARIANTS = ['reels', 'video', 'photo', 'carousel', 'story'];
function extractTags(caption) {
  if (!caption || typeof caption !== 'string') return [];
  const tags = [...new Set([...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map(m => m[1]))];
  return tags.slice(0, 20);
}
function titleFromCaption(caption, fallback) {
  if (!caption || typeof caption !== 'string') return fallback;
  const first = caption.split('\n').map(l => l.trim()).find(Boolean);
  if (!first) return fallback;
  return first.length > 80 ? `${first.slice(0, 77)}…` : first;
}
function durationFromEfg(mediaUrl) {
  try {
    const efg = new URL(mediaUrl).searchParams.get('efg');
    if (!efg) return null;
    const json = JSON.parse(Buffer.from(efg.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return typeof json.duration_s === 'number' ? Math.round(json.duration_s) : null;
  } catch {
    return null;
  }
}
function extOf(mediaUrl) {
  const clean = mediaUrl.split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.mov')) return 'mp4';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}
function isDashVideoUrl(mediaUrl) {
  try {
    const efg = new URL(mediaUrl).searchParams.get('efg');
    if (!efg) return false;
    const json = JSON.parse(Buffer.from(efg.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const tag = typeof json.vencode_tag === 'string' ? json.vencode_tag : typeof json.vencodetag === 'string' ? json.vencodetag : '';
    return /dash_/i.test(tag);
  } catch {
    return false;
  }
}
async function tryVariant(url, variant) {
  const res = await upstreamFetch(`${config.instapdownBaseUrl}/api/download`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: {
      url,
      variant
    },
    timeoutMs: config.instapdownVariantTimeoutMs
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  if (!data.ok || !Array.isArray(data.items) || data.items.length === 0) return null;
  return data;
}
async function resolve(url, detected) {
  const primary = detected && detected.variant || 'reels';
  const order = [primary, ...VARIANTS.filter(v => v !== primary)].slice(0, 3);
  const id = detected && detected.id || 'instagram';
  const igavatar = require('./igavatar');
  const avatarP = igavatar.fetchAvatar(String(id)).catch(() => '');
  let items = null;
  let caption = '';
  let author = '';
  let lastErr = null;
  for (const variant of order) {
    try {
      const data = await tryVariant(url, variant);
      if (data) {
        const usable = (data.items || []).filter(item => {
          const u = item.url || item.src;
          return !!u && !u.includes('snapsave.app') && !isDashVideoUrl(u);
        });
        if (usable.length > 0) {
          items = data.items;
          caption = decodeHtmlEntities(typeof data.caption === 'string' ? data.caption : '');
          author = typeof data.author === 'string' ? data.author : '';
          break;
        }
      }
    } catch (err) {
      if (err instanceof UpstreamError && err.status === 429) throw err;
      lastErr = err;
    }
  }
  if (!items) throw lastErr || new UpstreamError(502, 'No media found for this Instagram link.');
  const title = titleFromCaption(caption, primary === 'reels' ? 'Instagram Reel' : 'Instagram post');
  const formats = [];
  const directs = {};
  let thumbnail = '';
  let durationSeconds = null;
  let videoCount = 0;
  let imageCount = 0;
  items.forEach(item => {
    const mediaUrl = item.url || item.src;
    if (!mediaUrl) return;
    if (mediaUrl.includes('snapsave.app')) return;
    if (isDashVideoUrl(mediaUrl)) return;
    if (item.thumbnail && !thumbnail) thumbnail = item.thumbnail;
    const ext = extOf(mediaUrl);
    if (ext === 'mp4') {
      videoCount += 1;
      if (durationSeconds === null) durationSeconds = durationFromEfg(mediaUrl);
      const formatId = `video-${videoCount - 1}`;
      formats.push({
        formatId,
        quality: videoCount === 1 ? 'Video' : `Video ${videoCount}`,
        ext: 'mp4',
        label: 'MP4 · video'
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: `${id}.mp4`,
        contentType: 'video/mp4'
      };
    } else {
      imageCount += 1;
      if (!thumbnail) thumbnail = mediaUrl;
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext,
        label: `${ext.toUpperCase()} · photo`
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: `${id}.${ext}`,
        contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`
      };
    }
  });
  if (!formats.length) throw new UpstreamError(502, 'No media found for this Instagram link.');
  let avatar = '';
  try {
    avatar = await Promise.race([avatarP, new Promise(r => setTimeout(() => r(''), 2000))]);
  } catch {
    avatar = '';
  }
  return {
    platform: 'instagram',
    source: 'instapdown',
    videoId: String(id),
    title,
    channel: author,
    authorHandle: author && /^[\w.]{2,40}$/.test(author) ? `@${author}` : '',
    avatar,
    thumbnail,
    durationSeconds,
    viewCount: null,
    tags: extractTags(caption),
    description: caption,
    formats,
    _direct: directs
  };
}
module.exports = {
  resolve,
  isDashVideoUrl,
  extractTags,
  titleFromCaption
};
