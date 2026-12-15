const express = require('express');
const soundcloud = require('../services/soundcloud');
const { UpstreamError } = require('../services/upstream');
const router = express.Router();
router.post('/', async (req, res) => {
  const { q } = req.body || {};
  if (!q || typeof q !== 'string' || !q.trim() || q.trim().length > 200) {
    return res.status(400).json({ error: 'Search needs a title.' });
  }
  try {
    const out = await soundcloud.search(q.trim());
    return res.json(out);
  } catch (err) {
    if (err instanceof UpstreamError) return res.status(err.status).json({ error: err.message });
    return res.status(502).json({ error: 'SoundCloud search failed.' });
  }
});
module.exports = router;
