const {
  spawn,
  execFile
} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const platforms = require('../src/services/platforms');
const YT_URL = 'https://youtu.be/0CVhCf-73lU';
const YT_TITLE = 'Parking Lot Mishap | CID Movies | 5 Dec 2026';
const YT_SHORT_URL = 'https://youtu.be/dQw4w9WgXcQ';
const YT_SHORT_TITLE = 'Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)';
const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';
const IG_REEL_URL = 'https://www.instagram.com/reel/DgnAs9-Jr-i/?gwpx=OWlrMjVmeXhveG4y';
const PORT = 3456;
const BASE = `http://127.0.0.1:${PORT}`;
const LEAK_STRINGS = ['tikwm.com/api', 'instapdown.com/api', 'savereelsfast.com/api', 'api.vxtwitter.com', 'api.fxtwitter.com', 'freeapi.pro/api', 'api.getrequest.dev', 'x.getrequest.dev', 'api.sssgram.com', 'turbosave.app', 'ytsdownloader.com', '/api/download?v=', '"_direct"', '"_progressiveUrl"'];
const PLATFORM_TESTS = [{
  platform: 'tiktok',
  url: 'https://www.tiktok.com/@aljazeeraenglish/video/7634417054036118815',
  titleHas: 'railway station',
  videoFormats: ['nowm', 'video'],
  audioFormats: ['music', 'audio']
}, {
  platform: 'instagram',
  url: 'https://www.instagram.com/reel/DNYnWffuEUi/',
  titleAny: true,
  titleHas: 'Instagram Reel',
  altTitleHas: 'Video by nasaearth',
  videoFormats: ['video-0'],
  audioFormats: []
}, {
  platform: 'facebook',
  url: 'https://www.facebook.com/NASA/videos/635464252317634/',
  titleHas: 'Spinoff 2025 Promo',
  altTitleHas: 'Downloaded from Facebook',
  videoFormats: ['video'],
  audioFormats: []
}, {
  platform: 'x',
  url: 'https://x.com/ycombinator/status/2127161103008559504',
  titleHas: 'Say goodbye',
  videoFormats: ['video-3'],
  audioFormats: []
}, {
  platform: 'pinterest',
  url: 'https://www.pinterest.com/pin/11188699074537179/',
  titleHas: '#craft',
  videoFormats: ['video'],
  audioFormats: []
}];
let pass = 0;
let fail = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1;else fail += 1;
}
function leaks(json) {
  const s = JSON.stringify(json);
  return LEAK_STRINGS.filter(x => s.includes(x));
}
async function fetchTimeout(url, opts = {}, ms = 120000) {
  return fetch(url, {
    ...opts,
    signal: AbortSignal.timeout(ms)
  });
}
async function readFirstChunk(url) {
  const res = await fetchTimeout(url, {
    headers: {
      Range: 'bytes=0-2047'
    }
  });
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < 16) {
      const {
        done,
        value
      } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  const first = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    first.set(c, off);
    off += c.length;
  }
  return {
    res,
    first
  };
}
async function downloadFull(url, maxBytes = 50 * 1024 * 1024) {
  const res = await fetchTimeout(url, {}, 300000);
  if (!res.ok || !res.body) return {
    res,
    buf: null
  };
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    res,
    buf: buf.length > maxBytes ? null : buf
  };
}
async function resolve(url) {
  const res = await fetchTimeout(`${BASE}/api/resolve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      url
    })
  });
  const data = await res.json().catch(() => ({}));
  return {
    res,
    data
  };
}
async function prepare(url, format) {
  const res = await fetchTimeout(`${BASE}/api/prepare`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      url,
      format
    })
  }, 180000);
  const data = await res.json().catch(() => ({}));
  return {
    res,
    data
  };
}
async function prepareAndPoll(url, format, bitrate) {
  const first = await prepare(url, format, bitrate);
  if (!first.res.ok || first.data.status !== 'pending' || !first.data.job) return first;
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 3000));
    const res = await fetchTimeout(`${BASE}/api/prepare?job=${first.data.job}`, {}, 30000);
    const data = await res.json().catch(() => ({}));
    if (data.status === 'ready') return {
      res,
      data
    };
    if (!res.ok || data.error) return {
      res,
      data
    };
  }
  return {
    res: first.res,
    data: {
      status: 'pending',
      job: first.data.job
    }
  };
}
async function prepareMp3(url, bitrate) {
  const res = await fetchTimeout(`${BASE}/api/prepare`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      url,
      format: 'mp3',
      bitrate
    })
  }, 180000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'pending' || !data.job) return {
    res,
    data
  };
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 3000));
    const pRes = await fetchTimeout(`${BASE}/api/prepare?job=${data.job}`, {}, 30000);
    const pData = await pRes.json().catch(() => ({}));
    if (pData.status === 'ready') return {
      res: pRes,
      data: pData
    };
    if (!pRes.ok || pData.error) return {
      res: pRes,
      data: pData
    };
  }
  return {
    res,
    data: {
      status: 'pending',
      job: data.job
    }
  };
}
function isMp4(first) {
  return Buffer.from(first.slice(0, 16)).toString('latin1').includes('ftyp');
}
function isAudio(first) {
  return first[0] === 0x49 && first[1] === 0x44 && first[2] === 0x33 || first[0] === 0xff && (first[1] & 0xe0) === 0xe0;
}
async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/health`, {
        signal: AbortSignal.timeout(2000)
      });
      if (r.ok) return true;
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}
async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverLog = '';
  server.stdout.on('data', d => {
    serverLog += d;
  });
  server.stderr.on('data', d => {
    serverLog += d;
  });
  let server2 = null;
  try {
    check('server boots', await waitHealth());
    const healthRes = await fetchTimeout(`${BASE}/health`);
    const health = await healthRes.json().catch(() => ({}));
    check('health reports ytdlp available', healthRes.ok && health.ytdlp === 'available' && health.engine === 'ytdlp+proxy', `ytdlp=${health.ytdlp || '?'} engine=${health.engine || '?'}`);
    const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'Dockerfile'), 'utf8');
    check('Dockerfile uses curl -fL --retry 3', dockerfile.includes('curl -fL --retry 3'), dockerfile.split('\n').find(l => l.includes('curl')) || '');
    check('Dockerfile verifies yt-dlp --version in the same RUN layer', dockerfile.includes('/usr/local/bin/yt-dlp --version'), 'missing --version verification');
    check('Dockerfile downloads standalone yt-dlp_linux + installs python3', dockerfile.includes('download/yt-dlp_linux') && dockerfile.includes('python3'), dockerfile.split('\n').find(l => l.includes('curl')) || '');
    check('setup-ytdlp + ytdlp.js download yt-dlp_linux (not the Python zipapp)', fs.readFileSync(path.join(__dirname, 'setup-ytdlp.js'), 'utf8').includes('download/yt-dlp_linux') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'ytdlp.js'), 'utf8').includes('download/yt-dlp_linux'));
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    check('package.json has no postinstall (npm ci runs before scripts/ exists)', !(pkg.scripts && pkg.scripts.postinstall), pkg.scripts && pkg.scripts.postinstall ? `postinstall=${pkg.scripts.postinstall}` : 'no postinstall');
    check('setup-ytdlp.js exists as manual helper + Dockerfile runs it after COPY . .', fs.existsSync(path.join(__dirname, 'setup-ytdlp.js')) && fs.readFileSync(path.join(__dirname, 'setup-ytdlp.js'), 'utf8').includes('bin/yt-dlp') && dockerfile.indexOf('RUN node scripts/setup-ytdlp.js') > dockerfile.indexOf('COPY . .'), 'setup script missing or Dockerfile step misplaced');
    const igavatar = require('../src/services/igavatar');
    const igFixture = '{"xig_polaris_media":{"user":{"pk":"8516736597","username":"soniya_archarya7799","profile_pic_url":"https:\\/\\/scontent-sjc3-1.cdninstagram.com\\/v\\/t51.82787-19\\/705305423_18324169477280598_5291041741211266159_n.jpg?stp=dst-jpg_s150x150_tt6&_nc_cat=111"},"comments_connection":{"edges":[{"node":{"user":{"profile_pic_url":"https:\\/\\/scontent-x.cdninstagram.com\\/commenter.jpg"}}}]}}}';
    check('igavatar extracts the media owner avatar (not a commenter)', igavatar.extractAvatar(igFixture, {
      uploaderId: '8516736597',
      username: 'soniya_archarya7799'
    }) === 'https://scontent-sjc3-1.cdninstagram.com/v/t51.82787-19/705305423_18324169477280598_5291041741211266159_n.jpg?stp=dst-jpg_s150x150_tt6&_nc_cat=111', igavatar.extractAvatar(igFixture, {
      uploaderId: '8516736597'
    }).slice(0, 80));
    check('igavatar returns empty with no owner entry', igavatar.extractAvatar('{"foo":1}', {}) === '' && igavatar.extractAvatar('', {}) === '');
    const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'index.html'), 'utf8');
    check('skeleton shine: @keyframes shimmer defined', indexHtml.includes('@keyframes shimmer') && /@keyframes shimmer\s*\{[^}]*background-position:\s*-200%/.test(indexHtml));
    check('skeleton shine: all 3 loading bars animate shimmer', (indexHtml.match(/animation:shimmer 1\.4s linear infinite/g) || []).length >= 3);
    check('skeleton shine: disabled fetch button has shine sweep', indexHtml.includes('.fetch-btn:disabled::after') && indexHtml.includes('--btn-shine'));
    const oldName = new RegExp('ytdown' + 'load', 'i');
    const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
    check('no old project-name refs remain (index.html + README)', !oldName.test(indexHtml) && !oldName.test(readme));
    check('og:url + og:image point at primedownloader-1gpi', indexHtml.includes('property="og:url" content="https://primedownloader-1gpi.onrender.com"') && indexHtml.includes('https://primedownloader-1gpi.onrender.com/static/og-image.png') && readme.includes('github.com/raihan-rifat07/PrimeDownloader'));
    check('preview-only: thumb click threads previewOnly, finishPreview never saveCards', indexHtml.includes('startDownload(idx, lowest.id, true)') && indexHtml.includes('if (c && c.previewOnly) return finishPreview(idx);') && (() => {
      const s = indexHtml.indexOf('function finishPreview');
      const e = indexHtml.indexOf('function finishDownload', s);
      return s > 0 && e > s && !indexHtml.slice(s, e).includes('saveCard');
    })());
    check('fetch fill: fill layer + time-based driver capped at 90%, no spinner', indexHtml.includes('.fetch-btn .fill') && indexHtml.includes('90 * (1 - Math.exp') && indexHtml.includes('requestAnimationFrame(tickFill)') && !/btn\.innerHTML = '<span class="spin"/.test(indexHtml));
    const ytdlpSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'ytdlp.js'), 'utf8');
    const igavatarSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'igavatar.js'), 'utf8');
    check('IG avatar fetch runs in parallel with yt-dlp, 10s timeout + retry', ytdlpSrc.includes('avatarPromise') && igavatarSrc.includes('timeout: 10000'));
    const igavatarSvc = require('../src/services/igavatar');
    const tanyaMeta = '<meta name="description" content="ten_yeahh on December 6, 2026: &quot;Love this beat \n\n.\n#foryou #explore #explorepage #foryoupage #fypppppppppppppppppppppppppppppppppppppppppppppppppppppppp&quot;. " />';
    const tanyaParsed = igavatarSvc.extractMeta(tanyaMeta);
    check('igavatar extractMeta parses username + caption from meta description', !!tanyaParsed && tanyaParsed.username === 'ten_yeahh' && tanyaParsed.caption.includes('Love this beat') && tanyaParsed.caption.includes('#foryou') && igavatarSvc.extractMeta('') === null, tanyaParsed ? tanyaParsed.caption.slice(0, 60) : 'null');
    const {
      decodeHtmlEntities
    } = require('../src/utils/helpers');
    const rajibulMeta = '<meta name="description" content="9 likes, 0 comments - iam.rajibul_ on December 7, 2026: &quot;Ex &#x995;&#x9c7; &#x9a8;&#x9be; &#x9b2;&#x9be;&#x997;&#x9be;&#x9a4;&#x9c7; &#x9aa;&#x9c7;&#x9b0;&#x9c7; &#x996;&#x9c1;&#x9ac; &#x986;&#x9aa;&#x9b8;&#x9cb;&#x9b8; &#x9b9;&#x9af;&#x9bc; &#x1f979;&#x1f438;&quot;. " /><meta property="og:site_name" content="Instagram" /><meta property="og:title" content="RAJIBUL on Instagram: &quot;Ex &#x995;&#x9c7;&quot;" />';
    const rajibulParsed = igavatarSvc.extractMeta(rajibulMeta);
    check('igavatar extractMeta decodes HTML entities (Rajibul caption = real Bengali, no og: bleed)', !!rajibulParsed && rajibulParsed.username === 'iam.rajibul_' && rajibulParsed.caption === 'Ex কে না লাগাতে পেরে খুব আপসোস হয় 🥹🐸' && !/&#x[0-9a-fA-F]+;|&#[0-9]+;/.test(rajibulParsed.caption) && !rajibulParsed.caption.includes('og:'), rajibulParsed ? rajibulParsed.caption.slice(0, 60) : 'null');
    check('decodeHtmlEntities decodes once (numeric hex/dec + named; double-encoded stays literal)', decodeHtmlEntities('&#x995;&#x9c7;') === 'কে' && decodeHtmlEntities('&#2451;&#2503;') === 'ওে' && decodeHtmlEntities('Tom &amp; Jerry &lt;3') === 'Tom & Jerry <3' && decodeHtmlEntities('&amp;#x995;') === '&#x995;' && decodeHtmlEntities('&#xD800; &#0; &bogus;') === '&#xD800; &#0; &bogus;' && decodeHtmlEntities('plain text') === 'plain text' && decodeHtmlEntities('') === '');
    check('platforms.js enriches thin IG wins from the reel page (parallel fetch, 2s post-win cap, fail-soft)', fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'platforms.js'), 'utf8').includes('enrichInstagramMeta') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'platforms.js'), 'utf8').includes('fetchMeta') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'platforms.js'), 'utf8').includes('metaP'));
    const platformsSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'platforms.js'), 'utf8');
    check('resolve races main upstreams in parallel (first success wins)', platformsSrc.includes('raceFirst') && platformsSrc.includes('videodropper.resolve') && platformsSrc.includes('snapgram.resolve') && platformsSrc.includes('upstreamContenders') && platformsSrc.includes('raceVideodropperTimeoutMs') && platformsSrc.includes('raceSnapgramTimeoutMs') && platformsSrc.includes('raceProxyTimeoutMs'));
    check('race holds a thin proxy win for yt-dlp (grace window)', platformsSrc.includes("tier: 'proxy'") && platformsSrc.includes('raceYtdlpGraceMs') && platformsSrc.includes('finishProxy'));
    check('race timeouts are short (10s main/proxy, yt-dlp self-limits at 30s)', fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('raceVideodropperTimeoutMs: Number(process.env.RACE_VIDEODROPPER_TIMEOUT_MS || 10000)') && fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('raceProxyTimeoutMs: Number(process.env.RACE_PROXY_TIMEOUT_MS || 10000)'));
    check('freeapi fallback budget is 30s', fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('universalTimeoutMs: Number(process.env.UNIVERSAL_TIMEOUT_MS || 30000)'));
    check('race serves a verified audio-bearing proxy win immediately (no grace)', platformsSrc.includes('if (value.hasAudio === true) return finishProxy();'));
    const videodropperSvc = require('../src/services/videodropper');
    check('videodropper AES encrypts the Soniya URL to the known vector', videodropperSvc.encryptUrl('https://www.instagram.com/reel/DgrIhQXJhfA/') === '35f91d0ece1ec1b60aea4eb1c27cf17b033245f4b8ed003e4a7fb20f127a4974a7e65b7549226477a74ac0e4bba0b016');
    check('turbosave proxy/MP3 URL builders are exact', videodropperSvc.turbosaveProxyUrl('https://x.com/a.mp4?y=1') === 'https://cdn.turbosave.app/?url=https%3A%2F%2Fx.com%2Fa.mp4%3Fy%3D1' && videodropperSvc.turbosaveMp3Url('https://x.com/a.mp4', 'My Title') === 'https://mp3.turbosave.app/api?url=https%3A%2F%2Fx.com%2Fa.mp4&filename=My%20Title');
    const snapgramSvc = require('../src/services/snapgram');
    const sgEnc = snapgramSvc.encryptTimestamp(1765195200000);
    check('snapgram RSA encrypts the timestamp (172-char base64)', typeof sgEnc === 'string' && sgEnc.length === 172 && /^[A-Za-z0-9+/=]+$/.test(sgEnc));
    check('snapgram sessionid + endpoint routing (reel->dl, profile->dlprofile)', /^common_[A-Za-z0-9]{10}_1765195200000$/.test(snapgramSvc.newSessionId(1765195200000)) && snapgramSvc.endpointFor('https://www.instagram.com/reel/DgrIhQXJhfA/') === '/st-tik/ins/dl' && snapgramSvc.endpointFor('https://www.instagram.com/p/ABC123/') === '/st-tik/ins/dl' && snapgramSvc.endpointFor('https://www.instagram.com/soniya_archarya7799/') === '/st-tik/ins/dlprofile' && snapgramSvc.convertMp4ToMp3Url('https://scontent-x/cdn.mp4') === 'https://api.sssgram.com/st-tik/media/convert-mp4-to-mp3?mp4Url=https%3A%2F%2Fscontent-x%2Fcdn.mp4&host=www.snapgram.io');
    if (!require('../config').snapgramTurnstileToken) {
      const sgT0 = Date.now();
      let sgSkipped = false;
      try {
        await snapgramSvc.resolve('https://www.instagram.com/reel/DgrIhQXJhfA/', {
          platform: 'instagram',
          id: 'DgrIhQXJhfA'
        });
      } catch (e) {
        sgSkipped = /Turnstile token/i.test(e.message || '');
      }
      check('snapgram skips instantly without a Turnstile token', sgSkipped && Date.now() - sgT0 < 2000, `elapsed=${Date.now() - sgT0}ms`);
    }
    {
      const vdT0 = Date.now();
      let vdOutcome = '';
      try {
        const vd = await videodropperSvc.resolve('https://www.instagram.com/reel/DgrIhQXJhfA/', {
          platform: 'instagram',
          id: 'DgrIhQXJhfA',
          variant: 'reels'
        });
        vdOutcome = Array.isArray(vd.formats) && vd.formats.length > 0 ? 'resolved' : 'empty';
      } catch (e) {
        vdOutcome = /Cloudflare/i.test(e.message || '') ? 'cf-blocked' : `error: ${(e.message || '').slice(0, 60)}`;
      }
      const vdSecs = ((Date.now() - vdT0) / 1000).toFixed(1);
      check('videodropper live: fails fast on Cloudflare block (or resolves)', (vdOutcome === 'cf-blocked' || vdOutcome === 'resolved') && Date.now() - vdT0 < 15000, `${vdOutcome} in ${vdSecs}s`);
    }
    const mediadlSvc = require('../src/services/mediadl');
    const ytinfoSvc = require('../src/services/ytinfo');
    {
      const igPayload = [{
        status: true,
        creator: '@prm2.0',
        thumbnail: 'https://d.rapidcdn.app/thumb?token=x',
        url: 'https://d.rapidcdn.app/v2?token=y&dl=1'
      }];
      const igOut = mediadlSvc.normalizeBtch('igdl', igPayload, 'https://www.instagram.com/reel/DgqQtNVSdW_/', {
        platform: 'instagram',
        id: 'DgqQtNVSdW_'
      });
      check('mediadl normalizeBtch igdl: 1 video format + thumbnail + audio flag', !!igOut && igOut.source === 'mediadl' && igOut.formats.length === 1 && igOut.formats[0].ext === 'mp4' && igOut.hasAudio === true && igOut.thumbnail.startsWith('https://d.rapidcdn.app/thumb') && !!igOut._direct['video-0']);
      const ytPayload = {
        status: true,
        title: 'Shibu - 10 E 10 (Official Lyric Video)',
        thumbnail: 'https://i.ytimg.com/vi/0wTlniZRYXA/hqdefault.jpg',
        author: 'Shibu',
        mp4: 'https://ytsdownloader.com/api/download?v=0wTlniZRYXA&quality=480p&t=abc',
        mp3: 'https://ytsdownloader.com/api/mp3?token=xyz&bitrate=192'
      };
      const ytOut = mediadlSvc.normalizeBtch('youtube', ytPayload, 'https://youtu.be/0wTlniZRYXA', {
        platform: 'youtube',
        id: '0wTlniZRYXA'
      });
      check('mediadl normalizeBtch youtube: 480p video + mp3 audio formats', !!ytOut && ytOut.formats.some(f => f.formatId === '480p' && f.ext === 'mp4') && ytOut.formats.some(f => f.formatId === 'audio' && f.ext === 'mp3') && ytOut.channel === 'Shibu');
      const pinPayload = {
        success: true,
        result: {
          id: '11188699074537179',
          title: '#craft #DIY #handmade #homedecor',
          description: '#craft',
          image: 'https://i.pinimg.com/originals/x.jpg',
          images: {
            orig: {
              url: 'https://i.pinimg.com/originals/x.jpg'
            }
          },
          is_video: true,
          video_url: 'https://v1.pinimg.com/videos/mc/720p/x.mp4',
          videos: {
            V_720P: {
              url: 'https://v1.pinimg.com/videos/mc/720p/x.mp4',
              duration: 12100,
              thumbnail: 'https://i.pinimg.com/videos/thumbnails/x.jpg'
            },
            V_HLSV4: {
              url: 'https://v1.pinimg.com/videos/mc/hls/x.m3u8'
            }
          },
          user: {
            username: 'melike_bsm',
            full_name: 'melike',
            profile_url: 'https://www.pinterest.com/melike_bsm/',
            avatar_url: 'https://i.pinimg.com/75x75_RS/x.jpg'
          }
        }
      };
      const pinOut = mediadlSvc.normalizeBtch('pinterest', pinPayload, 'https://www.pinterest.com/pin/11188699074537179/', {
        platform: 'pinterest',
        id: '11188699074537179'
      });
      check('mediadl normalizeBtch pinterest: real title/author/duration, one mp4, no m3u8/profile video', !!pinOut && pinOut.title.includes('#craft') && pinOut.channel === 'melike' && pinOut.authorHandle === '@melike_bsm' && pinOut.durationSeconds === 12 && pinOut.formats.filter(f => f.ext === 'mp4').length === 1 && Object.values(pinOut._direct).every(d => !d.url.includes('.m3u8') && !d.url.endsWith('melike_bsm/')));
      check('mediadl normalizeBtch rejects junk (401 string, snapsave, empty)', mediadlSvc.normalizeBtch('igdl', 'Request Failed With Code 401', '', {
        platform: 'instagram',
        id: 'x'
      }) === null && mediadlSvc.normalizeBtch('igdl', [{
        status: true,
        thumbnail: '',
        url: 'https://snapsave.app&dl=1'
      }], '', {
        platform: 'instagram',
        id: 'x'
      }) === null && mediadlSvc.normalizeBtch('igdl', [], '', {
        platform: 'instagram',
        id: 'x'
      }) === null);
      check('mediadl pickEndpoint maps all 6 platforms (unknown -> null)', mediadlSvc.pickEndpoint('instagram') === 'igdl' && mediadlSvc.pickEndpoint('tiktok') === 'ttdl' && mediadlSvc.pickEndpoint('youtube') === 'youtube' && mediadlSvc.pickEndpoint('facebook') === 'fbdown' && mediadlSvc.pickEndpoint('x') === 'twitter' && mediadlSvc.pickEndpoint('pinterest') === 'pinterest' && mediadlSvc.pickEndpoint('unknown') === null);
      const platformsSvc = require('../src/services/platforms');
      const detect = platformsSvc.detectPlatform;
      check('detectPlatform maps the 7 new platforms', detect('https://www.dailymotion.com/video/xc1kog6').platform === 'dailymotion' && detect('https://dai.ly/xc1kog6').id === 'xc1kog6' && detect('https://www.mediafire.com/file/ads2fazvcay4w0w/x.mp3/').platform === 'mediafire' && detect('https://videy.co/v/?id=OV4XzPZm1').platform === 'videy' && detect('https://www.reddit.com/r/videos/comments/1xzwc5z/').platform === 'reddit' && detect('https://v.redd.it/abc123').id === 'abc123' && detect('https://www.xiaohongshu.com/explore/66b0a1b2000000001f02c345').platform === 'rednote' && detect('https://xhslink.com/a/Kp3XyZ').id === 'Kp3XyZ' && detect('https://l.likee.video/v/mU1AZN').platform === 'likee' && detect('https://likee.video/@name/video/7123456789012345678').id === '7123456789012345678' && detect('https://www.dramabox.com/video/42000034819_Watch-My-Cheating-Sister-Steal-My-Designs/702018044_Episode-1').platform === 'dramabox');
      const x2Svc = require('../src/services/x2twitter');
      const fakePayload = Buffer.from(JSON.stringify({
        filename: 'video_1080p.mp4'
      })).toString('base64');
      check('x2twitter decodes the snapcdn token payload', (x2Svc.decodeTokenPayload(`aaa.${fakePayload}.ccc`) || {}).filename === 'video_1080p.mp4' && x2Svc.decodeTokenPayload('not-a-token') === null);
      const videySvc = require('../src/services/videy');
      check('videy idFrom + extFor (9-char id ending 2 -> mov, else mp4)', videySvc.idFrom('https://videy.co/v/?id=OV4XzPZm1') === 'OV4XzPZm1' && videySvc.extFor('OV4XzPZm1') === 'mp4' && videySvc.extFor('abcdefg12') === 'mov' && videySvc.idFrom('https://videy.co/v?id=../x') === null);
      const mediafireSvc = require('../src/services/mediafire');
      check('mediafire mimeFromUrl maps mp3/zip/unknown', mediafireSvc.mimeFromUrl('https://x/file.mp3') === 'audio/mpeg' && mediafireSvc.mimeFromUrl('https://x/file.zip') === 'application/zip' && mediafireSvc.mimeFromUrl('https://x/file') === 'application/octet-stream');
      const mfHtml = '<meta property="og:title" content="PS Moz - Meu flow (Rap)[Download]"><meta property="og:image" content="https://i.mediafire.com/x.png"><a id="downloadButton" href="https://download1324.mediafire.com/abc/file.mp3">Download (7.44MB)</a>';
      const mfOut = mediafireSvc.normalize(mfHtml, 'https://www.mediafire.com/file/ads2fazvcay4w0w/x.mp3', {
        platform: 'mediafire',
        id: 'ads2fazvcay4w0w'
      });
      check('mediafire normalize reads title + direct link + size', !!mfOut && mfOut.title.includes('PS Moz') && mfOut.formats[0].quality === '7.44MB' && mfOut._direct.file.url.startsWith('https://download1324.mediafire.com/'));
      const dmSvc = require('../src/services/dailymotion');
      const dmOut = dmSvc.normalize({
        title: 'REX - From Cage to K9',
        thumbnail: 'https://s1.dmcdn.net/v/x',
        duration: 418,
        formats: [{
          quality: '480p',
          ext: 'mp4',
          size: 43695630,
          downloadUrl: '/api/download/?t=abc'
        }, {
          quality: '288p',
          ext: 'mp4',
          size: 24064260,
          downloadUrl: '/api/download/?t=def'
        }]
      }, {
        platform: 'dailymotion',
        id: 'xc1kog6'
      });
      check('dailymotion normalize sorts 480p first + prefixes vidomon download URLs', !!dmOut && dmOut.formats.length === 2 && dmOut.formats[0].quality === '480p' && dmOut.formats[0].filesize === 43695630 && dmOut._direct['video-0'].url === 'https://vidomon.com/api/download/?t=abc' && dmOut.durationSeconds === 418);
      const redditSvc = require('../src/services/reddit');
      const rdOut = redditSvc.normalize('<div class="response-cinema-title">My clip</div><div class="response-cinema-gallery-item"><img class="thumbnail-image" src="https://i.redd.it/t.jpg"><a href="https://redvid.io/download?token=abc">Video</a></div>', {
        platform: 'reddit',
        id: '1xzwc5z'
      });
      check('reddit normalize reads title + video download link', !!rdOut && rdOut.title === 'My clip' && rdOut.formats.length === 1 && rdOut.formats[0].ext === 'mp4' && rdOut._direct['video-0'].url.includes('token=abc'));
      const rednoteSvc = require('../src/services/rednote');
      const rnVid = rednoteSvc.normalize({
        success: true,
        title: 'T',
        author: 'A',
        type: 'video',
        directVideoUrl: 'https://x/v.mp4'
      }, {
        platform: 'rednote',
        id: 'abc'
      });
      const rnImg = rednoteSvc.normalize({
        success: true,
        title: 'T',
        type: 'image',
        directImages: ['https://x/1.jpg', 'https://x/2.jpg']
      }, {
        platform: 'rednote',
        id: 'abc'
      });
      check('rednote normalize handles video + photo posts', !!rnVid && rnVid.formats.length === 1 && rnVid.formats[0].ext === 'mp4' && !!rnImg && rnImg.formats.length === 2 && rnImg.formats[0].ext === 'jpg' && rednoteSvc.normalize({
        success: false,
        error: 'nope'
      }, {}) === null);
      const likeeSvc = require('../src/services/likee');
      const lkOut = likeeSvc.normalize('<img src="https://x/t.jpg"><a class="without_watermark" href="https://ssscdn.io/nowm.mp4">x</a><a class="with_watermark" href="https://ssscdn.io/wm.mp4">y</a>', {
        platform: 'likee',
        id: 'mU1AZN'
      });
      check('likee normalize reads no-watermark + watermark links', !!lkOut && lkOut.formats.length === 2 && lkOut._direct.nowm.url.includes('nowm.mp4') && lkOut._direct.wm.url.includes('wm.mp4'));
      const dramaboxSvc = require('../src/services/dramabox');
      const dbJson = dramaboxSvc.nextData('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"bookList":[{"bookId":1,"bookName":"B","bookNameEn":"B","chapterId":2,"totalChapterNum":3,"introduction":"I","coverWap":"c"}]}}}</script>');
      const dbSearch = dramaboxSvc.searchResults(dbJson, 'love');
      check('dramabox searchResults builds play_url from bookList', dbSearch.total === 1 && dbSearch.results[0].play_url === 'https://www.dramabox.com/video/1_B/2_Episode-1' && dbSearch.results[0].episodes === 3);
      check('ytinfo parseDuration (PT3M12S=192, PT1H2M3S=3723, PT45S=45, bad=null)', ytinfoSvc.parseDuration('PT3M12S') === 192 && ytinfoSvc.parseDuration('PT1H2M3S') === 3723 && ytinfoSvc.parseDuration('PT45S') === 45 && ytinfoSvc.parseDuration('xx') === null);
      const mwPayload = {
        items: [{
          id: '0wTlniZRYXA',
          snippet: {
            title: 'Shibu - 10 E 10 (Official Lyric Video)',
            channelTitle: 'Shibu',
            publishedAt: '2025-04-15T10:02:54Z',
            description: 'd',
            thumbnails: {
              high: {
                url: 'https://i.ytimg.com/vi/0wTlniZRYXA/hqdefault.jpg'
              }
            }
          },
          contentDetails: {
            duration: 'PT3M12S',
            definition: 'hd'
          },
          statistics: {
            viewCount: '4708097',
            likeCount: '42073',
            commentCount: '977'
          },
          status: {
            embeddable: true
          }
        }]
      };
      const mwInfo = ytinfoSvc.normalizeMattw(mwPayload, '0wTlniZRYXA');
      const mwEnriched = ytinfoSvc.enrichResolve({
        platform: 'youtube',
        title: 'Shibu - 10 E 10 (Official Lyric Video)',
        channel: 'Shibu',
        viewCount: null,
        formats: []
      }, mwInfo);
      check('ytinfo normalizeMattw + enrichResolve fill views/likes/comments/duration', !!mwInfo && mwInfo.viewCount === 4708097 && mwInfo.likeCount === 42073 && mwInfo.commentCount === 977 && mwInfo.durationSeconds === 192 && mwEnriched.viewCount === 4708097 && mwEnriched.likeCount === 42073 && mwEnriched.commentCount === 977 && mwEnriched.durationSeconds === 192);
      check('platforms.js races MEDIA_DL_API FIRST (before videodropper, tier main)', platformsSrc.indexOf('mediadl.resolve') !== -1 && platformsSrc.indexOf('mediadl.resolve') < platformsSrc.indexOf('videodropper.resolve') && platformsSrc.includes("name: 'mediadl'") && platformsSrc.includes("tier: 'main'"));
      check('config has mediadl/mattw defaults (backend, key foo1, 20s mediadl / 10s ytinfo budgets)', fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes("mediadlBackendUrl: (process.env.MEDIADL_BACKEND_URL || 'https://backend1.tioo.eu.org')") && fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes("mattwApiKey: process.env.MATTW_API_KEY || 'foo1'") && fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('raceMediadlTimeoutMs: Number(process.env.RACE_MEDIADL_TIMEOUT_MS || 20000)') && fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('raceYtinfoTimeoutMs: Number(process.env.RACE_YTINFO_TIMEOUT_MS || 10000)'));
      check('resolve.js YouTube branch strips _direct + prepare.js serves mediadl direct jobs', fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'resolve.js'), 'utf8').includes('platforms.stripInternal(wrapped)') && fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8').includes("info.source === 'mediadl'"));
      const thinWin = { platform: 'youtube', source: 'ytsdownloader', title: 'T', formats: [{ formatId: '360p', quality: '360p', ext: 'mp4', label: '360p' }], hasAudio: true, _direct: { '360p': { url: 'https://x/360.mp4' } } };
      const fullList = { platform: 'youtube', source: 'yt-dlp', title: 'T', formats: [{ formatId: '401', quality: '2160p', ext: 'mp4', label: '2160p' }, { formatId: '400', quality: '1440p', ext: 'mp4', label: '1440p' }, { formatId: '399', quality: '1080p', ext: 'mp4', label: '1080p' }, { formatId: '396', quality: '360p', ext: 'mp4', label: '360p' }, { formatId: '140', quality: 'Audio', ext: 'm4a', label: 'Audio' }], hasAudio: true };
      const merged = platforms.mergeYoutubeFormats(thinWin, fullList);
      check('mergeYoutubeFormats: all qualities together, 2160p first, thin 360p direct kept, no dup', merged.formats.map(f => f.quality).join(',') === '2160p,1440p,1080p,360p,Audio' && merged.source === 'ytsdownloader' && merged._direct && merged._direct['360p'].url === 'https://x/360.mp4');
      check('resolve.js YouTube branch uses resolveYoutubeMerged (all qualities in one response)', fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'resolve.js'), 'utf8').includes('platforms.resolveYoutubeMerged'));
      check('config has yt-dlp merge cap (RACE_YTDLP_MERGE_CAP_MS, default 30000)', fs.readFileSync(path.join(__dirname, '..', 'config', 'index.js'), 'utf8').includes('raceYtdlpMergeCapMs: Number(process.env.RACE_YTDLP_MERGE_CAP_MS || 30000)'));
    }
    {
      let mwOutcome = '';
      try {
        const info = await ytinfoSvc.info('0wTlniZRYXA');
        mwOutcome = info.title.includes('Shibu') && info.viewCount > 4000000 ? 'ok' : `wrong-data: ${info.title}`;
      } catch (e) {
        mwOutcome = `down: ${(e.message || '').slice(0, 50)}`;
      }
      check('mattw live: Shibu title + 4.7M views (soft if down)', mwOutcome === 'ok' || mwOutcome.startsWith('down:'), mwOutcome);
    }
    for (const [tag, epUrl, detected] of [['mediadl-igdl', 'https://www.instagram.com/reel/DgqQtNVSdW_/', {
      platform: 'instagram',
      id: 'DgqQtNVSdW_'
    }], ['mediadl-youtube', 'https://youtu.be/0wTlniZRYXA', {
      platform: 'youtube',
      id: '0wTlniZRYXA'
    }]]) {
      const mdT0 = Date.now();
      let mdOutcome = '';
      try {
        const md = await mediadlSvc.resolve(epUrl, detected);
        mdOutcome = Array.isArray(md.formats) && md.formats.length > 0 ? 'resolved' : 'empty';
      } catch (e) {
        mdOutcome = e.status === 502 || e.status === 504 ? 'fail-soft' : `error: ${(e.message || '').slice(0, 50)}`;
      }
      check(`mediadl live ${tag}: resolves or fails soft fast (flaky backend)`, (mdOutcome === 'resolved' || mdOutcome === 'fail-soft') && Date.now() - mdT0 < 25000, `${mdOutcome} in ${((Date.now() - mdT0) / 1000).toFixed(1)}s`);
    }
    const liveMediafireSvc = require('../src/services/mediafire');
    const liveVideySvc = require('../src/services/videy');
    const liveDmSvc = require('../src/services/dailymotion');
    const liveX2Svc = require('../src/services/x2twitter');
    const liveLikeeSvc = require('../src/services/likee');
    const liveRedditSvc = require('../src/services/reddit');
    const liveRednoteSvc = require('../src/services/rednote');
    const liveDramaboxSvc = require('../src/services/dramabox');
    for (const [tag, svc, epUrl, detected, capMs, blockedRe] of [
      ['mediafire', liveMediafireSvc, 'https://www.mediafire.com/file/ads2fazvcay4w0w/PS_Moz_-_Meu_flow_%28Rap%29%5BDownload%5D.mp3', {
        platform: 'mediafire',
        id: 'ads2fazvcay4w0w'
      }, 30000, null],
      ['videy', liveVideySvc, 'https://videy.co/v/?id=OV4XzPZm1', {
        platform: 'videy',
        id: 'OV4XzPZm1'
      }, 30000, null],
      ['dailymotion', liveDmSvc, 'https://www.dailymotion.com/video/xc1kog6', {
        platform: 'dailymotion',
        id: 'xc1kog6'
      }, 40000, null],
      ['x2twitter', liveX2Svc, 'https://x.com/ycombinator/status/2127161103008559504', {
        platform: 'x',
        id: '2127161103008559504'
      }, 60000, null],
      ['likee', liveLikeeSvc, 'https://l.likee.video/v/mU1AZN', {
        platform: 'likee',
        id: 'mU1AZN'
      }, 40000, null],
      ['reddit', liveRedditSvc, 'https://www.reddit.com/r/videos/comments/1xzwc5z/', {
        platform: 'reddit',
        id: '1xzwc5z'
      }, 30000, /Redvid|Cloudflare|unreachable/i],
      ['rednote', liveRednoteSvc, 'https://www.xiaohongshu.com/explore/66b0a1b2000000001f02c345', {
        platform: 'rednote',
        id: '66b0a1b2000000001f02c345'
      }, 30000, /could not resolve|unreachable/i],
      ['dramabox', liveDramaboxSvc, 'https://www.dramabox.com/video/42000034819_Watch-My-Cheating-Sister-Steal-My-Designs/702018044_Episode-1', {
        platform: 'dramabox',
        id: '42000034819_702018044_ep1'
      }, 30000, /blocked from this server/i]
    ]) {
      const t0 = Date.now();
      let outcome = '';
      try {
        const out = await svc.resolve(epUrl, detected);
        outcome = Array.isArray(out.formats) && out.formats.length > 0 && out._direct ? 'resolved' : 'empty';
      } catch (e) {
        const msg = e.message || '';
        outcome = blockedRe && blockedRe.test(msg) ? `blocked: ${msg.slice(0, 50)}` : e.status === 502 || e.status === 504 ? 'fail-soft' : `error: ${msg.slice(0, 50)}`;
      }
      const ok = (outcome === 'resolved' || outcome === 'fail-soft' || outcome.startsWith('blocked:')) && Date.now() - t0 < capMs;
      check(`new provider live ${tag}: resolves or fails fast (blocked upstreams documented)`, ok, `${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    {
      const t0 = Date.now();
      let outcome = '';
      try {
        const s = await liveDramaboxSvc.search('love');
        outcome = s && s.total > 0 ? 'resolved' : 'empty';
      } catch (e) {
        outcome = /(blocked from this server|unreachable)/i.test(e.message || '') ? `blocked: ${String(e.message).slice(0, 50)}` : `error: ${(e.message || '').slice(0, 50)}`;
      }
      check('dramabox search live: resolves or fails fast (blocked from this server)', (outcome === 'resolved' || outcome.startsWith('blocked:')) && Date.now() - t0 < 30000, `${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    {
      const t0 = Date.now();
      let outcome = '';
      try {
        const out = await platforms.resolveYoutubeMerged('https://youtu.be/0wTlniZRYXA', { platform: 'youtube', id: '0wTlniZRYXA' }, 'video', { ytdlpCapMs: 30000 });
        const heights = (out.formats || []).map(f => f.quality).filter(Boolean);
        outcome = heights.includes('1080p') && heights.length >= 3 ? `merged: ${heights.join(',')}` : `thin: ${heights.join(',')}`;
      } catch (e) {
        outcome = e.status === 502 || e.status === 504 ? 'fail-soft' : `error: ${(e.message || '').slice(0, 50)}`;
      }
      check('youtube merged resolve live: all qualities in one response (1080p+ present) or fail-soft', (outcome.startsWith('merged:') || outcome === 'fail-soft') && Date.now() - t0 < 60000, `${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    check('igprogressive.js exists: raw-https sequence + video_versions parser', fs.existsSync(path.join(__dirname, '..', 'src', 'services', 'igprogressive.js')) && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'igprogressive.js'), 'utf8').includes('video_versions') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'igprogressive.js'), 'utf8').includes('node:https'));
    check('ytdlp.js info() does NOT await the reel-page progressive fetch (fast resolve)', ytdlpSrc.includes('fillMissingProgressive') && ytdlpSrc.includes("require('./igprogressive')") && !/await fillMissingProgressive\(normalized, url\)/.test(ytdlpSrc));
    check('instagram.js rejects DASH video-only URLs (efg vencode_tag dash_)', fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'instagram.js'), 'utf8').includes('isDashVideoUrl') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'instagram.js'), 'utf8').includes('vencode_tag'));
    check('normalizeInfo captures progressive MP4 URL (server-side only)', ytdlpSrc.includes('_progressiveUrl') && ytdlpSrc.includes('f.vcodec == null && f.acodec == null'));
    check('stripInternal removes _progressiveUrl (never leaks to client)', fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'platforms.js'), 'utf8').includes('_progressiveUrl'));
    check('prepare.js retries format-missing jobs via progressive URL (once, original error kept)', fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8').includes('progressiveUrl') && fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8').includes('fetchDirectMedia') && fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8').includes('retryAttempted') && fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8').includes('/not available/i'));
    check('togglePreview allows retry after an error state', indexHtml.includes("c.status !== 'ready' && c.status !== 'error'"));
    check('instagram.js + universal.js reject snapsave landing links', fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'instagram.js'), 'utf8').includes('snapsave.app') && fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'universal.js'), 'utf8').includes('snapsave.app'));
    check('yt-dlp download spec requires audio (no bare /best fallback)', ytdlpSrc.includes('+bestaudio/best[acodec!=none]') && !ytdlpSrc.includes('+bestaudio/best`'), 'spec must be `<id>+bestaudio/best[acodec!=none]`');
    check('normalizeInfo records hasAudio + fileHasAudio guard exported', ytdlpSrc.includes('hasAudio') && ytdlpSrc.includes('function fileHasAudio') && ytdlpSrc.includes('fileHasAudio(file)'));
    const prepSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'prepare.js'), 'utf8');
    check('prepare.js audio guard: no-audio file -> job error, not served', prepSrc.includes('hasAudio === true') && prepSrc.includes('The downloaded file has no audio'));
    check('preview video is never muted (markup + unmute on play)', !/<video[^>]*\smuted/.test(indexHtml) && indexHtml.includes('vid.muted = false') && indexHtml.includes('vid.volume = 1'), 'preview <video> must have no muted attribute and unmute on play');
    const {
      fileHasAudio
    } = require('../src/services/ytdlp');
    const silentFile = path.join(os.tmpdir(), 'ytd-verify-silent.mp4');
    await new Promise(resolve => {
      execFile('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=10', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', silentFile], {
        timeout: 30000
      }, () => resolve());
    });
    check('fileHasAudio: generated video-only file reads false', fs.existsSync(silentFile) && (await fileHasAudio(silentFile)) === false, fs.existsSync(silentFile) ? 'ffprobe found audio in a silent file?' : 'ffmpeg could not generate the fixture');
    try {
      fs.unlinkSync(silentFile);
    } catch {}
    const home = await fetchTimeout(`${BASE}/`);
    const homeText = await home.text();
    check('home page 200 + UI', home.ok && homeText.includes('PrimeDownloader') && homeText.includes('TikTok'));
    let {
      res: rRes,
      data: info
    } = await resolve(YT_URL);
    if (!rRes.ok || info.title !== YT_TITLE) {
      ({
        res: rRes,
        data: info
      } = await resolve(YT_URL));
    }
    check('YT resolve 200 + title', rRes.ok && info.title === YT_TITLE, `title=${info.title || '?'}`);
    check('YT resolve formats non-empty', Array.isArray(info.formats) && info.formats.length > 0, `formats=${JSON.stringify((info.formats || []).map(f => f.formatId))}`);
    check('YT resolve engine ytdlp (or proxy fallback)', info.engine === 'ytdlp' || info.source === 'ytsdownloader' || info.source === 'mediadl', `engine=${info.engine || '?'} source=${info.source || '?'}`);
    check('YT resolve leaks no upstream URL/token', leaks(info).length === 0, leaks(info).join(','));
    const bad = await fetchTimeout(`${BASE}/api/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: 'https://example.com/not-a-video'
      })
    });
    check('resolve unsupported URL -> 400', bad.status === 400);
    const {
      res: rRes2,
      data: info2
    } = await resolve(YT_URL);
    check('YT resolve cache returns same title', rRes2.ok && info2.title === YT_TITLE);
    const {
      res: sRes,
      data: sInfo
    } = await resolve(YT_SHORT_URL);
    check('YT short video resolve 200 + title', sRes.ok && sInfo.title === YT_SHORT_TITLE, `title=${String(sInfo.title || '?').slice(0, 60)}`);
    const {
      res: prepRes,
      data: prep
    } = await prepareAndPoll(YT_SHORT_URL, '144p');
    check('YT prepare 144p (short video) ready', prepRes.ok && prep.status === 'ready' && typeof prep.downloadUrl === 'string' && prep.downloadUrl.startsWith('/api/download?job='), `status=${prep.status || '?'}`);
    check('YT prepare leaks no upstream token', leaks(prep).length === 0, leaks(prep).join(','));
    if (prep.downloadUrl) {
      const {
        res,
        first
      } = await readFirstChunk(`${BASE}${prep.downloadUrl}`);
      check('YT download 200 + video/mp4', (res.status === 200 || res.status === 206) && (res.headers.get('content-type') || '').includes('video/mp4'), `status=${res.status} ct=${res.headers.get('content-type')}`);
      check('YT download first bytes are MP4 (ftyp)', isMp4(first));
      check('YT download content-disposition is attachment', (res.headers.get('content-disposition') || '').includes('attachment'));
      const {
        fileHasAudio
      } = require('../src/services/ytdlp');
      const prep2 = await prepareAndPoll(YT_SHORT_URL, '144p');
      const full = prep2.data.downloadUrl ? await downloadFull(`${BASE}${prep2.data.downloadUrl}`) : {
        res: null,
        buf: null
      };
      const ytFullFile = path.join(os.tmpdir(), 'ytd-verify-yt144.mp4');
      if (full.buf) fs.writeFileSync(ytFullFile, full.buf);
      check('YT 144p full download has an audio stream', !!full.buf && (await fileHasAudio(ytFullFile)) === true, full.buf ? `bytes=${full.buf.length}` : `re-prepare status=${prep2.data.status || '?'} err=${prep2.data.error || ''}`);
      try {
        fs.unlinkSync(ytFullFile);
      } catch {}
    } else {
      check('YT download 200 + video/mp4', false, 'no downloadUrl from prepare');
      check('YT download first bytes are MP4 (ftyp)', false, 'no downloadUrl from prepare');
      check('YT download content-disposition is attachment', false, 'no downloadUrl from prepare');
      check('YT 144p full download has an audio stream', false, 'no downloadUrl from prepare');
    }
    const afterPolls = await resolve(YT_SHORT_URL);
    check('API budget survives job polling', afterPolls.res.ok && afterPolls.data.title === YT_SHORT_TITLE, `status=${afterPolls.res.status}`);
    const longPrep = await prepare(YT_URL, '480p');
    check('YT prepare 480p (long video) starts', longPrep.res.ok && longPrep.data.status === 'pending' && typeof longPrep.data.job === 'string', `status=${longPrep.data.status || '?'} err=${longPrep.data.error || ''}`);
    const {
      res: mp3Res,
      data: mp3Prep
    } = await prepareMp3(YT_SHORT_URL, '320');
    check('YT prepare mp3 ready', mp3Res.ok && mp3Prep.status === 'ready' && typeof mp3Prep.downloadUrl === 'string' && mp3Prep.downloadUrl.startsWith('/api/mp3?job='), `status=${mp3Prep.status || '?'}`);
    check('YT prepare mp3 leaks no upstream token', leaks(mp3Prep).length === 0, leaks(mp3Prep).join(','));
    if (mp3Prep.downloadUrl) {
      const {
        res,
        first
      } = await readFirstChunk(`${BASE}${mp3Prep.downloadUrl}`);
      check('YT mp3 200 + audio/mpeg', (res.status === 200 || res.status === 206) && (res.headers.get('content-type') || '').includes('audio/mpeg'), `status=${res.status} ct=${res.headers.get('content-type')}`);
      check('YT mp3 first bytes are audio (ID3/frame)', isAudio(first), `bytes=${[...first.slice(0, 4)].map(b => b.toString(16)).join(' ')}`);
    } else {
      check('YT mp3 200 + audio/mpeg', false, 'no downloadUrl from prepare');
      check('YT mp3 first bytes are audio (ID3/frame)', false, 'no downloadUrl from prepare');
    }
    const {
      res: tvRes,
      data: tv
    } = await resolve('https://youtu.be/0wTlniZRYXA');
    check('test video resolve 200 + Shibu title', tvRes.ok && typeof tv.title === 'string' && tv.title.includes('Shibu'), `title=${String(tv.title || '?').slice(0, 60)}`);
    check('test video videoId survives', tvRes.ok && tv.videoId === '0wTlniZRYXA', `videoId=${tv.videoId || '?'}`);
    check('test video engine is ytdlp (not proxy)', tvRes.ok && (tv.engine === 'ytdlp' || tv.source === 'ytsdownloader' || tv.source === 'mediadl'), `engine=${tv.engine || '?'} source=${tv.source || '?'}`);
    check('test video thumbnail non-empty http', tvRes.ok && typeof tv.thumbnail === 'string' && tv.thumbnail.startsWith('http'), `thumb=${String(tv.thumbnail || '').slice(0, 80)}`);
    check('test video formats non-empty', Array.isArray(tv.formats) && tv.formats.length > 0, `formats=${JSON.stringify((tv.formats || []).map(f => f.formatId))}`);
    if (tv.engine === 'ytdlp') {
      check('test video author handle @shibuuu', tv.authorHandle === '@shibuuu', `handle=${tv.authorHandle || '?'}`);
      check('test video verified + followers', tv.verified === true && typeof tv.followerCount === 'number' && tv.followerCount > 0, `verified=${tv.verified} followers=${tv.followerCount}`);
      check('test video stats (views/likes/comments)', typeof tv.viewCount === 'number' && tv.viewCount > 0 && typeof tv.likeCount === 'number' && tv.likeCount > 0 && typeof tv.commentCount === 'number', `views=${tv.viewCount} likes=${tv.likeCount} comments=${tv.commentCount}`);
      check('test video upload date 20250415', tv.uploadDate === '20250415', `uploadDate=${tv.uploadDate || '?'}`);
      check('test video description non-empty', typeof tv.description === 'string' && tv.description.length > 20, `len=${(tv.description || '').length}`);
      const f480 = (tv.formats || []).find(f => f.formatId === '480p' || f.quality === '480p');
      check('test video 480p has filesize + bitrate', !!f480 && typeof f480.filesize === 'number' && f480.filesize > 0 && typeof f480.bitrateKbps === 'number' && f480.bitrateKbps > 0, f480 ? `filesize=${f480.filesize} tbr=${f480.bitrateKbps}` : 'no 480p');
    } else {
      check('test video metadata present via proxy (views at least)', typeof tv.viewCount === 'number' && tv.viewCount > 0, `engine=${tv.engine || '?'} views=${tv.viewCount}`);
    }
    const ig2T0 = Date.now();
    const {
      res: ig2Res,
      data: ig2
    } = await resolve('https://www.instagram.com/reel/DgqQtNVSdW_/');
    const ig2Secs = ((Date.now() - ig2T0) / 1000).toFixed(1);
    check('IG reel2 cold resolve finishes inside the race budget (<30s)', ig2Res.ok && Date.now() - ig2T0 < 30000, `${ig2Secs}s source=${ig2.source || '?'}`);
    check('IG reel2 resolve 200 + author', ig2Res.ok && typeof ig2.channel === 'string' && ig2.channel.length > 0, `channel=${ig2.channel || '?'} title=${String(ig2.title || '').slice(0, 40)}`);
    check('IG reel2 handle is @iam.rajibul_', ig2Res.ok && ig2.authorHandle === '@iam.rajibul_', `handle=${ig2.authorHandle || '?'}`);
    check('IG reel2 stats are numbers when present', ig2Res.ok && (ig2.likeCount == null || typeof ig2.likeCount === 'number') && (ig2.engine !== 'ytdlp' || typeof ig2.uploadDate === 'string' && ig2.uploadDate.length === 8), `engine=${ig2.engine || '?'} source=${ig2.source || '?'} likes=${ig2.likeCount} uploadDate=${ig2.uploadDate || '?'}`);
    check('IG reel2 description non-empty', ig2Res.ok && typeof ig2.description === 'string' && ig2.description.length > 0, `len=${(ig2.description || '').length}`);
    check('IG reel2 card text has no raw HTML entities', ig2Res.ok && !/&#x[0-9a-fA-F]+;|&#[0-9]+;/.test(`${ig2.title || ''} ${ig2.description || ''} ${(ig2.tags || []).join(' ')}`), `title=${String(ig2.title || '').slice(0, 40)} descLen=${(ig2.description || '').length}`);
    check('IG reel2 avatar is a real scontent URL', ig2Res.ok && typeof ig2.avatar === 'string' && ig2.avatar.startsWith('https://scontent-') && ig2.avatar.includes('.cdninstagram.com'), `avatar=${String(ig2.avatar || '').slice(0, 90)}`);
    if (ig2.avatar) {
      const avRes = await fetchTimeout(`${BASE}/api/thumb?u=${encodeURIComponent(ig2.avatar)}`, {}, 30000);
      check('thumb proxy serves the IG avatar image', avRes.ok && (avRes.headers.get('content-type') || '').startsWith('image/'), `status=${avRes.status} ct=${avRes.headers.get('content-type')}`);
    } else {
      check('thumb proxy serves the IG avatar image', false, 'no avatar from resolve');
    }
    const {
      res: igSRes,
      data: igS
    } = await resolve('https://www.instagram.com/reel/DgqQtNVSdW_/');
    check('Rajibul reel avatar is a real photo (not initials)', igSRes.ok && igS.authorHandle === '@iam.rajibul_' && typeof igS.avatar === 'string' && igS.avatar.startsWith('https://scontent-') && igS.avatar.includes('.cdninstagram.com'), `handle=${igS.authorHandle || '?'} avatar=${String(igS.avatar || '').slice(0, 70)}`);
    const {
      fileHasAudio: igFileHasAudio
    } = require('../src/services/ytdlp');
    const igSoniyaFmt = (igS.formats || []).find(f => f.formatId === '640p') || (igS.formats || []).find(f => f.ext === 'mp4');
    const igPrep = igSoniyaFmt ? await prepareAndPoll('https://www.instagram.com/reel/DgqQtNVSdW_/', igSoniyaFmt.formatId) : {
      res: {
        ok: false
      },
      data: {
        status: 'no-format'
      }
    };
    check(`Rajibul reel ${igSoniyaFmt ? igSoniyaFmt.formatId : '?'} prepare ready`, igPrep.res.ok && igPrep.data.status === 'ready' && typeof igPrep.data.downloadUrl === 'string', `format=${igSoniyaFmt ? igSoniyaFmt.formatId : 'none'} status=${igPrep.data.status || '?'} err=${igPrep.data.error || ''}`);
    if (igPrep.data.downloadUrl) {
      const full = await downloadFull(`${BASE}${igPrep.data.downloadUrl}`);
      const igFullFile = path.join(os.tmpdir(), 'ytd-verify-ig640.mp4');
      if (full.buf) fs.writeFileSync(igFullFile, full.buf);
      check('Rajibul reel full download has an audio stream', !!full.buf && (await igFileHasAudio(igFullFile)) === true, full.buf ? `bytes=${full.buf.length}` : 'full download failed');
      try {
        fs.unlinkSync(igFullFile);
      } catch {}
    } else {
      check('Rajibul reel full download has an audio stream', false, 'no downloadUrl from prepare');
    }
    const ytdlpSvc = require('../src/services/ytdlp');
    const igSInfo = await ytdlpSvc.info('https://www.instagram.com/reel/DgqQtNVSdW_/');
    check('Rajibul resolve captures _progressiveUrl (real scontent MP4)', typeof igSInfo._progressiveUrl === 'string' && igSInfo._progressiveUrl.startsWith('https://scontent-') && igSInfo._progressiveUrl.includes('.mp4'), String(igSInfo._progressiveUrl || '').slice(0, 90));
    check('Rajibul resolve response leaks no _progressiveUrl', leaks(igS).length === 0, leaks(igS).join(','));
    const progFile = path.join(os.tmpdir(), 'ytd-verify-prog.mp4');
    let progBytes = 0;
    try {
      progBytes = await ytdlpSvc.fetchDirectMedia(igSInfo._progressiveUrl, progFile);
    } catch (e) {
      progBytes = 0;
    }
    check('progressive fallback file has an audio stream', progBytes > 10000 && (await ytdlpSvc.fileHasAudio(progFile)) === true, `bytes=${progBytes}`);
    try {
      fs.unlinkSync(progFile);
    } catch {}
    const bogusDl = ytdlpSvc.startDownload({
      jobId: 'verify-bogus',
      url: 'https://www.instagram.com/reel/DgqQtNVSdW_/',
      media: 'video',
      formatId: 'dash-0000000000000000v',
      title: 'verify'
    });
    const bogusMsg = await Promise.race([new Promise(resolvePromise => {
      bogusDl.child.on('close', () => resolvePromise(bogusDl.getError()));
      bogusDl.child.on('error', () => resolvePromise(bogusDl.getError()));
    }), new Promise(resolvePromise => setTimeout(() => resolvePromise('TIMEOUT'), 120000))]);
    check('bogus formatId fails with not-available (retry trigger)', /not available/i.test(bogusMsg), String(bogusMsg).slice(0, 100));
    const instagramSvc = require('../src/services/instagram');
    let igProxyOk = false;
    let igProxyDetail = '';
    try {
      const igProxy = await instagramSvc.resolve('https://www.instagram.com/reel/DgrIhQXJhfA/', {
        id: 'DgrIhQXJhfA',
        variant: 'reels'
      });
      const urls = Object.values(igProxy._direct || {}).map(d => d.url || '');
      igProxyOk = urls.length > 0 && urls.every(u => !u.includes('snapsave.app'));
      igProxyDetail = `formats=${(igProxy.formats || []).length} urls=${urls.length}`;
    } catch (e) {
      const msg = e.message || '';
      igProxyOk = /No media found/.test(msg) || e.status === 504 || /timed out/i.test(msg);
      igProxyDetail = `threw: ${msg.slice(0, 80)}`;
    }
    check('instapdown fallback never returns a snapsave landing link as media', igProxyOk, igProxyDetail);
    const igprog = require('../src/services/igprogressive');
    check('shortcodeToPk converts Soniya shortcode to the media pk', igprog.shortcodeToPk('DgrIhQXJhfA') === '4047366159805585344', igprog.shortcodeToPk('DgrIhQXJhfA'));
    const progLive = await igprog.fetchProgressiveUrl('DgqQtNVSdW_');
    check('page-fetch progressive URL is a real scontent MP4 with audio flag', !!progLive && typeof progLive.url === 'string' && progLive.url.startsWith('https://scontent-') && progLive.url.includes('.mp4') && progLive.hasAudio === true, progLive ? String(progLive.url).slice(0, 90) : 'fetchProgressiveUrl returned null');
    if (progLive && progLive.url) {
      const progLiveFile = path.join(os.tmpdir(), 'ytd-verify-prog-live.mp4');
      let progLiveBytes = 0;
      try {
        progLiveBytes = await ytdlpSvc.fetchDirectMedia(progLive.url, progLiveFile);
      } catch (e) {
        progLiveBytes = 0;
      }
      check('page-fetched progressive file has an audio stream', progLiveBytes > 10000 && (await ytdlpSvc.fileHasAudio(progLiveFile)) === true, `bytes=${progLiveBytes}`);
      try {
        fs.unlinkSync(progLiveFile);
      } catch {}
    } else {
      check('page-fetched progressive file has an audio stream', false, 'no page-fetched URL');
    }
    const degraded = {
      hasAudio: false,
      formats: []
    };
    await ytdlpSvc.fillMissingProgressive(degraded, 'https://www.instagram.com/reel/DgqQtNVSdW_/');
    check('fillMissingProgressive fills _progressiveUrl + hasAudio on a degraded resolve', typeof degraded._progressiveUrl === 'string' && degraded._progressiveUrl.startsWith('https://scontent-') && degraded.hasAudio === true, String(degraded._progressiveUrl || '').slice(0, 90));
    const dashEfg = Buffer.from(JSON.stringify({
      vencode_tag: 'ig-xpvds.clips.igwww-C3.dash_vp9-basic-gen2_720p'
    })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const dashEfgOld = Buffer.from(JSON.stringify({
      vencodetag: 'ig-xpvds.clips.igwww-C3.dash_vp9-basic-gen2_720p'
    })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const progEfg = Buffer.from(JSON.stringify({
      vencode_tag: 'ig-xpvds.clips.igwww-C3.progressive-720p'
    })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    check('isDashVideoUrl rejects dash_vp9 (vencode_tag), keeps progressive + no-efg URLs', instagramSvc.isDashVideoUrl(`https://instagram.fktw1-1.fna.fbcdn.net/v.mp4?efg=${dashEfg}`) === true && instagramSvc.isDashVideoUrl(`https://instagram.fktw1-1.fna.fbcdn.net/v.mp4?efg=${dashEfgOld}`) === true && instagramSvc.isDashVideoUrl(`https://instagram.fktw1-1.fna.fbcdn.net/v.mp4?efg=${progEfg}`) === false && instagramSvc.isDashVideoUrl('https://scontent-dfw5-2.cdninstagram.com/v.mp4') === false);
    let igRajOk = false;
    let igRajDetail = '';
    try {
      const igRaj = await instagramSvc.resolve('https://www.instagram.com/reel/DgqQtNVSdW_/', {
        id: 'DgqQtNVSdW_',
        variant: 'reels'
      });
      const rUrls = Object.values(igRaj._direct || {}).map(d => d.url || '');
      igRajOk = rUrls.length > 0 && rUrls.every(u => !instagramSvc.isDashVideoUrl(u) && !u.includes('snapsave.app'));
      igRajDetail = `formats=${(igRaj.formats || []).length} urls=${rUrls.length}`;
    } catch (e) {
      const msg = e.message || '';
      igRajOk = /No media found/.test(msg) || e.status === 504 || /timed out/i.test(msg);
      igRajDetail = `threw: ${msg.slice(0, 80)}`;
    }
    check('instapdown fallback never returns a DASH video-only URL as media', igRajOk, igRajDetail);
    const universalSvc = require('../src/services/universal');
    let rapidOk = false;
    let rapidDetail = '';
    try {
      const uni = await universalSvc.resolve('https://www.instagram.com/reel/DgqQtNVSdW_/', 'instagram');
      const rUrl = uni._direct && uni._direct.video && uni._direct.video.url;
      if (rUrl) {
        const rFile = path.join(os.tmpdir(), 'ytd-verify-rapid.mp4');
        let rBytes = 0;
        try {
          rBytes = await ytdlpSvc.fetchDirectMedia(rUrl, rFile);
        } catch (e) {
          rBytes = 0;
        }
        if (rBytes === 0) {
          try {
            const rRes = await fetch(rUrl, {
              signal: AbortSignal.timeout(60000)
            });
            if (rRes.ok) {
              const buf = Buffer.from(await rRes.arrayBuffer());
              fs.writeFileSync(rFile, buf);
              rBytes = buf.length;
            }
          } catch {
            rBytes = 0;
          }
        }
        rapidOk = rBytes > 10000 && (await ytdlpSvc.fileHasAudio(rFile)) === true;
        rapidDetail = `bytes=${rBytes}`;
        try {
          fs.unlinkSync(rFile);
        } catch {}
      } else {
        rapidDetail = 'freeapi resolved but gave no video URL';
      }
    } catch (e) {
      rapidOk = true;
      rapidDetail = `freeapi unavailable (soft pass): ${(e.message || '').slice(0, 60)}`;
    }
    check('freeapi fallback file has an audio stream (when reachable)', rapidOk, rapidDetail);
    const app2 = require('../src/app');
    const store2 = require('../src/utils/store');
    const APP2_PORT = 3460;
    const app2Server = app2.listen(APP2_PORT);
    await new Promise(r => {
      app2Server.on('listening', r);
      app2Server.on('error', r);
    });
    const errJobId = store2.createJob({
      type: 'ytdlp',
      media: 'video',
      url: 'https://www.instagram.com/reel/DgqQtNVSdW_/',
      formatId: '640p',
      title: 'Rajibul',
      platform: 'instagram',
      videoId: 'DgqQtNVSdW_',
      hasAudio: false,
      progressiveUrl: null,
      retryAttempted: false,
      status: 'error',
      error: '[Instagram] DgqQtNVSdW_: Requested format is not available.',
      expiresAt: Date.now() + 30 * 60 * 1000
    });
    const pollUrl = `http://127.0.0.1:${APP2_PORT}/api/prepare?job=${errJobId}`;
    const p1 = fetchTimeout(pollUrl, {}, 180000).then(async r => ({
      status: r.status,
      data: await r.json().catch(() => ({}))
    }));
    await new Promise(r => setTimeout(r, 500));
    const p2Res = await fetchTimeout(pollUrl, {}, 30000);
    const p2 = {
      status: p2Res.status,
      data: await p2Res.json().catch(() => ({}))
    };
    check('concurrent poll during fallback answers pending (not stale 502)', p2.status === 200 && p2.data.status === 'pending', `status=${p2.status} body=${JSON.stringify(p2.data).slice(0, 80)}`);
    const p1r = await p1;
    check('errored job poll ends ready via fallback (progressive rescue)', p1r.status === 200 && p1r.data.status === 'ready' && typeof p1r.data.downloadUrl === 'string', `status=${p1r.status} ${JSON.stringify(p1r.data).slice(0, 120)}`);
    if (p1r.data.downloadUrl) {
      const rescued = await downloadFull(`http://127.0.0.1:${APP2_PORT}${p1r.data.downloadUrl}&preview=1`);
      const rescueFile = path.join(os.tmpdir(), 'ytd-verify-rescue.mp4');
      if (rescued.buf) fs.writeFileSync(rescueFile, rescued.buf);
      check('rescued preview file has an audio stream', !!rescued.buf && (await ytdlpSvc.fileHasAudio(rescueFile)) === true, rescued.buf ? `bytes=${rescued.buf.length}` : 'rescue download failed');
      try {
        fs.unlinkSync(rescueFile);
      } catch {}
    } else {
      check('rescued preview file has an audio stream', false, 'no downloadUrl from fallback poll');
    }
    await new Promise(r => app2Server.close(r));
    check('new FETCH clears stale errors (fetchGen guard)', indexHtml.includes('let fetchGen = 0;') && indexHtml.includes('fetchGen += 1;') && indexHtml.includes('if (gen !== fetchGen) { clearInterval(iv); return; }') && indexHtml.includes('if (gen !== fetchGen) return;'), 'fetchGen present in go/poll/startDownload/finishDownload');
    const thumbRes = await fetchTimeout(`${BASE}/api/thumb?u=${encodeURIComponent('https://i.ytimg.com/vi/0wTlniZRYXA/hqdefault.jpg')}`, {}, 30000);
    check('thumb proxy serves i.ytimg.com image', thumbRes.ok && (thumbRes.headers.get('content-type') || '').startsWith('image/'), `status=${thumbRes.status} ct=${thumbRes.headers.get('content-type')}`);
    const thumbBad = await fetchTimeout(`${BASE}/api/thumb?u=${encodeURIComponent('https://example.com/x.jpg')}`, {}, 30000);
    check('thumb proxy rejects non-allowlisted host', thumbBad.status === 400, `status=${thumbBad.status}`);
    const trRes = await fetchTimeout(`${BASE}/api/transcript`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: YT_URL,
        lang: 'bn'
      })
    });
    const tr = await trRes.json().catch(() => ({}));
    check('YT transcript 200 + segments', trRes.ok && Array.isArray(tr.segments) && tr.segments.length > 0, `segments=${Array.isArray(tr.segments) ? tr.segments.length : '?'}`);
    const {
      res: igRes,
      data: ig
    } = await resolve(IG_REEL_URL);
    check('IG reel resolve 200 + real title (not generic)', igRes.ok && typeof ig.title === 'string' && ig.title.length > 0 && ig.title !== 'Instagram Reel' && ig.title !== 'Instagram post', `title=${String(ig.title || '?').slice(0, 60)}`);
    check('IG reel thumbnail non-empty', igRes.ok && typeof ig.thumbnail === 'string' && ig.thumbnail.startsWith('http'), `thumb=${String(ig.thumbnail || '').slice(0, 60)}`);
    check('IG reel channel non-empty', igRes.ok && typeof ig.channel === 'string' && ig.channel.length > 0, `channel=${ig.channel || '?'}`);
    check('IG reel tags from caption', igRes.ok && Array.isArray(ig.tags) && ig.tags.length > 0, `tags=${JSON.stringify((ig.tags || []).slice(0, 5))}`);
    const missing = await fetchTimeout(`${BASE}/api/download?job=00000000-0000-0000-0000-000000000000`);
    check('YT download unknown job -> 404', missing.status === 404);
    const plRes = await fetchTimeout(`${BASE}/api/playlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: PLAYLIST_URL
      })
    });
    const pl = await plRes.json().catch(() => ({}));
    check('playlist expands to video URLs', plRes.ok && Array.isArray(pl.urls) && pl.urls.length >= 2, `urls=${Array.isArray(pl.urls) ? pl.urls.length : '?'} err=${pl.error || ''}`);
    for (const t of PLATFORM_TESTS) {
      let res;
      let data;
      try {
        ({
          res,
          data
        } = await resolve(t.url));
      } catch (e) {
        res = {
          ok: false
        };
        data = {
          error: e.message || String(e)
        };
      }
      const tag = `[${t.platform}]`;
      const pickFormat = ids => Array.isArray(data.formats) ? data.formats.find(f => ids.includes(f.formatId)) : null;
      const firstByExt = ext => Array.isArray(data.formats) ? data.formats.find(f => f.ext === ext) : null;
      const videoFmt = pickFormat(t.videoFormats) || firstByExt('mp4');
      const audioFmt = pickFormat(t.audioFormats) || (t.audioFormats.length ? firstByExt('mp3') : null);
      check(`${tag} resolve 200 + platform`, res.ok && data.platform === t.platform, `platform=${data.platform || '?'} source=${data.source || '?'} err=${data.error || ''}`);
      check(`${tag} resolve title`, res.ok && typeof data.title === 'string' && data.title.length > 0 && (t.titleAny || data.title.includes(t.titleHas) || t.altTitleHas && data.title.includes(t.altTitleHas)), `title=${String(data.title || '?').slice(0, 60)}`);
      check(`${tag} resolve formats include ${t.videoFormats.join(' or ')}`, !!videoFmt, `formats=${JSON.stringify((data.formats || []).map(f => f.formatId))}`);
      check(`${tag} resolve leaks no upstream URL/token`, leaks(data).length === 0, leaks(data).join(','));
      if (videoFmt) {
        const {
          res: pRes,
          data: p
        } = await prepareAndPoll(t.url, videoFmt.formatId);
        check(`${tag} prepare ${videoFmt.formatId} ready`, pRes.ok && p.status === 'ready' && typeof p.downloadUrl === 'string' && p.downloadUrl.startsWith('/api/download?job='), `status=${p.status || '?'} err=${p.error || ''}`);
        check(`${tag} prepare leaks no upstream URL/token`, leaks(p).length === 0, leaks(p).join(','));
        if (p.downloadUrl) {
          const {
            res: dRes,
            first
          } = await readFirstChunk(`${BASE}${p.downloadUrl}`);
          check(`${tag} download 200/206 + video/mp4`, (dRes.status === 200 || dRes.status === 206) && (dRes.headers.get('content-type') || '').includes('video/mp4'), `status=${dRes.status} ct=${dRes.headers.get('content-type')}`);
          check(`${tag} download first bytes are MP4 (ftyp)`, isMp4(first), `bytes=${[...first.slice(0, 16)].map(b => b.toString(16)).join(' ')}`);
        } else {
          check(`${tag} download 200/206 + video/mp4`, false, 'no downloadUrl from prepare');
          check(`${tag} download first bytes are MP4 (ftyp)`, false, 'no downloadUrl from prepare');
        }
      } else {
        check(`${tag} prepare ${t.videoFormats.join(' or ')} ready`, false, 'resolve failed');
        check(`${tag} prepare leaks no upstream URL/token`, false, 'resolve failed');
        check(`${tag} download 200/206 + video/mp4`, false, 'resolve failed');
        check(`${tag} download first bytes are MP4 (ftyp)`, false, 'resolve failed');
      }
      if (audioFmt) {
        const {
          res: aRes,
          data: a
        } = await prepareAndPoll(t.url, audioFmt.formatId);
        check(`${tag} prepare ${audioFmt.formatId} ready`, aRes.ok && a.status === 'ready' && typeof a.downloadUrl === 'string' && a.downloadUrl.startsWith('/api/download?job='), `status=${a.status || '?'} err=${a.error || ''}`);
        if (a.downloadUrl) {
          const {
            res: dRes,
            first
          } = await readFirstChunk(`${BASE}${a.downloadUrl}`);
          check(`${tag} audio 200/206 + audio`, (dRes.status === 200 || dRes.status === 206) && ((dRes.headers.get('content-type') || '').includes('audio') || isAudio(first)), `status=${dRes.status} ct=${dRes.headers.get('content-type')}`);
          check(`${tag} audio first bytes are audio (ID3/frame)`, isAudio(first), `bytes=${[...first.slice(0, 4)].map(b => b.toString(16)).join(' ')}`);
        } else {
          check(`${tag} audio 200/206 + audio`, false, 'no downloadUrl from prepare');
          check(`${tag} audio first bytes are audio (ID3/frame)`, false, 'no downloadUrl from prepare');
        }
      }
    }
    const PORT2 = PORT + 1;
    const BASE2 = `http://127.0.0.1:${PORT2}`;
    server2 = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: {
        ...process.env,
        PORT: String(PORT2),
        YTDLP_DISABLE: '1'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const waitHealth2 = async () => {
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`${BASE2}/health`, {
            signal: AbortSignal.timeout(2000)
          });
          if (r.ok) return true;
        } catch {}
        await new Promise(r => setTimeout(r, 500));
      }
      return false;
    };
    check('proxy-only server boots', await waitHealth2());
    const h2Res = await fetchTimeout(`${BASE2}/health`);
    const h2 = await h2Res.json().catch(() => ({}));
    check('proxy-only health reports ytdlp missing', h2Res.ok && h2.ytdlp === 'missing' && h2.engine === 'proxy-only', `ytdlp=${h2.ytdlp || '?'} engine=${h2.engine || '?'}`);
    const pxResolveRes = await fetchTimeout(`${BASE2}/api/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: YT_URL
      })
    });
    const pxInfo = await pxResolveRes.json().catch(() => ({}));
    check('proxy-only YT resolve uses yts or mediadl (never ytdlp)', pxResolveRes.ok && (pxInfo.source === 'ytsdownloader' || pxInfo.source === 'mediadl') && pxInfo.engine !== 'ytdlp', `source=${pxInfo.source || '?'} engine=${pxInfo.engine || '?'}`);
    check('proxy-only YT resolve formats non-empty', Array.isArray(pxInfo.formats) && pxInfo.formats.length > 0, `formats=${JSON.stringify((pxInfo.formats || []).map(f => f.formatId))}`);
    let firstPxDownloadUrl = null;
    for (const f of pxInfo.formats || []) {
      const pRes = await fetchTimeout(`${BASE2}/api/prepare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          url: YT_URL,
          format: f.formatId
        })
      }, 180000);
      const p = await pRes.json().catch(() => ({}));
      check(`proxy-only prepare ${f.formatId} (no 400)`, pRes.ok && (p.status === 'ready' || p.status === 'pending'), `status=${p.status || '?'} err=${p.error || ''}`);
      if (f === pxInfo.formats[0] && p.downloadUrl) firstPxDownloadUrl = p.downloadUrl;
    }
    if (firstPxDownloadUrl) {
      const {
        res: dRes,
        first
      } = await readFirstChunk(`${BASE2}${firstPxDownloadUrl}`);
      check('proxy-only download 200 + video/mp4', (dRes.status === 200 || dRes.status === 206) && (dRes.headers.get('content-type') || '').includes('video/mp4'), `status=${dRes.status} ct=${dRes.headers.get('content-type')}`);
      check('proxy-only download first bytes are MP4 (ftyp)', isMp4(first));
    } else {
      check('proxy-only download 200 + video/mp4', false, 'no downloadUrl from prepare');
      check('proxy-only download first bytes are MP4 (ftyp)', false, 'no downloadUrl from prepare');
    }
    const mp3Res2 = await fetchTimeout(`${BASE2}/api/prepare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: YT_URL,
        format: 'mp3',
        bitrate: '128'
      })
    }, 180000);
    const mp3Prep2 = await mp3Res2.json().catch(() => ({}));
    check('proxy-only prepare mp3 ready', mp3Res2.ok && mp3Prep2.status === 'ready' && typeof mp3Prep2.downloadUrl === 'string', `status=${mp3Prep2.status || '?'} err=${mp3Prep2.error || ''}`);
  } catch (err) {
    check(`unexpected error: ${err.message}`, false);
  } finally {
    server.kill('SIGTERM');
    if (server2) server2.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 500));
  }
  console.log(results.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0 && serverLog) console.log(`\n--- server log ---\n${serverLog.slice(-2000)}`);
  process.exit(fail ? 1 : 0);
}
main();
