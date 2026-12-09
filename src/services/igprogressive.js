const https = require('node:https');
const zlib = require('node:zlib');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
const APP_ID = '936619743392459';
const DOC_ID = '27130156389949648';
const TABLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const STEP_TIMEOUT_MS = 10000;
function shortcodeToPk(shortcode) {
  let n = 0n;
  for (const ch of String(shortcode)) {
    const idx = TABLE.indexOf(ch);
    if (idx < 0) return '';
    n = n * 64n + BigInt(idx);
  }
  return n.toString();
}
function extractProgressive(html) {
  if (!html || typeof html !== 'string') return null;
  const m = html.match(/"video_versions":\[\{"type":\d+,"url":"((?:[^"\\]|\\.)*)"/);
  if (!m) return null;
  let url;
  try {
    url = JSON.parse(`"${m[1]}"`);
  } catch {
    url = m[1].replace(/\\\//g, '/');
  }
  if (typeof url !== 'string' || !url.startsWith('https://') || !url.includes('.mp4')) return null;
  const rest = html.slice(m.index + m[0].length, m.index + m[0].length + 120);
  const w = rest.match(/"width":(\d+)/);
  const h = rest.match(/"height":(\d+)/);
  return {
    url,
    hasAudio: /"has_audio":true/.test(html),
    width: w ? Number(w[1]) : null,
    height: h ? Number(h[1]) : null
  };
}
class CookieJar {
  constructor() {
    this.map = new Map();
  }
  store(res) {
    const raw = res.headers['set-cookie'] || [];
    for (const c of raw) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header() {
    return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}
function request({
  method = 'GET',
  path,
  headers = {},
  body = null,
  jar
}) {
  return new Promise(resolve => {
    const req = https.request({
      hostname: 'www.instagram.com',
      path,
      method,
      timeout: STEP_TIMEOUT_MS,
      headers: {
        ...headers,
        Cookie: jar.header()
      }
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        jar.store(res);
        let buf = Buffer.concat(chunks);
        try {
          const enc = res.headers['content-encoding'];
          if (enc === 'gzip') buf = zlib.gunzipSync(buf);else if (enc === 'br') buf = zlib.brotliDecompressSync(buf);else if (enc === 'deflate') buf = zlib.inflateSync(buf);
        } catch {
          return resolve({
            status: res.statusCode,
            body: ''
          });
        }
        resolve({
          status: res.statusCode,
          body: buf.toString('utf8')
        });
      });
      res.on('error', () => resolve({
        status: 0,
        body: ''
      }));
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({
        status: 0,
        body: ''
      });
    });
    req.on('error', () => resolve({
      status: 0,
      body: ''
    }));
    if (body) req.write(body);
    req.end();
  });
}
async function fetchProgressiveUrl(shortcode) {
  if (!shortcode || typeof shortcode !== 'string' || !/^[A-Za-z0-9_-]{5,30}$/.test(shortcode)) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 1500));
    const found = await fetchProgressiveOnce(shortcode);
    if (found) return found;
  }
  return null;
}
async function fetchProgressiveOnce(shortcode) {
  try {
    const jar = new CookieJar();
    const pageHeaders = {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Mode': 'navigate',
      'Accept-Encoding': 'gzip, deflate, br'
    };
    const r1 = await request({
      path: '/',
      headers: pageHeaders,
      jar
    });
    if (r1.status !== 200) return null;
    const lsd = (r1.body.match(/\["LSD",\[\],\{"token":"([^"]+)"/) || [])[1] || '';
    const csrf = jar.map.get('csrftoken') || '';
    if (!lsd) return null;
    const pk = shortcodeToPk(shortcode);
    if (!pk) return null;
    const r2 = await request({
      path: `/api/v1/web/get_ruling_for_content/?content_type=MEDIA&target_id=${pk}`,
      headers: {
        'User-Agent': UA,
        'X-IG-App-ID': APP_ID,
        'X-ASBD-ID': '359341',
        'X-IG-WWW-Claim': '0',
        'Origin': 'https://www.instagram.com',
        'Accept': '*/*'
      },
      jar
    });
    if (r2.status !== 200) return null;
    const body = new URLSearchParams({
      lsd,
      fb_api_caller_class: 'RelayModern',
      fb_api_req_friendly_name: 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
      server_timestamps: 'true',
      variables: JSON.stringify({
        media_id: pk
      }),
      doc_id: DOC_ID
    }).toString();
    await request({
      method: 'POST',
      path: '/api/graphql',
      body,
      headers: {
        'User-Agent': UA,
        'X-IG-App-ID': APP_ID,
        'X-ASBD-ID': '359341',
        'X-IG-WWW-Claim': '0',
        'Origin': 'https://www.instagram.com',
        'Accept': '*/*',
        'X-FB-Friendly-Name': 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
        'X-FB-LSD': lsd,
        'X-CSRFToken': csrf,
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': `https://www.instagram.com/reel/${shortcode}/`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(Buffer.byteLength(body))
      },
      jar
    });
    const r4 = await request({
      path: `/p/${shortcode}/`,
      headers: pageHeaders,
      jar
    });
    if (r4.status !== 200) return null;
    const ex = extractProgressive(r4.body);
    return ex;
  } catch {
    return null;
  }
}
module.exports = {
  shortcodeToPk,
  extractProgressive,
  fetchProgressiveUrl
};
