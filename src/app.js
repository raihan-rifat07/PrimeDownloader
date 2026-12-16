const express = require('express');
const path = require('node:path');
const config = require('../config');
const {
  createRateLimiter
} = require('./utils/rate-limit');
const pages = require('./routes/pages');
const resolveRoute = require('./routes/resolve');
const prepareRoute = require('./routes/prepare');
const downloadRoute = require('./routes/download');
const mp3Route = require('./routes/mp3');
const transcriptRoute = require('./routes/transcript');
const playlistRoute = require('./routes/playlist');
const thumbRoute = require('./routes/thumb');
const progressRoute = require('./routes/progress');
const zipRoute = require('./routes/zip');
const subsRoute = require('./routes/subs');
const cookiesRoute = require('./routes/cookies');
const doctorRoute = require('./routes/doctor');
const {
  requireAccessToken
} = require('./utils/access');
const dramaboxSearchRoute = require('./routes/dramabox-search');
const spotifySearchRoute = require('./routes/spotify-search');
const soundcloudSearchRoute = require('./routes/soundcloud-search');
const youtubeSearchRoute = require('./routes/youtube-search');
const tiktokSearchRoute = require('./routes/tiktok-search');
const libraryRoute = require('./routes/library');
const channelsRoute = require('./routes/channels');
const metadataRoute = require('./routes/metadata');
const summaryRoute = require('./routes/summary');
const processRoute = require('./routes/process');
const subtitlesRoute = require('./routes/subtitles');
const pluginsRoute = require('./routes/plugins');
const jobsRoute = require('./routes/jobs');
const instagramProfileRoute = require('./routes/instagram-profile');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({
  limit: '64kb'
}));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use('/static', express.static(path.join(__dirname, 'public')));
const apiLimit = createRateLimiter(config.rateLimitApi);
const downloadLimit = createRateLimiter(config.rateLimitDownload);
const thumbLimit = createRateLimiter(config.rateLimitThumb);
const prepareLimit = (req, res, next) => req.method === 'POST' ? apiLimit(req, res, next) : next();
app.use('/', pages);
app.use('/api', requireAccessToken);
app.use('/api/resolve', apiLimit, resolveRoute);
app.use('/api/dramabox-search', apiLimit, dramaboxSearchRoute);
app.use('/api/spotify-search', apiLimit, spotifySearchRoute);
app.use('/api/soundcloud-search', apiLimit, soundcloudSearchRoute);
app.use('/api/youtube-search', apiLimit, youtubeSearchRoute);
app.use('/api/tiktok-search', apiLimit, tiktokSearchRoute);
app.use('/api/instagram-profile', apiLimit, instagramProfileRoute);
app.use('/api/prepare', prepareLimit, prepareRoute);
app.use('/api/playlist', apiLimit, playlistRoute);
app.use('/api/transcript', apiLimit, transcriptRoute);
app.use('/api/thumb', thumbLimit, thumbRoute);
app.use('/api/download', downloadLimit, downloadRoute);
app.use('/api/mp3', downloadLimit, mp3Route);
app.use('/api/progress', apiLimit, progressRoute);
app.use('/api/zip', downloadLimit, zipRoute);
app.use('/api/subs', downloadLimit, subsRoute);
app.use('/api/cookies', apiLimit, cookiesRoute);
app.use('/api/doctor', apiLimit, doctorRoute);
app.use('/api/library', apiLimit, libraryRoute);
app.use('/api/channels', apiLimit, channelsRoute);
app.use('/api/metadata', apiLimit, metadataRoute);
app.use('/api/summary', apiLimit, summaryRoute);
app.use('/api/process', apiLimit, processRoute);
app.use('/api/subtitles', apiLimit, subtitlesRoute);
app.use('/api/plugins', apiLimit, pluginsRoute);
app.use('/api/jobs', apiLimit, jobsRoute);
// Browser extension bundle: zips the repo's extension/ folder on the fly.
app.get('/api/extension.zip', (req, res) => {
  const archiver = require('archiver');
  const extDir = path.join(__dirname, '..', 'extension');
  res.set('Content-Type', 'application/zip');
  res.set('Content-Disposition', 'attachment; filename="prime-extension.zip"');
  const archive = archiver('zip', { zlib: { level: 6 } });
  archive.on('error', () => { if (!res.headersSent) res.status(502).json({ error: 'Failed to build the extension bundle.' }); });
  archive.pipe(res);
  archive.directory(extDir, 'prime-extension');
  archive.finalize();
});
app.use((req, res) => res.status(404).json({
  error: 'Not found.'
}));
app.use((err, req, res, next) => {
  const status = err && (err.status || err.statusCode);
  if (status === 400 || status === 413) {
    return res.status(status).json({
      error: status === 413 ? 'Request body too large.' : 'Invalid JSON body.'
    });
  }
  console.error(err);
  res.status(500).json({
    error: 'Internal server error.'
  });
});
module.exports = app;
