import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Seller, Product, Order, Message, PlanConfig } from './models.js';
import { normalizePhone, readReply, slugifyUsername, RESERVED } from './utils.js';
import { sendOrderConfirmation, notifySellerNewOrder, logInbound, sendText, findSellerForWebhook } from './whatsapp.js';
import { limit, clientIp } from './security.js';
import { sendSignupNotice, sendResetCode, mailConfigured } from './mail.js';
import crypto from 'node:crypto';
import { PLANS, PRO_FEATURES, isPro, publicPlan, FREE_PRODUCT_LIMIT, FREE_ADS_MONTHLY, FREE_EXPORT_MONTHLY, ownerWhatsapp } from './plan.js';
import { askAssistant, listModels, probeModel, writePost } from './chat.js';
import { newSecret, verifyCode, otpauthUrl, newRecoveryCodes } from './twofa.js';
import { runBackup, lastBackup } from './backup.js';
import { encryptSecret, decryptSecret } from './secrets.js';

const router = express.Router();
const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err);
  res.status(500).json({ error: 'حصلت مشكلة في السيرفر' });
});

let devSecret = null;
const secret = () => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  // never fall back to a shared default: a random per-process secret is unguessable
  if (!devSecret) {
    console.error('JWT_SECRET is not set; using a random per-process secret (sessions reset on restart)');
    devSecret = crypto.randomBytes(32).toString('hex');
  }
  return devSecret;
};
const sign = (seller) => jwt.sign({ id: String(seller._id), ver: seller.tokenVersion || 0 }, secret(), { expiresIn: '30d', algorithm: 'HS256' });
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bumpSessions = (seller) => { seller.tokenVersion = (seller.tokenVersion || 0) + 1; };

// The seller session lives in an HttpOnly cookie so page scripts can never read it.
// A Bearer header is still accepted for API clients and for browsers that already
// hold a token from before this change.
const SESSION_COOKIE = 'dk_session';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

