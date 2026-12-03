import { FACTS } from './facts.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
// if the configured model is not available for this key, try these in order
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash'];
const API = 'https://generativelanguage.googleapis.com/v1beta/models';

// simple per-IP rate limit, in memory
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 20;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const key = String(ip || 'unknown');
  const arr = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_PER_WINDOW) {
    hits.set(key, arr);
    return true;
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return false;
}

function offline(message) {
  return {
    status: 503,
    body: {
      error: 'المساعد مش متاح دلوقتي',
      reply: message,
    },
  };
}

export async function askAssistant(messages, ip) {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!key) return offline('المساعد مش مفعّل على السيرفر دلوقتي. كلم صاحب المتجر على واتساب.');
  if (rateLimited(ip)) {
    return {
      status: 429,
      body: { error: 'too_many', reply: 'بعثت أسئلة كتير في وقت قصير. جرّب تاني بعد شوية.' },
    };
  }
  const contents = messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  const models = [...new Set([MODEL, ...FALLBACK_MODELS])];
  try {
    let lastStatus = 0;
    for (const model of models) {
      const res = await fetch(`${API}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: FACTS }] },
          contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: 500, topP: 0.9 },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // never log message bodies or personal data
        console.error('assistant upstream error', model, res.status, data?.error?.status || '');
        lastStatus = res.status;
        // model not available for this key: try the next one
        if (res.status === 404) continue;
        break;
      }
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (!text) {
        return { status: 502, body: { error: 'empty', reply: 'مقدرتش أجاوب على السؤال ده. جرّب صيغة تانية.' } };
      }
      if (model !== MODEL) console.log('assistant served by fallback model', model);
      return { status: 200, body: { reply: text } };
    }
    console.error('assistant upstream gave up', lastStatus);
    return {
      status: 502,
      body: { error: 'upstream', reply: 'حصلت مشكلة مؤقتة. جرّب تاني بعد شوية.' },
    };
  } catch (err) {
    console.error('assistant request failed', String(err.message || err).slice(0, 120));
    return { status: 502, body: { error: 'network', reply: 'حصلت مشكلة في الاتصال. جرّب تاني.' } };
  }
}

// admin diagnostics: which models this key can actually use (no secrets returned)
export async function listModels() {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!key) return { ok: false, error: 'no_key' };
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      headers: { 'x-goog-api-key': key },
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      upstream: data?.error?.status || null,
      models: (data?.models || []).map((m) => m.name),
    };
  } catch (err) {
    return { ok: false, error: String(err.message || err).slice(0, 120) };
  }
}

// admin diagnostics: one real generateContent call, returning Google's own error text
export async function probeModel(model) {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!key) return { ok: false, error: 'no_key' };
  const m = model || MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'قول تمام' }] }] }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      model: m,
      url_host: 'generativelanguage.googleapis.com',
      key_len: key.length,
      key_prefix: key.slice(0, 3),
      error: data?.error ? { status: data.error.status, message: String(data.error.message || '').slice(0, 300) } : null,
      text: (data?.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').slice(0, 200),
    };
  } catch (err) {
    return { ok: false, error: String(err.message || err).slice(0, 200) };
  }
}

const AD_SYSTEM = `انت كاتب محتوى مصري شاطر بتكتب لبيزنس صغير على انستجرام وفيسبوك.
اكتب بالعامية المصرية، جمل قصيرة، ومن غير مبالغات كدابة.
قواعد صارمة:
- استخدم بس المعلومات اللي جتلك. متخترعش أسعار ولا مواصفات ولا عروض.
- لو السعر مش موجود، متذكرش سعر خالص.
- لو النوع بوست: ٣ ل ٥ سطور قصيرة + سطر دعوة للطلب + ٥ ل ٨ هاشتاجات على سطر لوحده.
- لو النوع سكريبت ريل: اكتب مشاهد بالترتيب (المشهد / اللي يظهر على الشاشة / اللي يتقال)، مدة ٢٠ ثانية تقريبًا، وبعده كابشن قصير وهاشتاجات.
- لو النوع ستوري: سطرين أو تلاتة قصار جدًا + سؤال للعميل.
- الدعوة للطلب تكون على الواتساب أو الرسائل، من غير ما تدّعي إن فيه دفع أونلاين.
- مفيش رموز غريبة ولا إيموجي أكتر من اتنين.`;

export async function writePost(input) {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!key) return { status: 503, body: { error: 'المساعد مش مفعّل على السيرفر دلوقتي' } };
  const lines = [`اسم المتجر: ${input.storeName || 'متجر'}`, `المنتج: ${input.product}`];
  if (input.price) lines.push(`السعر: ${input.price} جنيه`);
  if (input.offer) lines.push(`عرض: ${input.offer}`);
  lines.push(`النوع المطلوب: ${input.kind || 'بوست'}`);
  lines.push(`النبرة: ${input.tone || 'ودّي'}`);
  const userText = lines.join('\n');
  const models = [...new Set([MODEL, ...FALLBACK_MODELS])];
  for (const model of models) {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AD_SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { temperature: 0.85, maxOutputTokens: 700, topP: 0.95 },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('ads upstream error', model, res.status, data?.error?.status || '');
      if (res.status === 404) continue;
      return { status: 502, body: { error: 'حصلت مشكلة مؤقتة في الكتابة، جرّب تاني' } };
    }
    const text = (data?.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
    if (!text) return { status: 502, body: { error: 'مقدرتش أكتب النص، جرّب تاني' } };
    return { status: 200, body: { text } };
  }
  return { status: 502, body: { error: 'حصلت مشكلة مؤقتة في الكتابة، جرّب تاني' } };
}
