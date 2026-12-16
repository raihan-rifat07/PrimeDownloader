const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getJob } = require('../utils/store');
const processor = require('../services/processor');
const router = express.Router();

router.get('/status', async (req, res) => {
  res.json({ ffmpeg: await processor.ffmpegVersion() });
});

// Process a finished job's file with a natural-language instruction:
// "cut 0:10 to 0:45", "extract audio as mp3", "convert to webm",
// "resize to 720p", "mute", "2x speed".
router.post('/', async (req, res) => {
  const { job, instruction } = req.body || {};
  if (!job || !instruction) return res.status(400).json({ error: 'Job id and instruction are required.' });
  const rec = getJob(job);
  if (!rec || rec.status !== 'done' || !rec.file || !fs.existsSync(rec.file)) {
    return res.status(404).json({ error: 'Finished file not found for this job. Download it first.' });
  }
  const { ops } = processor.parseInstruction(instruction);
  if (!ops.length) {
    return res.status(400).json({ error: `Could not understand the instruction. Try "cut 0:10 to 0:45", "extract audio as mp3", "convert to webm", "convert to wav", "resize to 720p", "mute", or "2x speed".` });
  }
  const audioOp = ops.find(o => o.type === 'audio');
  const convertOp = ops.find(o => o.type === 'convert');
  const ext = audioOp ? audioOp.format : convertOp ? convertOp.format : path.extname(rec.file).slice(1) || 'mp4';
  const out = path.join(os.tmpdir(), `proc-${job}-${Date.now()}.${ext}`);
  try {
    const result = await processor.processFile(rec.file, out, instruction);
    res.json({ ops: result.ops, downloadUrl: `/api/process/file?job=${encodeURIComponent(job)}&out=${encodeURIComponent(path.basename(out))}` });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.get('/file', (req, res) => {
  const out = path.basename(String(req.query.out || ''));
  const file = path.join(os.tmpdir(), out);
  if (!out.startsWith('proc-') || !fs.existsSync(file)) return res.status(404).json({ error: 'Processed file not found.' });
  res.set('Content-Type', 'application/octet-stream');
  res.set('Content-Disposition', `attachment; filename="${out}"`);
  res.sendFile(file);
});

module.exports = router;
