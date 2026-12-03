import { useEffect, useState } from 'react';
import { api, money } from '../api.js';
import { toast } from '../components/ui.jsx';

export default function Admin() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('pending');

  async function load() {
    try {
      const d = await api(`/admin/upgrades?status=${status}`);
      setRows(d.requests || []);
    } catch (e) {
      setErr(e.message);
      setRows([]);
    }
  }

  useEffect(() => {
    load();
  }, [status]);

  async function approve(id) {
    setBusy(id);
    try {
      await api(`/admin/upgrades/${id}/approve`, { method: 'POST' });
      toast('تم تفعيل برو');
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>طلبات الترقية</h1>
          <div className="sub">مراجعة تحويلات برو. التفعيل يدوي بالكامل.</div>
        </div>
        <div className="chips">
          {['pending', 'approved'].map((s) => (
            <button key={s} className={`chip ${status === s ? 'active' : ''}`} onClick={() => setStatus(s)}>
              {s === 'pending' ? 'مستنية المراجعة' : 'متفعّلة'}
            </button>
          ))}
        </div>
      </div>

      {err ? <div className="err">{err}</div> : null}
      {rows === null ? <div className="muted small">بيحمّل…</div> : null}
      {rows && rows.length === 0 ? <div className="card muted small">مفيش طلبات هنا.</div> : null}

      <div className="admin-list">
        {(rows || []).map((r) => (
          <article className="card admin-card" key={r.id}>
            <div className="admin-img">
              {r.imageUrl ? <img src={r.imageUrl} alt="صورة التحويل" /> : <span className="muted small">مفيش صورة</span>}
            </div>
            <div className="admin-body">
              <div className="admin-row">
                <b>{r.seller?.storeName || 'متجر'}</b>
                <span className="badge gray">/{r.seller?.username}</span>
              </div>
              <div className="small muted" dir="ltr" style={{ textAlign: 'right' }}>{r.seller?.email}</div>
              <div className="admin-meta">
                <span>{r.plan === 'yearly' ? 'سنوي' : 'شهري'} · {money(r.price)} ج.م</span>
                <span>{new Date(r.createdAt).toLocaleDateString('ar-EG')}</span>
              </div>
              {r.note ? <div className="small">ملاحظة: {r.note}</div> : null}
              {r.status === 'pending' ? (
                <button className="btn sm" disabled={busy === r.id} onClick={() => approve(r.id)}>فعّل برو</button>
              ) : (
                <span className="badge ok">متفعّل</span>
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
