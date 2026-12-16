const express = require('express');
const subtitles = require('../services/subtitles');
const llm = require('../services/llm');
const ytdlp = require('../services/ytdlp');
const router = express.Router();

// Parse pasted/uploaded subtitle text into cues.
router.post('/parse', (req, res) => {
  const { text, format } = req.body || {};
  if (!text || typeof text !== 'string') return res.status(400).json({ error: 'Subtitle text is required.' });
  try {
    const cues = subtitles.parse(text, format === 'vtt' ? 'vtt' : 'srt');
    res.json({ cues, count: cues.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Auto-fix a cue list: sort, clamp overlaps, drop empties.
router.post('/fix', (req, res) => {
  const { cues } = req.body || {};
  if (!Array.isArray(cues)) return res.status(400).json({ error: 'Cues array is required.' });
  const { cues: fixed, fixes } = subtitles.autoFix(cues);
  res.json({ cues: fixed, fixes });
});

// Find + replace across all cue texts.
router.post('/replace', (req, res) => {
  const { cues, find, replace, caseSensitive } = req.body || {};
  if (!Array.isArray(cues) || !find) return res.status(400).json({ error: 'Cues and a search string are required.' });
  res.json(subtitles.findReplace(cues, find, replace || '', { caseSensitive: caseSensitive === true }));
});

// Export cues as SRT / VTT / ASS.
router.post('/export', (req, res) => {
  const { cues, format } = req.body || {};
  if (!Array.isArray(cues)) return res.status(400).json({ error: 'Cues array is required.' });
  const out = subtitles.exportSubs(cues, format || 'srt');
  res.set('Content-Type', out.contentType);
  res.set('Content-Disposition', `attachment; filename="subtitles.${out.ext}"`);
  res.send(out.content);
});

// AI translate all cue texts to a target language (needs an LLM key).
router.post('/translate', async (req, res) => {
  const { cues, targetLang } = req.body || {};
  if (!Array.isArray(cues) || !cues.length) return res.status(400).json({ error: 'Cues array is required.' });
  if (!targetLang) return res.status(400).json({ error: 'Target language is required (e.g. bn, en).' });
  try {
    const joined = cues.map((c, i) => `${i + 1}. ${c.text}`).join('\n');
    const out = await llm.complete(`Translate each numbered subtitle line to ${targetLang}. Keep the numbers, one line per cue, no extra text.\n\n${joined}`);
    const lines = out.split('\n');
    const next = cues.map((c, i) => {
      const line = lines.find(l => l.trim().startsWith(`${i + 1}.`)) || lines[i] || '';
      const text = line.replace(/^\d+\.\s*/, '').trim();
      return { ...c, text: text || c.text };
    });
    res.json({ cues: next });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// AI grammar fix for all cue texts (needs an LLM key).
router.post('/grammar', async (req, res) => {
  const { cues } = req.body || {};
  if (!Array.isArray(cues) || !cues.length) return res.status(400).json({ error: 'Cues array is required.' });
  try {
    const joined = cues.map((c, i) => `${i + 1}. ${c.text}`).join('\n');
    const out = await llm.complete(`Fix grammar and punctuation in each numbered subtitle line. Keep the numbers, one line per cue, do not change the meaning, no extra text.\n\n${joined}`);
    const lines = out.split('\n');
    const next = cues.map((c, i) => {
      const line = lines.find(l => l.trim().startsWith(`${i + 1}.`)) || lines[i] || '';
      const text = line.replace(/^\d+\.\s*/, '').trim();
      return { ...c, text: text || c.text };
    });
    res.json({ cues: next });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Generate subtitles for a video: prefer the platform's auto captions
// (yt-dlp --write-auto-subs), fall back to an error naming the Whisper
// option (OpenAI key + audio upload) when none exist.
router.post('/generate', async (req, res) => {
  const { url, lang } = req.body || {};
  if (!url) return res.status(400).json({ error: 'URL is required.' });
  try {
    const checked = await ytdlp.validateUrl(url);
    const { stdout } = await ytdlp.runYtdlp(['--no-playlist', '--skip-download', '--write-auto-subs', '--sub-langs', String(lang || 'en').slice(0, 20), '--sub-format', 'srt', '--convert-subs', 'srt', '-o', '/tmp/subsgen-%(id)s.%(ext)s', ...ytdlp.cookiesArgs(), checked], { timeoutMs: 90000 });
    const fs = require('node:fs');
    const files = fs.readdirSync('/tmp').filter(f => f.startsWith('subsgen-') && f.endsWith('.srt'));
    if (!files.length) {
      return res.status(404).json({ error: 'No auto captions exist for this video. Whisper generation needs an OpenAI key — set OPENAI_API_KEY and use the audio upload path.' });
    }
    const file = `/tmp/${files[0]}`;
    const text = fs.readFileSync(file, 'utf8');
    try { fs.unlinkSync(file); } catch {}
    const cues = subtitles.parseSrt(text);
    res.json({ cues, count: cues.length, source: 'auto-subs' });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

module.exports = router;
