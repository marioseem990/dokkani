import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money, getToken } from '../api.js';
import { toast } from '../components/ui.jsx';

export default function Upgrade() {
  const [config, setConfig] = useState(null);
  const [plan, setPlan] = useState('monthly');
  const [note, setNote] = useState('');
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [mine, setMine] = useState(null);
  const loggedIn = Boolean(getToken());

  useEffect(() => {
    api('/plan').then(setConfig).catch((e) => setErr(e.message));
    if (loggedIn) {
      api('/upgrade/mine')
        .then((d) => setMine(d))
        .catch(() => {});
    }
  }, [loggedIn]);

  function pickFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    if (!/^image\//.test(file.type)) {
      setErr('الملف لازم يكون صورة');
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setErr('الصورة أكبر من ٢.٥ ميجا، جرّب صورة أصغر');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const d = await api('/upgrade', { method: 'POST', body: { plan, note, image } });
      setDone(d.message || 'وصلنا طلبك.');
      toast('وصلنا طلب الترقية');
      const m = await api('/upgrade/mine');
      setMine(m);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const price = config?.plans?.[plan]?.price ?? (plan === 'monthly' ? 149 : 1490);
  const active = mine?.plan === 'pro';
  const pending = mine?.requests?.find((r) => r.status === 'pending');

  return (
    <div className="narrow" style={{ paddingTop: 26, paddingBottom: 60 }}>
      <div className="topbar" style={{ marginBottom: 16 }}>
        <div>
          <h1>ترقية لبرو</h1>
          <div className="sub">فعّل برو بتحويل يدوي، من غير أي خصم تلقائي.</div>
        </div>
        <Link className="btn ghost sm" to={loggedIn ? '/app' : '/'}>رجوع</Link>
      </div>

      {err ? <div className="err">{err}</div> : null}

      {active ? (
        <div className="card">
          <div className="card-title">برو مفعّل ✅</div>
          <p className="small muted">باقي على اشتراكك لحد {new Date(mine.proUntil).toLocaleDateString('ar-EG')}.</p>
        </div>
      ) : (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-title">اختار الخطة</div>
            <div className="plan-tabs">
              {Object.values(config?.plans || { monthly: { price: 149 }, yearly: { price: 1490 } }).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`plan-tab ${plan === p.key ? 'on' : ''}`}
                  onClick={() => setPlan(p.key)}
                >
                  <b>{money(p.price)} ج.م</b>
                  <span>{p.key === 'monthly' ? 'كل شهر' : 'كل سنة'}</span>
                </button>
              ))}
            </div>
            <ul className="lp-ticks" style={{ marginTop: 14 }}>
              {(config?.features || []).map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-title">حوّل {money(price)} ج.م</div>
            <div className="pay-row">
              <div className="pay-box">
                <div className="k">فودافون كاش</div>
                <div className="v" dir="ltr">{config?.payout?.vodafone || 'لسه متحددش'}</div>
              </div>
              <div className="pay-box">
                <div className="k">انستاباي</div>
                <div className="v" dir="ltr">{config?.payout?.instapay || 'لسه متحددش'}</div>
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 10 }}>
              بعد التحويل، ارفع صورة التحويل هنا. بنراجعها يدوياً وبعدها بنفعّل برو على حسابك.
            </p>
          </div>

          {pending ? (
            <div className="card">
              <div className="card-title">طلبك مستني المراجعة ⏳</div>
              <p className="small muted">
                بعتّ طلب ترقية {pending.plan === 'yearly' ? 'سنوي' : 'شهري'} يوم{' '}
                {new Date(pending.createdAt).toLocaleDateString('ar-EG')}. هنفعّله بعد ما نراجع التحويل.
              </p>
            </div>
          ) : loggedIn ? (
            <form className="card" onSubmit={submit}>
              <div className="card-title">إثبات التحويل</div>
              <label className="uploader" style={{ display: 'block' }}>
                <input type="file" accept="image/*" onChange={pickFile} style={{ display: 'none' }} />
                {image ? (
                  <img src={image} alt="صورة التحويل" style={{ maxHeight: 180, borderRadius: 10, margin: '0 auto' }} />
                ) : (
                  <span className="small muted">اضغط لاختيار صورة التحويل (صورة، لحد ٢.٥ ميجا)</span>
                )}
              </label>
              <div className="field" style={{ marginTop: 14 }}>
                <label>ملاحظة (اختياري)</label>
                <input
                  className="input"
                  placeholder="رقم المُحوِّل أو أي تفاصيل"
                  value={note}
                  maxLength={200}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              {done ? <div className="okmsg">{done}</div> : null}
              <button className="btn block" disabled={busy || !image}>ابعت طلب الترقية</button>
            </form>
          ) : (
            <div className="card">
              <div className="card-title">محتاج حساب الأول</div>
              <p className="small muted" style={{ marginBottom: 12 }}>اعمل متجرك مجاناً، وبعدها تقدر ترقّي لبرو من لوحة التحكم.</p>
              <Link className="btn block" to="/signup">اعمل متجر مجاناً</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
