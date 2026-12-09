const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
function qualityFromUrl(mediaUrl) {
  const m = mediaUrl.match(/\/(\d+)x(\d+)\//);
  return m ? `${Number(m[2])}p` : null;
}
function parseFx(data) {
  const tweet = data.tweet || {};
  const all = tweet.media && tweet.media.all || [];
  if (!all.length) return null;
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  let thumbnail = '';
  let durationSeconds = null;
  all.forEach(item => {
    if (item.type === 'video' || item.type === 'gif') {
      if (!thumbnail && item.thumbnail_url) thumbnail = item.thumbnail_url;
      if (durationSeconds == null && typeof item.duration === 'number') {
        durationSeconds = Math.round(item.duration);
      }
      const variants = Array.isArray(item.formats) ? item.formats.filter(f => f.container === 'mp4' && f.url) : [];
      if (variants.length) {
        variants.forEach(v => {
          videoCount += 1;
          const quality = qualityFromUrl(v.url) || 'Video';
          const formatId = `video-${videoCount - 1}`;
          formats.push({
            formatId,
            quality,
            ext: 'mp4',
            label: `MP4 · ${quality}`
          });
          directs[formatId] = {
            url: v.url,
            filename: `${tweet.id || 'x'}.mp4`,
            contentType: 'video/mp4'
          };
        });
      } else if (item.url) {
        videoCount += 1;
        const quality = qualityFromUrl(item.url) || 'Video';
        const formatId = `video-${videoCount - 1}`;
        formats.push({
          formatId,
          quality,
          ext: 'mp4',
          label: `MP4 · ${quality}`
        });
        directs[formatId] = {
          url: item.url,
          filename: `${tweet.id || 'x'}.mp4`,
          contentType: 'video/mp4'
        };
      }
    } else if (item.type === 'photo' && item.url) {
      imageCount += 1;
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext: 'jpg',
        label: 'JPG · photo'
      });
      directs[formatId] = {
        url: item.url,
        filename: `${tweet.id || 'x'}.jpg`,
        contentType: 'image/jpeg'
      };
    }
  });
  if (!formats.length) return null;
  const author = tweet.author || {};
  const text = decodeHtmlEntities(typeof tweet.text === 'string' ? tweet.text.trim() : '');
  return {
    title: text ? text.slice(0, 140) : 'X post',
    channel: author.name || author.screen_name || '',
    authorHandle: author.screen_name ? `@${author.screen_name}` : '',
    avatar: author.avatar_url || '',
    verified: author.verified === true,
    description: text,
    thumbnail,
    durationSeconds,
    formats,
    directs
  };
}
function parseVx(data) {
  const urls = Array.isArray(data.mediaURLs) ? [...new Set(data.mediaURLs)] : [];
  const extended = Array.isArray(data.media_extended) ? data.media_extended : [];
  if (!urls.length) return null;
  const formats = [];
  const directs = {};
  let videoCount = 0;
  let imageCount = 0;
  urls.forEach(mediaUrl => {
    if (/\.mp4(\?|$)/i.test(mediaUrl)) {
      videoCount += 1;
      const quality = qualityFromUrl(mediaUrl) || 'Video';
      const formatId = `video-${videoCount - 1}`;
      formats.push({
        formatId,
        quality,
        ext: 'mp4',
        label: `MP4 · ${quality}`
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: 'x.mp4',
        contentType: 'video/mp4'
      };
    } else {
      imageCount += 1;
      const formatId = `image-${imageCount - 1}`;
      formats.push({
        formatId,
        quality: imageCount === 1 ? 'Photo' : `Photo ${imageCount}`,
        ext: 'jpg',
        label: 'JPG · photo'
      });
      directs[formatId] = {
        url: mediaUrl,
        filename: 'x.jpg',
        contentType: 'image/jpeg'
      };
    }
  });
  if (!formats.length) return null;
  const firstVideo = extended.find(m => m.type === 'video' || m.type === 'animated_gif');
  const text = decodeHtmlEntities(typeof data.text === 'string' ? data.text.trim() : '');
  return {
    title: text ? text.slice(0, 140) : 'X post',
    channel: data.user_name || data.user_screen_name || '',
    thumbnail: firstVideo && firstVideo.thumbnail_url || '',
    durationSeconds: firstVideo && firstVideo.duration_millis ? Math.round(firstVideo.duration_millis / 1000) : null,
    formats,
    directs
  };
}
async function resolve(url, detected) {
  const user = detected && detected.user || 'x';
  const id = detected && detected.id || '';
  let lastErr = null;
  try {
    const res = await upstreamFetch(`${config.fxTwitterBaseUrl}/${encodeURIComponent(user)}/status/${encodeURIComponent(id)}`);
    if (res.status === 429) throw new UpstreamError(429, 'Too many requests. Please wait a moment.');
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const parsed = parseFx(data);
      if (parsed) {
        const {
          directs,
          ...rest
        } = parsed;
        return {
          platform: 'x',
          source: 'fxtwitter',
          videoId: String(id),
          ...rest,
          viewCount: null,
          _direct: directs
        };
      }
    }
    lastErr = new UpstreamError(502, 'No media found in this X post.');
  } catch (err) {
    lastErr = err;
  }
  try {
    const res = await upstreamFetch(`${config.vxTwitterBaseUrl}/${encodeURIComponent(user)}/status/${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const parsed = parseVx(data);
      if (parsed) {
        const {
          directs,
          ...rest
        } = parsed;
        return {
          platform: 'x',
          source: 'vxtwitter',
          videoId: String(id),
          ...rest,
          viewCount: null,
          _direct: directs
        };
      }
    }
  } catch {}
  throw lastErr || new UpstreamError(502, 'No media found in this X post.');
}
module.exports = {
  resolve
};
