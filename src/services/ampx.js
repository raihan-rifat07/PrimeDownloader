// YouTube download via Raihan's own APIs server (ampx + mp3j).
// v80 = ampx: video mp4 + audio mp3 in one call.
// v81 = mp3j: audio mp3 only.
// Both links are NOT IP-bound, so PrimeDownloader streams them
// directly (no proxy, no third-party download service).
// No API key, no login.
const config = require('../../config');
const { UpstreamError } = require('./upstream');

const API_BASE = 'https://apis-raihanrifat007.vercel.app';
const TIMEOUT_MS = Number(process.env.AMPX_TIMEOUT_MS || 90000);

async function fetchJson(path) {
  const ctrl = new AbortController();
  const timer = TIMEOUT_MS > 0 ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.error || ''; } catch { /* ignore */ }
      throw new UpstreamError(502, detail || `ampx route failed (${res.status}).`);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof UpstreamError) throw err;
    if (err.name === 'AbortError') throw new UpstreamError(504, 'ampx request timed out.');
    throw new UpstreamError(502, 'ampx route unreachable.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Resolve a YouTube URL to PrimeDownloader formats.
// kind: 'video' | 'audio'.
// Returns { platform, title, formats, _direct, source, hasAudio }.
async function resolve(url, kind = 'video') {
  const videoId = extractVideoId(url);
  if (!videoId) throw new UpstreamError(400, 'Not a YouTube link.');

  if (kind === 'audio') {
    const data = await fetchJson(`/api/download/youtube/v81?url=${encodeURIComponent(url)}`);
    if (!data || !data.audio) throw new UpstreamError(502, 'No audio found for this link.');
    return {
      platform: 'youtube',
      videoId,
      title: data.title || '',
      source: 'ampx',
      hasAudio: true,
      formats: [
        { formatId: 'mp3', quality: '128k', ext: 'mp3', label: '128k', filesize: null, bitrateKbps: 128, fps: null, hasAudio: true },
      ],
      _direct: { mp3: { url: data.audio } },
    };
  }

  const data = await fetchJson(`/api/download/youtube/v80?url=${encodeURIComponent(url)}`);
  const formats = [];
  const direct = {};
  if (data && data.video) {
    formats.push({ formatId: '720p', quality: '720p', ext: 'mp4', label: '720p', filesize: null, bitrateKbps: null, fps: null, hasAudio: true });
    direct['720p'] = { url: data.video };
  }
  if (data && data.audio) {
    formats.push({ formatId: 'mp3', quality: '128k', ext: 'mp3', label: '128k', filesize: null, bitrateKbps: 128, fps: null, hasAudio: true });
    direct['mp3'] = { url: data.audio };
  }
  if (!formats.length) throw new UpstreamError(502, 'No media found for this link.');
  return {
    platform: 'youtube',
    videoId,
    title: data.title || '',
    source: 'ampx',
    hasAudio: true,
    formats,
    _direct: direct,
  };
}

function extractVideoId(url) {
  const m = String(url || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

module.exports = { resolve, API_BASE };
