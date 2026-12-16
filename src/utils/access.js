const config = require('../../config');
function tokenAccepted(req) {
  if (!config.accessToken) return true;
  const header = req.get('x-access-token') || '';
  const query = req.query && req.query.token ? String(req.query.token) : '';
  const cookie = req.headers.cookie || '';
  const cookieToken = /(?:^|;\s*)prime_token=([^;]+)/.exec(cookie);
  return header === config.accessToken || query === config.accessToken || (cookieToken && decodeURIComponent(cookieToken[1]) === config.accessToken);
}
function requireAccessToken(req, res, next) {
  if (tokenAccepted(req)) return next();
  return res.status(401).json({ error: 'An access token is required. Add it in the settings on this page.' });
}
module.exports = { tokenAccepted, requireAccessToken };
