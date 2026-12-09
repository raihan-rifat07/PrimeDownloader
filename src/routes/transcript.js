const express = require('express');
const yts = require('../services/ytsdownloader');
const {
  extractVideoId
} = require('../utils/helpers');
const router = express.Router();
router.post('/', async (req, res) => {
  const {
    url,
    lang
  } = req.body || {};
  if (!extractVideoId(url)) {
    return res.status(400).json({
      error: 'That does not look like a YouTube URL. Check the link and try again.'
    });
  }
  try {
    const data = await yts.transcript(url, lang);
    res.json(data);
  } catch (err) {
    if (err instanceof yts.UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    res.status(502).json({
      error: 'Failed to fetch the transcript.'
    });
  }
});
module.exports = router;
