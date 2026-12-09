const {
  execFile
} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
const DEST = path.join(__dirname, '..', 'bin', 'yt-dlp');
function tryBinary(bin) {
  return new Promise(resolve => {
    execFile(bin, ['--version'], {
      timeout: 15000
    }, (err, stdout) => {
      resolve(!err ? String(stdout || '').trim() : null);
    });
  });
}
async function main() {
  if (process.env.YTDLP_DISABLE === '1') {
    console.log('[setup-ytdlp] skipped (YTDLP_DISABLE=1)');
    return;
  }
  const candidates = ['/usr/local/bin/yt-dlp', 'yt-dlp', DEST, '/tmp/yt-dlp', path.join(os.homedir(), '.local', 'bin', 'yt-dlp')];
  for (const bin of [...new Set(candidates)]) {
    const v = await tryBinary(bin);
    if (v) {
      console.log(`[setup-ytdlp] already present: ${bin} (${v}) — skipping download`);
      return;
    }
  }
  console.log('[setup-ytdlp] no working yt-dlp found, downloading to bin/yt-dlp ...');
  try {
    const res = await fetch(YTDLP_URL, {
      signal: AbortSignal.timeout(60000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100000) throw new Error(`download too small (${buf.length} bytes) — likely an error page`);
    fs.mkdirSync(path.dirname(DEST), {
      recursive: true
    });
    fs.writeFileSync(DEST, buf, {
      mode: 0o755
    });
    fs.chmodSync(DEST, 0o755);
    const v = await tryBinary(DEST);
    if (!v) throw new Error('downloaded binary does not run');
    console.log(`[setup-ytdlp] installed bin/yt-dlp (${v})`);
  } catch (err) {
    console.warn(`[setup-ytdlp] download failed (${err.message}) — continuing without yt-dlp (proxy-only)`);
  }
}
main().catch(err => {
  console.warn(`[setup-ytdlp] failed (${err.message}) — continuing without yt-dlp (proxy-only)`);
});
