// Plan and payout configuration. Change the two payout destinations in the
// Render environment (PAYOUT_VODAFONE, PAYOUT_INSTAPAY) — nothing else moves.
export const PLANS = {
  monthly: { key: 'monthly', price: 149, days: 30, label: 'شهري' },
  yearly: { key: 'yearly', price: 1490, days: 365, label: 'سنوي' },
};

export const PRO_FEATURES = [
  'منتجات غير محدودة (الخطة المجانية ١٠ منتجات)',
  'من غير علامة «مدعوم بدكاني» على متجرك',
  'أولوية في الدعم',
];

export function payout() {
  return {
    vodafone: process.env.PAYOUT_VODAFONE || '',
    instapay: process.env.PAYOUT_INSTAPAY || '',
  };
}

export const FREE_PRODUCT_LIMIT = 10;

// Free plan: how many «إعلاني» ad texts a seller can write per calendar month.
// (The hourly anti-spam limit in routes.js is separate and stays as it was.)
export const FREE_ADS_MONTHLY = 7;

// Free plan: how many data exports (orders/customers) per calendar month.
export const FREE_EXPORT_MONTHLY = 2;

// The owner's WhatsApp, for the برو upgrade conversation.
export function ownerWhatsapp() {
  return String(process.env.OWNER_WHATSAPP || '201097816634').replace(/\D/g, '');
}

export function waMe(text) {
  return `https://wa.me/${ownerWhatsapp()}?text=${encodeURIComponent(text)}`;
}

// Admin access: the account(s) that may review upgrade requests.
export function isAdmin(seller) {
  const list = (process.env.ADMIN_EMAILS || 'demo@dokkani.app')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(String(seller?.email || '').toLowerCase());
}

export function isPro(seller) {
  if (!seller) return false;
  if (seller.plan !== 'pro') return false;
  if (!seller.proUntil) return true;
  return new Date(seller.proUntil).getTime() > Date.now();
}

export function publicPlan(seller) {
  return {
    plan: isPro(seller) ? 'pro' : 'free',
    proUntil: isPro(seller) ? seller.proUntil : null,
    isAdmin: isAdmin(seller),
  };
}
