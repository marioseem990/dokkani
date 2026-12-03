import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../brand.jsx';
import { api, setToken } from '../api.js';
import { Field } from '../components/ui.jsx';

export default function Auth({ mode }) {
  const nav = useNavigate();
  const [tab, setTab] = useState(mode);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ storeName: '', username: '', email: '', phone: '', password: '' });
  const [forgot, setForgot] = useState(false);
  const [reset, setReset] = useState({ code: '', password: '' });
  const [sent, setSent] = useState('');
  const [done, setDone] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const path = tab === 'login' ? '/auth/login' : '/auth/signup';
      const body = tab === 'login' ? { email: form.email, password: form.password } : form;
      const data = await api(path, { method: 'POST', body });
      setToken(data.token);
      nav('/app', { replace: true });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function askCode(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const d = await api('/auth/forgot', { method: 'POST', body: { email: form.email } });
      setSent(d.message || 'بعتنا الكود على إيميلك.');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function doReset(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const d = await api('/auth/reset', { method: 'POST', body: { email: form.email, code: reset.code, password: reset.password } });
      setToken(d.token);
      nav('/app', { replace: true });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const preview = form.username ? `/${form.username.toLowerCase().replace(/[^a-z0-9_]/g, '')}` : '';

  return (
    <div className="auth-wrap">
      <div style={{ width: '100%', maxWidth: 420 }}>
        <Link to="/" className="logo" style={{ justifyContent: 'center', marginBottom: 18 }}>
          <Logo size={50} />
        </Link>
        <div className="auth-card">
          {forgot ? (
            <>
              <h1>استرجاع الباسورد</h1>
              <p className="sub">هنبعتلك كود على إيميلك، وبعدها تحط باسورد جديد.</p>
              {err ? <div className="err">{err}</div> : null}
              {sent ? <div className="ok-note">{sent}</div> : null}
              <form onSubmit={sent ? doReset : askCode}>
                <Field label="الإيميل">
                  <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" dir="ltr" required />
                </Field>
                {sent ? (
                  <>
                    <Field label="الكود (٦ أرقام)">
                      <input className="input" value={reset.code} onChange={(e) => setReset({ ...reset, code: e.target.value })} placeholder="123456" dir="ltr" inputMode="numeric" maxLength={6} required />
                    </Field>
                    <Field label="الباسورد الجديد">
                      <input className="input" type="password" value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} placeholder="6 حروف على الأقل" minLength={6} required />
                    </Field>
                  </>
                ) : null}
                <button className="btn block" disabled={busy} type="submit">
                  {busy ? 'لحظة...' : sent ? 'غيّر الباسورد وادخل' : 'ابعت الكود'}
                </button>
              </form>
              <p className="small muted center" style={{ marginTop: 14 }}>
                <button type="button" className="linkbtn" onClick={() => { setForgot(false); setSent(''); setErr(''); }}>رجوع للدخول</button>
              </p>
            </>
          ) : (
          <>
          <div className="tabs">
            <button className={tab === 'login' ? 'active' : ''} onClick={() => { setTab('login'); setErr(''); }}>دخول</button>
            <button className={tab === 'signup' ? 'active' : ''} onClick={() => { setTab('signup'); setErr(''); }}>حساب جديد</button>
          </div>

          <h1>{tab === 'login' ? 'أهلاً بيك تاني' : 'اعمل متجرك'}</h1>
          <p className="sub">{tab === 'login' ? 'ادخل على لوحة تحكم متجرك.' : 'دقيقة واحدة وتلاقي لينك متجرك جاهز.'}</p>

          {err ? <div className="err">{err}</div> : null}

          <form onSubmit={submit}>
            {tab === 'signup' ? (
              <>
                <Field label="اسم المتجر">
                  <input className="input" value={form.storeName} onChange={set('storeName')} placeholder="مثال: نورا ستايل" required />
                </Field>
                <Field label="لينك متجرك" hint="حروف إنجليزي وأرقام، ده اللي هتحطه في البايو.">
                  <input className="input" value={form.username} onChange={set('username')} placeholder="nourastyle" dir="ltr" required />
                </Field>
                {preview ? <div className="preview-link">dokkani /{preview.slice(1)}</div> : null}
                <Field label="رقم الواتساب بتاعك" hint="هيوصلك عليه إشعار بكل أوردر جديد.">
                  <input className="input" value={form.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" dir="ltr" inputMode="tel" />
                </Field>
              </>
            ) : null}
            <Field label="الإيميل">
              <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" dir="ltr" required />
            </Field>
            <Field label="الباسورد">
              <input className="input" type="password" value={form.password} onChange={set('password')} placeholder="6 حروف على الأقل" required minLength={6} />
            </Field>
            <button className="btn block" disabled={busy} type="submit">
              {busy ? 'لحظة...' : tab === 'login' ? 'دخول' : 'اعمل المتجر'}
            </button>
          </form>

          {tab === 'login' ? (
            <p className="small muted center" style={{ marginTop: 14 }}>
              <button type="button" className="linkbtn" onClick={() => { setForgot(true); setErr(''); setSent(''); }}>نسيت الباسورد؟</button>
            </p>
          ) : null}
          {tab === 'login' ? (
            <p className="small muted center" style={{ marginTop: 8 }}>
              بتجرّب المنتج؟ استخدم حساب الديمو: <b dir="ltr">demo@dokkani.app / demo1234</b>
            </p>
          ) : null}
          </>
          )}
        </div>
      </div>
    </div>
  );
}
