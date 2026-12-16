const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const archiver = require('archiver');
const config = require('../../config');
const { getJob } = require('../utils/store');
const { sanitizeFilename } = require('../utils/helpers');
const router = express.Router();
const MAX_JOBS = 10;
router.post('/', (req, res) => {
  const ids = Array.isArray(req.body && req.body.jobs) ? req.body.jobs : [];
  if (!ids.length || ids.length > MAX_JOBS) {
    return res.status(400).json({ error: `Send 1 to ${MAX_JOBS} finished downloads.` });
  }
  const files = [];
  let totalBytes = 0;
  for (const id of ids) {
    const job = getJob(id);
    if (!job || job.type !== 'ytdlp' || job.status !== 'done' || !job.file || !fs.existsSync(job.file)) continue;
    const size = fs.statSync(job.file).size;
    totalBytes += size;
    const ext = path.extname(job.file).slice(1) || (job.media === 'audio' ? 'mp3' : 'mp4');
    files.push({ file: job.file, name: `${sanitizeFilename(job.title, ext)}` });
  }
  if (!files.length) {
    return res.status(409).json({ error: 'None of the downloads are ready as files yet.' });
  }
  const cap = config.maxFilesizeBytes > 0 ? config.maxFilesizeBytes * MAX_JOBS : 2 * 1024 * 1024 * 1024;
  if (totalBytes > cap) return res.status(413).json({ error: 'The combined files are too large for one archive.' });
  const zipName = `prime-downloads-${Date.now()}.zip`;
  const zipPath = path.join(os.tmpdir(), zipName);
  const out = fs.createWriteStream(zipPath);
  const archive = archiver('zip', { zlib: { level: 6 } });
  archive.on('error', err => {
    try { fs.unlinkSync(zipPath); } catch {}
    if (!res.headersSent) res.status(502).json({ error: 'Could not build the archive.' });
  });
  out.on('close', () => {
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="${zipName}"`);
    res.set('X-Zipped-Count', String(files.length));
    res.set('Cache-Control', 'no-store');
    res.sendFile(zipPath, err => {
      if (config.deleteAfterDownload) fs.unlink(zipPath, () => {});
      else setTimeout(() => fs.unlink(zipPath, () => {}), Math.max(1, config.fileTtlMinutes) * 60 * 1000).unref();
      if (err && !res.headersSent) res.status(502).json({ error: 'Download failed.' });
    });
  });
  archive.pipe(out);
  for (const f of files) archive.file(f.file, { name: f.name });
  archive.finalize();
});
module.exports = router;
