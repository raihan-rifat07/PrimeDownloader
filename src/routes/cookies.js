const express = require('express');
const { getCookiesFile, saveCookiesText, clearCookies } = require('../utils/runtime');
const router = express.Router();
router.get('/', (req, res) => {
  res.json({ set: Boolean(getCookiesFile()) });
});
router.post('/', express.text({ type: '*/*', limit: '256kb' }), (req, res) => {
  const text = typeof req.body === 'string' ? req.body : '';
  if (!text.trim()) return res.status(400).json({ error: 'Paste the contents of a cookies.txt file.' });
  try {
    saveCookiesText(text);
    res.json({ set: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
router.delete('/', (req, res) => {
  clearCookies();
  res.json({ set: false });
});
module.exports = router;
