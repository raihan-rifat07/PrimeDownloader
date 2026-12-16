const config = require('../../config');
const resolveCache = new Map();
const jobs = new Map();
function cacheResolve(key, data) {
  resolveCache.set(key, {
    data,
    expiresAt: Date.now() + config.resolveCacheTtlMs
  });
}
function getCachedResolve(key) {
  const entry = resolveCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    resolveCache.delete(key);
    return null;
  }
  return entry.data;
}
function createJob(job) {
  const id = require('./helpers').randomJobId();
  jobs.set(id, {
    ...job,
    status: job.status || 'ready',
    createdAt: Date.now()
  });
  return id;
}
function getJob(id) {
  return jobs.get(id) || null;
}
function updateJob(id, patch) {
  const job = jobs.get(id);
  if (job) Object.assign(job, patch);
  return job;
}
function deleteJob(id) {
  const job = jobs.get(id);
  if (job && job.file) {
    try {
      require('node:fs').unlinkSync(job.file);
    } catch {}
  }
  if (job && job.subsFile) {
    try {
      require('node:fs').unlinkSync(job.subsFile);
    } catch {}
  }
  return jobs.delete(id);
}
function activeDownloadCount() {
  let n = 0;
  for (const v of jobs.values()) {
    if (v.type === 'ytdlp' && (v.status === 'pending' || v.status === 'downloading' || v.status === 'starting')) n += 1;
  }
  return n;
}
function activeDownloadCountForIp(ip) {
  if (!ip) return 0;
  let n = 0;
  for (const v of jobs.values()) {
    if (v.type === 'ytdlp' && v.ip === ip && (v.status === 'pending' || v.status === 'downloading' || v.status === 'starting')) n += 1;
  }
  return n;
}
function queuedJobCount() {
  let n = 0;
  for (const v of jobs.values()) if (v.type === 'ytdlp' && v.status === 'queued') n += 1;
  return n;
}
function oldestQueuedJob() {
  let best = null;
  for (const [id, v] of jobs) {
    if (v.type === 'ytdlp' && v.status === 'queued' && (!best || v.createdAt < best.job.createdAt)) best = { id, job: v };
  }
  return best;
}
let jobStarter = null;
function registerJobStarter(fn) {
  jobStarter = fn;
}
// Running yt-dlp child processes, so a live (or stuck) download can be
// stopped from POST /api/jobs/:id/stop.
const jobProcesses = new Map();
function registerJobProcess(id, child) {
  if (child) jobProcesses.set(id, child);
}
function stopJobProcess(id) {
  const child = jobProcesses.get(id);
  if (!child) return false;
  try {
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 5000).unref?.();
    return true;
  } catch {
    return false;
  }
}
function clearJobProcess(id) {
  jobProcesses.delete(id);
}
function drainQueue() {
  if (!jobStarter) return;
  while (activeDownloadCount() < config.maxConcurrentDownloads) {
    const next = oldestQueuedJob();
    if (!next) return;
    updateJob(next.id, { status: 'starting' });
    try {
      jobStarter(next.id, next.job);
    } catch {
      updateJob(next.id, { status: 'error', error: 'Failed to start the download.' });
    }
  }
}
setInterval(drainQueue, 1000).unref();
const fs = require('node:fs');
setInterval(() => {
  const now = Date.now();
  const ttlMs = Math.max(1, config.fileTtlMinutes) * 60 * 1000;
  for (const [k, v] of resolveCache) if (now > v.expiresAt) resolveCache.delete(k);
  for (const [k, v] of jobs) {
    const expiry = v.expiresAt || v.createdAt + ttlMs;
    if (now > expiry + 60 * 1000) {
      if (v.file) fs.unlink(v.file, () => {});
      if (v.subsFile) fs.unlink(v.subsFile, () => {});
      jobs.delete(k);
    }
  }
}, 5 * 60 * 1000).unref();
module.exports = {
  cacheResolve,
  getCachedResolve,
  createJob,
  getJob,
  updateJob,
  deleteJob,
  activeDownloadCount,
  activeDownloadCountForIp,
  queuedJobCount,
  registerJobStarter,
  drainQueue,
  registerJobProcess,
  stopJobProcess,
  clearJobProcess
};
