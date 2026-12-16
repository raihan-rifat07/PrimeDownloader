const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const archiver = require('archiver');
const config = require('../../config');
const yts = require('../services/ytsdownloader');
const ytdlp = require('../services/ytdlp');
const gallerydl = require('../services/gallerydl');
const platforms = require('../services/platforms');
const {
  extractVideoId
} = require('../utils/helpers');
const {
  getCachedResolve,
  cacheResolve,
  createJob,
  getJob,
  updateJob,
  activeDownloadCount,
  activeDownloadCountForIp,
  queuedJobCount,
  registerJobStarter,
  registerJobProcess,
  stopJobProcess,
  clearJobProcess,
  drainQueue
} = require('../utils/store');
const router = express.Router();
const INVALID_URL_ERROR = 'That does not look like a supported link. Paste a YouTube, TikTok, Instagram, Facebook, X, Pinterest or SoundCloud link.';
const MP3_BITRATES = ['128', '192', '320'];
const AUDIO_FORMATS = ['mp3', 'm4a', 'opus'];
const SUBS_MODES = ['none', 'embed', 'file'];
const SB_MODES = ['none', 'remove', 'remove-all', 'mark', 'mark-all'];
const library = require('../services/library');
const plugins = require('../services/plugins');
const EXT_CONTENT_TYPE = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4'
};
async function getResolveInfo(url, media, format) {
  const videoId = extractVideoId(url);
  if (!videoId) return null;
  const key = `youtube:${videoId}:${media}`;
  const wantsFormat = info => {
    if (!info || !Array.isArray(info.formats)) return false;
    if (media === 'audio') return info.formats.some(f => f.ext === 'mp3' || f.ext === 'm4a');
    return info.formats.some(f => f.formatId === format || f.label === format || f.quality === format);
  };
  const cached = getCachedResolve(key);
  if (cached && wantsFormat(cached)) return cached;
  let winner = null;
  try {
    winner = await platforms.resolveYoutubeMerged(url, {
      platform: 'youtube',
      id: videoId
    }, media, {
      ytdlpCapMs: config.raceYtdlpMergeCapMs
    });
  } catch (err) {
    if (err instanceof yts.UpstreamError && err.status === 400) throw err;
    winner = null;
  }
  if (winner && wantsFormat(winner)) {
    const wrapped = {
      platform: 'youtube',
      ...winner
    };
    cacheResolve(key, wrapped);
    return wrapped;
  }
  if (winner && winner.source === 'yt-dlp') {
    const wrapped = {
      platform: 'youtube',
      ...winner
    };
    cacheResolve(key, wrapped);
    return wrapped;
  }
  try {
    const dl = await ytdlp.info(url);
    if (dl && Array.isArray(dl.formats) && dl.formats.length > 0) {
      const wrapped = {
        platform: 'youtube',
        ...dl
      };
      cacheResolve(key, wrapped);
      return wrapped;
    }
  } catch (err) {
    if (err instanceof yts.UpstreamError && err.status === 400) throw err;
  }
  const data = await yts.resolve(url, media);
  const wrapped = {
    platform: 'youtube',
    source: 'ytsdownloader',
    ...data
  };
  cacheResolve(key, wrapped);
  return wrapped;
}
async function getDirectInfo(url, detected) {
  const key = `${detected.platform}:${detected.id}`;
  const cached = getCachedResolve(key);
  if (cached) return cached;
  let data = null;
  try {
    data = await platforms.resolveAny(url);
  } catch {
    data = null;
  }
  if (data && Array.isArray(data.formats) && data.formats.length > 0) {
    cacheResolve(key, data);
    return data;
  }
  try {
    const gallery = await gallerydl.info(url);
    if (gallery) {
      const wrapped = {
        platform: detected.platform,
        engine: 'gallery-dl',
        source: 'gallery-dl',
        videoId: detected.id,
        title: gallery.title,
        thumbnail: '',
        durationSeconds: null,
        hasAudio: false,
        formats: [{
          formatId: 'gallery',
          quality: gallery.ext.toUpperCase(),
          ext: gallery.ext,
          label: gallery.ext.toUpperCase()
        }],
        _direct: {
          gallery: {
            url: gallery.directUrl,
            filename: gallery.filename || `media.${gallery.ext}`,
            contentType: EXT_CONTENT_TYPE[gallery.ext] || 'application/octet-stream',
            referer: null
          }
        }
      };
      cacheResolve(key, wrapped);
      return wrapped;
    }
  } catch {}
  if (data) {
    cacheResolve(key, data);
    return data;
  }
  return null;
}
function findYtdlpFormat(info, format) {
  if (!Array.isArray(info.formats)) return null;
  return info.formats.find(f => f.formatId === format) || info.formats.find(f => f.label === format || f.quality === format) || null;
}
function runYtdlpJob(jobId, job) {
  const {
    child,
    getError
  } = ytdlp.startDownload({
    jobId,
    url: job.url,
    media: job.media,
    formatId: job.formatId,
    title: job.title,
    audioFormat: job.audioFormat || 'mp3',
    subs: job.subs || 'none',
    subLangs: job.subLangs || config.subLangs,
    sponsorblock: job.sponsorblock || config.sponsorblockDefault || 'none',
    speedLimit: job.speedLimit || config.downloadSpeedLimit || '',
    start: job.start,
    end: job.end,
    embedMetadata: config.embedMetadata,
    embedThumbnail: config.embedThumbnail,
    live: job.live === true,
    onProgress: p => {
      updateJob(jobId, {
        status: 'downloading',
        progressPercent: typeof p.percent === 'number' ? p.percent : undefined,
        progressSpeed: p.speed || undefined,
        progressEta: p.eta || undefined,
        progressStep: p.step || undefined
      });
    }
  });
  registerJobProcess(jobId, child);
  child.on('close', async code => {
    clearJobProcess(jobId);
    const current = getJob(jobId);
    // User-stopped jobs keep their "Stopped by the user." message.
    if (current && current.status === 'error' && current.error === 'Stopped by the user.') {
      drainQueue();
      return;
    }
    if (code === 0) {
      const file = ytdlp.findFinishedFile(jobId, job.media, job.audioFormat || 'mp3');
      await finishYtdlpFile(jobId, file, job.media, job.hasAudio);
      return;
    }
    const errMsg = getError();
    const canRetry = job.media !== 'audio' && current && current.progressiveUrl && !current.retryAttempted && /not available/i.test(errMsg);
    if (canRetry) {
      updateJob(jobId, {
        retryAttempted: true
      });
      const file = path.join(os.tmpdir(), `ytd-${jobId}.mp4`);
      try {
        await ytdlp.fetchDirectMedia(current.progressiveUrl, file);
        await finishYtdlpFile(jobId, file, job.media, job.hasAudio);
      } catch {
        updateJob(jobId, {
          status: 'error',
          error: errMsg
        });
      }
      return;
    }
    updateJob(jobId, {
      status: 'error',
      error: errMsg
    });
    drainQueue();
  });
  child.on('error', () => {
    clearJobProcess(jobId);
    updateJob(jobId, {
      status: 'error',
      error: 'Failed to start the download.'
    });
    drainQueue();
  });
}
function tryStartYtdlpJob(jobId) {
  if (activeDownloadCount() < config.maxConcurrentDownloads) {
    const job = getJob(jobId);
    if (!job) return false;
    updateJob(jobId, { status: 'starting' });
    runYtdlpJob(jobId, job);
    return true;
  }
  updateJob(jobId, { status: 'queued' });
  return false;
}
registerJobStarter((jobId, job) => runYtdlpJob(jobId, job));
function startYtdlpJob({
  url,
  media,
  formatId,
  title,
  platform,
  videoId,
  bitrate,
  hasAudio,
  progressiveUrl,
  subs,
  subLangs,
  audioFormat,
  sponsorblock,
  speedLimit,
  start,
  end,
  live,
  ip
}) {
  const jobId = createJob({
    type: 'ytdlp',
    media,
    url,
    formatId: formatId || null,
    title,
    platform,
    videoId,
    bitrate: bitrate || null,
    hasAudio: hasAudio === true,
    progressiveUrl: progressiveUrl || null,
    retryAttempted: false,
    subs: SUBS_MODES.includes(subs) ? subs : 'none',
    subLangs: String(subLangs || config.subLangs).slice(0, 60),
    audioFormat: AUDIO_FORMATS.includes(audioFormat) ? audioFormat : 'mp3',
    sponsorblock: SB_MODES.includes(sponsorblock) ? sponsorblock : 'none',
    speedLimit: typeof speedLimit === 'string' ? speedLimit.slice(0, 20) : '',
    start: start != null && Number(start) >= 0 ? Number(start) : null,
    end: end != null && Number(end) > 0 ? Number(end) : null,
    live: live === true,
    ip: ip || null,
    status: 'pending',
    expiresAt: Date.now() + Math.max(1, config.fileTtlMinutes) * 60 * 1000
  });
  tryStartYtdlpJob(jobId);
  return jobId;
}
async function finishYtdlpFile(jobId, file, media, hasAudio) {
  if (!file) {
    updateJob(jobId, {
      status: 'error',
      error: 'Download completed but no file was found.'
    });
    drainQueue();
    return;
  }
  if (media !== 'audio' && hasAudio === true) {
    let audio = null;
    try {
      audio = await ytdlp.fileHasAudio(file);
    } catch {
      audio = null;
    }
    if (audio === false) {
      try {
        fs.unlinkSync(file);
      } catch {}
      updateJob(jobId, {
        status: 'error',
        error: 'The downloaded file has no audio — please try again.'
      });
      drainQueue();
      return;
    }
  }
  const patch = { status: 'done', file };
  try {
    const subsFile = ytdlp.findSubsFile(jobId);
    if (subsFile) patch.subsFile = subsFile;
  } catch {}
  updateJob(jobId, patch);
  const job = getJob(jobId);
  try {
    library.record({ title: job && job.title ? job.title : 'Untitled', url: job ? job.url : '', platform: job ? job.platform : '', media, file, size: fs.existsSync(file) ? fs.statSync(file).size : null });
  } catch {}
  try {
    plugins.runHook('onDownloadComplete', { title: job ? job.title : '', url: job ? job.url : '', platform: job ? job.platform : '', media, file }).catch(() => {});
  } catch {}
  drainQueue();
}
async function tryProgressiveRescue(jobId, job) {
  const m = String(job.url || '').match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]{5,30})/);
  if (!m) return null;
  try {
    const igprogressive = require('../services/igprogressive');
    const prog = await igprogressive.fetchProgressiveUrl(m[1]);
    if (!prog || !prog.url) return null;
    const file = path.join(os.tmpdir(), `ytd-${jobId}.mp4`);
    await ytdlp.fetchDirectMedia(prog.url, file, {
      timeoutMs: 60000
    });
    let audio = null;
    try {
      audio = await ytdlp.fileHasAudio(file);
    } catch {
      audio = null;
    }
    if (audio === false) {
      try {
        fs.unlinkSync(file);
      } catch {}
      return null;
    }
    updateJob(jobId, {
      status: 'done',
      file
    });
    return {
      job: jobId,
      downloadUrl: `/api/download?job=${jobId}`
    };
  } catch {
    return null;
  }
}
async function tryProxyFallback(job) {
  try {
    const info = await platforms.resolveViaProxy(job.url);
    if (!info || info.engine === 'ytdlp' || !info._direct || !Array.isArray(info.formats)) return null;
    const isMedia = f => f && info._direct[f.formatId] && (job.media === 'audio' ? ['mp3', 'm4a'].includes(f.ext) : ['mp4', 'mov', 'webm'].includes(f.ext));
    const pick = job.media === 'audio' ? info.formats.find(f => isMedia(f) && (f.ext === 'mp3' || f.formatId === 'music')) || info.formats.find(isMedia) : info.formats.find(f => isMedia(f) && f.formatId === 'nowm') || info.formats.find(isMedia);
    const direct = pick && info._direct[pick.formatId];
    if (!direct || !direct.url) return null;
    const fbJobId = createJob({
      type: 'direct',
      platform: job.platform,
      videoId: job.videoId,
      url: job.url,
      quality: pick.formatId,
      title: info.title,
      directUrl: direct.url,
      filename: direct.filename,
      contentType: direct.contentType,
      referer: direct.referer || null,
      expiresAt: Date.now() + 10 * 60 * 1000,
      status: 'ready'
    });
    return {
      job: fbJobId,
      downloadUrl: `/api/download?job=${fbJobId}`
    };
  } catch {
    return null;
  }
}
async function tryGallerydlFallback(jobId, job) {
  try {
    const dir = path.join(os.tmpdir(), `gdl-${jobId}`);
    const files = await gallerydl.download(job.url, dir, { timeoutMs: 120000 });
    if (!files.length) return null;
    if (files.length === 1) {
      const file = files[0];
      const ext = path.extname(file).slice(1).toLowerCase();
      const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext);
      updateJob(jobId, { status: 'done', file, media: isImage ? 'image' : job.media });
      return { job: jobId, downloadUrl: `/api/download?job=${jobId}` };
    }
    const zipFile = path.join(os.tmpdir(), `ytd-${jobId}.zip`);
    await new Promise((resolvePromise, reject) => {
      const out = fs.createWriteStream(zipFile);
      const archive = archiver('zip', { zlib: { level: 6 } });
      archive.on('error', reject);
      out.on('close', resolvePromise);
      archive.pipe(out);
      for (const f of files) archive.file(f, { name: path.basename(f) });
      archive.finalize();
    });
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    updateJob(jobId, { status: 'done', file: zipFile, media: 'zip' });
    return { job: jobId, downloadUrl: `/api/download?job=${jobId}` };
  } catch {
    return null;
  }
}
function tryErrorFallback(jobId, job) {
  const candidates = [];
  if (job.platform === 'instagram' && job.media !== 'audio') {
    candidates.push(tryProgressiveRescue(jobId, job));
  }
  candidates.push(tryProxyFallback(job));
  candidates.push(tryGallerydlFallback(jobId, job));
  if (candidates.length === 0) return Promise.resolve(null);
  return new Promise(resolvePromise => {
    let pending = candidates.length;
    let settled = false;
    candidates.forEach(p => {
      Promise.resolve(p).then(v => {
        if (settled) return;
        if (v) {
          settled = true;
          resolvePromise(v);
          return;
        }
        pending -= 1;
        if (pending === 0) resolvePromise(null);
      }).catch(() => {
        if (settled) return;
        pending -= 1;
        if (pending === 0) resolvePromise(null);
      });
    });
  });
}
function ytdlpDownloadUrl(jobId, media) {
  return media === 'audio' ? `/api/mp3?job=${jobId}&bitrate=320` : `/api/download?job=${jobId}`;
}
router.post('/', async (req, res) => {
  const {
    url,
    format,
    bitrate,
    subs,
    subLangs,
    sponsorblock,
    speedLimit,
    start,
    end,
    live
  } = req.body || {};
  const extra = {
    sponsorblock: SB_MODES.includes(sponsorblock) ? sponsorblock : undefined,
    speedLimit: typeof speedLimit === 'string' ? speedLimit.slice(0, 20) : undefined,
    start: start != null && Number(start) >= 0 ? Number(start) : undefined,
    end: end != null && Number(end) > 0 ? Number(end) : undefined,
    live: live === true
  };
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const detected = platforms.detectPlatform(url);
  if (!detected) return res.status(400).json({
    error: INVALID_URL_ERROR
  });
  const videoId = detected.id;
  if (detected.platform !== 'youtube') {
    try {
      const info = await getDirectInfo(url, detected);
      if (!info) return res.status(400).json({
        error: INVALID_URL_ERROR
      });
      if (info.engine === 'ytdlp') {
        const isAudio = AUDIO_FORMATS.includes(format);
        let formatId = null;
        if (!isAudio) {
          const fmt = findYtdlpFormat(info, format);
          if (!fmt) return res.status(400).json({
            error: 'That format is not available for this link.'
          });
          formatId = fmt.formatId;
        }
        if (activeDownloadCountForIp(clientIp) >= config.maxActiveJobsPerIp) {
          return res.status(429).json({ error: 'Too many active downloads from your connection. Wait for one to finish.' });
        }
        if (activeDownloadCount() >= config.maxConcurrentDownloads && queuedJobCount() >= config.maxQueueSize) {
          return res.status(429).json({ error: 'The server is busy. Please try again shortly.' });
        }
        const jobId = startYtdlpJob({
          url,
          media: isAudio ? 'audio' : 'video',
          formatId,
          title: info.title,
          platform: detected.platform,
          videoId,
          hasAudio: info.hasAudio === true,
          progressiveUrl: info._progressiveUrl || null,
          bitrate: isAudio && format === 'mp3' ? MP3_BITRATES.includes(String(bitrate)) ? String(bitrate) : '320' : null,
          audioFormat: isAudio ? format : 'mp3',
          subs: SUBS_MODES.includes(subs) ? subs : 'none',
          subLangs: String(subLangs || config.subLangs).slice(0, 60),
          ...extra,
          ip: clientIp
        });
        return res.json({
          status: 'pending',
          job: jobId
        });
      }
      let fmt = null;
      if (AUDIO_FORMATS.includes(format)) {
        fmt = info.formats.find(f => f.ext === format) || null;
      } else {
        fmt = info.formats.find(f => f.formatId === format) || null;
      }
      if (!fmt) return res.status(400).json({
        error: 'That format is not available for this link.'
      });
      const direct = info._direct && info._direct[fmt.formatId];
      if (!direct || !direct.url) return res.status(502).json({
        error: 'Download link not available. Please resolve the link again.'
      });
      const jobId = createJob({
        type: 'direct',
        platform: detected.platform,
        videoId,
        url,
        quality: fmt.formatId,
        title: info.title,
        directUrl: direct.url,
        filename: direct.filename,
        contentType: direct.contentType,
        referer: direct.referer || null,
        expiresAt: Date.now() + 10 * 60 * 1000,
        status: 'ready'
      });
      return res.json({
        status: 'ready',
        job: jobId,
        downloadUrl: `/api/download?job=${jobId}`
      });
    } catch (err) {
      if (err instanceof yts.UpstreamError) return res.status(err.status).json({
        error: err.message
      });
      return res.status(502).json({
        error: 'Failed to prepare the download.'
      });
    }
  }
  const isAudio = AUDIO_FORMATS.includes(format);
  const audioFormat = isAudio ? format : 'mp3';
  const chosenBitrate = format === 'mp3' ? MP3_BITRATES.includes(String(bitrate)) ? String(bitrate) : '320' : null;
  try {
    const info = await getResolveInfo(url, isAudio ? 'audio' : 'video', format);
    if (!info) return res.status(400).json({
      error: INVALID_URL_ERROR
    });
    const ytdlpFmt = !isAudio ? findYtdlpFormat(info, format) : null;
    if (info.engine === 'ytdlp' || (ytdlpFmt && /^\d+$/.test(String(ytdlpFmt.formatId)))) {
      let formatId = null;
      if (!isAudio) {
        if (!ytdlpFmt) return res.status(400).json({
          error: 'That format is not available for this video.'
        });
        formatId = ytdlpFmt.formatId;
      }
      if (activeDownloadCountForIp(clientIp) >= config.maxActiveJobsPerIp) {
        return res.status(429).json({ error: 'Too many active downloads from your connection. Wait for one to finish.' });
      }
      if (activeDownloadCount() >= config.maxConcurrentDownloads && queuedJobCount() >= config.maxQueueSize) {
        return res.status(429).json({ error: 'The server is busy. Please try again shortly.' });
      }
      const jobId = startYtdlpJob({
        url,
        media: isAudio ? 'audio' : 'video',
        formatId,
        title: info.title,
        platform: 'youtube',
        videoId,
        hasAudio: info.hasAudio === true,
        progressiveUrl: info._progressiveUrl || null,
        bitrate: chosenBitrate,
        audioFormat,
        subs: SUBS_MODES.includes(subs) ? subs : 'none',
        subLangs: String(subLangs || config.subLangs).slice(0, 60),
        ...extra,
        ip: clientIp
      });
      return res.json({
        status: 'pending',
        job: jobId
      });
    }
    if (isAudio && format === 'm4a') {
      try {
        const dl = await ytdlp.info(url);
        if (dl && dl.hasAudio) {
          if (activeDownloadCountForIp(clientIp) >= config.maxActiveJobsPerIp) {
            return res.status(429).json({ error: 'Too many active downloads from your connection. Wait for one to finish.' });
          }
          const jobId = startYtdlpJob({
            url,
            media: 'audio',
            formatId: null,
            title: info.title,
            platform: 'youtube',
            videoId,
            hasAudio: true,
            progressiveUrl: dl._progressiveUrl || null,
            bitrate: null,
            audioFormat: 'm4a',
            subs: 'none',
            subLangs: config.subLangs,
            ...extra,
            ip: clientIp
          });
          return res.json({ status: 'pending', job: jobId });
        }
      } catch {}
      return res.status(400).json({ error: 'M4A is not available for this video.' });
    }
    if (info.source === 'mediadl' && info._direct) {
      let fmt = null;
      if (isAudio) {
        fmt = (info.formats || []).find(f => f.ext === 'mp3' || f.ext === 'm4a') || null;
      } else {
        fmt = (info.formats || []).find(f => f.formatId === format || f.label === format || f.quality === format) || null;
      }
      const direct = fmt && info._direct[fmt.formatId];
      if (direct && direct.url) {
        const jobId = createJob({
          type: 'direct',
          platform: 'youtube',
          videoId,
          url,
          quality: fmt.formatId,
          title: info.title,
          directUrl: direct.url,
          filename: direct.filename,
          contentType: direct.contentType,
          referer: direct.referer || null,
          expiresAt: Date.now() + 10 * 60 * 1000,
          status: 'ready'
        });
        return res.json({
          status: 'ready',
          job: jobId,
          downloadUrl: `/api/download?job=${jobId}`
        });
      }
    }
    let fmt = null;
    if (!isAudio) {
      fmt = (info.formats || []).find(f => f.formatId === format || f.label === format || f.quality === format) || null;
      if (!fmt) return res.status(400).json({
        error: 'That format is not available for this video.'
      });
    }
    const result = isAudio ? await yts.prepareAndWait('audio', {
      videoId,
      title: info.title,
      artist: info.channel
    }) : await yts.prepareAndWait('video', {
      videoId,
      formatId: fmt.formatId
    });
    if (!result.ready) {
      const jobId = createJob({
        type: isAudio ? 'audio' : 'video',
        videoId,
        quality: isAudio ? 'mp3' : fmt.formatId,
        bitrate: chosenBitrate,
        title: info.title,
        artist: info.channel,
        ytsJobToken: result.job,
        status: 'pending'
      });
      return res.json({
        status: 'pending',
        job: jobId
      });
    }
    const jobId = createJob({
      type: isAudio ? 'audio' : 'video',
      videoId,
      quality: isAudio ? 'mp3' : fmt.formatId,
      bitrate: chosenBitrate,
      title: info.title,
      artist: info.channel,
      ytsToken: result.token,
      ytsUrl: result.url || null,
      expiresAt: result.expiresAt,
      status: 'ready'
    });
    return res.json({
      status: 'ready',
      job: jobId,
      downloadUrl: isAudio ? `/api/mp3?job=${jobId}&bitrate=${chosenBitrate}` : `/api/download?job=${jobId}`
    });
  } catch (err) {
    if (err instanceof yts.UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    res.status(502).json({
      error: 'Failed to prepare the download.'
    });
  }
});
router.get('/', async (req, res) => {
  const job = getJob(req.query.job);
  if (!job) return res.status(404).json({
    error: 'Job not found. Please prepare again.'
  });
  if (job.type === 'ytdlp') {
    if (job.status === 'done') {
      if (job.fallbackJob) {
        return res.json({
          status: 'ready',
          job: job.fallbackJob,
          downloadUrl: `/api/download?job=${job.fallbackJob}`,
          fallback: 'proxy'
        });
      }
      return res.json({
        status: 'ready',
        job: req.query.job,
        downloadUrl: job.media === 'audio' ? `/api/mp3?job=${req.query.job}&bitrate=${job.bitrate || '320'}` : `/api/download?job=${req.query.job}`,
        engine: 'ytdlp',
        ...(job.subsFile ? { subsUrl: `/api/subs?job=${req.query.job}` } : {}),
        ...(job.media === 'zip' || job.media === 'image' ? { media: job.media } : {})
      });
    }
    if (job.status === 'error') {
      if (job.platform && job.platform !== 'youtube') {
        if (job.fallbackJob) {
          return res.json({
            status: 'ready',
            job: job.fallbackJob,
            downloadUrl: `/api/download?job=${job.fallbackJob}`,
            fallback: 'proxy'
          });
        }
        if (job.fallbackPending) {
          return res.json({
            status: 'pending',
            job: req.query.job
          });
        }
        if (!job.fallbackAttempted) {
          updateJob(req.query.job, {
            fallbackAttempted: true,
            fallbackPending: true
          });
          const saved = await tryErrorFallback(req.query.job, job);
          if (saved) {
            updateJob(req.query.job, {
              fallbackPending: false,
              fallbackJob: saved.job
            });
            return res.json({
              status: 'ready',
              job: saved.job,
              downloadUrl: saved.downloadUrl,
              fallback: 'proxy'
            });
          }
          updateJob(req.query.job, {
            fallbackPending: false
          });
        }
      }
      return res.status(502).json({
        error: job.error || 'Download failed.'
      });
    }
    return res.json({
      status: job.status === 'queued' ? 'queued' : 'pending',
      job: req.query.job,
      ...(typeof job.progressPercent === 'number' ? { progress: job.progressPercent } : {}),
      ...(job.progressSpeed ? { speed: job.progressSpeed } : {}),
      ...(job.progressEta ? { eta: job.progressEta } : {}),
      ...(job.progressStep ? { step: job.progressStep } : {})
    });
  }
  if (job.status === 'ready') {
    return res.json({
      status: 'ready',
      job: req.query.job,
      downloadUrl: job.type === 'audio' ? `/api/mp3?job=${req.query.job}&bitrate=${job.bitrate || '320'}` : `/api/download?job=${req.query.job}`
    });
  }
  try {
    const polled = await yts.pollPrepare(job.ytsJobToken);
    if (polled.status === 'ready') {
      const normalized = job.type === 'audio' ? {
        token: polled.token,
        expiresAt: polled.expiresAt
      } : {
        token: polled.job,
        url: polled.url,
        expiresAt: require('../utils/helpers').decodeTokenExpiry(polled.job)
      };
      updateJob(req.query.job, {
        status: 'ready',
        ytsToken: normalized.token,
        ytsUrl: normalized.url || null,
        expiresAt: normalized.expiresAt || Date.now() + 10 * 60 * 1000
      });
      return res.json({
        status: 'ready',
        job: req.query.job,
        downloadUrl: job.type === 'audio' ? `/api/mp3?job=${req.query.job}&bitrate=${job.bitrate || '320'}` : `/api/download?job=${req.query.job}`
      });
    }
    if (polled.status === 'failed') return res.status(502).json({
      error: polled.error || 'Preparation failed.'
    });
    return res.json({
      status: 'pending',
      job: req.query.job
    });
  } catch (err) {
    if (err instanceof yts.UpstreamError) return res.status(err.status).json({
      error: err.message
    });
    res.status(502).json({
      error: 'Failed to check the job.'
    });
  }
});
module.exports = router;
