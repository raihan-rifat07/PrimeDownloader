const {
  extractVideoId
} = require('../utils/helpers');
const config = require('../../config');
const {
  UpstreamError
} = require('./upstream');
const ytdlp = require('./ytdlp');
const yts = require('./ytsdownloader');
const mediadl = require('./mediadl');
const ampx = require('./ampx');
const videodropper = require('./videodropper');
const snapgram = require('./snapgram');
const tiktok = require('./tiktok');
const instagram = require('./instagram');
const facebook = require('./facebook');
const twitter = require('./twitter');
const pinterest = require('./pinterest');
const x2twitter = require('./x2twitter');
const dailymotion = require('./dailymotion');
const mediafire = require('./mediafire');
const videy = require('./videy');
const reddit = require('./reddit');
const rednote = require('./rednote');
const likee = require('./likee');
const dramabox = require('./dramabox');
const universal = require('./universal');
const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'facebook', 'x', 'pinterest', 'dailymotion', 'mediafire', 'videy', 'reddit', 'rednote', 'likee', 'dramabox', 'soundcloud'];
const NEW_PROVIDERS = {
  dailymotion,
  mediafire,
  videy,
  reddit,
  rednote,
  likee,
  dramabox
};
function detectPlatform(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();
  if (s.length > 2048) return null;
  const yt = extractVideoId(s);
  if (yt) return {
    platform: 'youtube',
    id: yt
  };
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\.|^mobile\./, '');
  const path = u.pathname;
  if (host === 'tiktok.com' || host === 'vt.tiktok.com' || host === 'vm.tiktok.com') {
    const m = path.match(/\/video\/(\d+)/);
    return {
      platform: 'tiktok',
      id: m ? m[1] : s
    };
  }
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
    return {
      platform: 'soundcloud',
      id: s
    };
  }
  if (host === 'instagram.com') {
    let m = path.match(/^\/(?:reel|reels)\/([^/]+)/);
    if (m) return {
      platform: 'instagram',
      id: m[1],
      variant: 'reels'
    };
    m = path.match(/^\/p\/([^/]+)/);
    if (m) return {
      platform: 'instagram',
      id: m[1],
      variant: 'video'
    };
    m = path.match(/^\/stories\/[^/]+\/(\d+)/);
    if (m) return {
      platform: 'instagram',
      id: m[1],
      variant: 'story'
    };
    return {
      platform: 'instagram',
      id: s,
      variant: 'reels'
    };
  }
  if (host === 'facebook.com' || host === 'fb.watch') {
    const m = path.match(/\/(?:videos|reel)\/(\d+)/);
    const v = u.searchParams.get('v');
    const m2 = path.match(/\/(\d+)(?:\/|$)/);
    const id = m && m[1] || v || m2 && m2[1] || s;
    return {
      platform: 'facebook',
      id
    };
  }
  if (host === 'x.com' || host === 'twitter.com') {
    const m = path.match(/^\/([^/]+)\/status\/(\d+)/);
    if (m) return {
      platform: 'x',
      id: m[2],
      user: m[1]
    };
    return null;
  }
  if (host === 'pinterest.com' || host.endsWith('.pinterest.com')) {
    const m = path.match(/\/pin\/(?:.*--)?(\d+)/);
    if (m) return {
      platform: 'pinterest',
      id: m[1]
    };
    return null;
  }
  if (host === 'dailymotion.com') {
    const m = path.match(/^\/video\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'dailymotion',
      id: m[1]
    };
    return null;
  }
  if (host === 'dai.ly') {
    const m = path.match(/^\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'dailymotion',
      id: m[1]
    };
    return null;
  }
  if (host === 'mediafire.com') {
    const m = path.match(/^\/file\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'mediafire',
      id: m[1]
    };
    return null;
  }
  if (host === 'videy.co') {
    const id = u.searchParams.get('id');
    if (id && /^[A-Za-z0-9_-]{1,64}$/.test(id)) return {
      platform: 'videy',
      id
    };
    return null;
  }
  if (host === 'reddit.com' || host === 'old.reddit.com' || host === 'np.reddit.com') {
    const m = path.match(/^\/r\/[^/]+\/comments\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'reddit',
      id: m[1]
    };
    return null;
  }
  if (host === 'v.redd.it' || host === 'redd.it') {
    const m = path.match(/^\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'reddit',
      id: m[1]
    };
    return null;
  }
  if (host === 'xiaohongshu.com' || host === 'rednote.com') {
    const m = path.match(/^\/(?:explore|discovery\/item)\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'rednote',
      id: m[1]
    };
    return null;
  }
  if (host === 'xhslink.com') {
    const m = path.match(/^\/a\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'rednote',
      id: m[1]
    };
    return null;
  }
  if (host === 'likee.video' || host === 'l.likee.video' || host === 'likee.com') {
    const m = path.match(/^\/v\/([A-Za-z0-9]+)/);
    if (m) return {
      platform: 'likee',
      id: m[1]
    };
    const m2 = path.match(/^\/@[^/]+\/video\/(\d+)/);
    if (m2) return {
      platform: 'likee',
      id: m2[1]
    };
    return null;
  }
  if (host === 'dramabox.com') {
    const m = path.match(/^\/video\/(\d+)_[^/]+\/(\d+)_Episode-(\d+)/);
    if (m) return {
      platform: 'dramabox',
      id: `${m[1]}_${m[2]}_ep${m[3]}`
    };
    return null;
  }
  return null;
}
const RESOLVERS = {
  tiktok,
  instagram,
  facebook,
  x: twitter,
  pinterest
};
function raceFirst(contenders, {
  graceMs = 20000
} = {}) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    let unsettled = contenders.length;
    let betterUnsettled = contenders.filter(c => c.tier !== 'proxy').length;
    const errors = [];
    let proxyWin = null;
    let settled = false;
    let graceTimer = null;
    const clearTimer = () => {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
    };
    const finishProxy = () => {
      if (settled || !proxyWin) return;
      settled = true;
      clearTimer();
      resolve(proxyWin);
    };
    const maybeReject = () => {
      if (settled || unsettled > 0) return;
      settled = true;
      clearTimer();
      if (proxyWin) resolve(proxyWin);else reject(pickError(errors));
    };
    if (unsettled === 0) {
      reject(new UpstreamError(502, 'No resolver available for this link.'));
      return;
    }
    for (const c of contenders) {
      Promise.resolve().then(() => c.run()).then(value => {
        if (settled) return;
        unsettled -= 1;
        const ok = value && Array.isArray(value.formats) && value.formats.length > 0;
        if (!ok) {
          errors.push({
            name: c.name,
            err: new UpstreamError(502, 'No media found for this link.')
          });
          if (c.tier !== 'proxy') {
            betterUnsettled -= 1;
            if (proxyWin && betterUnsettled === 0) return finishProxy();
          }
          return maybeReject();
        }
        if (c.tier === 'proxy') {
          proxyWin = value;
          if (betterUnsettled === 0) return finishProxy();
          if (value.hasAudio === true) return finishProxy();
          const remaining = graceMs - (Date.now() - start);
          if (remaining <= 0) return finishProxy();
          graceTimer = setTimeout(finishProxy, remaining);
          return;
        }
        betterUnsettled -= 1;
        settled = true;
        clearTimer();
        resolve(value);
      }).catch(err => {
        if (settled) return;
        unsettled -= 1;
        errors.push({
          name: c.name,
          err
        });
        if (c.tier !== 'proxy') {
          betterUnsettled -= 1;
          if (proxyWin && betterUnsettled === 0) return finishProxy();
        }
        maybeReject();
      });
    }
  });
}
function pickError(errors) {
  const dl = errors.find(e => e.name === 'ytdlp');
  if (dl && dl.err) return dl.err;
  const real = errors.find(e => !(e.err instanceof UpstreamError) || e.err.status !== 504);
  if (real) return real.err;
  return errors[0].err;
}
function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UpstreamError(504, `${label} timed out.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
function upstreamContenders(url, detected, includeYtdlp) {
  const contenders = [];
  contenders.push({
    name: 'mediadl',
    tier: 'main',
    run: () => withTimeout(mediadl.resolve(url, detected), config.raceMediadlTimeoutMs, 'MediaDL')
  });
  if (['instagram', 'facebook', 'x'].includes(detected.platform)) {
    contenders.push({
      name: 'videodropper',
      tier: 'main',
      run: () => withTimeout(videodropper.resolve(url, detected), config.raceVideodropperTimeoutMs, 'VideoDropper')
    });
  }
  if (detected.platform === 'instagram' && config.snapgramTurnstileToken) {
    contenders.push({
      name: 'snapgram',
      tier: 'main',
      run: () => withTimeout(snapgram.resolve(url, detected), config.raceSnapgramTimeoutMs, 'Snapgram')
    });
  }
  if (detected.platform === 'x') {
    contenders.push({
      name: 'x2twitter',
      tier: 'main',
      run: () => withTimeout(x2twitter.resolve(url, detected), config.raceNewProviderTimeoutMs, 'X2Twitter')
    });
  }
  const newProvider = NEW_PROVIDERS[detected.platform];
  if (newProvider) {
    contenders.push({
      name: detected.platform,
      tier: 'main',
      run: () => withTimeout(newProvider.resolve(url, detected), config.raceNewProviderTimeoutMs, detected.platform)
    });
  }
  if (includeYtdlp) {
    contenders.push({
      name: 'ytdlp',
      tier: 'engine',
      run: async () => {
        const dl = await ytdlp.info(url);
        if (dl && Array.isArray(dl.formats) && dl.formats.length > 0) {
          dl.platform = detected.platform;
          return dl;
        }
        throw new UpstreamError(502, 'yt-dlp returned no formats.');
      }
    });
  }
  if (RESOLVERS[detected.platform]) {
    contenders.push({
      name: 'proxy',
      tier: 'proxy',
      run: () => withTimeout(RESOLVERS[detected.platform].resolve(url, detected), config.raceProxyTimeoutMs, 'proxy resolver')
    });
  }
  return contenders;
}
function youtubeContenders(url, detected, kind) {
  return [{
    name: 'mediadl',
    tier: 'main',
    run: () => mediadl.resolve(url, detected)
  }, {
    name: 'ytdlp',
    tier: 'main',
    run: async () => {
      const dl = await ytdlp.info(url);
      if (dl && Array.isArray(dl.formats) && dl.formats.length > 0) return dl;
      throw new UpstreamError(502, 'yt-dlp returned no formats.');
    }
  }, {
    name: 'ampx',
    tier: 'main',
    run: async () => {
      const data = await ampx.resolve(url, kind);
      if (!data || !Array.isArray(data.formats) || data.formats.length === 0) {
        throw new UpstreamError(502, 'ampx returned no formats.');
      }
      return {
        ...data,
        platform: 'youtube',
        videoId: detected.id,
        source: 'ampx',
        hasAudio: true
      };
    }
  }, {
    name: 'yts',
    tier: 'proxy',
    run: async () => {
      const data = await yts.resolveCapped(url, kind, 30000);
      if (!data || !Array.isArray(data.formats) || data.formats.length === 0) {
        throw new UpstreamError(502, 'yts returned no formats.');
      }
      return {
        ...data,
        platform: 'youtube',
        videoId: detected.id,
        source: 'ytsdownloader',
        hasAudio: true
      };
    }
  }];
}
function formatHeight(f) {
  const m = /(\d{3,4})p/.exec(String((f && f.quality) || ''));
  if (m) return parseInt(m[1], 10);
  return 0;
}
function mergeYoutubeFormats(base, full) {
  const seenVideo = new Set();
  const seenOther = new Set();
  const formats = [];
  const push = f => {
    if (!f || typeof f !== 'object') return;
    const h = formatHeight(f);
    if (h > 0) {
      if (seenVideo.has(h)) return;
      seenVideo.add(h);
    } else {
      const key = String(f.formatId || f.quality || '');
      if (seenOther.has(key)) return;
      seenOther.add(key);
    }
    formats.push(f);
  };
  (base.formats || []).forEach(push);
  (full.formats || []).forEach(push);
  const videos = formats.filter(f => formatHeight(f) > 0).sort((a, b) => formatHeight(b) - formatHeight(a));
  const rest = formats.filter(f => formatHeight(f) === 0);
  const directs = {};
  for (const src of [base, full]) {
    if (src._direct) for (const [k, v] of Object.entries(src._direct)) if (!directs[k]) directs[k] = v;
  }
  const out = {
    ...base,
    formats: [...videos, ...rest],
    hasAudio: base.hasAudio === true || full.hasAudio === true
  };
  if (Object.keys(directs).length) out._direct = directs;
  if (!out.title && full.title) out.title = full.title;
  if (!out.thumbnail && full.thumbnail) out.thumbnail = full.thumbnail;
  if (out.durationSeconds == null && full.durationSeconds != null) out.durationSeconds = full.durationSeconds;
  if (out.viewCount == null && full.viewCount != null) out.viewCount = full.viewCount;
  return out;
}
async function resolveYoutubeMerged(url, detected, kind, {
  ytdlpCapMs = 30000
} = {}) {
  const contenders = youtubeContenders(url, detected, kind);
  const byName = new Map();
  const errors = [];
  let first = null;
  let ytdlpSettled = false;
  let allSettled = false;
  let notify;
  const doneP = new Promise(r => {
    notify = r;
  });
  const capTimer = setTimeout(() => {
    if (first) notify();
  }, ytdlpCapMs);
  const hardTimer = setTimeout(() => notify(), Math.max(ytdlpCapMs, 60000));
  let remaining = contenders.length;
  const check = () => {
    if (first && (ytdlpSettled || allSettled)) notify();
  };
  for (const c of contenders) {
    Promise.resolve().then(() => c.run()).then(value => {
      remaining -= 1;
      const ok = value && Array.isArray(value.formats) && value.formats.length > 0;
      if (ok) {
        byName.set(c.name, value);
        if (!first) first = value;
        if (c.name === 'ytdlp') ytdlpSettled = true;
      } else {
        errors.push({
          name: c.name,
          err: new UpstreamError(502, 'No media found for this link.')
        });
        if (c.name === 'ytdlp') ytdlpSettled = true;
      }
      if (remaining === 0) allSettled = true;
      check();
    }).catch(err => {
      remaining -= 1;
      errors.push({
        name: c.name,
        err
      });
      if (c.name === 'ytdlp') ytdlpSettled = true;
      if (remaining === 0) allSettled = true;
      check();
    });
  }
  await doneP;
  clearTimeout(capTimer);
  clearTimeout(hardTimer);
  if (!first) throw errors.length ? pickError(errors) : new UpstreamError(502, 'Failed to resolve the video.');
  const full = byName.get('ytdlp');
  if (!full || full === first) return first;
  return mergeYoutubeFormats(first, full);
}
async function withUniversalFallback(url, detected, raceErr) {
  try {
    const fallback = await universal.resolve(url, detected.platform);
    fallback.fallbackFrom = detected.platform;
    return fallback;
  } catch {
    throw raceErr;
  }
}
const GENERIC_IG_TITLES = ['Instagram video', 'Downloaded from Instagram', 'Instagram Reel', 'Instagram post'];
async function enrichInstagramMeta(data, detected, metaP) {
  if (!data || typeof data !== 'object') return data;
  if (data.source === 'yt-dlp' || data.source === 'instapdown') return data;
  const needsMeta = !data.channel || !Array.isArray(data.tags) || data.tags.length === 0;
  const genericTitle = typeof data.title === 'string' && GENERIC_IG_TITLES.includes(data.title);
  if (!needsMeta && !genericTitle && data.avatar) return data;
  if (!metaP) return data;
  try {
    const instagramSvc = require('./instagram');
    const meta = await Promise.race([metaP, new Promise(r => setTimeout(() => r(null), 2000))]);
    if (!meta || !meta.caption) return data;
    const out = {
      ...data
    };
    if (!out.channel && meta.username) {
      out.channel = meta.username;
      out.authorHandle = /^[\w.]{2,40}$/.test(meta.username) ? `@${meta.username}` : out.authorHandle || '';
    }
    if (genericTitle) out.title = instagramSvc.titleFromCaption(meta.caption, out.title);
    if (!Array.isArray(out.tags) || out.tags.length === 0) {
      out.tags = instagramSvc.extractTags(meta.caption);
    }
    if (!out.description) out.description = meta.caption;
    if (!out.avatar && meta.avatar) out.avatar = meta.avatar;
    return out;
  } catch {
    return data;
  }
}
async function resolveAny(url) {
  const detected = detectPlatform(url);
  if (!detected || detected.platform === 'youtube') return null;
  let metaP = null;
  let progP = null;
  if (detected.platform === 'instagram') {
    const igavatar = require('./igavatar');
    metaP = igavatar.fetchMeta(String(detected.id || '')).catch(() => null);
    const igprogressive = require('./igprogressive');
    progP = igprogressive.fetchProgressiveUrl(String(detected.id || '')).catch(() => null);
  }
  let data;
  try {
    data = await raceFirst(upstreamContenders(url, detected, true), {
      graceMs: config.raceYtdlpGraceMs
    });
  } catch (err) {
    data = await withUniversalFallback(url, detected, err);
  }
  if (detected.platform === 'instagram') data = await enrichInstagramMeta(data, detected, metaP);
  if (data && Array.isArray(data.formats)) attachDirectUrls(data);
  if (detected.platform === 'instagram' && progP && data && Array.isArray(data.formats)) {
    const hasDirect = data.formats.some(f => f.directUrl);
    if (!hasDirect) {
      const prog = await Promise.race([progP, new Promise(r => setTimeout(() => r(null), 1500))]);
      if (prog && prog.url) {
        const h = typeof prog.height === 'number' && prog.height > 0 ? prog.height : 720;
        data.formats = [{
          formatId: 'direct',
          quality: `${h}p`,
          ext: 'mp4',
          label: `${h}p`,
          filesize: null,
          bitrateKbps: null,
          fps: null,
          directUrl: prog.url,
          hasAudio: prog.hasAudio === true
        }, ...data.formats];
        if (prog.hasAudio === true) data.hasAudio = true;
        data._progressiveUrl = prog.url;
      }
    }
  }
  return data;
}
function attachDirectUrls(data) {
  if (!data || !Array.isArray(data.formats) || !data._direct) return data;
  data.formats = data.formats.map(f => {
    const d = data._direct[f.formatId];
    return d && typeof d.url === 'string' && d.url.startsWith('http') ? {
      ...f,
      directUrl: d.url
    } : f;
  });
  return data;
}
function stripInternal(data) {
  if (!data) return data;
  const {
    _direct,
    _progressiveUrl,
    ...rest
  } = data;
  return rest;
}
async function resolveViaProxy(url) {
  const detected = detectPlatform(url);
  if (!detected || detected.platform === 'youtube') return null;
  try {
    return await raceFirst(upstreamContenders(url, detected, false), {
      graceMs: config.raceYtdlpGraceMs
    });
  } catch (err) {
    return withUniversalFallback(url, detected, err);
  }
}
module.exports = {
  PLATFORMS,
  detectPlatform,
  resolveAny,
  resolveViaProxy,
  stripInternal,
  attachDirectUrls,
  raceFirst,
  youtubeContenders,
  resolveYoutubeMerged,
  mergeYoutubeFormats
};
