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
const fs = require('node:fs');
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of resolveCache) if (now > v.expiresAt) resolveCache.delete(k);
  for (const [k, v] of jobs) {
    const expiry = v.expiresAt || v.createdAt + 10 * 60 * 1000;
    if (now > expiry + 60 * 1000) {
      if (v.file) fs.unlink(v.file, () => {});
      jobs.delete(k);
    }
  }
}, 5 * 60 * 1000).unref();
module.exports = {
  cacheResolve,
  getCachedResolve,
  createJob,
  getJob,
  updateJob
};
