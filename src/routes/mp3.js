const express = require('express');
const fs = require('node:fs');
const {
  Readable
} = require('node:stream');
const config = require('../../config');
const yts = require('../services/ytsdownloader');
const {
  sanitizeFilename,
  randomId
} = require('../utils/helpers');
const {
  getJob,
  updateJob
} = require('../utils/store');
const router = express.Router();
const BITRATES = ['128', '192', '320'];
router.get('/', async (req, res) => {
  const job = getJob(req.query.job);
  if (!job || job.type !== 'audio' && job.type !== 'ytdlp') {
    return res.status(404).json({
      error: 'Job not found. Please prepare again.'
    });
  }
  const bitrate = BITRATES.includes(String(req.query.bitrate)) ? String(req.query.bitrate) : '320';
  if (job.type === 'ytdlp') {
    if (job.media !== 'audio') return res.status(404).json({
      error: 'Job not found. Please prepare again.'
    });
    if (job.status === 'error') return res.status(502).json({
      error: job.error || 'Download failed.'
    });
    if (job.status !== 'done' || !job.file || !fs.existsSync(job.file)) {
      return res.status(409).json({
        error: 'Audio is not ready yet. Please try again.'
      });
    }
    const audioFormat = job.audioFormat === 'm4a' ? 'm4a' : job.audioFormat === 'opus' ? 'opus' : 'mp3';
    res.set('Content-Type', audioFormat === 'm4a' ? 'audio/mp4' : audioFormat === 'opus' ? 'audio/opus' : 'audio/mpeg');
    res.set('Content-Disposition', `attachment; filename="${sanitizeFilename(job.title, audioFormat)}"`);
    res.set('Cache-Control', 'no-store');
    res.sendFile(job.file, err => {
      if (config.deleteAfterDownload) fs.unlink(job.file, () => {});
      if (err && !res.headersSent) res.status(502).json({
        error: 'Download failed.'
      });
    });
    return;
  }
  try {
    if (!job.ytsToken || job.expiresAt && Date.now() > job.expiresAt - config.tokenSafetyMs) {
      const result = await yts.prepareAndWait('audio', {
        videoId: job.videoId,
        title: job.title,
        artist: job.artist
      });
      if (!result.ready) return res.status(409).json({
        error: 'Audio is not ready yet. Please try again.'
      });
      updateJob(req.query.job, {
        ytsToken: result.token,
        expiresAt: result.expiresAt
      });
      job.ytsToken = result.token;
      job.expiresAt = result.expiresAt;
    }
    const dlId = randomId(12);
    const upstream = await yts.mp3Stream(job.ytsToken, bitrate, dlId);
    if (upstream.status === 403) {
      return res.status(410).json({
        error: 'This download link has expired. Please start the download again.'
      });
    }
    if (upstream.status === 429) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment.'
      });
    }
    if (!upstream.ok || !upstream.body) {
      return res.status(502).json({
        error: 'Upstream download failed.'
      });
    }
    res.set('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    const disposition = upstream.headers.get('content-disposition');
    res.set('Content-Disposition', disposition || `attachment; filename="${sanitizeFilename(job.title, 'mp3')}"`);
    res.set('Cache-Control', 'no-store');
    res.cookie('dl', dlId, {
      path: '/',
      maxAge: 120000,
      sameSite: 'lax'
    });
    const stream = Readable.fromWeb(upstream.body);
    req.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    stream.pipe(res);
  } catch (err) {
    if (err instanceof yts.UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    if (!res.headersSent) res.status(502).json({
      error: 'Download failed.'
    });
  }
});
module.exports = router;
