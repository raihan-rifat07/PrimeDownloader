const dns = require('node:dns').promises;
const net = require('node:net');
function isPrivateIp(ip) {
  if (net.isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 0) return true;
    return false;
  }
  if (net.isIP(ip) === 6) {
    const low = ip.toLowerCase();
    if (low === '::1' || low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd')) return true;
    return false;
  }
  return true;
}
async function assertPublicUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('That does not look like a valid URL.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http(s) URLs are supported.');
  if (u.username || u.password) throw new Error('URLs with credentials are not supported.');
  const host = u.hostname;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) throw new Error('That host is not allowed.');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('That host is not allowed.');
    return u.toString();
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve that host.');
  }
  if (!addrs || !addrs.length) throw new Error('Could not resolve that host.');
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('That host is not allowed.');
  return u.toString();
}
module.exports = { assertPublicUrl, isPrivateIp };
