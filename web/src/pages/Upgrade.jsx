import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money, getToken } from '../api.js';

function waMe(phone, text) {
  return `https://wa.me/${String(phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export default function Upgrade() {
  const [config, setConfig] = useState(null);
  const [me, setMe] = useState(null);
  const loggedIn = Boolean(getToken());

  useEffect(() => {
    api('/plan').then(setConfig).catch(() => {});
    if (loggedIn) api('/me').then((d) => setMe(d.seller)).catch(() => {});
  }, [loggedIn]);

  const phone = config?.ownerWhatsapp || '201097816634';
  const storeLine = me ? `\nالمتجر: ${me.storeName}\nاللينك: ${window.location.origin}/s/${me.username}` : '';
  const text = `عايز أفعل دكاني برو${storeLine}`;

  return (
    <div className="narrow" style={{ paddingTop: 26, paddingBottom: 60 }}>
      <div className="topbar" style={{ marginBottom: 16 }}>
        <div>
          <h1>دكاني برو</h1>
          <div className="sub">الترقية بطلب على واتساب، والتفعيل يدوي.</div>
        </div>
        <Link className="btn ghost sm" to={loggedIn ? '/app' : '/'}>رجوع</Link>
      </div>

      {me?.plan === 'pro' ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-title">برو مفعّل ✅</div>
          <p className="small muted">
            اشتراكك شغال لحد {me.proUntil ? new Date(me.proUntil).toLocaleDateString('ar-EG') : '—'}.
          </p>
        </div>
      ) : null}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title">السعر</div>
        <div className="plan-tabs">
          <div className="plan-tab on">
            <b style={{ textDecoration: 'line-through', color: '#9ca3af', fontSize: 18, display: 'inline-block', marginInlineEnd: 8 }}>٢٥٠ ج.م</b>
            <b>١٤٩ ج.م</b>
            <span>كل شهر · <span style={{ background: '#111827', color: '#fff', borderRadius: 999, padding: '1px 8px', fontSize: 11 }}>خصم خاص</span></span>
          </div>
          <div className="plan-tab">
            <b style={{ textDecoration: 'line-through', color: '#9ca3af', fontSize: 18, display: 'inline-block', marginInlineEnd: 8 }}>٢٤٩٠ ج.م</b>
            <b>١٤٩٠ ج.م</b>
            <span>كل سنة · <span style={{ background: '#111827', color: '#fff', borderRadius: 999, padding: '1px 8px', fontSize: 11 }}>خصم خاص</span></span>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title">اللي بتضيفه برو</div>
        <ul className="lp-ticks" style={{ marginTop: 14 }}>
          {(config?.features || []).map((f) => <li key={f}>{f}</li>)}
        </ul>
        <p className="small muted" style={{ marginTop: 12 }}>
          بنفعّل برو للأصحاب اللي محتاجين الحدود الأعلى، وبنظبط التفاصيل معاك على واتساب.
        </p>
      </div>

      <div className="card">
        <div className="card-title">إزاي تفعّل برو</div>
        <p className="small muted" style={{ marginBottom: 14 }}>
          اضغط الزر تحت، هيفتح واتساب برسالة جاهزة فيها اسم متجرك ولينكه. ابعت الرسالة وهنرد عليك
          ونفعّل برو على حسابك بعد ما نتفق على طريقة الدفع.
        </p>
        <a className="btn block" href={waMe(phone, text)} target="_blank" rel="noreferrer">
          افتح واتساب واطلب برو
        </a>
        {!loggedIn ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            لو لسه معندكش حساب، <Link to="/signup" style={{ color: 'var(--brand-dark)', fontWeight: 800 }}>اعمل متجرك مجاناً</Link> الأول.
          </p>
        ) : null}
      </div>
    </div>
  );
}
