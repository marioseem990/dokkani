import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, setToken } from '../api.js';
import { Field, toast } from '../components/ui.jsx';

export default function Settings() {
  const { seller, setSeller } = useOutletContext();
  const [form, setForm] = useState({
    storeName: seller?.storeName || '',
    username: seller?.username || '',
    bio: seller?.bio || '',
    phone: seller?.phone || '',
    shippingFee: seller?.shippingFee ?? 50,
  });
  const [wa, setWa] = useState({
    whatsappMode: seller?.whatsappMode || 'link',
    metaPhoneNumberId: seller?.metaPhoneNumberId || '',
    metaToken: '',
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [tfa, setTfa] = useState({ enabled: Boolean(seller?.twoFactorEnabled), recoveryLeft: 0 });
  const [setup, setSetup] = useState(null);
  const [otp, setOtp] = useState('');
  const [recovery, setRecovery] = useState([]);

  useEffect(() => {
    api('/auth/2fa').then(setTfa).catch(() => {});
  }, []);

  async function startTfa() {
    setErr('');
    try {
      const d = await api('/auth/2fa/setup', { method: 'POST' });
      setSetup(d);
      setRecovery([]);
      setOtp('');
    } catch (e2) { setErr(e2.message); }
  }

  async function confirmTfa(e) {
    e.preventDefault();
    setErr('');
    try {
      const d = await api('/auth/2fa/enable', { method: 'POST', body: { code: otp } });
      setRecovery(d.recoveryCodes || []);
      setTfa({ enabled: true, recoveryLeft: (d.recoveryCodes || []).length });
      setSetup(null);
      setOtp('');
      toast('المصادقة الثنائية اتفعّلت');
    } catch (e2) { setErr(e2.message); }
  }

  async function newRecovery(e) {
    e.preventDefault();
    setErr('');
    try {
      const d = await api('/auth/2fa/recovery/new', { method: 'POST', body: { code: otp } });
      setRecovery(d.recoveryCodes || []);
      setTfa({ enabled: true, recoveryLeft: (d.recoveryCodes || []).length });
      setOtp('');
      toast('أكواد استرجاع جديدة — احفظها دلوقتي');
    } catch (e2) { setErr(e2.message); }
  }

  async function disableTfa(e) {
    e.preventDefault();
    setErr('');
    try {
      const dis = await api('/auth/2fa/disable', { method: 'POST', body: { code: otp } });
      if (dis.token) setToken(dis.token);
      setTfa({ enabled: false, recoveryLeft: 0 });
      setOtp('');
      setRecovery([]);
      toast('المصادقة الثنائية اتقفلت');
    } catch (e2) { setErr(e2.message); }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setW = (k) => (e) => setWa({ ...wa, [k]: e.target.value });

  async function saveStore(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const d = await api('/settings', { method: 'PATCH', body: form });
      setSeller?.(d.seller);
      toast('اتحفظت بيانات المتجر');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  async function saveWa(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const d = await api('/settings', { method: 'PATCH', body: wa });
      setSeller?.(d.seller);
      setWa({ ...wa, metaToken: '' });
      toast('إعدادات الواتساب اتحدّثت');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  async function changePw(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const chg = await api('/settings/password', { method: 'POST', body: pw });
      if (chg.token) setToken(chg.token);
      setPw({ currentPassword: '', newPassword: '' });
      toast('الباسورد اتغيّر');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>الإعدادات</h1>
          <div className="sub">بيانات المتجر والواتساب.</div>
        </div>
      </div>
      {err ? <div className="err">{err}</div> : null}

      <div className="split">
        <form className="card" onSubmit={saveStore}>
          <div className="card-title">بيانات المتجر</div>
          <Field label="اسم المتجر">
            <input className="input" value={form.storeName} onChange={set('storeName')} required />
          </Field>
          <Field label="لينك المتجر" hint={`لينكك الحالي: /s/${seller?.username || ''}`}>
            <input className="input" value={form.username} onChange={set('username')} dir="ltr" />
          </Field>
          <Field label="نبذة عن المتجر">
            <textarea className="textarea" value={form.bio} onChange={set('bio')} maxLength={200} />
          </Field>
          <div className="row">
            <Field label="رقم الواتساب">
              <input className="input" value={form.phone} onChange={set('phone')} dir="ltr" />
            </Field>
            <Field label="سعر الشحن (ج.م)">
              <input className="input" type="number" min="0" value={form.shippingFee} onChange={set('shippingFee')} />
            </Field>
          </div>
          <button className="btn block" disabled={busy}>حفظ</button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form className="card" onSubmit={saveWa}>
            <div className="card-title">واتساب</div>
            <p className="small muted" style={{ marginBottom: 12 }}>
              الوضع الافتراضي «لينك واتساب»: بنجهّز لك رسالة التأكيد ورسالة الأوردر الجديد، وتلاقي في
              تفاصيل كل أوردر زرار «افتح واتساب» بيفتح المحادثة والرسالة مكتوبة — تضغط إرسال وخلاص.
              مجاني، ومن غير أي حساب Meta.
            </p>
            <Field label="الوضع">
              <select className="select" value={wa.whatsappMode} onChange={setW('whatsappMode')}>
                <option value="link">لينك واتساب (wa.me) — مجاني</option>
                <option value="simulated">تجريبي (بدون إرسال حقيقي)</option>
                <option value="meta">Meta Cloud API (إرسال حقيقي)</option>
              </select>
            </Field>
            {wa.whatsappMode === 'link' ? (
              <div className="hint-box">
                كل أوردر جديد بيتجهّز له رسالتين: تأكيد للعميل، وتنبيه ليك. تفتحهم من صفحة الأوردر
                بضغطة واحدة على واتساب، وتعلّم إنهم اتبعتوا.
              </div>
            ) : null}
            {wa.whatsappMode === 'meta' ? (
              <>
                <Field label="Phone number ID">
                  <input className="input" value={wa.metaPhoneNumberId} onChange={setW('metaPhoneNumberId')} dir="ltr" placeholder="1234567890" />
                </Field>
                <Field label="Access token" hint={seller?.hasMetaToken ? 'فيه توكن محفوظ. سيب الخانة فاضية لو مش عايز تغيّره.' : 'التوكن من لوحة Meta for Developers.'}>
                  <input className="input" value={wa.metaToken} onChange={setW('metaToken')} dir="ltr" placeholder="EAAG..." />
                </Field>
              </>
            ) : null}
            <button className="btn block" disabled={busy}>حفظ إعدادات الواتساب</button>
          </form>

          <form className="card" onSubmit={changePw}>
            <div className="card-title">تغيير الباسورد</div>
            <Field label="الباسورد الحالي">
              <input className="input" type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            </Field>
            <Field label="الباسورد الجديد">
              <input className="input" type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} minLength={6} />
            </Field>
            <button className="btn ghost block" disabled={busy}>تغيير</button>
          </form>

          <div className="card">
            <div className="card-title">المصادقة الثنائية (2FA)</div>
            <p className="small muted" style={{ marginBottom: 12 }}>
              كود ٦ أرقام من تطبيق أوثنتيكيتور (Google Authenticator أو Authy) مع الباسورد في كل دخول.
              لو ضاع التطبيق، فيه أكواد استرجاع بتظهر مرة واحدة وقت التفعيل.
            </p>

            {recovery.length ? (
              <div className="hint-box" style={{ marginBottom: 12 }}>
                <b>احفظ الأكواد دي دلوقتي — مش هتظهر تاني:</b>
                <div dir="ltr" style={{ fontFamily: 'monospace', marginTop: 8, lineHeight: 1.9 }}>
                  {recovery.map((c) => <div key={c}>{c}</div>)}
                </div>
              </div>
            ) : null}

            {tfa.enabled ? (
              <form onSubmit={disableTfa}>
                <div className="ok-note" style={{ marginBottom: 10 }}>
                  مفعّلة. فاضل {tfa.recoveryLeft} كود استرجاع.
                </div>
                <Field label="كود من التطبيق لإقفالها">
                  <input className="input" value={otp} onChange={(e) => setOtp(e.target.value)} dir="ltr" placeholder="123456" />
                </Field>
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <button className="btn block" disabled={!otp}>إقفال المصادقة الثنائية</button>
                  <button type="button" className="btn ghost block" disabled={!otp} onClick={newRecovery}>أكواد استرجاع جديدة</button>
                </div>
              </form>
            ) : setup ? (
              <form onSubmit={confirmTfa}>
                <p className="small muted">١. افتح التطبيق واختار «إضافة حساب يدوي» وحط المفتاح ده:</p>
                <div dir="ltr" style={{ fontFamily: 'monospace', background: '#f4f4f5', padding: '10px 12px', borderRadius: 8, marginBottom: 10, wordBreak: 'break-all' }}>
                  {setup.secret}
                </div>
                <p className="small muted">٢. اكتب الكود اللي هيظهر في التطبيق:</p>
                <Field label="الكود">
                  <input className="input" value={otp} onChange={(e) => setOtp(e.target.value)} dir="ltr" placeholder="123456" autoFocus />
                </Field>
                <button className="btn block" disabled={!otp}>تفعيل</button>
              </form>
            ) : (
              <button type="button" className="btn block" onClick={startTfa}>فعّل المصادقة الثنائية</button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
