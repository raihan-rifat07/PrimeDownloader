const express = require('express');
const metadata = require('../services/metadata');
const router = express.Router();

router.get('/', async (req, res) => {
  const url = String(req.query.url || '');
  if (!url) return res.status(400).json({ error: 'URL is required.' });
  const maxComments = Number(req.query.comments || 50);
  try {
    const data = await metadata.fetchMetadata(url, { maxComments });
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

module.exports = router;
