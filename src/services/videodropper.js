const crypto = require('node:crypto');
const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const AES_KEY = Buffer.from('qwertyuioplkjhgf', 'utf8');
const AES_IV = Buffer.alloc(16);
function encryptUrl(url) {
  const plain = Buffer.from(String(url), 'utf8');
  const padLen = 16 - plain.length % 16;
  const padded = Buffer.concat([plain, Buffer.alloc(padLen, padLen)]);
  const out = [];
  for (let off = 0; off < padded.length; off += 16) {
    const cipher = crypto.createCipheriv('aes-128-cbc', AES_KEY, AES_IV);
    out.push(cipher.update(padded.subarray(off, off + 16)));
  }
  return Buffer.concat(out).toString('hex');
}
function turbosaveProxyUrl(mediaUrl) {
  return `https://cdn.turbosave.app/?url=${encodeURIComponent(mediaUrl)}`;
}
function turbosaveMp3Url(mediaUrl, title) {
  const q = `url=${encodeURIComponent(mediaUrl)}` + (title ? `&filename=${encodeURIComponent(title)}` : '');
  return `https://mp3.turbosave.app/api?${q}`;
}
function isJunkUrl(u) {
  return !u || typeof u !== 'string' || !u.startsWith('http') || u.includes('snapsave.app');
}
function extOf(mediaUrl) {
  const clean = String(mediaUrl).split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm')) return 'mp4';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}
function handleOf(name) {
  return typeof name === 'string' && /^[\w.]{2,40}$/.test(name) ? `@${name}` : '';
}
function normalizeGetrequest(data, url, detected) {
  if (!data || typeof data !== 'object' || data === 'link') return null;
  const hasAny = data.video != null || data.image != null || data.media != null || data.original != null;
  if (!hasAny) return null;
  const id = detected && detected.id && typeof detected.id === 'string' ? detected.id : 'instagram';
  const title = typeof data.title === 'string' && data.title.trim() ? decodeHtmlEntities(data.title.trim()).slice(0, 140) : detected && detected.platform === 'facebook' ? 'Facebook video' : 'Instagram video';
  const channel = decodeHtmlEntities(typeof data.artist === 'string' ? data.artist : '');
  const thumbnail = typeof data.thumbnail === 'string' ? data.thumbnail : typeof data.poster === 'string' ? data.poster : '';
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  let mainVideoUrl = '';
  const addMedia = (mediaUrl, label) => {
    if (isJunkUrl(mediaUrl)) return;
    const ext = extOf(mediaUrl);
    if (ext === 'mp4') {
      videoCount += 1;
      if (!mainVideoUrl) mainVideoUrl = mediaUrl;
      const formatId = `video-${videoCount - 1}`;
      formats.push({
        formatId,
        quality: label || (videoCount === 1 ? 'Video' : `Video ${videoCount}`),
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
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: label || (imageCount === 1 ? 'Photo' : `Photo ${imageCount}`),
        ext,
        label: `${ext.toUpperCase()} · photo`
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: `${id}.${ext}`,
        contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`
      };
    }
  };
  if (typeof data.video === 'string') addMedia(data.video);
  if (Array.isArray(data.original)) {
    data.original.forEach(item => {
      if (typeof item === 'string') addMedia(item);else if (item && typeof item === 'object') addMedia(item.url || item.src || item.video);
    });
  }
  if (typeof data.media === 'string') addMedia(data.media);
  if (typeof data.image === 'string') addMedia(data.image);
  if (typeof data.url === 'string' && data.url !== data.video) addMedia(data.url);
  if (!formats.length) return null;
  if (mainVideoUrl) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = {
      url: turbosaveMp3Url(mainVideoUrl, title),
      filename: `${id}.mp3`,
      contentType: 'audio/mpeg'
    };
  }
  return {
    platform: detected && detected.platform || 'instagram',
    source: 'videodropper',
    videoId: String(id),
    title,
    channel,
    authorHandle: handleOf(channel),
    avatar: '',
    thumbnail,
    durationSeconds: null,
    viewCount: null,
    description: '',
    tags: [],
    formats,
    _direct: directs
  };
}
function normalizeTweet(data, detected) {
  if (!data || data.success !== true || !Array.isArray(data.data) || !data.data.length) return null;
  const post = data.data[0] || {};
  const media = Array.isArray(post.media) ? post.media : [];
  const id = detected && detected.id || 'x';
  const user = post.user || {};
  const text = decodeHtmlEntities(typeof post.text === 'string' ? post.text.trim() : '');
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  media.forEach(item => {
    const mediaUrl = typeof item === 'string' ? item : item && (item.url || item.src);
    if (isJunkUrl(mediaUrl)) return;
    const ext = extOf(mediaUrl);
    if (ext === 'mp4') {
      videoCount += 1;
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
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext: 'jpg',
        label: 'JPG · photo'
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: `${id}.jpg`,
        contentType: 'image/jpeg'
      };
    }
  });
  if (!formats.length) return null;
  const screenName = user.screen_name || user.username || '';
  return {
    platform: 'x',
    source: 'videodropper',
    videoId: String(id),
    title: text ? text.slice(0, 140) : 'X post',
    channel: user.name || screenName || '',
    authorHandle: handleOf(screenName),
    avatar: user.avatar_url || user.profile_image_url || '',
    verified: user.verified === true,
    description: text,
    thumbnail: '',
    durationSeconds: null,
    viewCount: null,
    formats,
    _direct: directs
  };
}
async function resolve(url, detected) {
  const platform = detected && detected.platform || 'instagram';
  if (platform === 'x') {
    const res = await upstreamFetch(`${config.xGetrequestBaseUrl}/api/tweet/info?url=${encodeURIComponent(url)}`, {
      timeoutMs: config.raceVideodropperTimeoutMs
    });
    if (res.status === 403) {
      throw new UpstreamError(502, 'VideoDropper is blocked from this server (Cloudflare).');
    }
    if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
    if (!res.ok) throw new UpstreamError(502, 'VideoDropper could not resolve this X post.');
    const data = await res.json().catch(() => ({}));
    const out = normalizeTweet(data, detected);
    if (!out) throw new UpstreamError(502, 'No media found in this X post.');
    return out;
  }
  if (platform !== 'instagram' && platform !== 'facebook') {
    throw new UpstreamError(502, 'VideoDropper does not support this platform.');
  }
  const res = await upstreamFetch(`${config.videodropperBaseUrl}/allinone`, {
    headers: {
      url: encryptUrl(url)
    },
    timeoutMs: config.raceVideodropperTimeoutMs
  });
  if (res.status === 403) {
    throw new UpstreamError(502, 'VideoDropper is blocked from this server (Cloudflare).');
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, 'VideoDropper could not resolve this link.');
  const data = await res.json().catch(() => ({}));
  const out = normalizeGetrequest(data, url, detected);
  if (!out) throw new UpstreamError(502, 'No media found for this link.');
  return out;
}
module.exports = {
  resolve,
  encryptUrl,
  turbosaveProxyUrl,
  turbosaveMp3Url
};
