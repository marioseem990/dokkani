import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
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
      await api('/settings/password', { method: 'POST', body: pw });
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
        </div>
      </div>
    </>
  );
}
