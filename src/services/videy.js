const {
  UpstreamError
} = require('./upstream');
const UA = 'Mozilla/5.0 (Linux; Android 10)';
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
function idFrom(url) {
  let parsed;
  try {
    parsed = new URL(String(url).trim());
  } catch {
    return null;
  }
  const id = parsed.searchParams.get('id');
  return id && ID_RE.test(id) ? id : null;
}
function extFor(id) {
  return id.length === 9 && id.endsWith('2') ? 'mov' : 'mp4';
}
async function resolve(url, detected) {
  const id = idFrom(url);
  if (!id) throw new UpstreamError(502, 'This Videy link has no readable video id.');
  const ext = extFor(id);
  const cdnUrl = `https://cdn.videy.co/${id}.${ext}`;
  let res;
  try {
    res = await fetch(cdnUrl, {
      headers: {
        'User-Agent': UA,
        Referer: 'https://videy.co/',
        Accept: 'video/mp4,video/quicktime,*/*',
        Range: 'bytes=0-0'
      },
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new UpstreamError(502, 'Videy CDN is unreachable.');
  }
  if (res.status === 404) throw new UpstreamError(502, 'This Videy video was deleted or never existed.');
  if (res.status !== 200 && res.status !== 206) throw new UpstreamError(502, 'Videy could not resolve this link.');
  try {
    if (res.body) await res.body.cancel();
  } catch {}
  return {
    platform: 'videy',
    source: 'videy',
    videoId: id,
    title: 'Videy video',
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
      ext,
      label: `${ext.toUpperCase()} · video`,
      hasAudio: true
    }],
    hasAudio: true,
    _direct: {
      video: {
        url: cdnUrl,
        filename: `${id}.${ext}`,
        contentType: ext === 'mov' ? 'video/quicktime' : 'video/mp4'
      }
    }
  };
}
module.exports = {
  resolve,
  idFrom,
  extFor
};
