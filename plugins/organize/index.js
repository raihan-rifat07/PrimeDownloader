// Built-in plugin: organize-by-platform. Moves a finished download into a
// platform subfolder under the OS temp dir's prime-organized folder, so the
// library stays tidy without touching the file the server already served.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

module.exports = {
  async onDownloadComplete(job) {
    if (!job.file || !fs.existsSync(job.file)) return null;
    const platform = String(job.platform || 'other').replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'other';
    const dir = path.join(os.tmpdir(), 'prime-organized', platform);
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, path.basename(job.file));
    try {
      fs.copyFileSync(job.file, dest);
      return { copiedTo: dest };
    } catch (err) {
      return { error: err.message };
    }
  }
};
