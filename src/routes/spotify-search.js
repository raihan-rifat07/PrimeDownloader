const express = require('express');
const spotify = require('../services/spotify');
const { UpstreamError } = require('../services/upstream');
const router = express.Router();
router.post('/', async (req, res) => {
  const { q } = req.body || {};
  if (!q || typeof q !== 'string' || !q.trim() || q.trim().length > 200) {
    return res.status(400).json({ error: 'Search needs a title.' });
  }
  try {
    const out = await spotify.search(q.trim());
    return res.json(out);
  } catch (err) {
    if (err instanceof UpstreamError) return res.status(err.status).json({ error: err.message });
    return res.status(502).json({ error: 'Spotify search failed.' });
  }
});
module.exports = router;
