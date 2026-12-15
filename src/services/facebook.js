const config = require('../../config');
const {
  UpstreamError,
  upstreamFetch,
  readJsonError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const snapsave = require('./snapsave');
const FB_REFERER = 'https://www.facebook.com/';
// Free Facebook video sources, in order. FXTDownloader is free, needs no key
// and states no daily limit; SaveReelsFast is the previous single source
// (50 requests/day per IP, no key). Both return direct fbcdn MP4 links.
const FXT_URL = 'https://backend-fxtdownloader.vercel.app/api/v1/facebook-downloader';

function directEntry(url, filename, contentType) {
  return { url, filename, contentType, referer: FB_REFERER };
}

async function resolveViaFxt(url) {
  const res = await upstreamFetch(FXT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { url },
  });
  if (!res.ok) throw new UpstreamError(502, 'FXTDownloader failed.');
  const data = await res.json().catch(() => ({}));
  if (!data || data.success !== true || !data.links || typeof data.links !== 'object') {
    throw new UpstreamError(502, 'FXTDownloader could not read this video.');
  }
  const links = data.links;
  const id = String(data.id || 'facebook');
  const formats = [];
  const directs = {};
  // Response labels: "Download Low Quality" / "Download High Quality".
  const sd = links['Download Low Quality'];
  const hd = links['Download High Quality'];
  if (typeof sd === 'string' && sd.startsWith('http')) {
    formats.push({ formatId: 'sd', quality: 'SD', ext: 'mp4', label: 'SD · video' });
    directs.sd = directEntry(sd, `${id}-sd.mp4`, 'video/mp4');
  }
  if (typeof hd === 'string' && hd.startsWith('http')) {
    formats.push({ formatId: 'hd', quality: 'HD', ext: 'mp4', label: 'HD · video' });
    directs.hd = directEntry(hd, `${id}-hd.mp4`, 'video/mp4');
  }
  if (!formats.length) {
    throw new UpstreamError(502, 'FXTDownloader returned no download links.');
  }
  return {
    platform: 'facebook',
    source: 'fxtdownloader',
    videoId: id,
    title: decodeHtmlEntities(data.title || 'Facebook video'),
    channel: '',
    thumbnail: '',
    durationSeconds: null,
    viewCount: null,
    formats,
    _direct: directs
  };
}

async function resolveViaSnapSave(url) {
  const items = await snapsave.resolve(url);
  const video = items.find(i => i.type === 'video') || items[0];
  if (!video || !video.url) throw new UpstreamError(502, 'SnapSave could not read this video.');
  const id = String(video.url.match(/v2\?token=/) ? 'facebook' : 'facebook');
  return {
    platform: 'facebook',
    source: 'snapsave',
    videoId: id,
    title: 'Facebook video',
    channel: '',
    thumbnail: video.thumbnail || '',
    durationSeconds: null,
    viewCount: null,
    formats: [{ formatId: 'video', quality: 'Video', ext: 'mp4', label: 'MP4 · video' }],
    _direct: { video: directEntry(video.url, 'facebook.mp4', 'video/mp4') }
  };
}

async function resolveViaSaveReelsFast(url) {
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
    video: directEntry(d.video_url, `${id}.mp4`, 'video/mp4')
  };
  if (d.audio_url) {
    formats.push({
      formatId: 'audio',
      quality: 'Audio',
      ext: 'mp3',
      label: 'MP3 · audio'
    });
    directs.audio = directEntry(d.audio_url, `${id}.mp3`, 'audio/mpeg');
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

async function resolve(url) {
  try {
    return await resolveViaFxt(url);
  } catch (err) {
    // FXT is free and unlimited, but if it cannot read this video, fall
    // back to SnapSave, then SaveReelsFast (50/day) instead of failing.
    if (err instanceof UpstreamError && err.status === 429) throw err;
  }
  try {
    return await resolveViaSnapSave(url);
  } catch (err) {
    if (err instanceof UpstreamError && err.status === 429) throw err;
    return resolveViaSaveReelsFast(url);
  }
}
module.exports = {
  resolve,
  resolveViaFxt,
  resolveViaSnapSave,
  resolveViaSaveReelsFast,
  FB_REFERER
};
