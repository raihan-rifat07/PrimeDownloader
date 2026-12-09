const {
  UpstreamError
} = require('./upstream');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const UA = 'Mozilla/5.0';
const MIME_TYPES = {
  '7z': 'application/x-7z-compressed',
  zip: 'application/zip',
  rar: 'application/x-rar-compressed',
  apk: 'application/vnd.android.package-archive',
  exe: 'application/x-msdownload',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  txt: 'text/plain',
  json: 'application/json',
  js: 'application/javascript',
  html: 'text/html',
  css: 'text/css'
};
function mimeFromUrl(url) {
  const fileName = String(url || '').split('/').pop().split('?')[0] || '';
  const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';
  return MIME_TYPES[ext] || 'application/octet-stream';
}
function extFromUrl(url) {
  const fileName = String(url || '').split('/').pop().split('?')[0] || '';
  return fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : 'file';
}
function metaContent(html, prop) {
  const m = html.match(new RegExp(`<meta\\s+property="${prop}"\\s+content="([^"]*)"`, 'i')) || html.match(new RegExp(`<meta\\s+content="([^"]*)"\\s+property="${prop}"`, 'i'));
  return m ? decodeHtmlEntities(m[1]) : '';
}
function normalize(html, url, detected) {
  const title = metaContent(html, 'og:title') || 'MediaFire File';
  const image = metaContent(html, 'og:image');
  const description = metaContent(html, 'og:description');
  const btn = html.match(/<a[^>]+id="downloadButton"[^>]+href="([^"]+)"/i) || html.match(/<a[^>]+href="([^"]+)"[^>]+id="downloadButton"/i);
  const labelled = html.match(/<a[^>]+aria-label="Download file"[^>]+href="([^"]+)"/i) || html.match(/<a[^>]+href="([^"]+)"[^>]+aria-label="Download file"/i);
  const link = btn && btn[1] || labelled && labelled[1] || '';
  if (!link || !link.startsWith('http')) return null;
  const btnText = html.match(/<a[^>]+id="downloadButton"[^>]*>([\s\S]*?)<\/a>/i);
  const sizeMatch = btnText && btnText[1].match(/\(([^)]+)\)/);
  const size = sizeMatch ? sizeMatch[1].trim() : '';
  const ext = extFromUrl(link);
  const id = String(detected && detected.id || 'mediafire');
  const fileName = link.split('/').pop().split('?')[0] || `${id}.${ext}`;
  return {
    platform: 'mediafire',
    source: 'mediafire',
    videoId: id,
    title,
    channel: '',
    authorHandle: '',
    avatar: '',
    thumbnail: image,
    durationSeconds: null,
    viewCount: null,
    description,
    tags: [],
    formats: [{
      formatId: 'file',
      quality: size || 'File',
      ext,
      label: `${ext.toUpperCase()} · ${size || 'file'}`
    }],
    _direct: {
      file: {
        url: link,
        filename: fileName,
        contentType: mimeFromUrl(link)
      }
    }
  };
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
    throw new UpstreamError(502, 'MediaFire is unreachable.');
  }
  if (res.status === 404) throw new UpstreamError(502, 'This MediaFire file was not found.');
  if (!res.ok) throw new UpstreamError(502, 'MediaFire could not resolve this link.');
  const html = await res.text().catch(() => '');
  const out = normalize(html, url, detected);
  if (!out) throw new UpstreamError(502, 'No download link found on this MediaFire page.');
  return out;
}
module.exports = {
  resolve,
  normalize,
  mimeFromUrl
};
