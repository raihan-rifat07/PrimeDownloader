const express = require('express');
const library = require('../services/library');
const router = express.Router();

router.get('/', (req, res) => {
  const q = String(req.query.q || '');
  const platform = String(req.query.platform || '');
  const limit = Number(req.query.limit || 100);
  res.json(library.list({ q, platform, limit }));
});

router.delete('/:id', (req, res) => {
  if (!library.remove(req.params.id)) return res.status(404).json({ error: 'Entry not found.' });
  res.json({ ok: true });
});

router.delete('/', (req, res) => {
  library.clear();
  res.json({ ok: true });
});

module.exports = router;
