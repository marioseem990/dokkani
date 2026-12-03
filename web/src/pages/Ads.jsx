import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { IconSparkle, IconCopy } from '../icons.jsx';

const TONES = [
  { id: 'ودّي', label: 'ودّي' },
  { id: 'حماسي', label: 'حماسي' },
  { id: 'فخم', label: 'فخم وهادي' },
  { id: 'مضحك', label: 'خفيف ودمه خفيف' },
];
const KINDS = [
  { id: 'بوست', label: 'بوست' },
  { id: 'ريل', label: 'سكريبت ريل ٢٠ ثانية' },
  { id: 'ستوري', label: 'ستوري' },
];

export default function Ads() {
  const [quota, setQuota] = useState(null);
  const [form, setForm] = useState({ product: '', price: '', offer: '', tone: 'ودّي', kind: 'بوست' });
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    api('/me').then((d) => setQuota(d.ads)).catch(() => {});
  }, []);

  async function write(e) {
    e.preventDefault();
    if (busy) return;
    setErr('');
    setOut('');
    setBusy(true);
    try {
      const d = await api('/ads', { method: 'POST', body: form });
      setOut(d.text || '');
    } catch (e2) {
      setErr(e2.message || 'حصلت مشكلة، جرّب تاني');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(out);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErr('المتصفح مش سامح بالنسخ، علّم على النص وانسخه');
    }
  }

  return (
    <div className="wrap">
      <div className="page-head">
        <div>
          <h1 className="h1-sm">إعلاني</h1>
          <p className="muted">اكتب اسم المنتج والسعر، وأنا أكتبلك بوست جاهز للنشر على صفحتك.</p>
          {quota ? (
            <p className="small muted" style={{ marginTop: 6 }}>
              {quota.unlimited
                ? 'برو: كتابة نصوص من غير حد شهري.'
                : `الخطة المجانية: فاضل ${Math.max(0, quota.cap - quota.used)} من ${quota.cap} نصوص الشهر ده.`}
            </p>
          ) : null}
        </div>
      </div>

      <div className="ads-grid">
        <form className="card" onSubmit={write}>
          <label className="field">
            <span>المنتج</span>
            <input className="input" value={form.product} onChange={set('product')} placeholder="مثال: فستان كتان صيفي" required minLength={2} maxLength={120} />
          </label>
          <label className="field">
            <span>السعر (اختياري)</span>
            <input className="input" value={form.price} onChange={set('price')} placeholder="450" inputMode="numeric" maxLength={12} />
          </label>
          <label className="field">
            <span>عرض أو خصم (اختياري)</span>
            <input className="input" value={form.offer} onChange={set('offer')} placeholder="خصم ١٥٪ لحد آخر الأسبوع" maxLength={120} />
          </label>
          <div className="field">
            <span>النوع</span>
            <div className="chips">
              {KINDS.map((k) => (
                <button type="button" key={k.id} className={`chipbtn${form.kind === k.id ? ' on' : ''}`} onClick={() => setForm({ ...form, kind: k.id })}>
                  {k.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>النبرة</span>
            <div className="chips">
              {TONES.map((t) => (
                <button type="button" key={t.id} className={`chipbtn${form.tone === t.id ? ' on' : ''}`} onClick={() => setForm({ ...form, tone: t.id })}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <button className="btn" disabled={busy || form.product.trim().length < 2}>
            <IconSparkle size={17} /> {busy ? 'بيكتب…' : 'اكتب البوست'}
          </button>
          {err ? <p className="err">{err}</p> : null}
        </form>

        <div className="card">
          <div className="ads-out-head">
            <b>النص الجاهز</b>
            {out ? (
              <button className="btn ghost sm" type="button" onClick={copy}>
                <IconCopy size={15} /> {copied ? 'اتنسخ' : 'انسخ'}
              </button>
            ) : null}
          </div>
          {out ? (
            <pre className="ads-out">{out}</pre>
          ) : (
            <p className="muted small">
              {busy ? 'بكتبلك حاجة تنشرها زي ما هي…' : 'النص هيظهر هنا، جاهز تنشره على انستجرام أو فيسبوك.'}
            </p>
          )}
          <p className="muted small">النص مبني على اللي كتبته انت بس. راجعه قبل النشر، وعدّل أي تفصيلة مش دقيقة.</p>
        </div>
      </div>
    </div>
  );
}
