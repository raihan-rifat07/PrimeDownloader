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
  // Plugins load at boot (webhook notifier + organize-by-platform ship in plugins/).
  let pluginCount = 0;
  try {
    pluginCount = require('./services/plugins').loadPlugins().length;
  } catch {}
  // Telegram remote control starts only when TELEGRAM_BOT_TOKEN is set.
  let remoteOn = false;
  try {
    remoteOn = require('./services/remote').start(config.port);
  } catch {}
  // Channel follow checker runs only when CHANNELS_CHECK_MINUTES > 0.
  if (config.channelsCheckMinutes > 0) {
    const channels = require('./services/channels');
    const ytdlp = require('./services/ytdlp');
    const checkAll = async () => {
      for (const ch of channels.load()) {
        try {
          const fresh = await channels.checkChannel(ch, { ytdlp });
          if (!fresh.length || !ch.autoDownload) continue;
          for (const v of fresh.slice(0, 3)) {
            try {
              const res = await fetch(`http://127.0.0.1:${config.port}/api/resolve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: v.url }),
                signal: AbortSignal.timeout(60000)
              });
              const info = await res.json().catch(() => null);
              if (!res.ok || !info || !Array.isArray(info.formats) || !info.formats.length) continue;
              const best = info.formats[0];
              await fetch(`http://127.0.0.1:${config.port}/api/prepare`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: v.url, format: best.formatId }),
                signal: AbortSignal.timeout(60000)
              }).catch(() => {});
            } catch {}
          }
        } catch {}
      }
    };
    setInterval(checkAll, Math.max(5, config.channelsCheckMinutes) * 60 * 1000).unref();
    setTimeout(checkAll, 10000).unref();
  }
  console.log(`PrimeDownloader listening on :${config.port} (yt-dlp: ${dl ? 'available' : 'missing — proxy only'}, gallery-dl: ${gallery ? 'available' : 'missing'}, plugins: ${pluginCount}, telegram: ${remoteOn ? 'on' : 'off'}, fallback upstream: ${config.ytsBaseUrl})`);
});
