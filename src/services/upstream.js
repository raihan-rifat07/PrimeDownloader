const config = require('../../config');
class UpstreamError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
async function upstreamFetch(url, {
  method = 'GET',
  headers = {},
  body,
  timeoutMs = config.upstreamTimeoutMs,
  redirect
} = {}) {
  const ctrl = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      method,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        ...headers
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      ...(redirect ? {
        redirect
      } : {})
    });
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
    if (data && typeof data.msg === 'string') return data.msg;
    return fallback;
  } catch {
    return fallback;
  }
}
module.exports = {
  UpstreamError,
  upstreamFetch,
  readJsonError
};
