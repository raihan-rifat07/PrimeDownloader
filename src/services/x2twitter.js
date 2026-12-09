const crypto = require('node:crypto');
const {
  UpstreamError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const SEARCH_URL = 'https://x2twitter.com/api/ajaxSearch';
const CONVERT_URL_DEFAULT = 'https://s1.twcdn.net/api/json/convert';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
function generateCfToken() {
  return ['0', crypto.randomBytes(16).toString('hex'), crypto.randomBytes(32).toString('base64url'), crypto.randomBytes(64).toString('base64url'), crypto.randomBytes(32).toString('hex')].join('.');
}
function decodeTokenPayload(token) {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    return JSON.parse(Buffer.from(part, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}
function pick(re, text) {
  const m = text.match(re);
  return m ? m[1] : '';
}
async function postForm(url, params, headers, timeoutMs) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      ...headers
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(timeoutMs)
  });
  return res;
}
async function resolve(url, detected) {
  const sessionToken = crypto.randomBytes(16).toString('hex');
  let res;
  try {
    res = await postForm(SEARCH_URL, {
      q: url,
      lang: 'id',
      cftoken: generateCfToken()
    }, {
      'X-Requested-With': 'XMLHttpRequest',
      Origin: 'https://x2twitter.com',
      Referer: 'https://x2twitter.com/id',
      'User-Agent': UA,
      Cookie: `_session=${sessionToken}; lang=id`
    }, 30000);
  } catch {
    throw new UpstreamError(502, 'X2Twitter is unreachable.');
  }
  if (!res.ok) throw new UpstreamError(502, 'X2Twitter could not resolve this post.');
  const data = await res.json().catch(() => ({}));
  if (!data || data.status !== 'ok' || typeof data.data !== 'string') {
    throw new UpstreamError(502, 'X2Twitter returned no media for this post.');
  }
  const html = data.data;
  const thumbnail = pick(/<img\s+src="([^"]+)"/, html);
  const durationText = pick(/<p>(\d+:\d+)<\/p>/, html);
  const durationParts = durationText ? durationText.split(':').map(Number) : [];
  const durationSeconds = durationParts.length === 2 && durationParts.every(n => Number.isFinite(n)) ? durationParts[0] * 60 + durationParts[1] : null;
  const formats = [];
  const directs = {};
  let n = 0;
  for (const m of html.matchAll(/href="https:\/\/dl\.snapcdn\.app\/get\?token=([^"]+)"/g)) {
    const token = m[1];
    const payload = decodeTokenPayload(token);
    if (!payload) continue;
    const filename = typeof payload.filename === 'string' ? payload.filename : '';
    if (filename && /\.(jpe?g|png)$/i.test(filename)) continue;
    const resolution = filename ? filename.split('_').pop().replace(/\.mp4$/i, '') : 'Video';
    const formatId = `video-${n}`;
    formats.push({
      formatId,
      quality: resolution || 'Video',
      ext: 'mp4',
      label: 'MP4 · video',
      hasAudio: true
    });
    directs[formatId] = {
      url: `https://dl.snapcdn.app/get?token=${token}`,
      filename: `${detected && detected.id || 'x'}.mp4`,
      contentType: 'video/mp4'
    };
    n += 1;
  }
  const audioUrl = pick(/data-audioUrl="([^"]+)"/, html);
  const mediaId = pick(/data-mediaId="([^"]+)"/, html);
  const convertHost = pick(/k_url_convert\s*=\s*"([^"]+)"/, html) || CONVERT_URL_DEFAULT;
  const exp = pick(/k_exp\s*=\s*"([^"]+)"/, html);
  const token = pick(/k_token\s*=\s*"([^"]+)"/, html);
  let audio = null;
  if (audioUrl && mediaId && exp && token) {
    try {
      const conv = await postForm(convertHost, {
        ftype: 'mp3',
        v_id: mediaId,
        audioUrl,
        audioType: 'video/mp4',
        fquality: '128',
        fname: 'X2Twitter.com',
        exp,
        token
      }, {
        Accept: '*/*',
        'User-Agent': UA
      }, 8000);
      const convData = await conv.json().catch(() => ({}));
      if (convData && convData.status === 'success' && typeof convData.result === 'string') {
        audio = {
          title: 'X2Twitter.com.mp3',
          url: convData.result
        };
      }
    } catch {}
  }
  if (!formats.length && !audio) throw new UpstreamError(502, 'No media found in this X post.');
  if (audio) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = {
      url: audio.url,
      filename: `${detected && detected.id || 'x'}.mp3`,
      contentType: 'audio/mpeg'
    };
  }
  return {
    platform: 'x',
    source: 'x2twitter',
    videoId: String(detected && detected.id || 'x'),
    title: 'X video',
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: decodeHtmlEntities(thumbnail),
    durationSeconds,
    viewCount: null,
    description: '',
    tags: [],
    formats,
    hasAudio: formats.some(f => f.hasAudio === true),
    _direct: directs
  };
}
module.exports = {
  resolve,
  generateCfToken,
  decodeTokenPayload
};
