const express = require('express');
const snapsave = require('../services/snapsave');
const { UpstreamError } = require('../services/upstream');
const router = express.Router();
// POST /api/instagram-profile { username, kind: 'posts' | 'reels' | 'stories' }
// Returns the profile's posts/reels/stories as direct download links.
router.post('/', async (req, res) => {
  const { username, kind } = req.body || {};
  const k = ['posts', 'reels', 'stories'].includes(kind) ? kind : 'posts';
  if (!username || typeof username !== 'string' || !username.trim() || username.trim().length > 120) {
    return res.status(400).json({ error: 'Enter an Instagram username.' });
  }
  try {
    const out = await snapsave.profile(username.trim(), k);
    return res.json(out);
  } catch (err) {
    if (err instanceof UpstreamError) return res.status(err.status).json({ error: err.message });
    return res.status(502).json({ error: 'Instagram profile lookup failed.' });
  }
});
module.exports = router;
