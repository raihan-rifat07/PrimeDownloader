const app = require('./app');
const config = require('../config');
app.listen(config.port, async () => {
  const {
    isAvailable,
    ensureBinary
  } = require('./services/ytdlp');
  let dl = await isAvailable();
  if (!dl && process.env.YTDLP_DISABLE !== '1') {
    try {
      dl = await ensureBinary();
    } catch (err) {
      console.warn(`[ytdlp] boot fallback error: ${err.message}`);
      dl = false;
    }
  }
  let gallery = false;
  try {
    gallery = await require('./services/gallerydl').isAvailable();
  } catch {}
  console.log(`PrimeDownloader listening on :${config.port} (yt-dlp: ${dl ? 'available' : 'missing — proxy only'}, gallery-dl: ${gallery ? 'available' : 'missing'}, fallback upstream: ${config.ytsBaseUrl})`);
});
