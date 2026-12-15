const config = require('../../config');
const { UpstreamError } = require('./upstream');

// SnapSave (snapsave.app) — free, no key. POSTs a public URL and returns an
// obfuscated JS payload; the payload is decoded with the same algorithm the
// open-source snapsave-media-downloader library uses, then the resulting
// HTML is parsed for direct download links (d.rapidcdn.app).
// Used for: Instagram profile posts/reels/stories (by username) and as an
// extra Facebook fallback. Single Instagram post/reel links come back with
// an empty href on SnapSave's side, so single-post IG still uses the
// existing upstreams (VideoDropper / Snapgram / yt-dlp / instapdown).
const ACTION_URL = 'https://snapsave.app/action.php?lang=en';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function decodeSnapApp(args) {
  const [h, , n, t, e] = args;
  const tNum = Number(t);
  const eNum = Number(e);
  function decode(d, e2, f) {
    const g = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/'.split('');
    const hArr = g.slice(0, e2);
    const iArr = g.slice(0, f);
    const j = d.split('').reverse().reduce((a, b, c) => {
      const idx = hArr.indexOf(b);
      if (idx !== -1) return a + idx * (Math.pow(e2, c));
      return a;
    }, 0);
    let k = '';
    let jj = j;
    while (jj > 0) {
      k = iArr[jj % f] + k;
      jj = Math.floor(jj / f);
    }
    return k || '0';
  }
  let result = '';
  for (let i = 0, len = h.length; i < len;) {
    let s = '';
    while (i < len && h[i] !== n[eNum]) {
      s += h[i];
      i++;
    }
    i++;
    for (let j = 0; j < n.length; j++) s = s.replace(new RegExp(n[j], 'g'), j.toString());
    result += String.fromCharCode(Number(decode(s, eNum, 10)) - tNum);
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(result.split('').map(c => c.charCodeAt(0))));
  } catch {
    return result;
  }
}

function getEncodedSnapApp(data) {
  const part = data.split('decodeURIComponent(escape(r))}(')[1];
  if (!part) throw new UpstreamError(502, 'SnapSave returned an unexpected page.');
  return part.split('))')[0].split(',').map(v => v.replace(/"/g, '').trim());
}

function getDecodedSnapSave(data) {
  const err = data && data.split('document.querySelector("#alert").innerHTML = "')[1];
  const msg = err && err.split('";')[0].trim();
  if (msg) throw new UpstreamError(502, msg);
  const part = data.split('getElementById("download-section").innerHTML = "')[1];
  if (!part) throw new UpstreamError(502, 'SnapSave could not read this link.');
  return part.split('"; document.getElementById("inputData").remove(); ')[0].replace(/\\(\\)?/g, '');
}

function decryptSnapSave(data) {
  return getDecodedSnapSave(decodeSnapApp(getEncodedSnapApp(data)));
}

async function fetchDecrypted(url) {
  // Raw fetch, not upstreamFetch: upstreamFetch JSON-stringifies the body,
  // which breaks form-encoded posts (x2twitter does the same).
  const form = new URLSearchParams();
  form.append('url', url);
  let res;
  try {
    res = await fetch(ACTION_URL, {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://snapsave.app',
        Referer: 'https://snapsave.app/'
      },
      body: form.toString(),
      signal: AbortSignal.timeout(config.upstreamTimeoutMs)
    });
  } catch (err) {
    if (err && err.name === 'TimeoutError') throw new UpstreamError(504, 'SnapSave timed out.');
    throw new UpstreamError(502, 'SnapSave is unreachable.');
  }
  if (!res.ok) throw new UpstreamError(502, 'SnapSave failed.');
  const raw = await res.text();
  return decryptSnapSave(raw);
}

// Parse the decrypted HTML into download items.
// Profile/reels/stories pages render one .download-items block per post:
// an <img> thumbnail, an icon (icon-dlvideo / icon-dlimage) and a download
// <a>. Items are paired by document order.
function extractItems(html) {
  const items = [];
  const thumbs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);
  const icons = [...html.matchAll(/icon-(dlvideo|dlimage)/g)].map(m => m[1]);
  const links = [...html.matchAll(/href="(https:\/\/d\.rapidcdn\.app\/v2\?token=[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
  // Table layout (some Facebook / single-post results): rows with a
  // resolution cell and a download link in the third cell.
  if (!links.length && /<table class="table"/.test(html)) {
    for (const row of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(m => m[1]);
      if (cells.length < 3) continue;
      const label = cells[0].replace(/<[^>]+>/g, '').trim();
      let href = (cells[2].match(/href="([^"]+)"/) || [])[1] || '';
      const onclick = (cells[2].match(/onclick="([^"]+)"/) || [])[1] || '';
      if (!href && /get_progressApi/.test(onclick)) {
        const p = /get_progressApi\('(.*?)'\)/.exec(onclick);
        if (p) href = 'https://snapsave.app' + p[1];
      }
      if (href) items.push({ url: href.replace(/&amp;/g, '&'), thumbnail: '', type: /image|photo/i.test(label) ? 'image' : 'video', label: label || 'Download' });
    }
    return items;
  }
  links.forEach((url, i) => {
    const type = icons[i] === 'dlimage' ? 'image' : 'video';
    items.push({
      url,
      thumbnail: thumbs[i] || '',
      type,
      label: type === 'image' ? 'Download photo' : 'Download video'
    });
  });
  return items;
}

function cleanUsername(input) {
  let u = String(input || '').trim();
  u = u.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '');
  u = u.split(/[/?#]/)[0].trim();
  return u;
}

function isValidUsername(u) {
  return /^[A-Za-z0-9._]{1,30}$/.test(u);
}

async function profile(username, kind = 'posts') {
  const user = cleanUsername(username);
  if (!isValidUsername(user)) throw new UpstreamError(400, 'Enter a valid Instagram username.');
  let url;
  if (kind === 'reels') url = `https://www.instagram.com/${user}/reels/`;
  else if (kind === 'stories') url = `https://www.instagram.com/stories/${user}/`;
  else url = `https://www.instagram.com/${user}/`;
  const html = await fetchDecrypted(url);
  const items = extractItems(html);
  if (!items.length) {
    throw new UpstreamError(502, kind === 'stories'
      ? 'No stories found for this user right now.'
      : 'No posts found for this user. The profile may be private.');
  }
  return { username: user, kind, count: items.length, items };
}

// Single public URL (Facebook video / Instagram post) -> first direct link.
async function resolve(url) {
  const html = await fetchDecrypted(url);
  const items = extractItems(html);
  if (!items.length) throw new UpstreamError(502, 'SnapSave could not read this video.');
  return items;
}

module.exports = {
  decryptSnapSave,
  fetchDecrypted,
  extractItems,
  cleanUsername,
  isValidUsername,
  profile,
  resolve
};
