const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
async function resolve(url) {
  const res = await upstreamFetch(`${config.tikwmBaseUrl}/api/?url=${encodeURIComponent(url)}`);
  if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to resolve the TikTok video.'));
  const data = await res.json().catch(() => ({}));
  if (data.code !== 0 || !data.data) {
    throw new UpstreamError(502, data.msg || 'Failed to resolve the TikTok video.');
  }
  const d = data.data;
  if (!d.play) throw new UpstreamError(502, 'No downloadable video found for this TikTok link.');
  const id = String(d.id || 'tiktok');
  const formats = [{
    formatId: 'nowm',
    quality: 'No watermark',
    ext: 'mp4',
    label: 'MP4 · no watermark'
  }];
  const directs = {
    nowm: {
      url: d.play,
      filename: `${id}.mp4`,
      contentType: 'video/mp4'
    }
  };
  if (d.wmplay) {
    formats.push({
      formatId: 'wm',
      quality: 'Watermark',
      ext: 'mp4',
      label: 'MP4 · with watermark'
    });
    directs.wm = {
      url: d.wmplay,
      filename: `${id}-wm.mp4`,
      contentType: 'video/mp4'
    };
  }
  if (d.hdplay) {
    formats.push({
      formatId: 'hd',
      quality: 'HD',
      ext: 'mp4',
      label: 'MP4 · HD'
    });
    directs.hd = {
      url: d.hdplay,
      filename: `${id}-hd.mp4`,
      contentType: 'video/mp4'
    };
  }
  if (d.music) {
    formats.push({
      formatId: 'music',
      quality: 'Music',
      ext: 'mp3',
      label: 'MP3 · original sound'
    });
    directs.music = {
      url: d.music,
      filename: `${id}.mp3`,
      contentType: 'audio/mpeg'
    };
  }
  const author = d.author || {};
  return {
    platform: 'tiktok',
    source: 'tikwm',
    videoId: id,
    title: decodeHtmlEntities(d.title || 'TikTok video'),
    channel: decodeHtmlEntities(author.nickname || author.unique_id || ''),
    authorHandle: author.unique_id ? `@${author.unique_id}` : '',
    avatar: author.avatar_thumb || author.avatar || '',
    thumbnail: d.cover || '',
    durationSeconds: typeof d.duration === 'number' ? d.duration : null,
    viewCount: null,
    formats,
    _direct: directs
  };
}
module.exports = {
  resolve
};
