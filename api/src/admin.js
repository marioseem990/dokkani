// Admin console API. Separate from seller auth on purpose:
// own login, own short-lived token (scope: admin), mandatory TOTP, rate limits, audit log.
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { Seller, Product, Order, AdminAudit, PlanConfig } from './models.js';
import { jwtSecret, currentPlans } from './routes.js';
import { limit, clientIp } from './security.js';
import { isPro } from './plan.js';
import { newSecret, codeFor, otpauthUrl, newRecoveryCodes } from './twofa.js';
import { encryptSecret, decryptSecret } from './secrets.js';

const router = express.Router();
const SESSION = '20m';
const SOLD = ['confirmed', 'shipped', 'delivered'];
const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err);
  res.status(500).json({ error: 'server error' });
});

const norm = (v) => String(v || '').toLowerCase().trim();
const hashRecovery = (v) => crypto.createHash('sha256').update(String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const safeEq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

async function audit(req, action, extra = {}) {
  try {
    await AdminAudit.create({
      action,
      ip: clientIp(req),
      ua: String(req.headers['user-agent'] || '').slice(0, 200),
      ...extra,
    });
  } catch (e) {
    console.error('audit write failed', e.message);
  }
}

const sign = (admin, scope, expiresIn) => jwt.sign(
  { id: String(admin._id), scope, ver: admin.tokenVersion || 0 },
  jwtSecret(),
  { expiresIn, algorithm: 'HS256' },
);

// The admin session lives in its own HttpOnly cookie, separate from the seller one.
// Page scripts never see it, so there is no token for a script to lift.
const ADMIN_COOKIE = 'dk_admin';
const SESSION_SECONDS = 20 * 60;
const ENROLL_SECONDS = 10 * 60;

function setAdminCookie(req, res, token, seconds) {
  const secure = req.secure ? '; Secure' : '';
  res.append('Set-Cookie', `${ADMIN_COOKIE}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`);
}

function clearAdminCookie(req, res) {
  const secure = req.secure ? '; Secure' : '';
  res.append('Set-Cookie', `${ADMIN_COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

function tokenFromCookie(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === ADMIN_COOKIE) return part.slice(idx + 1).trim();
  }
  return '';
}

// Match a TOTP code and return the time step it matched, or 0. Steps already used are refused (replay protection).
function matchStep(secret, code, lastStep) {
  const entered = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(entered) || !secret) return 0;
  const now = Math.floor(Date.now() / 30000);
  for (const d of [0, -1, 1]) {
    const step = now + d;
    if (step > (lastStep || 0) && codeFor(secret, step) === entered) return step;
  }
  return 0;
}

// global admin rate limit (any /api/admin/* call)
router.use((req, res, next) => {
  if (limit(`adm:${clientIp(req)}`, 60, 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  next();
});

function requireScope(scope) {
  return async (req, res, next) => {
    const token = tokenFromCookie(req);
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    try {
      const p = jwt.verify(token, jwtSecret(), { algorithms: ['HS256'] });
      if (p.scope !== scope) return res.status(401).json({ error: 'unauthorized' });
      const admin = await Seller.findOne({ _id: p.id, role: 'admin' });
      if (!admin) return res.status(401).json({ error: 'unauthorized' });
      if ((p.ver || 0) !== (admin.tokenVersion || 0)) return res.status(401).json({ error: 'session expired' });
      if (scope === 'admin' && !admin.totpEnabled) return res.status(401).json({ error: 'unauthorized' });
      req.admin = admin;
      next();
    } catch {
      return res.status(401).json({ error: 'session expired' });
    }
  };
}
const adminAuth = requireScope('admin');
const enrollAuth = requireScope('admin-enroll');

/* ---- one-time bootstrap: no email verification, protected by ADMIN_BOOTSTRAP_TOKEN (Render env) ---- */
router.post('/bootstrap', wrap(async (req, res) => {
  const expected = process.env.ADMIN_BOOTSTRAP_TOKEN || '';
  if (expected.length < 32) return res.status(404).json({ error: 'not found' });
  if (limit(`adm-boot:${clientIp(req)}`, 5, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many attempts' });
  const { token, email, password } = req.body || {};
  if (!safeEq(token || '', expected)) {
    await audit(req, 'bootstrap_fail');
    return res.status(401).json({ error: 'unauthorized' });
  }
  // closed for good once any admin has 2FA enabled
  if (await Seller.exists({ role: 'admin', totpEnabled: true })) return res.status(404).json({ error: 'not found' });
  const mail = norm(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return res.status(400).json({ error: 'bad email' });
  const pw = String(password || '');
  if (pw.length < 16) return res.status(400).json({ error: 'password must be at least 16 characters' });
  let admin = await Seller.findOne({ email: mail });
  if (admin && admin.role !== 'admin') return res.status(409).json({ error: 'email belongs to a seller account' });
  const passwordHash = await bcrypt.hash(pw, 12);
  if (!admin) {
    const tag = crypto.randomBytes(6).toString('hex');
    admin = new Seller({ storeName: 'Admin', username: `zz-admin-${tag}`, email: mail, passwordHash, role: 'admin' });
  } else {
    admin.passwordHash = passwordHash;
  }
  admin.totpSecret = '';
  admin.totpEnabled = false;
  admin.recoveryHashes = [];
  admin.totpLastStep = 0;
  await admin.save();
  await audit(req, 'bootstrap', { actorId: admin._id, actorEmail: mail });
  setAdminCookie(req, res, sign(admin, 'admin-enroll', '10m'), ENROLL_SECONDS);
  res.json({ ok: true });
}));

// Enrollment: only with the short enroll token from bootstrap.
router.post('/2fa/setup', enrollAuth, wrap(async (req, res) => {
  const a = req.admin;
  if (a.totpEnabled) return res.status(400).json({ error: 'already enabled' });
  const s = newSecret();
  a.totpSecret = encryptSecret(s);
  await a.save();
  res.json({ secret: s, otpauth: otpauthUrl(s, a.email, 'Dokkani Admin') });
}));

router.post('/2fa/verify', enrollAuth, wrap(async (req, res) => {
  const a = req.admin;
  if (limit(`adm-2fa:${a._id}`, 8, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many attempts' });
  if (!a.totpSecret) return res.status(400).json({ error: 'run setup first' });
  const step = matchStep(decryptSecret(a.totpSecret), req.body?.code, 0);
  if (!step) return res.status(400).json({ error: 'wrong code' });
  const codes = newRecoveryCodes(8);
  a.recoveryHashes = codes.map(hashRecovery);
  a.totpEnabled = true;
  a.totpLastStep = step;
  await a.save();
  await audit(req, '2fa_enabled', { actorId: a._id, actorEmail: a.email });
  res.json({ ok: true, recoveryCodes: codes });
}));

/* ---- login: password + TOTP (or recovery code) in one request, generic errors, lockout ---- */
router.post('/auth/login', wrap(async (req, res) => {
  const { email, password, code, recoveryCode } = req.body || {};
  const mail = norm(email);
  const fail = async (why, admin) => {
    await audit(req, 'login_fail', { actorId: admin?._id, actorEmail: mail, detail: why });
    return res.status(401).json({ error: 'invalid credentials' });
  };
  if (limit(`adm-login:${clientIp(req)}`, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many attempts' });
  // lockout across restarts and IPs: 5 failures per account in 15 minutes
  const since = new Date(Date.now() - 15 * 60 * 1000);
  const fails = await AdminAudit.countDocuments({ action: 'login_fail', actorEmail: mail, createdAt: { $gte: since } });
  if (fails >= 5) return res.status(429).json({ error: 'account locked for 15 minutes' });
  const admin = await Seller.findOne({ email: mail, role: 'admin' });
  // always do the bcrypt work so timing does not reveal whether the account exists
  const ok = await bcrypt.compare(String(password || ''), admin?.passwordHash || '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi');
  if (!admin || !ok || !admin.totpEnabled) return fail('password', admin);
  let passed = false;
  const step = matchStep(decryptSecret(admin.totpSecret), code, admin.totpLastStep);
  if (step) {
    admin.totpLastStep = step;
    await admin.save();
    passed = true;
  } else if (recoveryCode) {
    const h = hashRecovery(recoveryCode);
    const list = admin.recoveryHashes || [];
    if (list.includes(h)) {
      admin.recoveryHashes = list.filter((x) => x !== h);
      await admin.save();
      passed = true;
    }
  }
  if (!passed) return fail('code', admin);
  await audit(req, 'login_success', { actorId: admin._id, actorEmail: mail });
  setAdminCookie(req, res, sign(admin, 'admin', SESSION), SESSION_SECONDS);
  res.json({ ok: true, expiresInMinutes: 20, email: admin.email });
}));

router.get('/me', adminAuth, (req, res) => res.json({ email: req.admin.email, role: 'admin' }));

// Signing out revokes the session itself: every admin token issued before this
// moment stops working, so a copy taken earlier is worthless.
router.post('/auth/logout', adminAuth, wrap(async (req, res) => {
  const admin = req.admin;
  admin.tokenVersion = (admin.tokenVersion || 0) + 1;
  await admin.save();
  await audit(req, 'logout', { actorId: admin._id, actorEmail: admin.email });
  clearAdminCookie(req, res);
  res.json({ ok: true });
}));

/* ---- scope: sellers list + Pro upgrade review (approve / reject) ---- */
router.get('/sellers', adminAuth, wrap(async (req, res) => {
  const sellers = await Seller.find({ role: { $ne: 'admin' } })
    .select('storeName username email plan proUntil createdAt')
    .sort({ createdAt: -1 })
    .limit(200);
  const ids = sellers.map((s) => s._id);
  const [pc, oc] = await Promise.all([
    Product.aggregate([{ $match: { sellerId: { $in: ids } } }, { $group: { _id: '$sellerId', n: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { sellerId: { $in: ids } } }, { $group: { _id: '$sellerId', n: { $sum: 1 }, last: { $max: '$createdAt' }, sold: { $sum: { $cond: [{ $in: ['$status', SOLD] }, '$total', 0] } } } }]),
  ]);
  const P = new Map(pc.map((x) => [String(x._id), x.n]));
  const O = new Map(oc.map((x) => [String(x._id), x]));
  res.json({
    sellers: sellers.map((s) => ({
      products: P.get(String(s._id)) || 0,
      orders: O.get(String(s._id))?.n || 0,
      soldTotal: O.get(String(s._id))?.sold || 0,
      lastOrderAt: O.get(String(s._id))?.last || null,
      id: String(s._id),
      storeName: s.storeName,
      username: s.username,
      email: s.email,
      plan: isPro(s) ? 'pro' : 'free',
      proUntil: isPro(s) ? s.proUntil : null,
      createdAt: s.createdAt,
    })),
  });
}));

// approve = grant Pro for 30 or 365 days; reject = back to the free plan
router.post('/sellers/:id/plan', adminAuth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'not found' });
  const seller = await Seller.findOne({ _id: req.params.id, role: { $ne: 'admin' } });
  if (!seller) return res.status(404).json({ error: 'not found' });
  const pro = req.body?.plan === 'pro';
  let days = 0;
  if (pro) {
    days = [30, 365].includes(Number(req.body?.days)) ? Number(req.body.days) : 30;
    const base = isPro(seller) && seller.proUntil ? new Date(seller.proUntil) : new Date();
    seller.plan = 'pro';
    seller.proUntil = new Date(base.getTime() + days * 86400000);
  } else {
    seller.plan = 'free';
    seller.proUntil = undefined;
  }
  await seller.save();
  await audit(req, pro ? 'approve' : 'reject', {
    actorId: req.admin._id,
    actorEmail: req.admin.email,
    targetId: String(seller._id),
    targetEmail: seller.email,
    detail: pro ? `pro ${days}d` : 'free',
  });
  res.json({ ok: true, plan: isPro(seller) ? 'pro' : 'free', proUntil: isPro(seller) ? seller.proUntil : null });
}));


// platform numbers: users, subscribers, total sold. Read-only.
router.get('/overview', adminAuth, wrap(async (req, res) => {
  const sellers = await Seller.find({ role: { $ne: 'admin' } }).select('plan proUntil createdAt').lean();
  const pro = sellers.filter((s) => isPro(s)).length;
  const agg = await Order.aggregate([
    { $match: { status: { $in: SOLD } } },
    { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
  ]);
  const allOrders = await Order.countDocuments({});
  const products = await Product.countDocuments({});
  const since = new Date(Date.now() - 30 * 86400000);
  const [newUsers, orders30] = await Promise.all([
    Seller.countDocuments({ role: { $ne: 'admin' }, createdAt: { $gte: since } }),
    Order.countDocuments({ createdAt: { $gte: since } }),
  ]);
  res.json({
    users: sellers.length,
    subscribed: pro,
    free: sellers.length - pro,
    products,
    ordersTotal: allOrders,
    ordersSold: agg[0]?.orders || 0,
    soldTotal: agg[0]?.revenue || 0,
    newUsers30d: newUsers,
    orders30d: orders30,
  });
}));

// per-seller activity, read-only (no customer details, no content)
router.get('/sellers/:id/activity', adminAuth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'not found' });
  const s = await Seller.findOne({ _id: req.params.id, role: { $ne: 'admin' } }).select('storeName username email plan proUntil createdAt').lean();
  if (!s) return res.status(404).json({ error: 'not found' });
  const [products, orders, recent, sold] = await Promise.all([
    Product.countDocuments({ sellerId: s._id }),
    Order.countDocuments({ sellerId: s._id }),
    Order.find({ sellerId: s._id }).sort({ createdAt: -1 }).limit(10).select('orderNumber status total createdAt').lean(),
    Order.aggregate([{ $match: { sellerId: s._id, status: { $in: SOLD } } }, { $group: { _id: null, n: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
  ]);
  res.json({
    seller: { id: String(s._id), storeName: s.storeName, username: s.username, email: s.email, plan: isPro(s) ? 'pro' : 'free', proUntil: isPro(s) ? s.proUntil : null, createdAt: s.createdAt },
    products,
    orders,
    soldOrders: sold[0]?.n || 0,
    soldTotal: sold[0]?.revenue || 0,
    lastOrderAt: recent[0]?.createdAt || null,
    recentOrders: recent.map((o) => ({ orderNumber: o.orderNumber, status: o.status, total: o.total, at: o.createdAt })),
  });
}));

// plan definitions
router.get('/plans', adminAuth, wrap(async (req, res) => res.json({ plans: await currentPlans() })));

router.put('/plans', adminAuth, wrap(async (req, res) => {
  const incoming = req.body?.plans || {};
  const current = await currentPlans();
  const next = {};
  for (const k of Object.keys(current)) {
    const v = incoming[k];
    if (!v) continue;
    const price = Number(v.price);
    const days = Number(v.days);
    if (!(price >= 0 && price <= 1000000) || !Number.isInteger(days) || days < 1 || days > 3660) {
      return res.status(400).json({ error: `invalid values for ${k}` });
    }
    next[k] = { price, days, label: String(v.label || current[k].label).slice(0, 30) };
  }
  const merged = { ...Object.fromEntries(Object.keys(current).map((k) => [k, { price: current[k].price, days: current[k].days, label: current[k].label }])), ...next };
  await PlanConfig.findOneAndUpdate({ key: 'plans' }, { plans: merged }, { upsert: true });
  await audit(req, 'plan_definition', { actorId: req.admin._id, actorEmail: req.admin.email, detail: JSON.stringify(next).slice(0, 500) });
  res.json({ plans: await currentPlans() });
}));

router.get('/audit', adminAuth, wrap(async (req, res) => {
  const rows = await AdminAudit.find({}).sort({ createdAt: -1 }).limit(100).lean();
  res.json({
    entries: rows.map((r) => ({ id: String(r._id), at: r.createdAt, action: r.action, actor: r.actorEmail, target: r.targetEmail, detail: r.detail, ip: r.ip })),
  });
}));

router.all('*', (req, res) => res.status(404).json({ error: 'not found' }));

export default router;
