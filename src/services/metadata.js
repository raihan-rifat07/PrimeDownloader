const ytdlp = require('./ytdlp');
const { UpstreamError } = require('./upstream');
const { decodeHtmlEntities } = require('../utils/helpers');

// Full metadata for a URL without downloading the file: title, description,
// uploader, stats, tags, thumbnails, chapters and comments (capped).
async function fetchMetadata(rawUrl, { maxComments = 50 } = {}) {
  if (!(await ytdlp.isAvailable())) throw new UpstreamError(502, 'yt-dlp is not available on this server.');
  const url = await ytdlp.validateUrl(rawUrl);
  const cap = Math.min(Math.max(maxComments || 50, 1), 200);
  const args = ['--no-playlist', '-j', '--no-warnings', '--write-comments', '--extractor-args', `youtube:max_comments=${cap}`, '--skip-download'];
  const { stdout } = await ytdlp.runYtdlp(args.concat(ytdlp.cookiesArgs(), url), { timeoutMs: 90000 });
  const firstLine = stdout.split('\n').map(l => l.trim()).find(Boolean);
  if (!firstLine) throw new UpstreamError(502, 'Could not read the video info.');
  let info;
  try {
    info = JSON.parse(firstLine);
  } catch {
    throw new UpstreamError(502, 'Could not read the video info.');
  }
  const comments = (Array.isArray(info.comments) ? info.comments : []).slice(0, Math.min(Math.max(maxComments || 50, 0), 200)).map(c => ({
    author: decodeHtmlEntities(String(c.author || '')),
    text: decodeHtmlEntities(String(c.text || '')),
    likes: typeof c.like_count === 'number' ? c.like_count : null,
    timestamp: typeof c.timestamp === 'number' ? c.timestamp : null
  }));
  const chapters = (Array.isArray(info.chapters) ? info.chapters : []).map(c => ({
    title: decodeHtmlEntities(String(c.title || '')),
    start: typeof c.start_time === 'number' ? c.start_time : null,
    end: typeof c.end_time === 'number' ? c.end_time : null
  }));
  const thumbnails = (Array.isArray(info.thumbnails) ? info.thumbnails : []).map(t => ({ url: t.url || '', width: t.width || null, height: t.height || null }));
  return {
    engine: 'ytdlp',
    source: 'yt-dlp',
    videoId: String(info.id || ''),
    title: decodeHtmlEntities(info.title || 'Untitled'),
    description: decodeHtmlEntities(typeof info.description === 'string' ? info.description : ''),
    uploader: decodeHtmlEntities(info.uploader || info.channel || ''),
    uploaderUrl: info.uploader_url || info.channel_url || '',
    channelFollowerCount: typeof info.channel_follower_count === 'number' ? info.channel_follower_count : null,
    uploadDate: info.upload_date || '',
    durationSeconds: typeof info.duration === 'number' ? Math.round(info.duration) : null,
    viewCount: typeof info.view_count === 'number' ? info.view_count : null,
    likeCount: typeof info.like_count === 'number' ? info.like_count : null,
    commentCount: typeof info.comment_count === 'number' ? info.comment_count : null,
    tags: Array.isArray(info.tags) ? info.tags.slice(0, 30) : [],
    categories: Array.isArray(info.categories) ? info.categories : [],
    thumbnail: thumbnails.length ? thumbnails[thumbnails.length - 1].url : '',
    thumbnails,
    chapters,
    comments
  };
}

module.exports = { fetchMetadata };
