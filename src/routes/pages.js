const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const ytdlp = require('../services/ytdlp');
const router = express.Router();
const indexPath = path.join(__dirname, '..', 'views', 'index.html');
let indexHtml = null;
try {
  indexHtml = fs.readFileSync(indexPath, 'utf8');
} catch {
  indexHtml = null;
}
router.get('/', (req, res) => {
  if (indexHtml === null) return res.status(500).json({
    error: 'UI is missing.'
  });
  res.type('html').send(indexHtml.replaceAll('__PRESSKIT_URL__', config.presskitUrl || ''));
});
router.get('/health', async (req, res) => {
  const dl = await ytdlp.isAvailable();
  res.json({
    ok: true,
    ytdlp: dl ? 'available' : 'missing',
    engine: dl ? 'ytdlp+proxy' : 'proxy-only'
  });
});
module.exports = router;
