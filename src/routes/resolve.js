const express = require('express');
const config = require('../../config');
const ytvdoinfo = require('../services/ytinfo');
const {
  UpstreamError
} = require('../services/upstream');
const platforms = require('../services/platforms');
const {
  cacheResolve,
  getCachedResolve
} = require('../utils/store');
const {
  ytThumbnailUrl
} = require('../utils/helpers');
function fillThumbnail(data, videoId) {
  if (!data || typeof data !== 'object') return data;
  if (typeof data.thumbnail === 'string' && data.thumbnail.startsWith('http')) return data;
  return {
    ...data,
    thumbnail: ytThumbnailUrl(videoId, 'maxresdefault')
  };
}
const router = express.Router();
const INVALID_URL_ERROR = 'That does not look like a supported link. Paste a YouTube, TikTok, Instagram, Facebook, X, Pinterest, Dailymotion, MediaFire, Videy, Reddit, RedNote, Likee or DramaBox link.';
router.post('/', async (req, res) => {
  const {
    url,
    media
  } = req.body || {};
  const detected = platforms.detectPlatform(url);
  if (!detected) return res.status(400).json({
    error: INVALID_URL_ERROR
  });
  if (detected.platform === 'youtube') {
    const videoId = detected.id;
    const kind = media === 'audio' ? 'audio' : 'video';
    const cacheKey = `youtube:${videoId}:${kind}`;
    const cached = getCachedResolve(cacheKey);
    if (cached) return res.json(platforms.stripInternal(cached));
    const mattwP = ytvdoinfo.info(videoId).catch(() => null);
    try {
      const winner = await platforms.raceFirst(platforms.youtubeContenders(url, detected, kind), {
        graceMs: config.raceYtdlpGraceMs
      });
      const mattw = await Promise.race([mattwP, new Promise(r => setTimeout(() => r(null), 3000))]);
      if (winner.source !== 'yt-dlp' && mattw && typeof mattw.durationSeconds === 'number' && mattw.durationSeconds > config.maxDurationSeconds) {
        return res.status(400).json({
          error: `This video is ${Math.round(mattw.durationSeconds / 60)} minutes long (limit ${Math.round(config.maxDurationSeconds / 60)} min).`
        });
      }
      platforms.attachDirectUrls(winner);
      let formats = winner.formats;
      if (kind === 'audio' && winner.source === 'mediadl') {
        const audioOnly = winner.formats.filter(f => f.ext === 'mp3' || f.ext === 'm4a');
        if (audioOnly.length) formats = audioOnly;
      }
      const wrapped = fillThumbnail(ytvdoinfo.enrichResolve({
        platform: 'youtube',
        ...winner,
        formats
      }, mattw), videoId);
      cacheResolve(cacheKey, wrapped);
      return res.json(platforms.stripInternal(wrapped));
    } catch (err) {
      if (err instanceof UpstreamError) return res.status(err.status).json({
        error: err.message
      });
      return res.status(502).json({
        error: 'Failed to resolve the video.'
      });
    }
  }
  const cacheKey = `${detected.platform}:${detected.id}`;
  const cached = getCachedResolve(cacheKey);
  if (cached) return res.json(platforms.stripInternal(cached));
  try {
    const data = await platforms.resolveAny(url);
    cacheResolve(cacheKey, data);
    res.json(platforms.stripInternal(data));
  } catch (err) {
    if (err instanceof UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    res.status(502).json({
      error: 'Failed to resolve this link.'
    });
  }
});
module.exports = router;