function setSessionCookie(req, res, token) {
  const secure = req.secure ? '; Secure' : '';
  res.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure}`);
}

function clearSessionCookie(req, res) {
  const secure = req.secure ? '; Secure' : '';
  res.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function tokenFrom(req) {
  // Cookie only: a token that page scripts can read is a token they can steal.
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE) return part.slice(idx + 1).trim();
  }
  return '';
}

export { secret as jwtSecret };
export function publicSeller(s) {
  return {
    id: s._id,
    storeName: s.storeName,
    username: s.username,
    email: s.email,
    phone: s.phone,
    bio: s.bio,
    shippingFee: s.shippingFee,
    whatsappMode: s.whatsappMode,
    metaPhoneNumberId: s.metaPhoneNumberId,
    hasMetaToken: Boolean(s.metaToken),
    twoFactorEnabled: Boolean(s.totpEnabled),
    ...publicPlan(s),
    createdAt: s.createdAt,
  };
}

function publicProduct(p) {
  return {
    id: p._id,
    title: p.title,
    description: p.description,
    price: p.price,
    stock: p.stock,
    options: p.options,
    active: p.active,
    imageUrl: !p.image
      ? ''
      : /^(https?:|\/)/.test(p.image)
        ? p.image
        : `/api/img/${p._id}?v=${new Date(p.updatedAt).getTime()}`,
    createdAt: p.createdAt,
  };
}

async function auth(req, res, next) {
  const token = tokenFrom(req);
  if (!token) return res.status(401).json({ error: 'محتاج تسجيل الدخول' });
  try {
    const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    if (payload.scope) return res.status(401).json({ error: 'الجلسة انتهت، سجّل الدخول تاني' });
    const seller = await Seller.findById(payload.id);
    if (!seller) return res.status(401).json({ error: 'الحساب مش موجود' });
    if ((payload.ver || 0) !== (seller.tokenVersion || 0)) return res.status(401).json({ error: 'الجلسة انتهت، سجّل الدخول تاني' });
    if (seller.role === 'admin') return res.status(403).json({ error: 'الحساب ده مش حساب متجر' });
    req.seller = seller;
    next();
  } catch {
    return res.status(401).json({ error: 'الجلسة انتهت، سجّل الدخول تاني' });
  }
}

async function optionalAuth(req, res, next) {
  const token = tokenFrom(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    const found = payload.scope ? null : await Seller.findOne({ _id: payload.id, role: { $ne: 'admin' } });
    req.seller = found && (payload.ver || 0) === (found.tokenVersion || 0) ? found : null;
  } catch {
    req.seller = null;
  }
  return next();
}

/* ---- monthly AI quota: one counter per seller per calendar month ---- */

const aiMonthKey = () => new Date().toISOString().slice(0, 7);

export function aiCap(seller) {
  const base = Number(process.env.AI_MONTHLY_CAP || 0) || 200;
  return isPro(seller) ? base * 5 : base;
}

async function takeAiCredit(seller) {
  const month = aiMonthKey();
  const cap = aiCap(seller);
  let doc = await Seller.findOneAndUpdate(
    { _id: seller._id, aiMonth: month, aiCount: { $lt: cap } },
    { $inc: { aiCount: 1 } },
    { new: true }
  );
  if (!doc) {
    // first request of a new month (or a doc that predates the counter)
    doc = await Seller.findOneAndUpdate(
      { _id: seller._id, aiMonth: { $ne: month } },
      { $set: { aiMonth: month, aiCount: 1 } },
      { new: true }
    );
  }
  if (!doc) {
    const cur = await Seller.findById(seller._id).lean();
    console.log(`ai quota refused seller=${seller.username} month=${month} used=${cur?.aiCount ?? '?'} cap=${cap}`);
    return { ok: false, used: cur?.aiCount ?? cap, cap, month };
  }
  console.log(`ai usage seller=${seller.username} month=${month} used=${doc.aiCount} cap=${cap}`);
  return { ok: true, used: doc.aiCount, cap, month };
}

const aiRefusal = (cap) => `خلصت حصتك الشهرية من المساعد الذكي (${cap} طلب). الحصة بتتجدد أول الشهر الجاي.`;

/* ---- monthly «إعلاني» allowance: free plan has a fixed number of ad texts per month ---- */

async function takeAdCredit(seller) {
  if (isPro(seller)) return { ok: true, used: 0, cap: Infinity, month: aiMonthKey(), unlimited: true };
  const month = aiMonthKey();
  const cap = FREE_ADS_MONTHLY;
  let doc = await Seller.findOneAndUpdate(
    { _id: seller._id, adsMonth: month, adsCount: { $lt: cap } },
    { $inc: { adsCount: 1 } },
    { new: true }
  );
  if (!doc) {
    doc = await Seller.findOneAndUpdate(
      { _id: seller._id, adsMonth: { $ne: month } },
      { $set: { adsMonth: month, adsCount: 1 } },
      { new: true }
    );
  }
  if (!doc) {
    const cur = await Seller.findById(seller._id).lean();
    return { ok: false, used: cur?.adsCount ?? cap, cap, month };
  }
  return { ok: true, used: doc.adsCount, cap, month };
}

/* ---------------- auth ---------------- */

router.post('/auth/signup', wrap(async (req, res) => {
  if (limit(`signup:${clientIp(req)}`, 8, 60 * 60 * 1000)) {
    return res.status(429).json({ error: 'عملت حسابات كتير من نفس الجهاز. جرّب بعد شوية.' });
  }
  const { storeName, username, email, password, phone, bio } = req.body || {};
  if (!storeName || !username || !email || !password) return res.status(400).json({ error: 'كل الحقول مطلوبة' });
  if (String(password).length < 8 || String(password).length > 200) return res.status(400).json({ error: 'الباسورد 8 حروف على الأقل' });
  const uname = slugifyUsername(username);
  if (uname.length < 3) return res.status(400).json({ error: 'اللينك لازم يكون 3 حروف على الأقل وبالإنجليزي' });
  if (RESERVED.has(uname)) return res.status(400).json({ error: 'الاسم ده محجوز، اختار غيره' });
  if (await Seller.findOne({ username: uname })) return res.status(409).json({ error: 'اللينك ده متاخد' });
  if (await Seller.findOne({ email: String(email).toLowerCase() })) return res.status(409).json({ error: 'الإيميل مسجّل قبل كده' });
  const passwordHash = await bcrypt.hash(String(password), 10);
  const seller = await Seller.create({
    storeName: String(storeName).trim(),
    username: uname,
    email: String(email).toLowerCase().trim(),
    passwordHash,
    phone: normalizePhone(phone || ''),
    bio: bio || '',
  });
  sendSignupNotice(seller).catch(() => {});
  const token = sign(seller);
  setSessionCookie(req, res, token);
  res.json({ seller: publicSeller(seller) });
}));

/* ---- forgot password: code by email, then a real reset ---- */

router.post('/auth/forgot', wrap(async (req, res) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const key = `forgot:${clientIp(req)}:${email}`;
  if (limit(key, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'طلبت كود كتير. استنى ربع ساعة وجرّب تاني.' });
  }
  if (!mailConfigured()) {
    return res.status(503).json({ error: 'استرجاع الباسورد مش مفعّل دلوقتي. كلم صاحب المتجر على واتساب.' });
  }
  const seller = await Seller.findOne({ email, role: { $ne: 'admin' } });
  if (seller) {
    const code = String(crypto.randomInt(100000, 1000000));
    seller.resetCodeHash = await bcrypt.hash(code, 10);
    seller.resetCodeExpires = new Date(Date.now() + 15 * 60 * 1000);
    seller.resetAttempts = 0;
    await seller.save();
    sendResetCode(seller, code).catch(() => {});
  }
  res.json({ ok: true, message: 'لو الإيميل ده مسجّل عندنا، هيوصلك كود خلال دقيقة.' });
}));

router.post('/auth/reset', wrap(async (req, res) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const code = String(req.body?.code || '').trim();
  const password = String(req.body?.password || '');
  if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'الباسورد الجديد 8 حروف على الأقل' });
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'الكود 6 أرقام' });
  const key = `reset:${clientIp(req)}:${email}`;
  if (limit(key, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'محاولات كتير، استنى شوية' });
  const seller = await Seller.findOne({ email, role: { $ne: 'admin' } });
  if (!seller || !seller.resetCodeHash || !seller.resetCodeExpires) {
    return res.status(400).json({ error: 'الكود غلط أو انتهت صلاحيته' });
  }
  if (seller.resetCodeExpires.getTime() < Date.now()) {
    seller.resetCodeHash = '';
    seller.resetCodeExpires = undefined;
    await seller.save();
    return res.status(400).json({ error: 'الكود انتهت صلاحيته، اطلب واحد جديد' });
  }
  const ok = await bcrypt.compare(code, seller.resetCodeHash);
  if (!ok) {
    seller.resetAttempts = (seller.resetAttempts || 0) + 1;
    if (seller.resetAttempts >= 5) {
      seller.resetCodeHash = '';
      seller.resetCodeExpires = undefined;
    }
    await seller.save();
    return res.status(400).json({ error: 'الكود غلط أو انتهت صلاحيته' });
  }
  seller.passwordHash = await bcrypt.hash(password, 10);
  bumpSessions(seller);
  seller.resetCodeHash = '';
  seller.resetCodeExpires = undefined;
  seller.resetAttempts = 0;
  await seller.save();
  // a password reset must not bypass two-factor: no token when 2FA is on
  if (seller.totpEnabled) {
    return res.json({ twoFactor: true, message: 'الباسورد اتغيّر. سجّل دخول بالكود من تطبيق الأوثنتيكيتور.' });
  }
  const token = sign(seller);
  setSessionCookie(req, res, token);
  return res.json({ seller: publicSeller(seller) });
}));

router.post('/auth/login', wrap(async (req, res) => {
  const { email, password, code, recoveryCode } = req.body || {};
  const key = `login:${clientIp(req)}:${String(email || '').toLowerCase().trim()}`;
  if (limit(key, 12, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'محاولات دخول كتير. استنى ربع ساعة وجرّب تاني.' });
  }
  // per-account cap across all IPs (slows distributed guessing, incl. 2FA codes)
  if (limit(`login-acct:${String(email || '').toLowerCase().trim()}`, 30, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'محاولات دخول كتير. استنى ربع ساعة وجرّب تاني.' });
  }
  const seller = await Seller.findOne({ email: String(email || '').toLowerCase().trim(), role: { $ne: 'admin' } });
  if (!seller) return res.status(401).json({ error: 'الإيميل أو الباسورد غلط' });
  const ok = await bcrypt.compare(String(password || ''), seller.passwordHash);
  if (!ok) return res.status(401).json({ error: 'الإيميل أو الباسورد غلط' });
  if (seller.totpEnabled) {
    const hasCode = Boolean(code || recoveryCode);
    if (!hasCode) {
      return res.status(401).json({ twoFactor: true, error: 'اكتب كود المصادقة من تطبيق الأوثنتيكيتور' });
    }
    let passed = false;
    if (code) passed = verifyCode(decryptSecret(seller.totpSecret), code);
    if (!passed && recoveryCode) {
      const h = hashRecovery(recoveryCode);
      const list = seller.recoveryHashes || [];
      if (list.includes(h)) {
        seller.recoveryHashes = list.filter((x) => x !== h);
        await seller.save();
        passed = true;
        console.log(`2fa recovery code used seller=${seller.username} left=${seller.recoveryHashes.length}`);
      }
    }
    if (!passed) {
      console.log(`2fa rejected seller=${seller.username} ip=${clientIp(req)}`);
      return res.status(401).json({ twoFactor: true, error: 'الكود غلط. جرّب كود جديد أو كود استرجاع.' });
    }
  }
  const token = sign(seller);
  setSessionCookie(req, res, token);
  res.json({ seller: publicSeller(seller) });
}));

// Ends the browser session: the HttpOnly cookie is cleared server-side, so nothing
// is left behind in the page.
router.post('/auth/logout', wrap(async (req, res) => {
  // Revoke for real: every token issued before this point stops working, so a copy
  // taken from an old build's localStorage dies here instead of living 30 days.
  const token = tokenFrom(req);
  if (token) {
    try {
      const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
      if (!payload.scope) {
        const seller = await Seller.findById(payload.id);
        if (seller) {
          bumpSessions(seller);
          await seller.save();
        }
      }
    } catch {}
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
}));

/* ---------------- two-factor (TOTP) ---------------- */

function hashRecovery(value) {
  const norm = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(norm).digest('hex');
}

router.get('/auth/2fa', auth, wrap(async (req, res) => {
  res.json({
    enabled: Boolean(req.seller.totpEnabled),
    recoveryLeft: (req.seller.recoveryHashes || []).length,
  });
}));

router.post('/auth/2fa/setup', auth, wrap(async (req, res) => {
  const s = req.seller;
  if (s.totpEnabled) return res.status(400).json({ error: 'المصادقة الثنائية مفعّلة. اقفلها الأول بالكود لو عايز تعيد الإعداد.' });
  const secretValue = newSecret();
  s.totpSecret = encryptSecret(secretValue);
  s.totpEnabled = false;
  s.recoveryHashes = [];
  await s.save();
  res.json({ secret: secretValue, otpauth: otpauthUrl(secretValue, s.email) });
}));

router.post('/auth/2fa/enable', auth, wrap(async (req, res) => {
  const s = req.seller;
  if (!s.totpSecret) return res.status(400).json({ error: 'ابدأ الإعداد الأول' });
  if (!verifyCode(decryptSecret(s.totpSecret), req.body?.code)) {
    return res.status(400).json({ error: 'الكود غلط. جرّب الكود اللي في التطبيق دلوقتي.' });
  }
  const codes = newRecoveryCodes(8);
  s.recoveryHashes = codes.map(hashRecovery);
  s.totpEnabled = true;
  await s.save();
  console.log(`2fa enabled seller=${s.username} recoveryCodes=${codes.length}`);
  res.json({ ok: true, recoveryCodes: codes });
}));

router.post('/auth/2fa/recovery/new', auth, wrap(async (req, res) => {
  const s = req.seller;
  if (!s.totpEnabled) return res.status(400).json({ error: 'المصادقة الثنائية مش مفعّلة' });
  if (!verifyCode(decryptSecret(s.totpSecret), req.body?.code)) return res.status(400).json({ error: 'الكود غلط' });
  const codes = newRecoveryCodes(8);
  s.recoveryHashes = codes.map(hashRecovery);
  await s.save();
  console.log(`2fa recovery codes regenerated seller=${s.username}`);
  res.json({ ok: true, recoveryCodes: codes });
}));

router.post('/auth/2fa/disable', auth, wrap(async (req, res) => {
  const s = req.seller;
  if (!s.totpEnabled) return res.json({ ok: true });
  const byCode = verifyCode(decryptSecret(s.totpSecret), req.body?.code);
  const byRecovery = Boolean(req.body?.recoveryCode) && (s.recoveryHashes || []).includes(hashRecovery(req.body.recoveryCode));
  if (!byCode && !byRecovery) return res.status(400).json({ error: 'الكود غلط' });
  s.totpEnabled = false;
  s.totpSecret = '';
  s.recoveryHashes = [];
  bumpSessions(s);
  await s.save();
  console.log(`2fa disabled seller=${s.username}`);
  const token = sign(s);
  setSessionCookie(req, res, token);
  res.json({ ok: true });
}));

router.get('/me', auth, wrap(async (req, res) => {
  const sellerId = req.seller._id;
  const [total, byStatus, revenue, lowStock] = await Promise.all([
    Order.countDocuments({ sellerId }),
    Order.aggregate([{ $match: { sellerId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { sellerId, status: { $in: ['confirmed', 'shipped', 'delivered'] } } },
      { $group: { _id: null, sum: { $sum: '$total' } } },
    ]),
    Product.countDocuments({ sellerId, active: true, stock: { $lte: 2 } }),
  ]);
  const counts = byStatus.reduce((acc, r) => ({ ...acc, [r._id]: r.n }), {});
  const month = aiMonthKey();
  res.json({
    seller: publicSeller(req.seller),
    ai: {
      used: req.seller.aiMonth === month ? req.seller.aiCount : 0,
      cap: aiCap(req.seller),
      month,
    },
    ads: isPro(req.seller)
      ? { used: 0, cap: 0, unlimited: true, month }
      : { used: req.seller.adsMonth === month ? req.seller.adsCount : 0, cap: FREE_ADS_MONTHLY, month },
    exports: isPro(req.seller)
      ? { used: 0, cap: 0, unlimited: true, month }
      : { used: req.seller.exportMonth === month ? req.seller.exportCount : 0, cap: FREE_EXPORT_MONTHLY, month },
    stats: {
      orders: total,
      counts,
      confirmedRevenue: revenue[0]?.sum || 0,
      lowStock,
      newOrders: counts.new || 0,
    },
  });
}));

/* ---------------- settings ---------------- */

router.patch('/settings', auth, wrap(async (req, res) => {
  const s = req.seller;
  const b = req.body || {};
  if (b.storeName !== undefined) s.storeName = String(b.storeName).trim() || s.storeName;
  if (b.bio !== undefined) s.bio = String(b.bio).slice(0, 200);
  if (b.phone !== undefined) s.phone = normalizePhone(b.phone);
  if (b.shippingFee !== undefined) s.shippingFee = Math.max(0, Number(b.shippingFee) || 0);
  if (b.whatsappMode !== undefined && ['link', 'simulated', 'meta'].includes(b.whatsappMode)) s.whatsappMode = b.whatsappMode;
  if (b.metaPhoneNumberId !== undefined) s.metaPhoneNumberId = String(b.metaPhoneNumberId).trim();
  if (b.metaToken) s.metaToken = encryptSecret(String(b.metaToken).trim());
  if (b.clearMetaToken) s.metaToken = '';
  if (b.username !== undefined) {
    const uname = slugifyUsername(b.username);
    if (uname.length < 3 || RESERVED.has(uname)) return res.status(400).json({ error: 'اللينك غير صالح' });
    const taken = await Seller.findOne({ username: uname, _id: { $ne: s._id } });
    if (taken) return res.status(409).json({ error: 'اللينك ده متاخد' });
    s.username = uname;
  }
  await s.save();
  res.json({ seller: publicSeller(s) });
}));

router.post('/settings/password', auth, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (String(newPassword || '').length < 8 || String(newPassword).length > 200) return res.status(400).json({ error: 'الباسورد الجديد 8 حروف على الأقل' });
  const ok = await bcrypt.compare(String(currentPassword || ''), req.seller.passwordHash);
  if (!ok) return res.status(401).json({ error: 'الباسورد الحالي غلط' });
  req.seller.passwordHash = await bcrypt.hash(String(newPassword), 10);
  bumpSessions(req.seller);
  await req.seller.save();
  // keep the current device signed in, kill every other session
  const token = sign(req.seller);
  setSessionCookie(req, res, token);
  res.json({ ok: true });
}));

/* ---------------- products ---------------- */

router.get('/products', auth, wrap(async (req, res) => {
  const products = await Product.find({ sellerId: req.seller._id }).sort({ createdAt: -1 });
  res.json({ products: products.map(publicProduct) });
}));

router.post('/products', auth, wrap(async (req, res) => {
  if (!isPro(req.seller)) {
    const count = await Product.countDocuments({ sellerId: req.seller._id });
    if (count >= FREE_PRODUCT_LIMIT) {
      return res.status(402).json({ error: `الخطة المجانية بتسمح بـ ${FREE_PRODUCT_LIMIT} منتجات. ترقية لبرو تفتحلك منتجات غير محدودة.`, upgrade: true });
    }
  }
  const b = req.body || {};
  if (!b.title || b.price === undefined) return res.status(400).json({ error: 'اسم المنتج والسعر مطلوبين' });
  const image = typeof b.image === 'string' ? b.image : '';
  if (image && !/^(data:image\/(png|jpeg|webp|gif);base64,|https:\/\/)/i.test(image)) return res.status(400).json({ error: 'نوع الصورة غير مدعوم' });
  if (image && image.length > 900000) return res.status(413).json({ error: 'الصورة كبيرة، جرّب صورة أصغر' });
  const product = await Product.create({
    sellerId: req.seller._id,
    title: String(b.title).trim(),
    description: String(b.description || '').slice(0, 600),
    price: Math.max(0, Number(b.price) || 0),
    stock: Math.max(0, Number(b.stock) || 0),
    options: Array.isArray(b.options) ? b.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 10) : [],
    image,
    active: b.active === undefined ? true : Boolean(b.active),
  });
  res.json({ product: publicProduct(product) });
}));

router.patch('/products/:id', auth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'مش موجود' });
  const p = await Product.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!p) return res.status(404).json({ error: 'المنتج مش موجود' });
  const b = req.body || {};
  if (b.title !== undefined) p.title = String(b.title).trim();
  if (b.description !== undefined) p.description = String(b.description).slice(0, 600);
  if (b.price !== undefined) p.price = Math.max(0, Number(b.price) || 0);
  if (b.stock !== undefined) p.stock = Math.max(0, Number(b.stock) || 0);
  if (b.options !== undefined) p.options = Array.isArray(b.options) ? b.options.map(String).filter(Boolean).slice(0, 10) : [];
  if (b.active !== undefined) p.active = Boolean(b.active);
  if (b.image !== undefined) {
    if (typeof b.image === 'string' && b.image.length > 900000) return res.status(413).json({ error: 'الصورة كبيرة، جرّب صورة أصغر' });
    if (typeof b.image === 'string' && b.image && !/^(data:image\/(png|jpeg|webp|gif);base64,|https:\/\/)/i.test(b.image)) return res.status(400).json({ error: 'نوع الصورة غير مدعوم' });
    p.image = typeof b.image === 'string' ? b.image : '';
  }
  await p.save();
  res.json({ product: publicProduct(p) });
}));

router.delete('/products/:id', auth, wrap(async (req, res) => {
  await Product.deleteOne({ _id: req.params.id, sellerId: req.seller._id });
  res.json({ ok: true });
}));

router.get('/img/:id', wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).end();
  const p = await Product.findById(req.params.id).select('image updatedAt');
  if (!p || !p.image) return res.status(404).end();
  if (/^https?:\/\//i.test(p.image)) return res.redirect(p.image);
  const m = /^data:([^;]+);base64,(.*)$/s.exec(p.image);
  if (!m) return res.status(404).end();
  const type = String(m[1]).toLowerCase();
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type)) return res.status(404).end();
  const buf = Buffer.from(m[2], 'base64');
  res.set('Content-Type', type);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(buf);
}));

/* ---------------- orders ---------------- */

const PAYMENTS = ['cod', 'instapay', 'vodafone_cash'];
const STATUSES = ['new', 'confirmed', 'cancelled', 'shipped', 'delivered', 'returned'];

async function restoreStock(order) {
  if (order.stockRestored) return;
  for (const it of order.items) {
    if (it.productId) await Product.updateOne({ _id: it.productId }, { $inc: { stock: it.qty } });
  }
  order.stockRestored = true;
}

export async function createOrder(seller, payload) {
  const items = Array.isArray(payload.items) ? payload.items.slice(0, 30) : [];
  if (!items.length) throw Object.assign(new Error('السلة فاضية'), { status: 400 });
  if (!payload.customerName || !payload.customerPhone) throw Object.assign(new Error('الاسم ورقم الموبايل مطلوبين'), { status: 400 });

  const lines = [];
  const taken = [];
  for (const raw of items) {
    const qty = Math.max(1, Math.min(99, parseInt(raw.qty, 10) || 1));
    if (!raw || !/^[a-f0-9]{24}$/i.test(String(raw.productId || ''))) throw Object.assign(new Error('منتج مش متاح'), { status: 400 });
    const p = await Product.findOne({ _id: String(raw.productId), sellerId: seller._id, active: true });
    if (!p) throw Object.assign(new Error('منتج مش متاح'), { status: 400 });
    const updated = await Product.findOneAndUpdate({ _id: p._id, stock: { $gte: qty } }, { $inc: { stock: -qty } }, { new: true });
    if (!updated) {
      for (const t of taken) await Product.updateOne({ _id: t.productId }, { $inc: { stock: t.qty } });
      throw Object.assign(new Error(`الكمية المتاحة من "${p.title}" أقل من المطلوب`), { status: 409 });
    }
    taken.push({ productId: p._id, qty });
    lines.push({
      productId: p._id,
      title: p.title,
      price: p.price,
      qty,
      variant: p.options.length ? String(raw.variant || p.options[0] || '') : '',
    });
  }

  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const shipping = Number(seller.shippingFee) || 0;
  const bumped = await Seller.findOneAndUpdate({ _id: seller._id }, { $inc: { orderSeq: 1 } }, { new: true });
  const order = await Order.create({
    sellerId: seller._id,
    orderNumber: bumped.orderSeq,
    customerName: String(payload.customerName).trim(),
    customerPhone: normalizePhone(payload.customerPhone),
    customerAddress: String(payload.customerAddress || '').slice(0, 300),
    governorate: String(payload.governorate || '').slice(0, 60),
    note: String(payload.note || '').slice(0, 300),
    items: lines,
    subtotal,
    shipping,
    total: subtotal + shipping,
    paymentMethod: PAYMENTS.includes(payload.paymentMethod) ? payload.paymentMethod : 'cod',
  });

  await sendOrderConfirmation(seller, order);
  await notifySellerNewOrder(seller, order);
  return order;
}

router.post('/orders', auth, wrap(async (req, res) => {
  try {
    const order = await createOrder(req.seller, req.body || {});
    res.json({ order });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
}));

router.get('/orders', auth, wrap(async (req, res) => {
  const filter = { sellerId: req.seller._id };
  if (req.query.status && STATUSES.includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 60);
    filter.$or = [
      { customerName: new RegExp(escapeRegex(q), 'i') },
      { customerPhone: new RegExp(escapeRegex(q), 'i') },
      ...(Number(q) ? [{ orderNumber: Number(q) }] : []),
    ];
  }
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ orders });
}));

router.get('/orders/:id', auth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'مش موجود' });
  const order = await Order.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const messages = await Message.find({ orderId: order._id }).sort({ createdAt: 1 });
  res.json({ order, messages });
}));

router.post('/orders/:id/status', auth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'مش موجود' });
  const order = await Order.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const status = req.body?.status;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'حالة غير معروفة' });
  if (status === 'cancelled' && order.status !== 'cancelled') {
    await restoreStock(order);
    order.cancelledAt = new Date();
  }
  if (status === 'confirmed') order.confirmedAt = new Date();
  order.status = status;
  await order.save();
  res.json({ order });
}));

router.post('/orders/:id/resend', auth, wrap(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ error: 'مش موجود' });
  const order = await Order.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const result = await sendOrderConfirmation(req.seller, order);
  res.json({ ok: true, result });
}));

/* ---------------- public storefront ---------------- */

router.get('/public/:username', wrap(async (req, res) => {
  const seller = await Seller.findOne({ username: String(req.params.username).toLowerCase(), role: { $ne: 'admin' } });
  if (!seller) return res.status(404).json({ error: 'المتجر مش موجود' });
  const products = await Product.find({ sellerId: seller._id, active: true }).sort({ createdAt: -1 });
  res.json({
    store: {
      storeName: seller.storeName,
      username: seller.username,
      bio: seller.bio,
      shippingFee: seller.shippingFee,
      plan: isPro(seller) ? 'pro' : 'free',
      poweredBy: !isPro(seller),
    },
    products: products.map(publicProduct),
  });
}));

router.post('/public/:username/orders', wrap(async (req, res) => {
  if (limit(`order:${clientIp(req)}`, 20, 10 * 60 * 1000)) {
    return res.status(429).json({ error: 'بعثت أوردرات كتير. استنى شوية وجرّب تاني.' });
  }
  const seller = await Seller.findOne({ username: String(req.params.username).toLowerCase(), role: { $ne: 'admin' } });
  if (!seller) return res.status(404).json({ error: 'المتجر مش موجود' });
  try {
    const order = await createOrder(seller, req.body || {});
    res.json({ ok: true, orderNumber: order.orderNumber, total: order.total, id: order._id });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
}));

/* ---------------- whatsapp: webhook + simulator ---------------- */

router.get('/whatsapp/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  if (mode === 'subscribe' && process.env.WA_VERIFY_TOKEN && token === process.env.WA_VERIFY_TOKEN) {
    return res.send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

async function applyReply(seller, order, fromPhone, body, buttonId) {
  const inbound = await logInbound(seller, order, fromPhone, body || (buttonId === 'confirm' ? 'تأكيد' : buttonId === 'cancel' ? 'إلغاء' : ''));
  const verdict = buttonId === 'confirm' ? 'confirm' : buttonId === 'cancel' ? 'cancel' : readReply(body);
  if (verdict === 'confirm' && ['new', 'confirmed'].includes(order.status)) {
    order.status = 'confirmed';
    order.confirmedAt = new Date();
    await order.save();
    await sendText(seller, order, fromPhone, `تم تأكيد أوردرك ✅ (#${order.orderNumber})\nهنشحنه في أقرب وقت، شكراً ${order.customerName}.`, 'auto_reply');
  } else if (verdict === 'cancel' && ['new', 'confirmed'].includes(order.status)) {
    await restoreStock(order);
    order.status = 'cancelled';
    order.cancelledAt = new Date();
    await order.save();
    await sendText(seller, order, fromPhone, `تم إلغاء الأوردر #${order.orderNumber}. شكراً إنك بلغتنا 🙏`, 'auto_reply');
  } else if (order.status === 'new') {
    await sendText(seller, order, fromPhone, `وصلتنا رسالتك. للتأكيد رد 1 وللإلغاء رد 2 (#${order.orderNumber})`, 'auto_reply');
  }
  return { inbound, verdict, status: order.status };
}

