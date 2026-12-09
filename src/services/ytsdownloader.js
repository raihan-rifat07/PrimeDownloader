const config = require('../../config');
const {
  UpstreamError
} = require('./upstream');
const {
  decodeTokenExpiry
} = require('../utils/helpers');
async function ytsFetch(path, {
  method = 'GET',
  body,
  timeoutMs = config.ytsTimeoutMs,
  headers
} = {}) {
  const ctrl = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${config.ytsBaseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    return res;
  } catch (err) {
    if (err.name === 'AbortError') throw new UpstreamError(504, 'Upstream request timed out.');
    throw new UpstreamError(502, 'Upstream is unreachable.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function readJsonError(res, fallback) {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string') return data.error;
    if (data && data.error && typeof data.error.error === 'string') return data.error.error;
    return fallback;
  } catch {
    return fallback;
  }
}
async function resolve(url, media = 'video') {
  const body = media === 'audio' ? {
    url,
    media: 'audio'
  } : {
    url
  };
  const res = await ytsFetch('/api/resolve', {
    method: 'POST',
    body
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to resolve the video.'));
  return res.json();
}
async function resolveCapped(url, media = 'video', capMs = 30000) {
  return Promise.race([resolve(url, media), new Promise(r => setTimeout(() => r(null), capMs))]);
}
async function prepareVideo(videoId, formatId) {
  const res = await ytsFetch('/api/prepare', {
    method: 'POST',
    body: {
      videoId,
      formatId
    }
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to prepare the download.'));
  return res.json();
}
async function prepareAudio(videoId, title, artist) {
  const res = await ytsFetch('/api/prepare', {
    method: 'POST',
    body: {
      videoId,
      formatId: 'mp3',
      media: 'audio',
      title,
      artist
    }
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to prepare the audio.'));
  return res.json();
}
async function pollPrepare(jobToken) {
  const res = await ytsFetch(`/api/prepare?job=${encodeURIComponent(jobToken)}`);
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to check the job.'));
  return res.json();
}
async function prepareAndWait(kind, args) {
  const first = kind === 'audio' ? await prepareAudio(args.videoId, args.title, args.artist) : await prepareVideo(args.videoId, args.formatId);
  if (first.status === 'ready') return normalizeReady(kind, first);
  if (first.status === 'failed') throw new UpstreamError(502, first.error || 'Preparation failed.');
  let jobToken = first.job;
  if (!jobToken) throw new UpstreamError(502, 'Upstream returned no job.');
  const deadline = Date.now() + config.preparePollMaxMs;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, config.preparePollIntervalMs));
    const polled = await pollPrepare(jobToken);
    if (polled.status === 'ready') return normalizeReady(kind, polled);
    if (polled.status === 'failed') throw new UpstreamError(502, polled.error || 'Preparation failed.');
    jobToken = polled.job || jobToken;
  }
  return {
    ready: false,
    job: jobToken
  };
}
function normalizeReady(kind, data) {
  if (kind === 'audio') {
    return {
      ready: true,
      token: data.token,
      expiresAt: data.expiresAt || decodeTokenExpiry(data.token) || Date.now() + 10 * 60 * 1000
    };
  }
  const token = data.job;
  return {
    ready: true,
    token,
    url: data.url,
    expiresAt: decodeTokenExpiry(token) || Date.now() + 10 * 60 * 1000
  };
}
async function downloadStream(videoId, quality, token, headers) {
  const path = `/api/download?v=${encodeURIComponent(videoId)}&quality=${encodeURIComponent(quality)}&t=${encodeURIComponent(token)}`;
  return ytsFetch(path, {
    timeoutMs: 0,
    headers
  });
}
async function mp3Stream(token, bitrate, dlId) {
  const path = `/api/mp3?token=${encodeURIComponent(token)}&bitrate=${encodeURIComponent(bitrate)}&dl=${encodeURIComponent(dlId)}`;
  return ytsFetch(path, {
    timeoutMs: 0
  });
}
async function transcript(url, lang) {
  const body = lang ? {
    url,
    lang
  } : {
    url
  };
  const res = await ytsFetch('/api/transcript', {
    method: 'POST',
    body
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to fetch the transcript.'));
  return res.json();
}
module.exports = {
  UpstreamError,
  resolve,
  resolveCapped,
  prepareVideo,
  prepareAudio,
  pollPrepare,
  prepareAndWait,
  downloadStream,
  mp3Stream,
  transcript
};
