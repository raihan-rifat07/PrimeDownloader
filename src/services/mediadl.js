const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const ENDPOINTS = {
  youtube: 'youtube',
  tiktok: 'ttdl',
  instagram: 'igdl',
  facebook: 'fbdown',
  x: 'twitter',
  pinterest: 'pinterest'
};
function pickEndpoint(platform) {
  return ENDPOINTS[platform] || null;
}
function isJunkUrl(u) {
  return !u || typeof u !== 'string' || !u.startsWith('http') || u.includes('snapsave.app') || u.split('?')[0].toLowerCase().endsWith('.m3u8');
}
function extOf(mediaUrl) {
  const clean = String(mediaUrl).split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm')) return 'mp4';
  if (clean.endsWith('.mp3') || clean.endsWith('.m4a')) return 'mp3';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'jpg';
  return '';
}
function qualityOf(mediaUrl) {
  const m = String(mediaUrl).match(/[?&]quality=(\d+p)/i);
  return m ? m[1] : 'Video';
}
function collectMedia(value, kind, out) {
  if (typeof value === 'string') {
    if (isJunkUrl(value)) return;
    const ext = extOf(value);
    if (ext === '' && kind !== 'video' && kind !== 'audio') return;
    const type = kind === 'audio' || ext === 'mp3' ? 'audio' : kind === 'video' || ext === 'mp4' ? 'video' : 'image';
    out.push({
      url: value,
      type,
      ext: ext || (type === 'audio' ? 'mp3' : type === 'image' ? 'jpg' : 'mp4')
    });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(item => collectMedia(item, kind, out));
    return;
  }
  if (value && typeof value === 'object') {
    if (typeof value.url === 'string' || typeof value.src === 'string') {
      collectMedia(value.url || value.src, kind, out);
      return;
    }
    Object.values(value).forEach(v => collectMedia(v, kind, out));
  }
}
function normalizeBtch(endpoint, data, url, detected) {
  if (data == null) return null;
  if (typeof data === 'string') return null;
  if (data.status === false || data.error) return null;
  const platform = detected && detected.platform || 'instagram';
  const id = detected && detected.id && typeof detected.id === 'string' ? detected.id : platform;
  const items = [];
  let title = '';
  let channel = '';
  let authorHandle = '';
  let avatar = '';
  let durationSeconds = null;
  let thumbnail = '';
  if (endpoint === 'igdl') {
    const list = Array.isArray(data) ? data : Array.isArray(data.result) ? data.result : [];
    list.forEach(item => {
      if (item && typeof item === 'object') {
        if (typeof item.thumbnail === 'string' && !thumbnail) thumbnail = item.thumbnail;
        if (typeof item.creator === 'string' && item.creator.trim() && !channel) {
          channel = item.creator.trim();
        }
        collectMedia(item.url, 'video', items);
      } else collectMedia(item, 'video', items);
    });
    title = 'Instagram video';
  } else if (endpoint === 'ttdl') {
    title = typeof data.title === 'string' ? data.title : 'TikTok video';
    if (typeof data.thumbnail === 'string') thumbnail = data.thumbnail;
    collectMedia(data.video, 'video', items);
    collectMedia(data.audio, 'audio', items);
  } else if (endpoint === 'youtube') {
    title = typeof data.title === 'string' ? data.title : 'YouTube video';
    channel = typeof data.author === 'string' ? data.author : '';
    if (typeof data.thumbnail === 'string') thumbnail = data.thumbnail;
    if (typeof data.mp4 === 'string') collectMedia(data.mp4, 'video', items);
    if (typeof data.mp3 === 'string') collectMedia(data.mp3, 'audio', items);
  } else if (endpoint === 'fbdown') {
    title = 'Downloaded from Facebook';
    collectMedia(data.Normal_video, 'video', items);
    collectMedia(data.HD, 'video', items);
  } else if (endpoint === 'twitter') {
    title = typeof data.title === 'string' && data.title.trim() ? data.title.trim().slice(0, 140) : 'X post';
    collectMedia(data.url, 'video', items);
  } else if (endpoint === 'pinterest') {
    const r = data && typeof data === 'object' && data.result && typeof data.result === 'object' ? data.result : data && typeof data === 'object' ? data : {};
    const pickStr = v => typeof v === 'string' && v.trim() ? v.trim() : '';
    title = pickStr(r.title) || pickStr(data.title) || 'Pinterest pin';
    const desc = pickStr(r.description) || pickStr(data.description);
    if (desc) {
      if (title === 'Pinterest pin') title = desc.slice(0, 140);
    }
    if (r.user && typeof r.user === 'object') {
      const uname = pickStr(r.user.username);
      if (pickStr(r.user.full_name)) channel = pickStr(r.user.full_name);else if (uname) channel = uname;
      if (uname) {
        authorHandle = `@${uname}`;
      }
      if (pickStr(r.user.avatar_url)) avatar = pickStr(r.user.avatar_url);
    }
    if (!thumbnail) {
      const v720 = r.videos && typeof r.videos === 'object' ? r.videos.V_720P : null;
      thumbnail = pickStr(v720 && v720.thumbnail) || pickStr(r.image) || '';
    }
    const v720 = r.videos && typeof r.videos === 'object' ? r.videos.V_720P : null;
    if (v720 && Number.isFinite(Number(v720.duration)) && Number(v720.duration) > 0) {
      durationSeconds = Math.round(Number(v720.duration) / 1000);
    }
    collectMedia(data.result !== undefined ? data.result : data, '', items);
  } else {
    return null;
  }
  const seen = new Set();
  const unique = items.filter(it => {
    if (seen.has(it.url)) return false;
    seen.add(it.url);
    return true;
  });
  if (!unique.length) return null;
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  unique.forEach(it => {
    if (it.type === 'audio') {
      formats.push({
        formatId: 'audio',
        quality: 'Audio',
        ext: 'mp3',
        label: 'MP3 · audio'
      });
      directs.audio = {
        url: it.url,
        filename: `${id}.mp3`,
        contentType: 'audio/mpeg'
      };
      return;
    }
    if (it.type === 'image') {
      imageCount += 1;
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext: it.ext,
        label: `${it.ext.toUpperCase()} · photo`
      });
      directs[formatId] = {
        url: it.url,
        filename: `${id}.${it.ext}`,
        contentType: `image/${it.ext === 'jpg' ? 'jpeg' : it.ext}`
      };
      return;
    }
    videoCount += 1;
    const quality = endpoint === 'youtube' ? qualityOf(it.url) : videoCount === 1 ? 'Video' : `Video ${videoCount}`;
    const formatId = endpoint === 'youtube' ? quality : `video-${videoCount - 1}`;
    formats.push({
      formatId,
      quality,
      ext: 'mp4',
      label: quality === 'Video' ? 'MP4 · video' : `MP4 · ${quality}`
    });
    directs[formatId] = {
      url: it.url,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    };
  });
  if (!formats.length) return null;
  return {
    platform,
    source: 'mediadl',
    videoId: String(id),
    title: decodeHtmlEntities(title),
    channel: decodeHtmlEntities(channel),
    authorHandle,
    avatar,
    thumbnail,
    durationSeconds,
    viewCount: null,
    description: '',
    tags: [],
    hasAudio: endpoint === 'youtube' || endpoint === 'igdl',
    formats,
    _direct: directs
  };
}
async function fetchBtch(endpoint, url) {
  if (config.mediadlApiUrl) {
    const res = await upstreamFetch(`${config.mediadlApiUrl}/api/alldownloader?q=${encodeURIComponent(url)}`, {
      timeoutMs: config.raceMediadlTimeoutMs
    });
    if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
    if (!res.ok) throw new UpstreamError(502, 'MEDIA_DL_API could not resolve this link.');
    const body = await res.json().catch(() => null);
    if (!body || body.status === false) {
      throw new UpstreamError(502, body && body.error || 'MEDIA_DL_API could not resolve this link.');
    }
    return body.result;
  }
  const res = await upstreamFetch(`${config.mediadlBackendUrl}/${endpoint}?url=${encodeURIComponent(url)}`, {
    timeoutMs: config.raceMediadlTimeoutMs
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (res.status === 503) throw new UpstreamError(502, 'MEDIA_DL_API backend is unavailable right now.');
  if (!res.ok) throw new UpstreamError(502, 'MEDIA_DL_API could not resolve this link.');
  return res.json().catch(() => null);
}
async function resolve(url, detected) {
  const platform = detected && detected.platform || '';
  const endpoint = pickEndpoint(platform);
  if (!endpoint) throw new UpstreamError(502, 'MEDIA_DL_API does not support this platform.');
  const data = await fetchBtch(endpoint, url);
  const out = normalizeBtch(endpoint, data, url, detected);
  if (!out) throw new UpstreamError(502, 'No media found for this link.');
  return out;
}
module.exports = {
  resolve,
  normalizeBtch,
  pickEndpoint,
  ENDPOINTS
};
