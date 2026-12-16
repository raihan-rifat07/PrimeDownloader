const express = require('express');
const channels = require('../services/channels');
const ytdlp = require('../services/ytdlp');
const platforms = require('../services/platforms');
const router = express.Router();

router.get('/', (req, res) => {
  res.json(channels.load());
});

router.post('/', (req, res) => {
  const { url, autoDownload } = req.body || {};
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Channel URL is required.' });
  try {
    const rec = channels.follow(url, { autoDownload });
    res.json(rec);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  if (!channels.unfollow(req.params.id)) return res.status(404).json({ error: 'Channel not found.' });
  res.json({ ok: true });
});

router.post('/:id/auto', (req, res) => {
  const rec = channels.setAutoDownload(req.params.id, req.body && req.body.autoDownload === true);
  if (!rec) return res.status(404).json({ error: 'Channel not found.' });
  res.json(rec);
});

// Manual check: find new videos since the last check. Auto-download is
// NOT done here — the caller (or the interval checker) prepares them.
router.post('/:id/check', async (req, res) => {
  const list = channels.load();
  const rec = list.find(c => c.id === req.params.id);
  if (!rec) return res.status(404).json({ error: 'Channel not found.' });
  try {
    const fresh = await channels.checkChannel(rec, { ytdlp });
    res.json({ channel: rec, newVideos: fresh });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;
