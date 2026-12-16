function classifyError(text) {
  const msg = String(text || '');
  if (/private video|this video is private/i.test(msg)) return { code: 'private', message: 'This video is private.' };
  if (/sign in to confirm|sign in to watch|login required|log in to|requires login|please log in/i.test(msg)) return { code: 'login-required', message: 'This video needs a login to watch.' };
  if (/not available in your country|geo.?blocked|geo.?restricted|blocked in your country/i.test(msg)) return { code: 'geo-blocked', message: 'This video is not available in the server region.' };
  if (/copyright/i.test(msg)) return { code: 'copyright', message: 'This video is blocked due to copyright.' };
  if (/drm|encrypted media|widevine/i.test(msg)) return { code: 'drm', message: 'This video is DRM-protected and cannot be downloaded.' };
  if (/live stream|is live|livestream/i.test(msg)) return { code: 'live', message: 'Live streams cannot be downloaded.' };
  if (/video unavailable|this video has been removed|video.*removed|video.*deleted|account.*(suspended|terminated|deleted)/i.test(msg)) return { code: 'removed', message: 'This video was removed or is unavailable.' };
  if (/unsupported url|url.*not supported|no video formats found|no formats/i.test(msg)) return { code: 'unsupported', message: 'This link is not supported.' };
  if (/http error 403|forbidden/i.test(msg)) return { code: 'forbidden', message: 'Access denied by the platform.' };
  if (/http error 404|not found/i.test(msg)) return { code: 'not-found', message: 'Video not found.' };
  if (/http error 429|too many requests|rate.?limit/i.test(msg)) return { code: 'rate-limited', message: 'Too many requests — please wait a moment.' };
  if (/timed out|timeout/i.test(msg)) return { code: 'timeout', message: 'The platform took too long to respond. Please try again.' };
  return { code: 'unknown', message: '' };
}
function friendlyError(text, fallback) {
  const found = classifyError(text);
  if (found.message) return found.message;
  const last = String(text || '').trim().split('\n').filter(Boolean).pop() || '';
  const clean = last.replace(/^ERROR:\s*/, '');
  if (!clean) return fallback || 'Download failed.';
  return clean.length > 120 ? `${clean.slice(0, 120)}…` : clean;
}
module.exports = { classifyError, friendlyError };
