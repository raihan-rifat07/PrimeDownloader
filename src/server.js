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
  console.log(`PrimeDownloader listening on :${config.port} (yt-dlp: ${dl ? 'available' : 'missing — proxy only'}, fallback upstream: ${config.ytsBaseUrl})`);
});