router.post('/whatsapp/webhook', wrap(async (req, res) => {
  const appSecret = process.env.META_APP_SECRET;
  // fail closed: without the app secret nobody can prove a webhook call is really from Meta
  if (!appSecret) return res.sendStatus(403);
  {
    const sig = String(req.headers['x-hub-signature-256'] || '');
    const raw = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(req.body || {}));
    const mine = 'sha256=' + crypto.createHmac('sha256', appSecret).update(raw).digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(mine);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.sendStatus(403);
    }
  }
  res.sendStatus(200);
  try {
    const body = req.body || {};
    const entries = body.entry || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        const phoneNumberId = value?.metadata?.phone_number_id;
        const seller = await findSellerForWebhook(phoneNumberId);
        for (const msg of value.messages || []) {
          const from = msg.from ? `+${msg.from}` : '';
          const text = msg.text?.body || '';
          const buttonId = msg.interactive?.button_reply?.id || '';
          if (!seller) continue;
          const order = await Order.findOne({ sellerId: seller._id, customerPhone: normalizePhone(from) }).sort({ createdAt: -1 });
          if (!order) continue;
          await applyReply(seller, order, from, text, buttonId);
        }
      }
    }
  } catch (err) {
    console.error('webhook error', err);
  }
}));

// Simulator: pretend the customer replied. Only in simulated mode.
router.post('/sim/inbound', auth, wrap(async (req, res) => {
  const { orderId, body, buttonId } = req.body || {};
  if (req.seller.whatsappMode === 'meta') return res.status(400).json({ error: 'المحاكي بيشتغل في الوضع التجريبي بس' });
  const order = await Order.findOne({ _id: orderId, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const result = await applyReply(req.seller, order, order.customerPhone, body || '', buttonId || '');
  res.json({ ok: true, ...result });
}));

router.post('/messages/:id/sent', auth, wrap(async (req, res) => {
  const m = await Message.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!m) return res.status(404).json({ error: 'الرسالة مش موجودة' });
  m.status = 'sent';
  m.sentAt = new Date();
  await m.save();
  res.json({ message: m });
}));

router.get('/orders/:id/messages', auth, wrap(async (req, res) => {
  const messages = await Message.find({ orderId: req.params.id, sellerId: req.seller._id }).sort({ createdAt: 1 });
  res.json({ messages });
}));

let healthHits = 0;
router.get('/health', (req, res) => {
  healthHits += 1;
  console.log(`health ping #${healthHits} at ${new Date().toISOString()} uptime=${Math.round(process.uptime())}s`);
  res.json({ ok: true, mode: 'dokkani', time: new Date().toISOString(), uptimeSec: Math.round(process.uptime()), hits: healthHits });
});

export default router;

/* ---------------- إعلاني: AI post writer ---------------- */

const adHits = new Map();
function adLimited(id) {
  const now = Date.now();
  const arr = (adHits.get(String(id)) || []).filter((t) => now - t < 3600000);
  if (arr.length >= 30) {
    adHits.set(String(id), arr);
    return true;
  }
  arr.push(now);
  adHits.set(String(id), arr);
  if (adHits.size > 5000) adHits.clear();
  return false;
}

router.post('/ads', auth, wrap(async (req, res) => {
  const b = req.body || {};
  const product = String(b.product || '').trim().slice(0, 120);
  if (product.length < 2) return res.status(400).json({ error: 'اكتب اسم المنتج الأول' });
  if (adLimited(req.seller._id)) return res.status(429).json({ error: 'كتبت نصوص كتير في وقت قصير، جرّب بعد شوية' });
  const ads = await takeAdCredit(req.seller);
  if (!ads.ok) {
    return res.status(429).json({
      error: `خلصت ${ads.cap} نصوص إعلانية للشهر ده على الخطة المجانية. بتتجدد أول الشهر الجاي، أو رقّي لبرو وتكتب من غير حد.`,
      ads,
    });
  }
  const credit = await takeAiCredit(req.seller);
  if (!credit.ok) {
    return res.status(429).json({
      error: `خلصت حصتك الشهرية من المساعد الذكي (${credit.cap} طلب). الحصة بتتجدد أول الشهر الجاي.`,
      ai: credit,
    });
  }
  const r = await writePost({
    product,
    price: String(b.price || '').trim().slice(0, 12),
    offer: String(b.offer || '').trim().slice(0, 120),
    tone: String(b.tone || 'ودّي').slice(0, 20),
    kind: String(b.kind || 'بوست').slice(0, 30),
    storeName: req.seller.storeName,
  });
  res.status(r.status).json(r.body);
}));

/* ---------------- plans, upgrade requests, admin ---------------- */

export async function currentPlans() {
  const out = JSON.parse(JSON.stringify(PLANS));
  try {
    const doc = await PlanConfig.findOne({ key: 'plans' }).lean();
    for (const k of Object.keys(out)) Object.assign(out[k], (doc && doc.plans && doc.plans[k]) || {}, { key: k });
  } catch {}
  return out;
}

router.get('/plan', wrap(async (req, res) => {
  res.json({
    plans: await currentPlans(),
    features: PRO_FEATURES,
    ownerWhatsapp: ownerWhatsapp(),
    freeProductLimit: FREE_PRODUCT_LIMIT,
  });
}));

/* ---------------- seller statistics + CSV export ---------------- */

const SOLD_STATUSES = ['confirmed', 'shipped', 'delivered'];

router.get('/stats', auth, wrap(async (req, res) => {
  const sellerId = req.seller._id;
  const [orders, products] = await Promise.all([
    Order.find({ sellerId }).lean(),
    Product.find({ sellerId }).lean(),
  ]);
  const sold = orders.filter((o) => SOLD_STATUSES.includes(o.status));
  const revenue = sold.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const units = sold.reduce((sum, o) => sum + (o.items || []).reduce((n, it) => n + (Number(it.qty) || 0), 0), 0);
  const avgOrder = sold.length ? Math.round(revenue / sold.length) : 0;

  const byProduct = new Map();
  const pairs = new Map();
  for (const o of sold) {
    const items = (o.items || []).filter((it) => it && (it.title || it.productId));
    for (const it of items) {
      const key = String(it.productId || it.title);
      const cur = byProduct.get(key) || { title: it.title || '', qty: 0, revenue: 0 };
      cur.qty += Number(it.qty) || 0;
      cur.revenue += (Number(it.price) || 0) * (Number(it.qty) || 0);
      byProduct.set(key, cur);
    }
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i].title || '';
        const b = items[j].title || '';
        if (!a || !b) continue;
        const key = [a, b].sort().join(' || ');
        const cur = pairs.get(key) || { a, b, orders: 0 };
        cur.orders += 1;
        pairs.set(key, cur);
      }
    }
  }

  const top = [...byProduct.values()].sort((x, y) => y.revenue - x.revenue).slice(0, 5);
  const byQty = [...byProduct.values()].sort((x, y) => y.qty - x.qty).slice(0, 5);
  const bundles = [...pairs.values()].filter((p) => p.orders >= 2).sort((x, y) => y.orders - x.orders).slice(0, 3);

  const months = new Map();
  for (const o of sold) {
    const key = new Date(o.createdAt).toISOString().slice(0, 7);
    const cur = months.get(key) || { month: key, orders: 0, revenue: 0 };
    cur.orders += 1;
    cur.revenue += Number(o.total) || 0;
    months.set(key, cur);
  }
  const byMonth = [...months.values()].sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, 6);

  const suggestions = [];
  if (sold.length === 0) {
    suggestions.push({
      tone: 'info',
      text: 'لسه مفيش أوردرات مؤكدة، فمش هقدر أقولك إيه اللي بيتبيع. أول ما يوصلك ٣ أوردرات مؤكدة هتلاقي هنا اقتراحات مبنية على أرقامك الحقيقية.',
    });
  } else if (sold.length < 3) {
    suggestions.push({
      tone: 'info',
      text: `عندك ${sold.length} أوردر مؤكد بس — البيانات قليلة، فالاقتراحات دي مبنية على شوية أوردرات مش كفاية للحكم.`,
    });
  }
  if (byQty.length) {
    const b = byQty[0];
    suggestions.push({ tone: 'push', text: `«${b.title}» هو الأكثر مبيعًا (${b.qty} قطعة). اعمله بوست في «إعلاني» وركّز عليه في الستوري.` });
  }
  const lowStock = products
    .filter((p) => p.active && Number(p.stock) <= 2)
    .map((p) => ({ p, sold: byProduct.get(String(p._id))?.qty || 0 }))
    .filter((x) => x.sold > 0)
    .sort((a, b) => b.sold - a.sold);
  if (lowStock.length) {
    suggestions.push({ tone: 'stock', text: `«${lowStock[0].p.title}» فاضل منه ${lowStock[0].p.stock} بس واتبيع ${lowStock[0].sold} مرة — اطلب كمية جديدة قبل ما يخلص.` });
  }
  if (bundles.length) {
    const b = bundles[0];
    suggestions.push({ tone: 'bundle', text: `«${b.a}» و«${b.b}» اتباعوا مع بعض في ${b.orders} أوردر — اعمل عرض باكدج بسعر أقل شوية وده هيطلع متوسط الأوردر.` });
  }
  const dead = products.filter((p) => p.active && Number(p.stock) > 0 && !byProduct.has(String(p._id)));
  if (dead.length && sold.length >= 3) {
    suggestions.push({ tone: 'dead', text: `«${dead[0].title}» عنده ${dead[0].stock} في المخزن ومتباعش خالص — جرّب عليه خصم ١٠٪ أو اربطه مع «${byQty[0]?.title || 'الأكثر مبيعًا'}».` });
  }
  if (sold.length >= 3) {
    suggestions.push({ tone: 'aov', text: `متوسط الأوردر عندك ${avgOrder} ج.م. لو رفعت الشحن المجاني لحد ${Math.round((avgOrder * 1.25) / 10) * 10} ج.م، الناس هتزوّد قطعة كمان في الأوردر.` });
  }

  const full = {
    plan: isPro(req.seller) ? 'pro' : 'free',
    totals: {
      orders: orders.length,
      soldOrders: sold.length,
      cancelled: orders.filter((o) => o.status === 'cancelled').length,
      revenue,
      units,
      avgOrder,
      pending: orders.filter((o) => o.status === 'new').length,
    },
    top,
    byQty,
    bundles,
    byMonth,
    suggestions,
    generatedAt: new Date().toISOString(),
  };
  // Free plan sees only two things: total sales and the single best-selling product.
  // The rest is computed server-side and simply not sent, so it cannot be read from the page.
  if (!isPro(req.seller)) {
    return res.json({
      plan: 'free',
      locked: true,
      totals: { revenue, soldOrders: sold.length },
      best: byQty[0] ? { title: byQty[0].title, qty: byQty[0].qty } : null,
      proAdds: [
        'عدد الأوردرات ومتوسط الأوردر والملغي',
        'كل المنتجات اللي اتباعت وإيراد كل واحد',
        'آخر ٦ شهور',
        'اقتراحات مبنية على أرقامك: إيه تدفعه، إيه تعيد طلبه، وإيه الباكدج',
      ],
      generatedAt: new Date().toISOString(),
    });
  }
  return res.json(full);
}));

