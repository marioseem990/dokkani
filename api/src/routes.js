import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Seller, Product, Order, Message, UpgradeRequest } from './models.js';
import { normalizePhone, readReply, slugifyUsername, RESERVED } from './utils.js';
import { sendOrderConfirmation, notifySellerNewOrder, logInbound, sendText, findSellerForWebhook } from './whatsapp.js';
import { PLANS, PRO_FEATURES, payout, isAdmin, isPro, publicPlan, FREE_PRODUCT_LIMIT } from './plan.js';
import { askAssistant } from './chat.js';

const router = express.Router();
const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err);
  res.status(500).json({ error: 'حصلت مشكلة في السيرفر' });
});

const secret = () => process.env.JWT_SECRET || 'dev-secret-change-me';
const sign = (seller) => jwt.sign({ id: String(seller._id) }, secret(), { expiresIn: '30d' });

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
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'محتاج تسجيل الدخول' });
  try {
    const payload = jwt.verify(token, secret());
    const seller = await Seller.findById(payload.id);
    if (!seller) return res.status(401).json({ error: 'الحساب مش موجود' });
    req.seller = seller;
    next();
  } catch {
    return res.status(401).json({ error: 'الجلسة انتهت، سجّل الدخول تاني' });
  }
}

/* ---------------- auth ---------------- */

router.post('/auth/signup', wrap(async (req, res) => {
  const { storeName, username, email, password, phone, bio } = req.body || {};
  if (!storeName || !username || !email || !password) return res.status(400).json({ error: 'كل الحقول مطلوبة' });
  if (String(password).length < 6) return res.status(400).json({ error: 'الباسورد 6 حروف على الأقل' });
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
  res.json({ token: sign(seller), seller: publicSeller(seller) });
}));

router.post('/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const seller = await Seller.findOne({ email: String(email || '').toLowerCase().trim() });
  if (!seller) return res.status(401).json({ error: 'الإيميل أو الباسورد غلط' });
  const ok = await bcrypt.compare(String(password || ''), seller.passwordHash);
  if (!ok) return res.status(401).json({ error: 'الإيميل أو الباسورد غلط' });
  res.json({ token: sign(seller), seller: publicSeller(seller) });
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
  res.json({
    seller: publicSeller(req.seller),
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
  if (b.metaToken) s.metaToken = String(b.metaToken).trim();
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
  if (String(newPassword || '').length < 6) return res.status(400).json({ error: 'الباسورد الجديد 6 حروف على الأقل' });
  const ok = await bcrypt.compare(String(currentPassword || ''), req.seller.passwordHash);
  if (!ok) return res.status(401).json({ error: 'الباسورد الحالي غلط' });
  req.seller.passwordHash = await bcrypt.hash(String(newPassword), 10);
  await req.seller.save();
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
  const p = await Product.findById(req.params.id).select('image updatedAt');
  if (!p || !p.image) return res.status(404).end();
  if (p.image.startsWith('http')) return res.redirect(p.image);
  const m = /^data:([^;]+);base64,(.*)$/s.exec(p.image);
  if (!m) return res.status(404).end();
  const buf = Buffer.from(m[2], 'base64');
  res.set('Content-Type', m[1]);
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
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) throw Object.assign(new Error('السلة فاضية'), { status: 400 });
  if (!payload.customerName || !payload.customerPhone) throw Object.assign(new Error('الاسم ورقم الموبايل مطلوبين'), { status: 400 });

  const lines = [];
  const taken = [];
  for (const raw of items) {
    const qty = Math.max(1, Math.min(99, parseInt(raw.qty, 10) || 1));
    const p = await Product.findOne({ _id: raw.productId, sellerId: seller._id, active: true });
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
    const q = String(req.query.q).trim();
    filter.$or = [
      { customerName: new RegExp(q, 'i') },
      { customerPhone: new RegExp(q, 'i') },
      ...(Number(q) ? [{ orderNumber: Number(q) }] : []),
    ];
  }
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ orders });
}));

router.get('/orders/:id', auth, wrap(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const messages = await Message.find({ orderId: order._id }).sort({ createdAt: 1 });
  res.json({ order, messages });
}));

router.post('/orders/:id/status', auth, wrap(async (req, res) => {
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
  const order = await Order.findOne({ _id: req.params.id, sellerId: req.seller._id });
  if (!order) return res.status(404).json({ error: 'الأوردر مش موجود' });
  const result = await sendOrderConfirmation(req.seller, order);
  res.json({ ok: true, result });
}));

/* ---------------- public storefront ---------------- */

router.get('/public/:username', wrap(async (req, res) => {
  const seller = await Seller.findOne({ username: String(req.params.username).toLowerCase() });
  if (!seller) return res.status(404).json({ error: 'المتجر مش موجود' });
  const products = await Product.find({ sellerId: seller._id, active: true }).sort({ createdAt: -1 });
  res.json({
    store: {
      storeName: seller.storeName,
      username: seller.username,
      bio: seller.bio,
      shippingFee: seller.shippingFee,
      phone: seller.phone,
      plan: isPro(seller) ? 'pro' : 'free',
      poweredBy: !isPro(seller),
    },
    products: products.map(publicProduct),
  });
}));

