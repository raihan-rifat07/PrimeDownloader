const express = require('express');
const plugins = require('../services/plugins');
const remote = require('../services/remote');
const router = express.Router();

router.get('/', (req, res) => {
  res.json({ plugins: plugins.list(), loadError: plugins.loadError || '', remote: { enabled: remote.isEnabled(), running: remote.running } });
});

router.post('/reload', (req, res) => {
  plugins.loadPlugins();
  res.json({ plugins: plugins.list(), loadError: plugins.loadError || '' });
});

module.exports = router;
