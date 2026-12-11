const express = require('express');
const ytdlp = require('../services/ytdlp');
const {
  UpstreamError
} = require('../services/upstream');
const platforms = require('../services/platforms');
const router = express.Router();
router.post('/', async (req, res) => {
  const {
    url
  } = req.body || {};
  if (!url || typeof url !== 'string' || url.length > 2048) return res.status(400).json({
    error: 'No URL provided.'
  });
  if (!platforms.detectPlatform(url) && !/^https?:\/\//.test(url.trim())) {
    return res.status(400).json({
      error: 'That does not look like a valid URL.'
    });
  }
  try {
    const data = await ytdlp.playlist(url);
    res.json(data);
  } catch (err) {
    if (err instanceof ytdlp.EngineUnavailable) {
      return res.status(502).json({
        error: 'Playlist expansion is not available on this server.'
      });
    }
    if (err instanceof UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    res.status(502).json({
      error: 'Failed to read the playlist.'
    });
  }
});
module.exports = router;
