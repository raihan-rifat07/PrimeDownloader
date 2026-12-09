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
const videodropper = require('./videodropper');
const snapgram = require('./snapgram');
const tiktok = require('./tiktok');
const instagram = require('./instagram');
const facebook = require('./facebook');
const twitter = require('./twitter');
const pinterest = require('./pinterest');
const universal = require('./universal');
const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'facebook', 'x', 'pinterest'];
function detectPlatform(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();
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
  contenders.push({
    name: 'proxy',
    tier: 'proxy',
    run: () => withTimeout(RESOLVERS[detected.platform].resolve(url, detected), config.raceProxyTimeoutMs, 'proxy resolver')
  });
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
  youtubeContenders
};
