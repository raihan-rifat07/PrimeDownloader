function createRateLimiter(limitPerMinute) {
  const hits = new Map();
  return function rateLimit(req, res, next) {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(ip);
    if (!entry || now - entry.windowStart >= 60000) {
      entry = {
        windowStart: now,
        count: 0
      };
      hits.set(ip, entry);
    }
    if (hits.size > 10000) {
      for (const [k, v] of hits) if (now - v.windowStart >= 60000) hits.delete(k);
    }
    entry.count += 1;
    if (entry.count > limitPerMinute) {
      res.set('Retry-After', Math.ceil((60000 - (now - entry.windowStart)) / 1000));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment.'
      });
    }
    next();
  };
}
module.exports = {
  createRateLimiter
};
