// Small, dependency-free security helpers.

const buckets = new Map();

// Sliding-window counter. Returns true when the caller should be blocked.
export function limit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  const blocked = arr.length >= max;
  if (!blocked) arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 20000) buckets.clear();
  return blocked;
}

export function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  const raw = (Array.isArray(xf) ? xf[0] : xf) || req.ip || 'unknown';
  return String(raw).split(',')[0].trim();
}

// Basic hardening headers. No dependency, works behind Render's proxy.
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}
