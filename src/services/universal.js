const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const IMAGE_RE = /\.(jpe?g|png|webp|gif)(\?|$)/i;
async function resolve(url, platform) {
  const res = await upstreamFetch(`${config.freeapiBaseUrl}/api/alldl?url=${encodeURIComponent(url)}`, {
    timeoutMs: config.universalTimeoutMs
  });
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Fallback could not resolve this link.'));
  const data = await res.json().catch(() => ({}));
  const mi = data && data.mediaInfo || data && data.data || {};
  if (!data.success || !mi.videoUrl) {
    throw new UpstreamError(502, 'Fallback could not resolve this link.');
  }
  if (IMAGE_RE.test(mi.videoUrl)) {
    throw new UpstreamError(502, 'Fallback returned an image, not a video.');
  }
  if (String(mi.videoUrl).includes('snapsave.app')) {
    throw new UpstreamError(502, 'Fallback could not resolve this link.');
  }
  const id = String(mi.id || mi.videoId || 'video');
  const formats = [{
    formatId: 'video',
    quality: mi.quality ? String(mi.quality) : 'Video',
    ext: 'mp4',
    label: 'MP4 · video'
  }];
  const directs = {
    video: {
      url: mi.videoUrl,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    }
  };
  const audioUrl = mi.audioUrl || mi.musicUrl;
  if (audioUrl) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = {
      url: audioUrl,
      filename: `${id}.mp3`,
      contentType: 'audio/mpeg'
    };
  }
  return {
    platform,
    source: 'freeapi',
    videoId: id,
    title: decodeHtmlEntities(mi.title || 'Video'),
    channel: decodeHtmlEntities(mi.author || mi.authorName || ''),
    thumbnail: mi.thumbnail || mi.coverImage || '',
    durationSeconds: typeof mi.duration === 'number' ? mi.duration : null,
    viewCount: null,
    formats,
    _direct: directs
  };
}
module.exports = {
  resolve
};
