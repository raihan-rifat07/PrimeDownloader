// TikTok search via SerpBase — the only reliable server-side option.
// RE finding (2026-12-15): tiktok.com's own search API is
//   GET https://www.tiktok.com/api/search/item/full/
//   (params: keyword, count, cursor, aid=1988, app_name=tiktok_web,
//    device_platform=webapp, region, ...)
// but it requires msToken + X-Bogus, a signature computed by TikTok's
// obfuscated webmssdk.js (247KB) in the browser. Direct server calls
// without the signature time out (server tarpits unsigned requests), and
// a headless browser cannot reach the internet from this VM (Chromium
// proxy tunnel fails for every site). Reimplementing X-Bogus would be
// bypassing TikTok's anti-bot signing and breaks whenever they rotate it.
// SerpBase reads TikTok's search results server-side and exposes them as
// plain REST: POST https://api.serpbase.dev/tiktok/search with
// X-API-Key. New accounts get 500 free credits, no card, 1 credit/request,
// 16 videos/page. Key goes in env: TIKTOK_SEARCH_API_KEY.
// Until the key is set, this endpoint returns 503 "not configured".
const { UpstreamError } = require('./upstream');

const API_URL = 'https://api.serpbase.dev/tiktok/search';

function getKey() {
  return (process.env.TIKTOK_SEARCH_API_KEY || process.env.SERPBASE_API_KEY || '').trim();
}

function normPost(p) {
  if (!p || typeof p !== 'object') return null;
  const link = String(p.link || '');
  if (!link) return null;
  const author = p.author || {};
  const media = p.media || {};
  const num = v => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    id: String(p.id || ''),
    source: 'tiktok',
    type: 'video',
    title: String(p.text || ''),
    name: String(p.text || ''),
    artist: String(author.username || ''),
    uploader: String(author.username || ''),
    duration: num(media.duration) || 0,
    durationSeconds: num(media.duration) || 0,
    viewCount: num(p.views_count),
    likeCount: num(p.likes_count),
    commentCount: num(p.comments_count),
    shareCount: num(p.shares_count),
    image: String(media.cover || ''),
    url: link,
    hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
    publishedAt: String(p.published_at || ''),
  };
}

async function search(q, cursor) {
  const query = String(q || '').trim();
  if (!query) throw new UpstreamError(400, 'Search needs a title.');
  const key = getKey();
  if (!key) {
    throw new UpstreamError(503, 'TikTok search is not configured. Set TIKTOK_SEARCH_API_KEY (free at serpbase.dev, 500 credits).');
  }
  const body = { q: query };
  if (cursor) body.cursor = String(cursor);
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
  } catch (err) {
    throw new UpstreamError(502, 'TikTok search unreachable.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new UpstreamError(502, 'TikTok search key rejected. Check TIKTOK_SEARCH_API_KEY.');
  }
  if (!res.ok) throw new UpstreamError(502, 'TikTok search failed.');
  const data = await res.json().catch(() => null);
  if (!data || data.status !== 0) {
    throw new UpstreamError(502, 'TikTok search failed.');
  }
  const results = ((data.posts) || []).map(normPost).filter(Boolean);
  const pagination = data.pagination || {};
  return {
    source: 'tiktok',
    query,
    results,
    hasMore: pagination.has_more === true,
    nextCursor: pagination.next_cursor || null,
  };
}

module.exports = { search, configured: () => !!getKey() };