router.post('/public/:username/orders', wrap(async (req, res) => {
  const seller = await Seller.findOne({ username: String(req.params.username).toLowerCase() });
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
  if (mode === 'subscribe' && token === (process.env.WA_VERIFY_TOKEN || 'dokkani-verify')) {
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

router.get('/health', (req, res) => res.json({ ok: true, mode: 'dokkani', time: new Date().toISOString() }));

export default router;

/* ---------------- plans, upgrade requests, admin ---------------- */

router.get('/plan', (req, res) => {
  res.json({
    plans: PLANS,
    features: PRO_FEATURES,
    payout: payout(),
    freeProductLimit: FREE_PRODUCT_LIMIT,
  });
});

router.post('/upgrade', auth, wrap(async (req, res) => {
  const b = req.body || {};
  const plan = PLANS[b.plan] ? b.plan : 'monthly';
  const image = typeof b.image === 'string' ? b.image : '';
  if (!image) return res.status(400).json({ error: 'ارفع صورة التحويل' });
  if (!/^data:image\/(png|jpe?g|webp|heic|heif);base64,/i.test(image)) {
    return res.status(415).json({ error: 'الملف لازم يكون صورة' });
  }
  if (image.length > 4000000) return res.status(413).json({ error: 'الصورة كبيرة، جرّب صورة أصغر' });
  if (isPro(req.seller)) return res.status(409).json({ error: 'حسابك برو بالفعل' });
  const pending = await UpgradeRequest.findOne({ sellerId: req.seller._id, status: 'pending' });
  if (pending) return res.status(409).json({ error: 'فيه طلب ترقية مستني المراجعة بالفعل' });
  const request = await UpgradeRequest.create({
    sellerId: req.seller._id,
    plan,
    price: PLANS[plan].price,
    note: String(b.note || '').slice(0, 200),
    image,
  });
  res.json({ ok: true, id: request._id, message: 'وصلنا طلبك. هنفعّل برو بعد ما نراجع التحويل.' });
}));

router.get('/upgrade/mine', auth, wrap(async (req, res) => {
  const requests = await UpgradeRequest.find({ sellerId: req.seller._id }).sort({ createdAt: -1 }).limit(5);
  res.json({
    requests: requests.map((r) => ({ id: r._id, plan: r.plan, price: r.price, status: r.status, createdAt: r.createdAt })),
    ...publicPlan(req.seller),
  });
}));

function adminOnly(req, res, next) {
  if (!isAdmin(req.seller)) return res.status(403).json({ error: 'الصفحة دي للمالك بس' });
  next();
}

router.get('/admin/upgrades', auth, adminOnly, wrap(async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const rows = await UpgradeRequest.find({ status }).sort({ createdAt: 1 }).limit(100);
  const sellers = await Seller.find({ _id: { $in: rows.map((r) => r.sellerId) } }).select('storeName username email phone plan proUntil');
  const byId = Object.fromEntries(sellers.map((s) => [String(s._id), s]));
  res.json({
    requests: rows.map((r) => ({
      id: r._id,
      plan: r.plan,
      price: r.price,
      note: r.note,
      status: r.status,
      createdAt: r.createdAt,
      imageUrl: r.image ? `/api/admin/upgrades/${r._id}/image` : '',
      seller: byId[String(r.sellerId)] || null,
    })),
  });
}));

router.get('/admin/upgrades/:id/image', auth, adminOnly, wrap(async (req, res) => {
  const r = await UpgradeRequest.findById(req.params.id).select('image');
  if (!r || !r.image) return res.status(404).end();
  const m = /^data:([^;]+);base64,(.*)$/s.exec(r.image);
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]);
  res.set('Cache-Control', 'private, max-age=60');
  res.send(Buffer.from(m[2], 'base64'));
}));

router.post('/admin/upgrades/:id/approve', auth, adminOnly, wrap(async (req, res) => {
  const r = await UpgradeRequest.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (r.status !== 'pending') return res.status(409).json({ error: 'الطلب اتراجع قبل كده' });
  const seller = await Seller.findById(r.sellerId);
  if (!seller) return res.status(404).json({ error: 'البائع مش موجود' });
  const days = PLANS[r.plan]?.days || 30;
  const base = isPro(seller) && seller.proUntil ? new Date(seller.proUntil) : new Date();
  seller.plan = 'pro';
  seller.proUntil = new Date(base.getTime() + days * 86400000);
  await seller.save();
  r.status = 'approved';
  r.decidedAt = new Date();
  await r.save();
  res.json({ ok: true, seller: publicSeller(seller) });
}));

/* ---------------- assistant ---------------- */

router.post('/chat', wrap(async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const cleaned = messages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(-8)
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text.trim().slice(0, 1000) }));
  if (!cleaned.length) return res.status(400).json({ error: 'اكتب سؤالك' });
  const out = await askAssistant(cleaned, req.ip);
  res.status(out.status || 200).json(out.body);
}));
