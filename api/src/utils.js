export function normalizePhone(input) {
  if (!input) return '';
  let d = String(input).replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('20') && d.length === 12) return '+' + d;
  if (d.startsWith('0') && d.length === 11) return '+20' + d.slice(1);
  if (d.length === 10 && d.startsWith('1')) return '+20' + d;
  return '+' + d;
}

export function normalizeArabic(text) {
  return String(text || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const CONFIRM = ['1', '١', 'تاكيد', 'اكد', 'ايوه', 'ايوا', 'تمام', 'موافق', 'ماشي', 'اكيد', 'confirm', 'yes', 'y', 'ok', 'اوك'];
const CANCEL = ['2', '٢', 'الغاء', 'الغي', 'مش عايز', 'مش عاوز', 'مش محتاج', 'لا', 'cancel', 'no', 'n'];

export function readReply(text) {
  const t = normalizeArabic(text);
  if (!t) return 'unknown';
  if (CONFIRM.includes(t)) return 'confirm';
  if (CANCEL.includes(t)) return 'cancel';
  if (CONFIRM.some((w) => t === w || t.startsWith(w + ' '))) return 'confirm';
  if (CANCEL.some((w) => t === w || t.startsWith(w + ' '))) return 'cancel';
  return 'unknown';
}

export function slugifyUsername(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export const RESERVED = new Set(['app', 'api', 'login', 'signup', 'admin', 'www', 'help', 'terms', 'privacy', 'assets', 'img', 'static', 'home', 's', 'manifest.webmanifest', 'favicon.ico']);
