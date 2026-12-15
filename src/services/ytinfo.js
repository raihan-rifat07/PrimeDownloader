const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
function parseDuration(iso) {
  if (typeof iso !== 'string') return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  if (!h && !min && !sec) return null;
  return h * 3600 + min * 60 + sec;
}
function toInt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function normalizeMattw(data, videoId) {
  if (!data || typeof data !== 'object') return null;
  const items = Array.isArray(data.items) ? data.items : [];
  const v = items[0];
  if (!v || typeof v !== 'object') return null;
  const sn = v.snippet || {};
  const cd = v.contentDetails || {};
  const st = v.statistics || {};
  const thumbs = sn.thumbnails || {};
  const thumbnail = thumbs.high && thumbs.high.url || thumbs.medium && thumbs.medium.url || thumbs.default && thumbs.default.url || '';
  return {
    videoId: String(v.id || videoId || ''),
    title: decodeHtmlEntities(typeof sn.title === 'string' ? sn.title : ''),
    channel: decodeHtmlEntities(typeof sn.channelTitle === 'string' ? sn.channelTitle : ''),
    publishedAt: typeof sn.publishedAt === 'string' ? sn.publishedAt : '',
    description: decodeHtmlEntities(typeof sn.description === 'string' ? sn.description : ''),
    thumbnail,
    durationSeconds: parseDuration(cd.duration),
    definition: typeof cd.definition === 'string' ? cd.definition : '',
    viewCount: toInt(st.viewCount),
    likeCount: toInt(st.likeCount),
    commentCount: toInt(st.commentCount),
    embeddable: v.status ? v.status.embeddable === true : null
  };
}
function enrichResolve(base, info) {
  if (!base || typeof base !== 'object' || !info) return base;
  const out = {
    ...base
  };
  if (out.viewCount == null && info.viewCount != null) out.viewCount = info.viewCount;
  if (out.likeCount == null && info.likeCount != null) out.likeCount = info.likeCount;
  if (out.commentCount == null && info.commentCount != null) out.commentCount = info.commentCount;
  if (!out.publishedAt && info.publishedAt) out.publishedAt = info.publishedAt;
  if (!out.description && info.description) out.description = info.description;
  if ((out.durationSeconds == null || out.durationSeconds === 0) && info.durationSeconds != null) {
    out.durationSeconds = info.durationSeconds;
  }
  if (!out.thumbnail && info.thumbnail) out.thumbnail = info.thumbnail;
  if (!out.title && info.title) out.title = info.title;
  if (!out.channel && info.channel) out.channel = info.channel;
  return out;
}
async function info(videoId) {
  if (!videoId || typeof videoId !== 'string') {
    throw new UpstreamError(400, 'Invalid video id.');
  }
  const qs = `key=${encodeURIComponent(config.mattwApiKey)}` + '&quotaUser=randomQuotaUser123' + '&part=snippet,statistics,contentDetails,status,player' + `&id=${encodeURIComponent(videoId)}`;
  const res = await upstreamFetch(`${config.mattwBaseUrl}/v3/videos?${qs}`, {
    timeoutMs: config.raceYtinfoTimeoutMs
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, 'YouTube info is unavailable right now.');
  const data = await res.json().catch(() => null);
  const out = normalizeMattw(data, videoId);
  if (!out) throw new UpstreamError(502, 'Video not found.');
  return out;
}
async function search(q, limit = 10) {
  const query = String(q || '').trim();
  if (!query) throw new UpstreamError(400, 'Search needs a title.');
  const n = Math.min(Math.max(limit || 10, 1), 20);
  const qs = `key=${encodeURIComponent(config.mattwApiKey)}` + '&quotaUser=randomQuotaUser123' + '&part=snippet' + '&type=video' + `&maxResults=${n}` + `&q=${encodeURIComponent(query)}`;
  const res = await upstreamFetch(`${config.mattwBaseUrl}/v3/search?${qs}`, {
    timeoutMs: 20000
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, 'YouTube search is unavailable right now.');
  const data = await res.json().catch(() => null);
  const results = ((data && data.items) || []).map(item => {
    const id = item && item.id && item.id.videoId;
    if (!id) return null;
    const sn = item.snippet || {};
    const thumbs = sn.thumbnails || {};
    const thumb = thumbs.high && thumbs.high.url || thumbs.medium && thumbs.medium.url || thumbs.default && thumbs.default.url || '';
    return {
      id: `yt:${id}`,
      source: 'youtube',
      type: 'video',
      title: decodeHtmlEntities(typeof sn.title === 'string' ? sn.title : ''),
      name: decodeHtmlEntities(typeof sn.title === 'string' ? sn.title : ''),
      artist: decodeHtmlEntities(typeof sn.channelTitle === 'string' ? sn.channelTitle : ''),
      uploader: decodeHtmlEntities(typeof sn.channelTitle === 'string' ? sn.channelTitle : ''),
      duration: null,
      durationSeconds: null,
      viewCount: null,
      image: thumb || ytThumbnailUrlFallback(id),
      url: `https://www.youtube.com/watch?v=${id}`
    };
  }).filter(Boolean);
  return {
    source: 'youtube',
    query,
    results
  };
}
function ytThumbnailUrlFallback(videoId) {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
module.exports = {
  info,
  search,
  normalizeMattw,
  enrichResolve,
  parseDuration
};
