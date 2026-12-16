const express = require('express');
const llm = require('../services/llm');
const yts = require('../services/ytsdownloader');
const plugins = require('../services/plugins');
const router = express.Router();

router.get('/status', (req, res) => {
  res.json(llm.providerStatus());
});

router.post('/', async (req, res) => {
  const { url, lang, provider } = req.body || {};
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'URL is required.' });
  try {
    const data = await yts.transcript(url, lang || 'en');
    const segments = (data && (data.segments || data.lines)) || [];
    const text = segments.map(s => typeof s === 'string' ? s : (s.text || '')).join(' ');
    if (!text.trim()) return res.status(404).json({ error: 'No transcript is available for this video.' });
    const title = (data && data.title) || url;
    const summary = await llm.summarizeTranscript({ title, transcript: text, lang: lang || 'en' });
    try {
      plugins.runHook('onSummary', { title, url, summary }).catch(() => {});
    } catch {}
    res.json({ title, lang: lang || 'en', provider: provider || llm.activeProvider(), summary });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

module.exports = router;
