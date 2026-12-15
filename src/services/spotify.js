// Spotify search — no API key, no client ID, no login.
// Same approach as MusicAPI's spotify.py: an anonymous bearer token is
// bootstrapped from a public Spotify embed page (__NEXT_DATA__ payload),
// then the web player's own Pathfinder searchDesktop query runs with it.
// Verified live 2026-12-15: embed page returns a token, Pathfinder returns
// real tracks (title, artist, duration, id). The plain v1 search API
// rate-limits anonymous tokens (429), so Pathfinder is the working path.
const { UpstreamError } = require('./upstream');

const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};
// Any public track works as the bootstrap page; Rick Astley is reliably public.
const BOOTSTRAP_TRACK_ID = '4uLU6hMCjMI75M1A2tKUQC';
const EMBED_URL = `https://open.spotify.com/embed/track/${BOOTSTRAP_TRACK_ID}`;
const PATHFINDER_URL = 'https://api-partner.spotify.com/pathfinder/v1/query';
// Persisted-query hash for the searchDesktop operation (from spotify_scraper).
const SEARCH_SHA256 = 'eff59fa0a3d026b88b56fddbcf4bdfa16a186b8175a5c1a358c072e053c2e5b0';

let tokenCache = { token: '', expiresAt: 0 };

function extractToken(html) {
  if (!html) return '';
  const m = html.match(/"accessToken"\s*:\s*"([^"]+)"/);
  return m ? m[1] : '';
}

function extractExpiry(html) {
  if (!html) return 0;
  const m = html.match(/"accessTokenExpirationTimestampMs"\s*:\s*(\d+)/);
  return m ? Number(m[1]) : 0;
}

async function getToken() {
  const now = Date.now();
  // Refresh a bit before expiry (5 min skew); fall back to 30 min cache.
  if (tokenCache.token && now < tokenCache.expiresAt - 5 * 60 * 1000) {
    return tokenCache.token;
  }
  let res;
  try {
    res = await fetch(EMBED_URL, { headers: UA, signal: AbortSignal.timeout(15000) });
  } catch (err) {
    throw new UpstreamError(502, 'Spotify embed page unreachable.');
  }
  if (!res.ok) {
    throw new UpstreamError(502, 'Spotify embed page failed.');
  }
  const html = await res.text();
  const token = extractToken(html);
  if (!token) {
    throw new UpstreamError(502, 'Spotify token not found in embed page.');
  }
  const expiry = extractExpiry(html);
  tokenCache = {
    token,
    expiresAt: expiry > now ? expiry : now + 30 * 60 * 1000,
  };
  return token;
}

function normTrack(item) {
  const data = (item && item.item && item.item.data) || {};
  if (!data || data.__typename !== 'Track' || !data.id || !data.name) return null;
  const artists = ((data.artists && data.artists.items) || [])
    .map(a => (a && a.profile && a.profile.name) || '')
    .filter(Boolean)
    .join(', ');
  const images = (((data.albumOfTrack || {}).coverArt || {}).sources) || [];
  const image = images.length ? (images[images.length - 1].url || images[0].url || '') : '';
  const durationMs = (data.duration && data.duration.totalMilliseconds) || 0;
  return {
    id: `sp:${data.id}`,
    source: 'spotify',
    type: 'track',
    title: data.name,
    name: data.name,
    artist: artists || 'Unknown Artist',
    album: (data.albumOfTrack && data.albumOfTrack.name) || '',
    duration: Math.round(durationMs / 1000),
    durationSeconds: Math.round(durationMs / 1000),
    image,
    url: `https://open.spotify.com/track/${data.id}`,
    // No direct audio — Spotify is DRM. Download goes through a YouTube
    // match (see /api/spotify-download), same as spotdl does.
    playUrl: '',
  };
}

async function search(q, limit = 10) {
  const query = String(q || '').trim();
  if (!query) throw new UpstreamError(400, 'Search needs a title.');
  const token = await getToken();
  const variables = {
    searchTerm: query,
    offset: 0,
    limit: Math.min(Math.max(limit || 10, 1), 20),
    numberOfTopResults: 5,
    includeAudiobooks: true,
    includePreReleases: true,
    includeAlbumPreReleases: false,
    includeAuthors: false,
    includeEpisodeContentRatingsV2: false,
  };
  const params = new URLSearchParams({
    operationName: 'searchDesktop',
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: SEARCH_SHA256 } }),
  });
  let res;
  try {
    res = await fetch(`${PATHFINDER_URL}?${params.toString()}`, {
      headers: { ...UA, Authorization: `Bearer ${token}`, 'app-platform': 'WebPlayer' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new UpstreamError(502, 'Spotify search unreachable.');
  }
  if (res.status === 401 || res.status === 403) {
    // Token went stale — drop it and retry once with a fresh one.
    tokenCache = { token: '', expiresAt: 0 };
    return search(query, limit);
  }
  if (!res.ok) {
    throw new UpstreamError(502, 'Spotify search failed.');
  }
  const body = await res.json().catch(() => null);
  const tracks = (((body || {}).data || {}).searchV2 || {}).tracksV2 || {};
  const out = ((tracks.items) || []).map(normTrack).filter(Boolean);
  return { source: 'spotify', query, results: out };
}

module.exports = { search, getToken };
