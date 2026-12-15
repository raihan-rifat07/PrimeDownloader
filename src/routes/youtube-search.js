const express = require('express');
const ytdlp = require('../services/ytdlp');
const ytvdoinfo = require('../services/ytinfo');
const { UpstreamError } = require('../services/upstream');
const router = express.Router();
router.post('/', async (req, res) => {
  const { q } = req.body || {};
  if (!q || typeof q !== 'string' || !q.trim() || q.trim().length > 200) {
    return res.status(400).json({ error: 'Search needs a title.' });
  }
  // mattw (the app's YouTube info upstream) first — it works from
  // datacenter IPs where yt-dlp's ytsearch gets 403 from YouTube.
  // yt-dlp ytsearch is the fallback; it also fills in durations.
  try {
    const out = await ytvdoinfo.search(q.trim());
    if (out.results.length) return res.json(out);
  } catch (err) {
    if (!(err instanceof UpstreamError)) return res.status(502).json({ error: 'YouTube search failed.' });
  }
  try {
    const out = await ytdlp.search(q.trim());
    return res.json(out);
  } catch (err) {
    if (err instanceof ytdlp.EngineUnavailable) {
      return res.status(502).json({ error: 'YouTube search engine is not available right now.' });
    }
    if (err instanceof UpstreamError) return res.status(err.status).json({ error: err.message });
    return res.status(502).json({ error: 'YouTube search failed.' });
  }
});
module.exports = router;
