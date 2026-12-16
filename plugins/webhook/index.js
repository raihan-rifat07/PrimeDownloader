// Built-in plugin: webhook notifier. POSTs a JSON event to WEBHOOK_URL on
// every completed download (and on summary completion). No key needed —
// the URL itself is the secret, set it in the environment.
const config = require('../../config');

async function post(event, payload) {
  if (!config.webhookUrl) return null;
  try {
    const res = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, at: new Date().toISOString(), ...payload }),
      signal: AbortSignal.timeout(10000)
    });
    return { status: res.status };
  } catch (err) {
    return { error: err.message };
  }
}

module.exports = {
  async onDownloadComplete(job) {
    return post('download.complete', { title: job.title, url: job.url, platform: job.platform, media: job.media });
  },
  async onSummary(job) {
    return post('summary.complete', { title: job.title, url: job.url });
  }
};
