const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ytdlp = require('../src/services/ytdlp');
(async () => {
  const dest = path.join(process.cwd(), 'bin', 'yt-dlp');
  console.log(`Downloading the latest yt-dlp to ${dest} ...`);
  try {
    await ytdlp.downloadBinary(dest, { timeoutMs: 120000 });
    console.log('yt-dlp updated.');
  } catch (err) {
    console.error(`Update failed: ${err.message}`);
    process.exit(1);
  }
  const { execFile } = require('node:child_process');
  execFile(dest, ['--version'], (err, stdout) => {
    if (err) {
      console.error('Downloaded binary does not run.');
      process.exit(1);
    }
    console.log(`yt-dlp version: ${String(stdout).trim()}`);
  });
  if (fs.existsSync(path.join(os.tmpdir(), 'yt-dlp'))) {
    try { fs.unlinkSync(path.join(os.tmpdir(), 'yt-dlp')); } catch {}
  }
})();
