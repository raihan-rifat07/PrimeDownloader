const crypto = require('node:crypto');
const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const RSA_PUBLIC_KEY_PEM = '-----BEGIN PUBLIC KEY-----\n' + 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDCAdf/EyIbLBxjGqmh7qLU6/CPCzru+75+82OSPZ+nf4BFvg88drpZ6KigNW0J8TNgxe6Yms1irCZNVDyu+RXsl4y/7c2KOHc4OGTzHB5fUMiMasFUvcEs2P70e6yA/sKHZfBLG1XPhlb84Ibs3nhD3W5e2SuC+4EuVkaqzN08LQIDAQAB\n' + '-----END PUBLIC KEY-----';
const HOSTNAME = 'www.snapgram.io';
function encryptTimestamp(ts) {
  return crypto.publicEncrypt({
    key: RSA_PUBLIC_KEY_PEM,
    padding: crypto.constants.RSA_PKCS1_PADDING
  }, Buffer.from(String(ts), 'utf8')).toString('base64');
}
function newSessionId(ts) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let rand = '';
  for (let i = 0; i < 10; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
  return `common_${rand}_${ts}`;
}
function convertMp4ToMp3Url(mp4Url) {
  const q = new URLSearchParams({
    mp4Url: String(mp4Url).trim(),
    host: HOSTNAME
  });
  return `${config.snapgramApiHost}/st-tik/media/convert-mp4-to-mp3?${q.toString()}`;
}
const DL_URL_RE = /(?:instagram\.com|instagr\.am)\/(?:(?:p|tv|reels?|stories|s)\/|[A-Za-z0-9._]+\/(?:p|tv|reels?)\/[A-Za-z0-9_-]+)/i;
const SHARE_URL_RE = /^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:instagram\.com|instagr\.am)\/share\/(?:(?:p|reels?)\/)?[A-Za-z0-9_-]+\/?(?:[?#]|$)/i;
function endpointFor(url) {
  const u = String(url || '');
  return SHARE_URL_RE.test(u) || DL_URL_RE.test(u) ? '/st-tik/ins/dl' : '/st-tik/ins/dlprofile';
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
function normalizeSssgram(data, url, detected) {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.code === 'number' && data.code !== 200) return null;
  const r = data.result || {};
  const medias = Array.isArray(r.medias) ? r.medias : [];
  const id = detected && detected.id && typeof detected.id === 'string' ? detected.id : String(r.id || 'instagram');
  const username = typeof r.username === 'string' ? r.username : '';
  const title = typeof r.desc === 'string' && r.desc.trim() ? decodeHtmlEntities(r.desc.trim()).slice(0, 140) : 'Instagram video';
  const thumbnail = typeof r.cover === 'string' ? r.cover : '';
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  let hasAudio = false;
  let mainVideoUrl = '';
  const addUrl = (mediaUrl, quality, extOverride) => {
    if (isJunkUrl(mediaUrl)) return;
    const ext = extOverride || extOf(mediaUrl);
    if (ext === 'mp4') {
      videoCount += 1;
      if (!mainVideoUrl) mainVideoUrl = mediaUrl;
      const formatId = `video-${videoCount - 1}`;
      formats.push({
        formatId,
        quality: quality || (videoCount === 1 ? 'Video' : `Video ${videoCount}`),
        ext: 'mp4',
        label: `MP4 · ${quality || 'video'}`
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
        quality: quality || (imageCount === 1 ? 'Photo' : `Photo ${imageCount}`),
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
  medias.forEach(m => {
    if (!m || typeof m !== 'object') return;
    const type = String(m.type || '').toLowerCase();
    const resolutions = Array.isArray(m.resolutions) ? m.resolutions : [];
    if (type === 'audio') {
      const audioUrl = resolutions[0] && (resolutions[0].download?.proxyDownloadUrl || resolutions[0].url) || m.url;
      if (isJunkUrl(audioUrl)) return;
      hasAudio = true;
      formats.push({
        formatId: 'audio',
        quality: 'Audio',
        ext: 'mp3',
        label: 'MP3 · audio'
      });
      directs.audio = {
        url: audioUrl,
        filename: `${id}.mp3`,
        contentType: 'audio/mpeg'
      };
      return;
    }
    if (resolutions.length) {
      resolutions.forEach(res => {
        const dl = res && res.download ? res.download : {};
        addUrl(dl.proxyDownloadUrl || res.url || m.url, res.label);
      });
    } else if (m.url) {
      addUrl(m.url);
    }
  });
  if (!formats.length && typeof r.url === 'string') addUrl(r.url);
  if (!formats.length) return null;
  if (!hasAudio && mainVideoUrl) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = {
      url: convertMp4ToMp3Url(mainVideoUrl),
      filename: `${id}.mp3`,
      contentType: 'audio/mpeg'
    };
  }
  return {
    platform: 'instagram',
    source: 'snapgram',
    videoId: String(id),
    title,
    channel: decodeHtmlEntities(username),
    authorHandle: handleOf(username),
    avatar: typeof r.avatar === 'string' ? r.avatar : '',
    thumbnail,
    durationSeconds: null,
    viewCount: null,
    description: decodeHtmlEntities(typeof r.desc === 'string' ? r.desc : ''),
    tags: [],
    formats,
    _direct: directs
  };
}
async function fetchDl(url, token, endpoint) {
  const ts = Date.now();
  const query = new URLSearchParams({
    url: url.trim(),
    sessionid: newSessionId(ts),
    hostname: HOSTNAME
  });
  const res = await upstreamFetch(`${config.snapgramApiHost}${endpoint}?${query.toString()}`, {
    headers: {
      'X-Secure-Message': encryptTimestamp(ts),
      's-time': String(ts),
      'CF-Turnstile-Token': token
    },
    timeoutMs: config.raceSnapgramTimeoutMs
  });
  return res;
}
async function resolve(url, detected) {
  if ((detected && detected.platform) !== 'instagram') {
    throw new UpstreamError(502, 'Snapgram only supports Instagram.');
  }
  const token = config.snapgramTurnstileToken;
  if (!token) {
    throw new UpstreamError(502, 'Snapgram needs a browser-solved Turnstile token (SNAPGRAM_TURNSTILE_TOKEN is not set).');
  }
  const endpoint = endpointFor(url);
  let res = await fetchDl(url, token, endpoint);
  if ([502, 503, 504].includes(res.status)) {
    const wait = Math.min(2000, Math.max(0, Number(res.headers.get('retry-after') || 1) * 1000));
    await new Promise(r => setTimeout(r, wait));
    res = await fetchDl(url, token, endpoint);
  }
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const fail = data && (data.failCategory || data.failReason) || '';
    if (/verify_failed|turnstile/i.test(`${data.msg || ''} ${fail}`)) {
      throw new UpstreamError(502, 'Snapgram rejected the Turnstile token.');
    }
    throw new UpstreamError(502, data && typeof data.msg === 'string' && data.msg || 'Snapgram could not resolve this link.');
  }
  const data = await res.json().catch(() => ({}));
  const out = normalizeSssgram(data, url, detected);
  if (!out) throw new UpstreamError(502, 'No media found for this link.');
  return out;
}
module.exports = {
  resolve,
  encryptTimestamp,
  newSessionId,
  convertMp4ToMp3Url,
  endpointFor
};
