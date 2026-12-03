// Mail goes out over HTTPS only (port 443). Render blocks outbound SMTP ports.
// Delivery is a Google Apps Script web app owned by the project's Google account:
// it receives {key, to, subject, text} and sends with MailApp, so the From address
// is that account's own address. Env: APPS_SCRIPT_URL, APPS_SCRIPT_KEY, MAIL_NAME, NOTIFY_EMAIL.

const SCRIPT_URL = () => (process.env.APPS_SCRIPT_URL || '').trim();
const SCRIPT_KEY = () => (process.env.APPS_SCRIPT_KEY || '').trim();

export function mailConfigured() {
  return Boolean(SCRIPT_URL() && SCRIPT_KEY() && (process.env.NOTIFY_EMAIL || process.env.MAIL_FROM));
}

async function send({ to, subject, text }) {
  const url = SCRIPT_URL();
  const key = SCRIPT_KEY();
  if (!url || !key) {
    console.log('mail skipped: relay not configured');
    return { ok: false, error: 'not_configured' };
  }
  if (!to) return { ok: false, error: 'no_recipient' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, to, subject, text, name: process.env.MAIL_NAME || 'دكاني' }),
      redirect: 'follow',
    });
    const body = (await res.text()).trim();
    if (!res.ok || !body.startsWith('ok')) {
      console.error('mail failed', res.status, body.slice(0, 120));
      return { ok: false, error: 'relay_' + res.status + '_' + body.slice(0, 40) };
    }
    console.log('mail sent', to, subject);
    return { ok: true, response: 'ok' };
  } catch (err) {
    console.error('mail failed', String(err.message || err).slice(0, 160));
    return { ok: false, error: String(err.message || err).slice(0, 160) };
  }
}

export async function sendSignupNotice(seller) {
  const to = process.env.NOTIFY_EMAIL || process.env.MAIL_FROM;
  const when = new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' });
  return send({
    to,
    subject: 'متجر جديد على دكاني: ' + seller.storeName,
    text: [
      'في متجر جديد اتسجل على دكاني.',
      '',
      'اسم المتجر: ' + seller.storeName,
      'اللينك: https://dokkani-ebg5.onrender.com/s/' + seller.username,
      'الإيميل: ' + seller.email,
      'التليفون: ' + (seller.phone || '—'),
      'الوقت: ' + when,
      '',
      'دكاني',
    ].join('\n'),
  });
}

export async function sendResetCode(seller, code) {
  return send({
    to: seller.email,
    subject: 'كود استرجاع الباسورد — دكاني',
    text: [
      'أهلاً ' + (seller.storeName || ''),
      '',
      'كود استرجاع الباسورد بتاعك:',
      '',
      '    ' + code,
      '',
      'الكود صالح لمدة ١٥ دقيقة، وبيتستخدم مرة واحدة.',
      'لو مش انت اللي طلبت الكود، تجاهل الرسالة دي وباسوردك هيفضل زي ما هو.',
      '',
      'دكاني',
    ].join('\n'),
  });
}
