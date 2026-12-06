import { Message, Seller } from './models.js';
import { normalizePhone } from './utils.js';
import { decryptSecret } from './secrets.js';

const GRAPH = 'https://graph.facebook.com/v21.0';

function money(n) {
  return new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
}

export function confirmationText(seller, order) {
  const pay = { cod: 'الدفع عند الاستلام', instapay: 'انستاباي', vodafone_cash: 'فودافون كاش' }[order.paymentMethod] || 'الدفع عند الاستلام';
  return [
    `أهلاً ${order.customerName} 👋`,
    `أوردرك من ${seller.storeName} وصلنا:`,
    `رقم الأوردر #${order.orderNumber}`,
    `الإجمالي ${money(order.total)} ج.م — ${pay}`,
    '',
    'للتأكيد رد بـ 1',
    'للإلغاء رد بـ 2',
  ].join('\n');
}

export function sellerPingText(seller, order) {
  const lines = order.items.map((i) => `• ${i.title}${i.variant ? ` (${i.variant})` : ''} × ${i.qty}`).join('\n');
  return [
    `🛍️ أوردر جديد على ${seller.storeName}`,
    `#${order.orderNumber} — ${money(order.total)} ج.م`,
    lines,
    `العميل: ${order.customerName} — ${order.customerPhone}`,
    order.governorate ? `المحافظة: ${order.governorate}` : '',
    order.customerAddress ? `العنوان: ${order.customerAddress}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function waLink(phone, body) {
  const digits = String(normalizePhone(phone) || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
}

async function logMessage(seller, order, direction, phone, body, kind, provider, simulated, status = 'sent', error = '', link = '') {
  return Message.create({
    sellerId: seller._id,
    orderId: order?._id,
    direction,
    phone,
    body,
    kind,
    provider,
    simulated,
    status,
    error,
    link,
    sentAt: status === 'sent' ? new Date() : undefined,
  });
}

async function sendMeta(seller, to, payload) {
  const res = await fetch(`${GRAPH}/${seller.metaPhoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${decryptSecret(seller.metaToken)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data?.messages?.[0]?.id || '';
}

/**
 * One interface, three drivers.
 *  - link (default): composes the message and a wa.me click-to-send URL, so the seller
 *    taps once and WhatsApp opens with the text ready. Free, no Meta account, no API.
 *  - simulated: stores the message so the whole loop is demonstrable with no Meta account
 *  - meta: real WhatsApp Cloud API
 */
export async function sendText(seller, order, to, body, kind) {
  const phone = normalizePhone(to);
  const real = seller.whatsappMode === 'meta' && seller.metaPhoneNumberId && seller.metaToken;
  if (seller.whatsappMode === 'link') {
    const link = waLink(phone, body);
    const m = await logMessage(seller, order, 'out', phone, body, kind, 'waleme', false, 'ready', '', link);
    return { link, pending: true, messageId: m._id, simulated: false };
  }
  if (!real) {
    await logMessage(seller, order, 'out', phone, body, kind, 'simulated', true, 'sent');
    return { simulated: true, id: '' };
  }
  try {
    const id = await sendMeta(seller, phone, { type: 'text', text: { body } });
    await logMessage(seller, order, 'out', phone, body, kind, 'meta', false, 'sent');
    return { simulated: false, id };
  } catch (err) {
    await logMessage(seller, order, 'out', phone, body, kind, 'meta', false, 'failed', String(err.message || err));
    return { simulated: false, id: '', error: String(err.message || err) };
  }
}

export async function sendOrderConfirmation(seller, order) {
  const phone = normalizePhone(order.customerPhone);
  const body = confirmationText(seller, order);
  const real = seller.whatsappMode === 'meta' && seller.metaPhoneNumberId && seller.metaToken;
  if (seller.whatsappMode === 'link') {
    const link = waLink(phone, body);
    const m = await logMessage(seller, order, 'out', phone, body, 'confirmation', 'waleme', false, 'ready', '', link);
    return { link, pending: true, messageId: m._id, simulated: false };
  }
  if (!real) {
    await logMessage(seller, order, 'out', phone, body, 'confirmation', 'simulated', true, 'sent');
    return { simulated: true };
  }
  try {
    const id = await sendMeta(seller, phone, {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: body },
        action: {
          buttons: [
            { type: 'reply', reply: { id: 'confirm', title: 'تأكيد الأوردر' } },
            { type: 'reply', reply: { id: 'cancel', title: 'إلغاء الأوردر' } },
          ],
        },
      },
    });
    await logMessage(seller, order, 'out', phone, body, 'confirmation', 'meta', false, 'sent');
    return { simulated: false, id };
  } catch (err) {
    await logMessage(seller, order, 'out', phone, body, 'confirmation', 'meta', false, 'failed', String(err.message || err));
    return { simulated: false, error: String(err.message || err) };
  }
}

export async function notifySellerNewOrder(seller, order) {
  if (!seller.phone) return { skipped: true };
  return sendText(seller, order, seller.phone, sellerPingText(seller, order), 'seller_ping');
}

export async function logInbound(seller, order, fromPhone, body) {
  return logMessage(seller, order, 'in', normalizePhone(fromPhone), body, 'customer_reply', 'inbound', seller.whatsappMode !== 'meta', 'received');
}

export async function findSellerForWebhook(phoneNumberId) {
  if (!phoneNumberId) return null;
  return Seller.findOne({ metaPhoneNumberId: String(phoneNumberId) });
}
