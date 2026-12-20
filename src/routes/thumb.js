const express = require('express');
const {
  Readable
} = require('node:stream');
const {
  upstreamFetch,
  UpstreamError
} = require('../services/upstream');
const router = express.Router();
// Image CDNs the app itself returns in search/resolve results. Keep this
// list narrow on purpose: the proxy has no other host check, so only real
// public image hosts belong here (never user-supplied/arbitrary hosts).
const ALLOWED_HOSTS = ['i.ytimg.com', 'yt3.ggpht.com', 'i.scdn.co', 'i1.sndcdn.com'];
const ALLOWED_SUFFIXES = ['.cdninstagram.com', '.tiktokcdn.com', '.fbcdn.net', '.twimg.com', '.pinimg.com'];
function hostAllowed(host) {
  const h = host.toLowerCase();
  if (ALLOWED_HOSTS.includes(h)) return true;
  return ALLOWED_SUFFIXES.some(s => h.endsWith(s));
}
router.get('/', async (req, res) => {
  const raw = req.query.u;
  if (!raw || typeof raw !== 'string') return res.status(400).json({
    error: 'Missing image URL.'
  });
  let u;
  try {
    u = new URL(raw);
  } catch {
    return res.status(400).json({
      error: 'Invalid image URL.'
    });
  }
  if (u.protocol !== 'https:' || u.username || u.password || !hostAllowed(u.hostname)) {
    return res.status(400).json({
      error: 'That image host is not allowed.'
    });
  }
  try {
    const upstream = await upstreamFetch(u.toString(), {
      timeoutMs: 15000,
      redirect: 'manual',
      headers: {
        Referer: 'https://www.youtube.com/'
      }
    });
    if (!upstream.ok || !upstream.body) return res.status(502).json({
      error: 'Thumbnail fetch failed.'
    });
    const ct = upstream.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return res.status(502).json({
      error: 'Not an image.'
    });
    res.set('Content-Type', ct);
    res.set('Cache-Control', 'public, max-age=86400');
    const MAX_BYTES = 10 * 1024 * 1024;
    let bytes = 0;
    const {
      Transform
    } = require('node:stream');
    const cap = new Transform({
      transform(chunk, _enc, cb) {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) return cb(new Error('Thumbnail too large.'));
        cb(null, chunk);
      }
    });
    const stream = Readable.fromWeb(upstream.body);
    req.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    cap.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    stream.pipe(cap).pipe(res);
  } catch (err) {
    if (err instanceof UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    if (!res.headersSent) res.status(502).json({
      error: 'Thumbnail fetch failed.'
    });
  }
});
module.exports = router;
