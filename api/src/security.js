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
  // req.ip honours `trust proxy 1` (the real client as seen by Render's proxy).
  // The first X-Forwarded-For entry is client-controlled and must never be used.
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

// Basic hardening headers. No dependency, works behind Render's proxy.
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // API responses carry account data: never let a browser, proxy or CDN keep a copy
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; '));
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}
