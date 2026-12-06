// The session is an HttpOnly cookie set by the API: page scripts cannot read it,
// so there is no token in localStorage to steal. This flag only tells the UI
// whether to show the signed-in screens.
const SESSION_FLAG = 'dokkani_session';

export const hasSession = () => {
  try { return localStorage.getItem(SESSION_FLAG) === '1'; } catch { return false; }
};

export const getToken = () => '';
export const setToken = (t) => {
  try {
    if (t) localStorage.setItem(SESSION_FLAG, '1');
    else localStorage.removeItem(SESSION_FLAG);
  } catch {}
};

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: 'رد غير متوقع من السيرفر' };
  }
  if (!res.ok) {
    const err = new Error(data.error || 'حصلت مشكلة، جرّب تاني');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function downloadCsv(path, filename) {
  const res = await fetch(`/api${path}`, { credentials: 'same-origin' });
  if (!res.ok) {
    let msg = 'التصدير فشل، جرّب تاني';
    try {
      const d = await res.json();
      if (d && d.error) msg = d.error;
    } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const money = (n) => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));

export const PAYMENT_LABEL = { cod: 'الدفع عند الاستلام', instapay: 'انستاباي', vodafone_cash: 'فودافون كاش' };

export const STATUS = {
  new: { label: 'جديد', tone: 'warn' },
  confirmed: { label: 'مؤكد', tone: 'ok' },
  shipped: { label: 'اتشحن', tone: 'info' },
  delivered: { label: 'اتسلّم', tone: 'ok' },
  cancelled: { label: 'ملغي', tone: 'bad' },
  returned: { label: 'مرتجع', tone: 'bad' },
};

export const GOVS = ['الإسكندرية', 'القاهرة', 'الجيزة', 'القليوبية', 'الدقهلية', 'الشرقية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'شمال سيناء', 'جنوب سيناء', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح'];
