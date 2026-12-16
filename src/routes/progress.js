const express = require('express');
const { getJob } = require('../utils/store');
const router = express.Router();
router.get('/', (req, res) => {
  const job = getJob(req.query.job);
  if (!job) return res.status(404).json({ error: 'Job not found. Please prepare again.' });
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  const send = () => {
    const current = getJob(req.query.job);
    if (!current) {
      res.write(`data: ${JSON.stringify({ status: 'error', error: 'Job not found.' })}\n\n`);
      return false;
    }
    const payload = {
      status: current.status,
      progress: typeof current.progressPercent === 'number' ? current.progressPercent : null,
      speed: current.progressSpeed || null,
      eta: current.progressEta || null,
      step: current.progressStep || null,
      error: current.error || null
    };
    if (current.status === 'done') {
      payload.downloadUrl = current.media === 'audio' ? `/api/mp3?job=${req.query.job}&bitrate=${current.bitrate || '320'}` : `/api/download?job=${req.query.job}`;
      if (current.subsFile) payload.subsUrl = `/api/subs?job=${req.query.job}`;
    }
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    return !(current.status === 'done' || current.status === 'error' || current.status === 'ready');
  };
  if (!send()) return res.end();
  const iv = setInterval(() => {
    if (!send()) {
      clearInterval(iv);
      res.end();
    }
  }, 500);
  req.on('close', () => {
    clearInterval(iv);
    if (!res.writableEnded) res.end();
  });
});
module.exports = router;
