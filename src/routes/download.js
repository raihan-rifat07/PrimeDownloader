const express = require('express');
const fs = require('node:fs');
const {
  Readable
} = require('node:stream');
const config = require('../../config');
const yts = require('../services/ytsdownloader');
const platforms = require('../services/platforms');
const {
  UpstreamError,
  upstreamFetch
} = require('../services/upstream');
const {
  sanitizeFilename
} = require('../utils/helpers');
const {
  getJob,
  updateJob,
  cacheResolve
} = require('../utils/store');
const router = express.Router();
async function streamDirect(jobId, job, range) {
  const headers = {};
  if (job.referer) {
    headers.Referer = job.referer;
    headers.Origin = job.referer.replace(/\/$/, '');
  }
  if (range) headers.Range = range;
  let res = await upstreamFetch(job.directUrl, {
    timeoutMs: 0,
    headers
  });
  if (!res.ok && (res.status === 403 || res.status === 410)) {
    try {
      const fresh = await platforms.resolveAny(job.url);
      if (fresh) {
        cacheResolve(`${job.platform}:${job.videoId}`, fresh);
        const fmt = fresh.formats.find(f => f.formatId === job.quality);
        const direct = fmt && fresh._direct ? fresh._direct[fmt.formatId] : null;
        if (direct && direct.url) {
          updateJob(jobId, {
            directUrl: direct.url,
            filename: direct.filename,
            contentType: direct.contentType,
            expiresAt: Date.now() + 10 * 60 * 1000
          });
          job.directUrl = direct.url;
          job.filename = direct.filename;
          job.contentType = direct.contentType;
          res = await upstreamFetch(job.directUrl, {
            timeoutMs: 0,
            headers
          });
        }
      }
    } catch {}
  }
  return res;
}
router.get('/', async (req, res) => {
  const job = getJob(req.query.job);
  if (!job || job.type !== 'video' && job.type !== 'direct' && job.type !== 'ytdlp') {
    return res.status(404).json({
      error: 'Job not found. Please prepare again.'
    });
  }
  if (job.type === 'ytdlp') {
    if (job.status === 'error') return res.status(502).json({
      error: job.error || 'Download failed.'
    });
    if (job.status !== 'done' || !job.file || !fs.existsSync(job.file)) {
      return res.status(409).json({
        error: 'Download is not ready yet. Please try again.'
      });
    }
    const isPreview = req.query.preview === '1';
    const ext = job.media === 'zip' ? 'zip' : job.media === 'image' ? (job.file.split('.').pop() || 'jpg') : job.media === 'audio' ? (job.audioFormat === 'm4a' ? 'm4a' : 'mp3') : 'mp4';
    const contentType = job.media === 'zip' ? 'application/zip' : job.media === 'image' ? `image/${ext === 'jpg' ? 'jpeg' : ext}` : job.media === 'audio' ? (job.audioFormat === 'm4a' ? 'audio/mp4' : 'audio/mpeg') : 'video/mp4';
    const filename = sanitizeFilename(job.title, ext);
    res.set('Content-Type', contentType);
    res.set('Content-Disposition', isPreview ? 'inline' : `attachment; filename="${filename}"`);
    res.set('Cache-Control', 'no-store');
    res.sendFile(job.file, err => {
      if (!isPreview && config.deleteAfterDownload) fs.unlink(job.file, () => {});
      if (err && !res.headersSent) res.status(502).json({
        error: 'Download failed.'
      });
    });
    return;
  }
  if (job.type === 'direct') {
    try {
      const upstream = await streamDirect(req.query.job, job, req.headers.range);
      if (upstream.status === 403 || upstream.status === 410) {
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
      res.set('Content-Type', job.contentType || upstream.headers.get('content-type') || 'application/octet-stream');
      const disposition = upstream.headers.get('content-disposition');
      const ext = job.filename && job.filename.includes('.') ? job.filename.split('.').pop() : 'mp4';
      const filename = job.filename ? job.filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 120) : sanitizeFilename(job.title, ext);
      res.set('Content-Disposition', disposition || `attachment; filename="${filename}"`);
      res.set('Cache-Control', 'no-store');
      if (upstream.status === 206) {
        res.status(206);
        const cr = upstream.headers.get('content-range');
        if (cr) res.set('Content-Range', cr);
        const cl = upstream.headers.get('content-length');
        if (cl) res.set('Content-Length', cl);
      }
      const stream = Readable.fromWeb(upstream.body);
      req.on('close', () => stream.destroy());
      stream.on('error', () => {
        if (!res.destroyed) res.destroy();
      });
      stream.pipe(res);
    } catch (err) {
      if (err instanceof UpstreamError) return res.status(err.status).json({
        error: err.message
      });
      if (!res.headersSent) res.status(502).json({
        error: 'Download failed.'
      });
    }
    return;
  }
  try {
    if (!job.ytsToken || job.expiresAt && Date.now() > job.expiresAt - config.tokenSafetyMs) {
      const result = await yts.prepareAndWait('video', {
        videoId: job.videoId,
        formatId: job.quality
      });
      if (!result.ready) return res.status(409).json({
        error: 'Download is not ready yet. Please try again.'
      });
      updateJob(req.query.job, {
        ytsToken: result.token,
        ytsUrl: result.url,
        expiresAt: result.expiresAt
      });
      job.ytsToken = result.token;
      job.expiresAt = result.expiresAt;
    }
    const isPreview = req.query.preview === '1';
    const range = req.headers.range ? {
      Range: req.headers.range
    } : undefined;
    const upstream = await yts.downloadStream(job.videoId, job.quality, job.ytsToken, range);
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
    res.set('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
    const disposition = upstream.headers.get('content-disposition');
    res.set('Content-Disposition', isPreview ? 'inline' : disposition || `attachment; filename="${sanitizeFilename(job.title, 'mp4')}"`);
    res.set('Cache-Control', 'no-store');
    if (upstream.status === 206) {
      res.status(206);
      const cr = upstream.headers.get('content-range');
      if (cr) res.set('Content-Range', cr);
      const cl = upstream.headers.get('content-length');
      if (cl) res.set('Content-Length', cl);
      res.set('Accept-Ranges', 'bytes');
    }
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
