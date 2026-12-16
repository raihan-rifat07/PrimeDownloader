const express = require('express');
const { getJob } = require('../utils/store');
const { stopJobProcess } = require('../utils/store');
const router = express.Router();

// Stop a running yt-dlp job (live streams especially). The job record is
// marked stopped; the child process is killed.
router.post('/:id/stop', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.status === 'done' || job.status === 'error') return res.json({ stopped: false, error: 'Job is already finished.' });
  const killed = stopJobProcess(req.params.id);
  const { updateJob } = require('../utils/store');
  updateJob(req.params.id, { status: 'error', error: 'Stopped by the user.' });
  res.json({ stopped: killed });
});

module.exports = router;
