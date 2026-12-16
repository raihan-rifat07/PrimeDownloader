const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../../config');
let cookiesFile = config.cookiesFile || '';
function getCookiesFile() {
  if (cookiesFile && fs.existsSync(cookiesFile)) return cookiesFile;
  return '';
}
function setCookiesFile(file) {
  cookiesFile = file || '';
  return cookiesFile;
}
function saveCookiesText(text) {
  const content = String(text || '');
  if (content.length > 256 * 1024) throw new Error('Cookies file is too large.');
  const looksNetscape = content.includes('# Netscape HTTP Cookie File') || content.split('\n').some(l => l.split('\t').length >= 6);
  if (!looksNetscape) throw new Error('That does not look like a cookies.txt file.');
  const dest = path.join(os.tmpdir(), 'prime-cookies.txt');
  fs.writeFileSync(dest, content, { mode: 0o600 });
  fs.chmodSync(dest, 0o600);
  cookiesFile = dest;
  return dest;
}
function clearCookies() {
  if (cookiesFile && cookiesFile.includes(os.tmpdir())) {
    try { fs.unlinkSync(cookiesFile); } catch {}
  }
  cookiesFile = '';
}
module.exports = { getCookiesFile, setCookiesFile, saveCookiesText, clearCookies };
