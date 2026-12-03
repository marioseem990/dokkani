import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api, money, STATUS } from '../api.js';
import { Badge, copyText } from '../components/ui.jsx';

export default function Overview() {
  const { seller } = useOutletContext();
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    api('/me').then((d) => setStats(d.stats)).catch(() => {});
    api('/orders').then((d) => setOrders(d.orders.slice(0, 5))).catch(() => {});
  }, []);

  const link = seller ? `${window.location.origin}/s/${seller.username}` : '';

  return (
    <>
      <div className="topbar">
        <div>
          <h1>أهلاً {seller ? seller.storeName : ''} 👋</h1>
          <div className="sub">ده ملخص متجرك النهاردة.</div>
        </div>
        <Link className="btn" to="/app/products">+ ضيف منتج</Link>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="k">أوردرات جديدة</div>
          <div className="v">{stats?.newOrders ?? '—'}</div>
        </div>
        <div className="kpi">
          <div className="k">إجمالي الأوردرات</div>
          <div className="v">{stats?.orders ?? '—'}</div>
        </div>
        <div className="kpi">
          <div className="k">مبيعات مؤكدة</div>
          <div className="v">
            {stats ? money(stats.confirmedRevenue) : '—'} <small>ج.م</small>
          </div>
        </div>
        <div className="kpi">
          <div className="k">منتجات مخزونها قليل</div>
          <div className="v">{stats?.lowStock ?? '—'}</div>
        </div>
      </div>

      <div className="split">
        <div className="card">
          <div className="card-title">
            <span>آخر الأوردرات</span>
            <Link className="small" to="/app/orders" style={{ color: 'var(--brand)' }}>كل الأوردرات</Link>
          </div>
          {orders.length === 0 ? (
            <div className="empty" style={{ padding: 24 }}>
              <div className="big">🧾</div>
              <div>لسه مفيش أوردرات. ابعت لينك متجرك لحد يجرّب.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {orders.map((o) => (
                <div key={o._id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: '1px solid #f1e8dc' }}>
                  <div>
                    <div className="cell-strong">#{o.orderNumber} · {o.customerName}</div>
                    <div className="cell-sub">{o.items.map((i) => `${i.title} ×${i.qty}`).join(' · ')}</div>
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div className="cell-strong nowrap">{money(o.total)} ج.م</div>
                    <Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-title">لينك متجرك</div>
            <p className="small muted" style={{ marginBottom: 10 }}>حطه في بايو الانستجرام وفي ستوري الواتساب.</p>
            <div className="copy-link">
              <input className="input" readOnly value={link} />
              <button className="btn sm" onClick={() => copyText(link)}>نسخ</button>
            </div>
            <a className="btn ghost block sm" style={{ marginTop: 10 }} href={`/s/${seller?.username || ''}`} target="_blank" rel="noreferrer">
              افتح المتجر ↗
            </a>
          </div>
          <div className="card tight">
            <div className="card-title">
              <span>{seller?.plan === 'pro' ? 'برو ⭐' : 'الخطة المجانية'}</span>
              {seller?.plan === 'pro' ? <span className="badge ok">مفعّل</span> : <span className="badge gray">١٠ منتجات</span>}
            </div>
            <p className="small">
              {seller?.plan === 'pro'
                ? `برو شغال لحد ${new Date(seller.proUntil).toLocaleDateString('ar-EG')}. منتجات غير محدودة ومن غير علامة دكاني.`
                : 'الخطة المجانية: لحد ١٠ منتجات، وعلامة «مدعوم بدكاني» في آخر صفحة متجرك.'}
            </p>
            {seller?.plan === 'pro' ? null : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <span style={{ textDecoration: 'line-through', color: '#9ca3af', fontWeight: 700 }}>٢٥٠ ج.م</span>
                <span style={{ fontWeight: 800, fontSize: 18 }}>١٤٩ ج.م</span>
                <span className="small muted">/ شهر</span>
                <span style={{ background: '#111827', color: '#fff', borderRadius: 999, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>خصم خاص</span>
              </div>
            )}
            <a
              className="btn block sm"
              style={{ marginTop: 10 }}
              href={`https://wa.me/201097816634?text=${encodeURIComponent(`عايز أفعل دكاني برو\nالمتجر: ${seller?.storeName || ''}\nاللينك: ${link}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              {seller?.plan === 'pro' ? 'كلمنا لتجديد برو' : 'اطلب برو على واتساب'}
            </a>
          </div>
          <div className="card tight">
            <div className="card-title">واتساب</div>
            <p className="small">
              {seller?.whatsappMode === 'meta'
                ? 'متصل بـ Meta Cloud API — الرسايل بتتبعت لوحدها.'
                : seller?.whatsappMode === 'link'
                  ? 'لينك واتساب: بنجهّز الرسالة، وتفتحها من الأوردر بضغطة.'
                  : 'الوضع التجريبي شغال: رسايل الواتساب بتتسجل هنا في اللوحة.'}
            </p>
            <Link className="btn ghost block sm" style={{ marginTop: 10 }} to="/app/settings">إعدادات الواتساب</Link>
          </div>
        </div>
      </div>
    </>
  );
}
