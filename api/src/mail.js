// Mail over HTTPS only (port 443). Render blocks outbound SMTP ports, so there is no SMTP path.
// Settings come from the environment: BREVO_API_KEY, MAIL_FROM, MAIL_NAME, NOTIFY_EMAIL.

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export function mailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && (process.env.MAIL_FROM || process.env.NOTIFY_EMAIL));
}

const fromAddress = () => process.env.MAIL_FROM || process.env.NOTIFY_EMAIL;

async function send({ to, subject, text }) {
  const key = (process.env.BREVO_API_KEY || '').trim();
  if (!key) {
    console.log('mail skipped: no provider key');
    return { ok: false, error: 'not_configured' };
  }
  if (!to) return { ok: false, error: 'no_recipient' };
  try {
    const res = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: fromAddress(), name: process.env.MAIL_NAME || 'دكاني' },
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('mail failed', res.status, data?.code || '', String(data?.message || '').slice(0, 160));
      return { ok: false, error: 'provider_' + res.status };
    }
    console.log('mail sent', data?.messageId || '');
    return { ok: true, messageId: data?.messageId || '', response: 'HTTP ' + res.status };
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
