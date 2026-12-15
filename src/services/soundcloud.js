// SoundCloud search — no API key, no login.
// Same approach as MusicAPI's resolver.py: the client_id is scraped from
// soundcloud.com's homepage (__sc_hydration apiClient entry), then the
// public api-v2.soundcloud.com search endpoint runs with it.
// Verified live 2026-12-15: 5 real tracks in ~3s.
// Download of a SoundCloud URL goes through the yt-dlp engine (resolveAny).
const { UpstreamError } = require('./upstream');

const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};
const SC_PAGE = 'https://soundcloud.com';
const SC_API = 'https://api-v2.soundcloud.com';

let cidCache = { value: '', at: 0 };
const CID_TTL_MS = 60 * 60 * 1000;

function extractClientId(html) {
  if (!html) return '';
  const m = html.match(/window\.__sc_hydration\s*=\s*(\[.*?\]);<\/script>/s);
  if (!m) return '';
  let data;
  try { data = JSON.parse(m[1]); } catch { return ''; }
  for (const entry of data) {
    if (entry && typeof entry === 'object' && entry.hydratable === 'apiClient') {
      return String((entry.data || {}).id || '');
    }
  }
  return '';
}

async function getClientId(forceRefresh = false) {
  const envCid = (process.env.SOUNDCLOUD_CLIENT_ID || '').trim();
  if (envCid) return envCid;
  const now = Date.now();
  if (!forceRefresh && cidCache.value && now - cidCache.at < CID_TTL_MS) {
    return cidCache.value;
  }
  let res;
  try {
    res = await fetch(SC_PAGE, { headers: UA, signal: AbortSignal.timeout(15000) });
  } catch (err) {
    throw new UpstreamError(502, 'SoundCloud page unreachable.');
  }
  if (!res.ok) throw new UpstreamError(502, 'SoundCloud page failed.');
  const html = await res.text();
  const cid = extractClientId(html);
  if (cid) cidCache = { value: cid, at: now };
  return cid;
}

async function scGet(path, params, forceRefreshCid = false) {
  const cid = await getClientId(forceRefreshCid);
  if (!cid) throw new UpstreamError(502, 'SoundCloud client_id unavailable.');
  const q = new URLSearchParams({ ...(params || {}), client_id: cid });
  let res;
  try {
    res = await fetch(`${SC_API}${path}?${q.toString()}`, {
      headers: UA,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new UpstreamError(502, 'SoundCloud search unreachable.');
  }
  if ((res.status === 401 || res.status === 403) && !forceRefreshCid) {
    return scGet(path, params, true);
  }
  if (res.status === 404) throw new UpstreamError(404, 'SoundCloud: not found.');
  if (!res.ok) throw new UpstreamError(502, 'SoundCloud search failed.');
  return res.json();
}

function normTrack(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.track && typeof t.track === 'object') return normTrack(t.track);
  if (!t.id || !t.title) return null;
  const user = t.user || {};
  const artwork = String(t.artwork_url || user.avatar_url || '');
  return {
    id: `sc:${t.id}`,
    source: 'soundcloud',
    type: 'track',
    title: t.title,
    name: t.title,
    artist: String(user.username || 'Unknown Artist'),
    duration: Math.round((t.duration || 0) / 1000),
    durationSeconds: Math.round((t.duration || 0) / 1000),
    playCount: Number(t.playback_count || 0),
    likeCount: Number(t.likes_count || 0),
    image: artwork.replace('-large.jpg', '-t500x500.jpg'),
    url: String(t.permalink_url || ''),
  };
}

async function search(q, limit = 10) {
  const query = String(q || '').trim();
  if (!query) throw new UpstreamError(400, 'Search needs a title.');
  const d = await scGet('/search/tracks', {
    q: query,
    limit: String(Math.min(Math.max(limit || 10, 1), 20)),
  });
  const out = ((d && d.collection) || []).map(normTrack).filter(Boolean);
  return { source: 'soundcloud', query, results: out };
}

module.exports = { search, getClientId };
