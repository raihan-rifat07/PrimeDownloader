const {
  UpstreamError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}
function collectMediaUrls(node, out) {
  if (typeof node === 'string') {
    if (/^https?:\/\/[^\s"'<>]+\.(mp4|m3u8)(\?[^\s"'<>]*)?$/i.test(node)) out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const v of node) collectMediaUrls(v, out);
    return;
  }
  if (node && typeof node === 'object') {
    for (const v of Object.values(node)) collectMediaUrls(v, out);
  }
}
function searchResults(json, q) {
  const list = json && json.props && json.props.pageProps && Array.isArray(json.props.pageProps.bookList) ? json.props.pageProps.bookList : [];
  return {
    query: q,
    total: list.length,
    results: list.map(v => ({
      id: v.bookId,
      title: v.bookName,
      episodes: v.totalChapterNum,
      description: v.introduction,
      cover: v.coverCutWap || v.coverWap,
      play_url: `https://www.dramabox.com/video/${v.bookId}_${v.bookNameEn}/${v.chapterId}_Episode-1`
    }))
  };
}
async function search(q) {
  if (!q || typeof q !== 'string') throw new UpstreamError(400, 'Search needs a title.');
  let res;
  try {
    res = await fetch(`https://www.dramabox.com/search?searchValue=${encodeURIComponent(q)}`, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new UpstreamError(502, 'DramaBox is unreachable.');
  }
  if (res.status === 403) throw new UpstreamError(502, 'DramaBox is blocked from this server.');
  if (!res.ok) throw new UpstreamError(502, 'DramaBox search failed.');
  const html = await res.text().catch(() => '');
  const json = nextData(html);
  if (!json) throw new UpstreamError(502, 'DramaBox search returned no results.');
  return searchResults(json, q);
}
function titleFrom(json, detected) {
  const pp = json && json.props && json.props.pageProps || {};
  const name = typeof pp.bookName === 'string' ? pp.bookName : '';
  const chapter = typeof pp.chapterName === 'string' ? pp.chapterName : '';
  if (name && chapter) return `${name} — ${chapter}`;
  if (name) return name;
  return 'DramaBox episode';
}
async function resolve(url, detected) {
  let res;
  try {
    res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new UpstreamError(502, 'DramaBox is unreachable.');
  }
  if (res.status === 403) throw new UpstreamError(502, 'DramaBox is blocked from this server.');
  if (res.status === 404) throw new UpstreamError(502, 'This DramaBox episode was not found.');
  if (!res.ok) throw new UpstreamError(502, 'DramaBox could not resolve this link.');
  const html = await res.text().catch(() => '');
  const json = nextData(html);
  if (!json) throw new UpstreamError(502, 'No playable video found on this DramaBox page.');
  const found = [];
  collectMediaUrls(json, found);
  const mp4 = found.find(u => /\.mp4(\?|$)/i.test(u));
  const videoUrl = mp4 || found[0] || '';
  if (!videoUrl) throw new UpstreamError(502, 'No playable video found on this DramaBox page.');
  const id = String(detected && detected.id || 'dramabox');
  const isHls = /\.m3u8(\?|$)/i.test(videoUrl);
  return {
    platform: 'dramabox',
    source: 'dramabox',
    videoId: id,
    title: decodeHtmlEntities(titleFrom(json, detected)),
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: '',
    durationSeconds: null,
    viewCount: null,
    description: '',
    tags: [],
    formats: [{
      formatId: 'video',
      quality: 'Video',
      ext: isHls ? 'm3u8' : 'mp4',
      label: isHls ? 'HLS · video' : 'MP4 · video',
      hasAudio: true
    }],
    hasAudio: true,
    _direct: {
      video: {
        url: videoUrl,
        filename: `${id}.${isHls ? 'm3u8' : 'mp4'}`,
        contentType: isHls ? 'application/vnd.apple.mpegurl' : 'video/mp4'
      }
    }
  };
}
module.exports = {
  resolve,
  search,
  nextData,
  searchResults
};
