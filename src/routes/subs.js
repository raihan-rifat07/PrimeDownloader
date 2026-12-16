const express = require('express');
const fs = require('node:fs');
const { getJob } = require('../utils/store');
const { sanitizeFilename } = require('../utils/helpers');
const router = express.Router();
router.get('/', (req, res) => {
  const job = getJob(req.query.job);
  if (!job || job.type !== 'ytdlp' || !job.subsFile || !fs.existsSync(job.subsFile)) {
    return res.status(404).json({ error: 'No subtitles for this download.' });
  }
  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${sanitizeFilename(job.title, 'srt')}"`);
  res.set('Cache-Control', 'no-store');
  res.sendFile(job.subsFile, err => {
    if (err && !res.headersSent) res.status(502).json({ error: 'Download failed.' });
  });
});
module.exports = router;
