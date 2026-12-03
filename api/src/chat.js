import { FACTS } from './facts.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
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
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) return offline('المساعد مش مفعّل على السيرفر دلوقتي. كلم صاحب المتجر على واتساب.');
  if (rateLimited(ip)) {
    return {
      status: 429,
      body: { error: 'too_many', reply: 'بعثت أسئلة كتير في وقت قصير. جرّب تاني بعد شوية.' },
    };
  }
  const contents = messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  try {
    const res = await fetch(`${API}/${MODEL}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: FACTS }] },
        contents,
        generationConfig: { temperature: 0.2, maxOutputTokens: 500, topP: 0.9 },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // never log message bodies or personal data
      console.error('assistant upstream error', res.status, data?.error?.status || '');
      return {
        status: 502,
        body: { error: 'upstream', reply: 'حصلت مشكلة مؤقتة. جرّب تاني بعد شوية.' },
      };
    }
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim();
    if (!text) {
      return { status: 502, body: { error: 'empty', reply: 'مقدرتش أجاوب على السؤال ده. جرّب صيغة تانية.' } };
    }
    return { status: 200, body: { reply: text } };
  } catch (err) {
    console.error('assistant request failed', String(err.message || err).slice(0, 120));
    return { status: 502, body: { error: 'network', reply: 'حصلت مشكلة في الاتصال. جرّب تاني.' } };
  }
}
