import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDb } from './db.js';
import { Seller, Product, Order, Message } from './models.js';
import { normalizePhone } from './utils.js';
import { waLink } from './whatsapp.js';

const PRODUCTS = [
  { title: 'فستان صيفي كتان', image: '/demo/p1.jpg', price: 450, stock: 8, options: ['S', 'M', 'L'], description: 'كتان طبيعي، مناسب للصيف، متوفر ٣ مقاسات.' },
  { title: 'تيشيرت أوفر سايز', image: '/demo/p2.jpg', price: 220, stock: 15, options: ['أبيض', 'أسود', 'بيج'], description: 'قطن 100%، مقاس واحد يناسب الكل.' },
  { title: 'حقيبة كتف جلد', image: '/demo/p3.jpg', price: 380, stock: 5, options: [], description: 'جلد صناعي بحزام طويل، جيب داخلي بسحاب.' },
  { title: 'طقم إكسسوارات فضة', image: '/demo/p4.jpg', price: 290, stock: 12, options: [], description: 'سلسلة وحلق، فضة مطلية، تيجي في علبة هدية.' },
  { title: 'كارديجان تريكو', image: '/demo/p5.jpg', price: 340, stock: 2, options: ['M', 'L'], description: 'تريكو خفيف، مناسب للبرد الخفيف.' },
  { title: 'إيشارب حرير', image: '/demo/p6.jpg', price: 150, stock: 20, options: ['أزرق', 'وردي'], description: 'حرير ناعم، أطراف مشغولة بإيد.' },
];

const ORDERS = [
  {
    customerName: 'منة الله سامي', customerPhone: '+201012345678', governorate: 'الإسكندرية',
    customerAddress: 'سموحة، شارع فوزي معاذ، عمارة ١٢', status: 'new', paymentMethod: 'cod',
    items: [{ title: 'فستان صيفي كتان', price: 450, qty: 1, variant: 'M' }, { title: 'إيشارب حرير', price: 150, qty: 1, variant: 'أزرق' }],
  },
  {
    customerName: 'أحمد عبد الرحمن', customerPhone: '+201155667788', governorate: 'القاهرة',
    customerAddress: 'مدينة نصر، عباس العقاد', status: 'confirmed', paymentMethod: 'instapay',
    items: [{ title: 'تيشيرت أوفر سايز', price: 220, qty: 2, variant: 'أسود' }],
  },
  {
    customerName: 'سلمى فتحي', customerPhone: '+201099887766', governorate: 'الجيزة',
    customerAddress: 'الدقي، شارع التحرير', status: 'shipped', paymentMethod: 'cod',
    items: [{ title: 'حقيبة كتف جلد', price: 380, qty: 1, variant: '' }],
  },
  {
    customerName: 'ياسمين خالد', customerPhone: '+201211223344', governorate: 'المنصورة',
    customerAddress: 'شارع الجيش، برج النيل', status: 'cancelled', paymentMethod: 'vodafone_cash',
    items: [{ title: 'كارديجان تريكو', price: 340, qty: 1, variant: 'M' }],
  },
];

async function run() {
  await connectDb();
  const email = 'demo@dokkani.app';
  await Seller.deleteOne({ email });
  await Seller.deleteOne({ username: 'demo' });
  const seller = await Seller.create({
    storeName: 'نورا ستايل',
    username: 'demo',
    email,
    passwordHash: await bcrypt.hash('demo1234', 10),
    phone: '+201000112233',
    bio: 'هدوم وإكسسوارات بنختارها بإيدنا. الشحن لكل المحافظات.',
    shippingFee: 50,
    orderSeq: 1000,
    whatsappMode: 'link',
  });
  const products = await Product.insertMany(PRODUCTS.map((p) => ({ ...p, sellerId: seller._id })));
  const byTitle = Object.fromEntries(products.map((p) => [p.title, p]));

  let seq = 1000;
  for (const o of ORDERS) {
    seq += 1;
    const items = o.items.map((it) => ({ ...it, productId: byTitle[it.title]?._id }));
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const order = await Order.create({
      sellerId: seller._id,
      orderNumber: seq,
      customerName: o.customerName,
      customerPhone: normalizePhone(o.customerPhone),
      customerAddress: o.customerAddress,
      governorate: o.governorate,
      items,
      subtotal,
      shipping: 50,
      total: subtotal + 50,
      paymentMethod: o.paymentMethod,
      status: o.status,
      stockRestored: o.status === 'cancelled',
      createdAt: new Date(Date.now() - Math.random() * 3 * 86400000),
    });
    const confBody = `أهلاً ${order.customerName} 👋\nأوردرك من ${seller.storeName} وصلنا:\nرقم الأوردر #${order.orderNumber}\nالإجمالي ${order.total} ج.م\n\nللتأكيد رد بـ 1\nللإلغاء رد بـ 2`;
    await Message.create({
      sellerId: seller._id,
      orderId: order._id,
      direction: 'out',
      phone: order.customerPhone,
      body: confBody,
      kind: 'confirmation',
      provider: 'waleme',
      simulated: false,
      status: order.status === 'new' ? 'ready' : 'sent',
      link: waLink(order.customerPhone, confBody),
      sentAt: order.status === 'new' ? undefined : new Date(),
    });
    if (['confirmed', 'shipped'].includes(order.status)) {
      await Message.create({
        sellerId: seller._id, orderId: order._id, direction: 'in', phone: order.customerPhone,
        body: '1', kind: 'customer_reply', provider: 'inbound', simulated: true, status: 'received',
      });
    }
  }
  await Seller.updateOne({ _id: seller._id }, { orderSeq: seq });
  console.log('seeded demo seller:', email, '/ demo1234  →  /demo');
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
