const crypto = require('node:crypto');
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
function extractVideoId(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();
  if (VIDEO_ID_RE.test(s)) return s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.split('/').filter(Boolean)[0];
    return id && VIDEO_ID_RE.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') {
      const id = u.searchParams.get('v');
      return id && VIDEO_ID_RE.test(id) ? id : null;
    }
    const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
    if (m) return m[2];
  }
  return null;
}
function isYouTubeUrl(input) {
  return extractVideoId(input) !== null;
}
function sanitizeFilename(name, ext) {
  const base = (name || 'video').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'video';
  return `${base}.${ext}`;
}
function randomId(len = 12) {
  return crypto.randomBytes(Math.ceil(len * 0.75)).toString('base64url').replace(/[^a-z0-9]/gi, '').slice(0, len).toLowerCase();
}
function randomJobId() {
  return crypto.randomUUID();
}
function decodeTokenExpiry(token) {
  try {
    const payload = token.split('.')[0];
    const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof json.x === 'number' ? json.x : null;
  } catch {
    return null;
  }
}
const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};
function decodeHtmlEntities(s) {
  if (typeof s !== 'string') return s == null ? '' : s;
  if (!s.includes('&')) return s;
  return s.replace(/&(#(?:x|X)[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (m, body) => {
    if (body.charCodeAt(0) === 35) {
      const hex = body.charCodeAt(1) === 120 || body.charCodeAt(1) === 88;
      const cp = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10FFFF || cp >= 0xD800 && cp <= 0xDFFF) return m;
      return String.fromCodePoint(cp);
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : m;
  });
}
function ytThumbnailUrl(videoId, quality = 'maxresdefault') {
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}
function ytThumbnailCandidates(videoId) {
  return ['maxresdefault', 'hqdefault', 'mqdefault'].map(q => ytThumbnailUrl(videoId, q));
}
module.exports = {
  extractVideoId,
  isYouTubeUrl,
  sanitizeFilename,
  randomId,
  randomJobId,
  decodeTokenExpiry,
  ytThumbnailUrl,
  ytThumbnailCandidates,
  decodeHtmlEntities
};