function csvCell(value) {
  let s = String(value === undefined || value === null ? '' : value);
  // neutralise spreadsheet formulas (=, +, -, @, tab, CR) coming from customer-supplied text
  if (/^[=+\-@\t\r]/.test(s) && typeof value !== 'number') s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function sendCsv(res, filename, rows) {
  const body = '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

const STATUS_AR = { new: 'جديد', confirmed: 'مؤكد', shipped: 'اتشحن', delivered: 'اتسلم', cancelled: 'ملغي', returned: 'مرتجع' };

/* ---- free-plan export allowance ---- */

async function takeExportCredit(seller) {
  if (isPro(seller)) return { ok: true, used: 0, cap: Infinity, month: aiMonthKey(), unlimited: true };
  const month = aiMonthKey();
  const cap = FREE_EXPORT_MONTHLY;
  let doc = await Seller.findOneAndUpdate(
    { _id: seller._id, exportMonth: month, exportCount: { $lt: cap } },
    { $inc: { exportCount: 1 } },
    { new: true }
  );
  if (!doc) {
    doc = await Seller.findOneAndUpdate(
      { _id: seller._id, exportMonth: { $ne: month } },
      { $set: { exportMonth: month, exportCount: 1 } },
      { new: true }
    );
  }
  if (!doc) {
    const cur = await Seller.findById(seller._id).lean();
    return { ok: false, used: cur?.exportCount ?? cap, cap, month };
  }
  return { ok: true, used: doc.exportCount, cap, month };
}

function exportRefusal(res, credit) {
  return res.status(429).json({
    error: `الخطة المجانية فيها ${credit.cap} تصدير في الشهر. استخدمت ${credit.used}. بتتجدد أول الشهر الجاي، أو رقّي لبرو وتصدّر من غير حد.`,
    exports: credit,
  });
}

const DOKKANI_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#111827"/><path d="M18 26h28l-2.4 22.4a2 2 0 0 1-2 1.8H22.4a2 2 0 0 1-2-1.8L18 26Z" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/><path d="M25 26v-3.5a7 7 0 0 1 14 0V26" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>`;

function invoiceHtml({ storeName, username, rows, totals }) {
  const logo = `data:image/svg+xml;base64,${Buffer.from(DOKKANI_LOGO_SVG).toString('base64')}`;
  const esc = (v) => String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const head = ['رقم الأوردر', 'التاريخ', 'الحالة', 'العميل', 'الموبايل', 'المحافظة', 'العنوان', 'المنتجات', 'الكمية', 'الشحن', 'الإجمالي', 'الدفع'];
  const safe = (c) => (typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? "'" + c : c);
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${esc(safe(c))}</td>`).join('')}</tr>`).join('\n');
  const today = new Date().toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo' });
  return `<!DOCTYPE html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>أوردرات ${esc(storeName)} — دكاني</title>
<style>
  body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#111827;margin:0;padding:28px;background:#fff}
  .head{display:flex;align-items:center;gap:14px;border-bottom:3px solid #111827;padding-bottom:14px;margin-bottom:18px}
  .head img{width:56px;height:56px}
  .brand{font-size:26px;font-weight:800}
  .brand span{display:block;font-size:12px;font-weight:400;color:#6b7280;margin-top:2px}
  .meta{margin-inline-start:auto;text-align:left;font-size:12px;color:#374151;line-height:1.8}
  h1{font-size:18px;margin:0 0 4px}
  .sub{color:#6b7280;font-size:12px;margin-bottom:16px}
  .boxes{display:flex;gap:12px;margin-bottom:18px}
  .box{border:1px solid #e5e7eb;border-radius:10px;padding:10px 14px;min-width:150px}
  .box b{display:block;font-size:19px;margin-top:4px}
  .box span{font-size:11px;color:#6b7280}
  table{border-collapse:collapse;width:100%;font-size:12px}
  th{background:#111827;color:#fff;padding:8px;text-align:right;font-weight:600}
  td{border-bottom:1px solid #e5e7eb;padding:7px 8px}
  tr:nth-child(even) td{background:#fafafa}
  .foot{margin-top:18px;font-size:11px;color:#9ca3af;border-top:1px solid #e5e7eb;padding-top:10px}
</style></head>
<body>
  <div class="head">
    <img src="${logo}" alt="دكاني">
    <div class="brand">دكاني<span>متجرك أونلاين — تقرير أوردرات</span></div>
    <div class="meta">
      <div><b>${esc(storeName)}</b></div>
      <div dir="ltr">dokkani-ebg5.onrender.com/s/${esc(username)}</div>
      <div>تاريخ التقرير: ${esc(today)}</div>
    </div>
  </div>
  <h1>تقرير الأوردرات</h1>
  <div class="sub">${rows.length} أوردر — مرتبة من الأحدث للأقدم</div>
  <div class="boxes">
    <div class="box"><span>عدد الأوردرات</span><b>${totals.orders}</b></div>
    <div class="box"><span>إجمالي المبيعات</span><b>${totals.revenue} ج.م</b></div>
    <div class="box"><span>متوسط الأوردر</span><b>${totals.avgOrder} ج.م</b></div>
  </div>
  <table>
    <thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>
${body}
    </tbody>
  </table>
  <div class="foot">اتعمل بواسطة دكاني — dokkani-ebg5.onrender.com · ${esc(today)}</div>
</body></html>`;
}

router.get('/export/orders.xls', auth, wrap(async (req, res) => {
  const credit = await takeExportCredit(req.seller);
  if (!credit.ok) return exportRefusal(res, credit);
  const orders = await Order.find({ sellerId: req.seller._id }).sort({ createdAt: -1 }).lean();
  const sold = orders.filter((o) => SOLD_STATUSES.includes(o.status));
  const revenue = sold.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const rows = orders.map((o) => {
    const items = (o.items || []).map((it) => `${it.title}${it.variant ? ' (' + it.variant + ')' : ''} ×${it.qty}`).join(' + ');
    const qty = (o.items || []).reduce((n, it) => n + (Number(it.qty) || 0), 0);
    return [
      o.orderNumber,
      new Date(o.createdAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }),
      STATUS_AR[o.status] || o.status,
      o.customerName,
      o.customerPhone,
      o.governorate,
      o.customerAddress,
      items,
      qty,
      o.shipping,
      o.total,
      o.paymentMethod,
    ];
  });
  const html = invoiceHtml({
    storeName: req.seller.storeName,
    username: req.seller.username,
    rows,
    totals: { orders: orders.length, revenue, avgOrder: sold.length ? Math.round(revenue / sold.length) : 0 },
  });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="dokkani-orders-${stamp}.xls"`);
  res.send('\ufeff' + html);
}));

router.get('/export/orders.csv', auth, wrap(async (req, res) => {
  const credit = await takeExportCredit(req.seller);
  if (!credit.ok) return exportRefusal(res, credit);
  const orders = await Order.find({ sellerId: req.seller._id }).sort({ createdAt: -1 }).lean();
  const rows = [[
    'رقم الأوردر', 'التاريخ', 'الحالة', 'العميل', 'الموبايل', 'المحافظة', 'العنوان', 'المنتجات', 'الكمية', 'الشحن', 'الإجمالي', 'طريقة الدفع', 'ملاحظات',
  ]];
  for (const o of orders) {
    const items = (o.items || []).map((it) => `${it.title}${it.variant ? ' (' + it.variant + ')' : ''} ×${it.qty}`).join(' + ');
    const qty = (o.items || []).reduce((n, it) => n + (Number(it.qty) || 0), 0);
    rows.push([
      o.orderNumber,
      new Date(o.createdAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }),
      STATUS_AR[o.status] || o.status,
      o.customerName,
      o.customerPhone,
      o.governorate,
      o.customerAddress,
      items,
      qty,
      o.shipping,
      o.total,
      o.paymentMethod,
      o.note,
    ]);
  }
  const stamp = new Date().toISOString().slice(0, 10);
  sendCsv(res, `dokkani-orders-${stamp}.csv`, rows);
}));

router.get('/export/customers.csv', auth, wrap(async (req, res) => {
  const credit = await takeExportCredit(req.seller);
  if (!credit.ok) return exportRefusal(res, credit);
  const orders = await Order.find({ sellerId: req.seller._id }).sort({ createdAt: 1 }).lean();
  const map = new Map();
  for (const o of orders) {
    const key = String(o.customerPhone || o.customerName || '');
    const cur = map.get(key) || {
      name: o.customerName,
      phone: o.customerPhone,
      governorate: o.governorate,
      address: o.customerAddress,
      orders: 0,
      spent: 0,
      first: o.createdAt,
      last: o.createdAt,
    };
    cur.orders += 1;
    if (SOLD_STATUSES.includes(o.status)) cur.spent += Number(o.total) || 0;
    cur.last = o.createdAt;
    if (o.customerName) cur.name = o.customerName;
    if (o.customerAddress) cur.address = o.customerAddress;
    map.set(key, cur);
  }
  const rows = [['العميل', 'الموبايل', 'المحافظة', 'العنوان', 'عدد الأوردرات', 'إجمالي المشتريات', 'أول أوردر', 'آخر أوردر']];
  const fmt = (d) => new Date(d).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo' });
  for (const c of [...map.values()].sort((a, b) => b.spent - a.spent)) {
    rows.push([c.name, c.phone, c.governorate, c.address, c.orders, c.spent, fmt(c.first), fmt(c.last)]);
  }
  const stamp = new Date().toISOString().slice(0, 10);
  sendCsv(res, `dokkani-customers-${stamp}.csv`, rows);
}));

/* ---------------- scheduled backup trigger ---------------- */


function backupKeyOk(value) {
  const expected = process.env.BACKUP_KEY || '';
  if (!expected) return false;
  const a = Buffer.from(String(value || ''));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.get('/cron/backup', wrap(async (req, res) => {
  if (!process.env.BACKUP_KEY) return res.status(503).json({ error: 'مفتاح النسخ الاحتياطي مش متظبط' });
  if (limit(`backup:${clientIp(req)}`, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  if (!backupKeyOk(req.headers['x-backup-key'] || req.query.key)) return res.status(403).json({ error: 'forbidden' });
  const record = await runBackup('cron');
  res.status(record.ok ? 200 : 500).json(record);
}));

router.get('/cron/backup/status', wrap(async (req, res) => {
  if (limit(`backup:${clientIp(req)}`, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  if (!backupKeyOk(req.headers['x-backup-key'] || req.query.key)) return res.status(403).json({ error: 'forbidden' });
  const last = await lastBackup();
  res.json({ last: last ? { takenAt: last.takenAt, bytes: last.bytes, filename: last.filename, reason: last.reason } : null });
}));

/* ---------------- assistant ---------------- */

router.post('/chat', optionalAuth, wrap(async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const cleaned = messages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(-8)
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text.trim().slice(0, 1000) }));
  if (!cleaned.length) return res.status(400).json({ error: 'اكتب سؤالك' });
  if (req.seller) {
    const credit = await takeAiCredit(req.seller);
    if (!credit.ok) return res.status(429).json({ error: aiRefusal(credit.cap), ai: credit });
  }
  const out = await askAssistant(cleaned, req.ip);
  res.status(out.status || 200).json(out.body);
}));
