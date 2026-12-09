const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const FB_REFERER = 'https://www.facebook.com/';
async function resolve(url) {
  const res = await upstreamFetch(`${config.savereelsfastBaseUrl}/api/public/extract?url=${encodeURIComponent(url)}`);
  if (res.status === 429) {
    throw new UpstreamError(429, 'Facebook daily limit reached (50/day). Please try again tomorrow.');
  }
  if (!res.ok) throw new UpstreamError(502, await readJsonError(res, 'Failed to resolve the Facebook video.'));
  const data = await res.json().catch(() => ({}));
  if (!data.success || !data.data || !data.data.video_url) {
    throw new UpstreamError(502, data && data.error || 'Failed to resolve the Facebook video.');
  }
  const d = data.data;
  const id = String(d.id || 'facebook');
  const formats = [{
    formatId: 'video',
    quality: d.quality ? String(d.quality) : 'Video',
    ext: 'mp4',
    label: 'MP4 · video'
  }];
  const directs = {
    video: {
      url: d.video_url,
      filename: `${id}.mp4`,
      contentType: 'video/mp4',
      referer: FB_REFERER
    }
  };
  if (d.audio_url) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = {
      url: d.audio_url,
      filename: `${id}.mp3`,
      contentType: 'audio/mpeg',
      referer: FB_REFERER
    };
  }
  return {
    platform: 'facebook',
    source: 'savereelsfast',
    videoId: id,
    title: decodeHtmlEntities(d.title || 'Facebook video'),
    channel: decodeHtmlEntities(d.author || ''),
    thumbnail: d.thumbnail || '',
    durationSeconds: d.duration ? Math.round(Number(d.duration)) : null,
    viewCount: null,
    formats,
    _direct: directs
  };
}
module.exports = {
  resolve,
  FB_REFERER
};
