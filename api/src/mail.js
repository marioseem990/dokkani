import nodemailer from 'nodemailer';

// Mail settings come from the environment only. Nothing is hard-coded.
// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, NOTIFY_EMAIL

let transporter = null;

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!mailConfigured()) return null;
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT || 587);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  return transporter;
}

const fromAddress = () => process.env.MAIL_FROM || process.env.SMTP_USER;

async function send({ to, subject, text }) {
  const t = getTransporter();
  if (!t) {
    console.log('mail skipped: SMTP not configured');
    return { ok: false, error: 'not_configured' };
  }
  try {
    const info = await t.sendMail({ from: `دكاني <${fromAddress()}>`, to, subject, text });
    console.log('mail sent', info.messageId, info.response);
    return { ok: true, messageId: info.messageId, response: info.response };
  } catch (err) {
    console.error('mail failed', String(err.message || err).slice(0, 200));
    return { ok: false, error: String(err.message || err).slice(0, 200) };
  }
}

export async function sendSignupNotice(seller) {
  const to = process.env.NOTIFY_EMAIL || process.env.SMTP_USER;
  if (!to) return { ok: false, error: 'no_recipient' };
  const when = new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' });
  return send({
    to,
    subject: `متجر جديد على دكاني: ${seller.storeName}`,
    text: [
      'في متجر جديد اتسجل على دكاني.',
      '',
      `اسم المتجر: ${seller.storeName}`,
      `اللينك: https://dokkani-ebg5.onrender.com/s/${seller.username}`,
      `الإيميل: ${seller.email}`,
      `التليفون: ${seller.phone || '—'}`,
      `الوقت: ${when}`,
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
      `أهلاً ${seller.storeName || ''}`.trim(),
      '',
      'كود استرجاع الباسورد بتاعك:',
      '',
      `    ${code}`,
      '',
      'الكود صالح لمدة ١٥ دقيقة، وبيتستخدم مرة واحدة.',
      'لو مش انت اللي طلبت الكود، تجاهل الرسالة دي وباسوردك هيفضل زي ما هو.',
      '',
      'دكاني',
    ].join('\n'),
  });
}
