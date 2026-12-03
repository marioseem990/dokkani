import { useEffect, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { api, money, downloadCsv } from '../api.js';

const TONE = {
  push: { bg: '#eef7ee', border: '#cfe7cf' },
  stock: { bg: '#fff6e8', border: '#f3dfbc' },
  bundle: { bg: '#eef2fb', border: '#cfd9f0' },
  dead: { bg: '#fdeeee', border: '#f0cdcd' },
  aov: { bg: '#f4f1fb', border: '#ded6f0' },
  info: { bg: '#f5f5f6', border: '#e3e3e6' },
};

export default function Stats() {
  const { seller } = useOutletContext();
  const [data, setData] = useState(null);
  const [me, setMe] = useState(null);
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    api('/stats').then(setData).catch((e) => setErr(e.message));
    api('/me').then(setMe).catch(() => {});
    api('/plan').then(setPlan).catch(() => {});
  }, []);

  async function doExport(path, filename) {
    setErr('');
    setNote('');
    try {
      await downloadCsv(path, filename);
      setNote('الملف اتنزّل.');
      api('/me').then(setMe).catch(() => {});
    } catch (e) {
      setErr(e.message);
    }
  }

  if (err && !data) return <div className="err">{err}</div>;
  if (!data) return <div className="muted small">بيحسب...</div>;

  const t = data.totals;
  const locked = Boolean(data.locked);
  const ex = me?.exports;
  const waNumber = plan?.ownerWhatsapp || '';
  const waLink = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent('عايز أرقّي متجري على دكاني لبرو')}`
    : '';

  return (
    <>
      <div className="topbar">
        <div>
          <h1 className="h1-sm">إحصائيات</h1>
          <div className="sub">أرقام متجرك الحقيقية من الأوردرات.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn sm" type="button" onClick={() => doExport('/export/orders.xls', 'dokkani-orders.xls')}>
            تصدير الأوردرات (ملف منسّق)
          </button>
          <button className="btn ghost sm" type="button" onClick={() => doExport('/export/orders.csv', 'dokkani-orders.csv')}>
            CSV أوردرات
          </button>
          <button className="btn ghost sm" type="button" onClick={() => doExport('/export/customers.csv', 'dokkani-customers.csv')}>
            CSV عملاء
          </button>
        </div>
      </div>

      {ex ? (
        <p className="small muted" style={{ marginTop: -6, marginBottom: 12 }}>
          {ex.unlimited ? 'برو: تصدير من غير حد.' : `الخطة المجانية: فاضل ${Math.max(0, ex.cap - ex.used)} من ${ex.cap} تصدير الشهر ده.`}
        </p>
      ) : null}
      {err ? <div className="err">{err}</div> : null}
      {note ? <div className="ok-note">{note}</div> : null}

      <div className="stats-grid">
        <div className="card">
          <div className="card-title">إجمالي المبيعات</div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>{money(t.revenue)} ج.م</div>
          <div className="small muted">{t.soldOrders} أوردر مؤكد/متسلم</div>
        </div>

        {locked ? (
          <div className="card">
            <div className="card-title">الأكثر مبيعًا</div>
            {data.best ? (
              <>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{data.best.title}</div>
                <div className="small muted">{data.best.qty} قطعة اتباعت</div>
              </>
            ) : (
              <div className="small muted">لسه مفيش مبيعات.</div>
            )}
          </div>
        ) : (
          <>
            <div className="card">
              <div className="card-title">عدد القطع المتباعة</div>
              <div style={{ fontSize: 30, fontWeight: 700 }}>{money(t.units)}</div>
              <div className="small muted">من {t.orders} أوردر إجمالًا</div>
            </div>
            <div className="card">
              <div className="card-title">متوسط الأوردر</div>
              <div style={{ fontSize: 30, fontWeight: 700 }}>{money(t.avgOrder)} ج.م</div>
              <div className="small muted">{t.cancelled} ملغي · {t.pending} لسه جديد</div>
            </div>
          </>
        )}
      </div>

      {locked ? (
        <div className="card" style={{ marginTop: 16, borderStyle: 'dashed' }}>
          <div className="card-title">🔒 في برو</div>
          <ul className="small" style={{ margin: '0 0 12px', paddingInlineStart: 18, lineHeight: 2 }}>
            {data.proAdds.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <p className="small muted" style={{ marginBottom: 10 }}>
            الإحصائيات الكاملة والاقتراحات بتتفتح على خطة برو. كل حاجة تانية في المتجر شغالة عادي على المجاني.
          </p>
          {waLink ? (
            <a className="btn sm" href={waLink} target="_blank" rel="noreferrer">اطلب برو على واتساب</a>
          ) : (
            <Link className="btn sm" to="/upgrade">اعرف أكتر عن برو</Link>
          )}
        </div>
      ) : (
        <>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="card-title">اقتراحات من أرقامك</div>
            {data.suggestions.length === 0 ? (
              <p className="small muted">مفيش اقتراحات دلوقتي.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.suggestions.map((s, i) => (
                  <div
                    key={i}
                    style={{
                      background: (TONE[s.tone] || TONE.info).bg,
                      border: `1px solid ${(TONE[s.tone] || TONE.info).border}`,
                      borderRadius: 10,
                      padding: '12px 14px',
                      lineHeight: 1.7,
                    }}
                  >
                    {s.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="split" style={{ marginTop: 16 }}>
            <div className="card">
              <div className="card-title">الأكثر مبيعًا (بالإيراد)</div>
              {data.top.length === 0 ? (
                <p className="small muted">لسه مفيش مبيعات.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr><th>المنتج</th><th>قطع</th><th>إيراد</th></tr>
                  </thead>
                  <tbody>
                    {data.top.map((p) => (
                      <tr key={p.title}>
                        <td>{p.title}</td>
                        <td>{p.qty}</td>
                        <td>{money(p.revenue)} ج.م</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="card">
              <div className="card-title">آخر الشهور</div>
              {data.byMonth.length === 0 ? (
                <p className="small muted">لسه مفيش بيانات.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr><th>الشهر</th><th>أوردرات</th><th>إيراد</th></tr>
                  </thead>
                  <tbody>
                    {data.byMonth.map((m) => (
                      <tr key={m.month}>
                        <td dir="ltr">{m.month}</td>
                        <td>{m.orders}</td>
                        <td>{money(m.revenue)} ج.م</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="small muted" style={{ marginTop: 10 }}>
                المتجر: {seller?.storeName || ''}
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
