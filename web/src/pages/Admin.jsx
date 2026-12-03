import { useEffect, useState } from 'react';
import { api, money } from '../api.js';
import { toast } from '../components/ui.jsx';

export default function Admin() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [days, setDays] = useState(30);
  const [q, setQ] = useState('');

  async function load() {
    try {
      const d = await api('/admin/sellers');
      setRows(d.sellers || []);
    } catch (e) {
      setErr(e.message);
      setRows([]);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function setPlan(id, plan) {
    setBusy(id);
    setErr('');
    try {
      await api(`/admin/sellers/${id}/plan`, { method: 'POST', body: { plan, days } });
      toast(plan === 'pro' ? 'تم تفعيل برو' : 'رجع للخطة المجانية');
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }

  async function removeSeller(id, name) {
    if (!window.confirm(`حذف المتجر «${name}» نهائياً؟ هيتحذف معاه المنتجات والطلبات والرسايل.`)) return;
    setBusy(id);
    setErr('');
    try {
      await api(`/admin/sellers/${id}`, { method: 'DELETE' });
      toast('تم حذف المتجر');
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }

  const shown = (rows || []).filter((r) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return `${r.storeName} ${r.username} ${r.email}`.toLowerCase().includes(term);
  });

  return (
    <>
      <div className="topbar">
        <div>
          <h1>الخطط</h1>
          <div className="sub">تفعيل برو يدوي لكل بائع. القسم ده لحسابك بس.</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <select className="select" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 130 }}>
            <option value={30}>٣٠ يوم</option>
            <option value={365}>سنة</option>
          </select>
          <input className="input" placeholder="دوّر على متجر أو إيميل" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
        </div>
      </div>

      {err ? <div className="err">{err}</div> : null}
      {rows === null ? <div className="muted small">بيحمّل…</div> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>المتجر</th>
              <th>الإيميل</th>
              <th>الخطة</th>
              <th>تنتهي في</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="cell-strong">{r.storeName}</div>
                  <div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>/s/{r.username}</div>
                </td>
                <td className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{r.email}</td>
                <td>
                  {r.plan === 'pro' ? <span className="badge ok">برو</span> : <span className="badge gray">مجاني</span>}
                </td>
                <td className="cell-sub nowrap">
                  {r.proUntil ? new Date(r.proUntil).toLocaleDateString('ar-EG') : '—'}
                </td>
                <td>
                  <div className="row" style={{ gap: 6 }}>
                    {r.plan === 'pro' ? (
                      <button className="btn ghost sm" disabled={busy === r.id} onClick={() => setPlan(r.id, 'free')}>
                        إيقاف برو
                      </button>
                    ) : (
                      <button className="btn sm" disabled={busy === r.id} onClick={() => setPlan(r.id, 'pro')}>
                        فعّل برو {days === 365 ? 'سنة' : '٣٠ يوم'}
                      </button>
                    )}
                    {r.plan === 'pro' ? (
                      <button className="btn ghost sm" disabled={busy === r.id} onClick={() => setPlan(r.id, 'pro')}>
                        + {days === 365 ? 'سنة' : '٣٠ يوم'}
                      </button>
                    ) : null}
                    <button className="btn ghost sm" disabled={busy === r.id} onClick={() => removeSeller(r.id, r.storeName)}>
                      حذف
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="small muted" style={{ marginTop: 12 }}>
        الأسعار للعرض: شهري {money(149)} ج.م، سنوي {money(1490)} ج.م. التفعيل هنا هو اللي بيغيّر حساب البائع فعلاً.
      </p>
    </>
  );
}
