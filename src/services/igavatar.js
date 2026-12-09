const crypto = require('node:crypto');
const https = require('node:https');
const zlib = require('node:zlib');
const {
  decodeHtmlEntities
} = require('../utils/helpers');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
function extractAvatar(html, {
  uploaderId = '',
  username = ''
} = {}) {
  if (!html || typeof html !== 'string') return '';
  const re = /"user":\{"pk":"(\d+)","username":"([^"]+)","profile_pic_url":"((?:[^"\\]|\\.)*)"/g;
  let first = '';
  let m;
  while ((m = re.exec(html)) !== null) {
    let url = '';
    try {
      url = JSON.parse(`"${m[3]}"`);
    } catch {
      url = m[3].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    }
    if (typeof url !== 'string' || !url.startsWith('https://')) continue;
    if (!first) first = url;
    if (uploaderId && m[1] === String(uploaderId)) return url;
    if (username && m[2] === username) return url;
  }
  return first;
}
function fetchPage(shortcode, csrf, igDid) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'www.instagram.com',
      path: `/p/${shortcode}/`,
      method: 'GET',
      timeout: 10000,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-us,en;q=0.5',
        'Sec-Fetch-Mode': 'navigate',
        Referer: 'https://www.instagram.com/',
        Cookie: `csrftoken=${csrf}; mid=${csrf}; ig_did=${igDid}; ig_nrcb=1`
      }
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) return resolve('');
        let buf = Buffer.concat(chunks);
        try {
          const enc = res.headers['content-encoding'];
          if (enc === 'gzip') buf = zlib.gunzipSync(buf);else if (enc === 'br') buf = zlib.brotliDecompressSync(buf);else if (enc === 'deflate') buf = zlib.inflateSync(buf);
        } catch {
          return resolve('');
        }
        resolve(buf.toString('utf8'));
      });
      res.on('error', () => resolve(''));
    });
    req.on('timeout', () => {
      req.destroy();
      resolve('');
    });
    req.on('error', () => resolve(''));
    req.end();
  });
}
async function fetchAvatar(shortcode, {
  uploaderId = '',
  username = ''
} = {}) {
  if (!shortcode || typeof shortcode !== 'string' || !/^[A-Za-z0-9_-]{5,30}$/.test(shortcode)) return '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const csrf = crypto.randomBytes(12).toString('hex');
      const igDid = crypto.randomUUID();
      const html = await fetchPage(shortcode, csrf, igDid);
      if (!html) continue;
      const url = extractAvatar(html, {
        uploaderId,
        username
      });
      if (url) return url;
    } catch {}
  }
  return '';
}
function extractMeta(html) {
  if (!html || typeof html !== 'string') return null;
  const m = html.match(/<meta name="description" content="([^"]*?)\s+on\s+[A-Z][a-z]+ \d{1,2}, \d{4}: &quot;([\s\S]*?)&quot;(?:\. "|")/) || html.match(/<meta name="description" content="([^"]*?)\s+on\s+[A-Z][a-z]+ \d{1,2}, \d{4}: &quot;([\s\S]*?)&quot;/);
  if (!m) return null;
  const username = decodeHtmlEntities((m[1] || '').replace(/^\d[\d,]* likes?, \d[\d,]* comments? - /, '').trim());
  const caption = decodeHtmlEntities((m[2] || '').trim());
  if (!username || !caption) return null;
  return {
    username,
    caption
  };
}
async function fetchMeta(shortcode) {
  if (!shortcode || typeof shortcode !== 'string' || !/^[A-Za-z0-9_-]{5,30}$/.test(shortcode)) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const csrf = crypto.randomBytes(12).toString('hex');
      const igDid = crypto.randomUUID();
      const html = await fetchPage(shortcode, csrf, igDid);
      if (!html) continue;
      const meta = extractMeta(html);
      const avatar = extractAvatar(html, {
        username: meta ? meta.username : ''
      });
      if (!meta && !avatar) continue;
      return {
        username: meta ? meta.username : '',
        caption: meta ? meta.caption : '',
        avatar
      };
    } catch {}
  }
  return null;
}
module.exports = {
  extractAvatar,
  fetchAvatar,
  extractMeta,
  fetchMeta
};
