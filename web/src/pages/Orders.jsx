import { useEffect, useState } from 'react';
import { api, money, PAYMENT_LABEL, STATUS, downloadCsv } from '../api.js';
import { Badge, Empty, toast } from '../components/ui.jsx';

const FILTERS = [
  ['', 'الكل'],
  ['new', 'جديد'],
  ['confirmed', 'مؤكد'],
  ['shipped', 'اتشحن'],
  ['delivered', 'اتسلّم'],
  ['cancelled', 'ملغي'],
];

export default function Orders() {
  const [filter, setFilter] = useState('');
  const [orders, setOrders] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [q, setQ] = useState('');

  async function load() {
    const data = await api(`/orders${filter ? `?status=${filter}` : ''}`);
    setOrders(data.orders);
  }
  useEffect(() => {
    load().catch(() => {});
  }, [filter]);

  const shown = orders.filter((o) => {
    if (!q.trim()) return true;
    const s = q.trim().toLowerCase();
    return o.customerName.toLowerCase().includes(s) || o.customerPhone.includes(s) || String(o.orderNumber).includes(s);
  });

  return (
    <>
      <div className="topbar">
        <div>
          <h1>الأوردرات</h1>
          <div className="sub">{orders.length} أوردر</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="input" style={{ maxWidth: 240 }} placeholder="دوّر باسم أو رقم..." value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn ghost sm" type="button" onClick={() => downloadCsv('/export/orders.xls', 'dokkani-orders.xls').catch((e) => toast(e.message))}>
            تصدير الأوردرات
          </button>
        </div>
      </div>

      <div className="filters">
        {FILTERS.map(([v, l]) => (
          <button key={v} className={`chip ${filter === v ? 'active' : ''}`} onClick={() => setFilter(v)}>{l}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <Empty icon="🧾" title="مفيش أوردرات هنا" sub="لما حد يطلب من لينك متجرك هيظهر هنا على طول." />
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الأوردر</th>
                <th>العميل</th>
                <th>المنتجات</th>
                <th>الإجمالي</th>
                <th>الدفع</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o._id} onClick={() => setOpenId(o._id)}>
                  <td className="cell-strong nowrap">#{o.orderNumber}</td>
                  <td>
                    <div className="cell-strong">{o.customerName}</div>
                    <div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{o.customerPhone}</div>
                  </td>
                  <td className="cell-sub">{o.items.map((i) => `${i.title} ×${i.qty}`).join(' · ')}</td>
                  <td className="cell-strong nowrap">{money(o.total)} ج.م</td>
                  <td className="cell-sub nowrap">{PAYMENT_LABEL[o.paymentMethod]}</td>
                  <td><Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openId ? <OrderDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} /> : null}
    </>
  );
}

function OrderDrawer({ id, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function load() {
    const d = await api(`/orders/${id}`);
    setData(d);
  }
  useEffect(() => {
    load().catch((e) => setErr(e.message));
  }, [id]);

  async function setStatus(status) {
    setBusy(true);
    try {
      await api(`/orders/${id}/status`, { method: 'POST', body: { status } });
      await load();
      onChanged?.();
      toast('اتحدّثت الحالة');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    try {
      await api(`/orders/${id}/resend`, { method: 'POST' });
      await load();
      toast('اتبعتت رسالة التأكيد تاني');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function markSent(messageId) {
    setBusy(true);
    try {
      await api(`/messages/${messageId}/sent`, { method: 'POST' });
      await load();
      toast('اتعلّمت كمرسلة');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(text) {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api('/sim/inbound', { method: 'POST', body: { orderId: id, body: text } });
      setReply('');
      await load();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const o = data?.order;
  const msgs = data?.messages || [];
  const failed = msgs.find((m) => m.status === 'failed');

  return (
    <div className="overlay side-panel" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer">
        <div className="modal-head">
          <h2 style={{ fontSize: 19 }}>{o ? `أوردر #${o.orderNumber}` : 'بيحمّل...'}</h2>
          <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        {err ? <div className="err">{err}</div> : null}
        {!o ? null : (
          <>
            <div className="od-head">
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{o.customerName}</div>
                <div className="small muted" dir="ltr" style={{ textAlign: 'right' }}>{o.customerPhone}</div>
              </div>
              <Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge>
            </div>

            <div className="meta-grid">
              <div>
                <div className="k">العنوان</div>
                <div>{o.governorate}{o.customerAddress ? ` — ${o.customerAddress}` : ''}</div>
              </div>
              <div>
                <div className="k">طريقة الدفع</div>
                <div>{PAYMENT_LABEL[o.paymentMethod]}</div>
              </div>
              {o.note ? (
                <div style={{ gridColumn: '1 / -1' }}>
                  <div className="k">ملاحظة العميل</div>
                  <div>{o.note}</div>
                </div>
              ) : null}
            </div>

            <div className="od-items">
              {o.items.map((i, idx) => (
                <div className="od-item" key={idx}>
                  <span>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.qty}</span>
                  <span className="nowrap">{money(i.price * i.qty)} ج.م</span>
                </div>
              ))}
            </div>

            <div className="totals">
              <div className="line"><span>المنتجات</span><span>{money(o.subtotal)} ج.م</span></div>
              <div className="line"><span>الشحن</span><span>{money(o.shipping)} ج.م</span></div>
              <div className="line total"><span>الإجمالي</span><span>{money(o.total)} ج.م</span></div>
            </div>

            <div className="actions">
              {o.status === 'new' ? <button className="btn sm" disabled={busy} onClick={() => setStatus('confirmed')}>تأكيد</button> : null}
              {['new', 'confirmed'].includes(o.status) ? <button className="btn danger sm" disabled={busy} onClick={() => setStatus('cancelled')}>إلغاء</button> : null}
              {['confirmed', 'new'].includes(o.status) ? <button className="btn ghost sm" disabled={busy} onClick={() => setStatus('shipped')}>اتشحن</button> : null}
              {o.status === 'shipped' ? <button className="btn sm" disabled={busy} onClick={() => setStatus('delivered')}>اتسلّم</button> : null}
              <button className="btn ghost sm" disabled={busy} onClick={resend}>إعادة إرسال التأكيد</button>
            </div>

            <div className="wa">
              <div className="wa-title">
                <span>محادثة الواتساب</span>
                <span className="badge gray">
                  {msgs.some((m) => m.provider === 'waleme')
                    ? 'لينك واتساب (wa.me)'
                    : msgs.some((m) => m.provider === 'meta')
                      ? 'Meta Cloud API'
                      : 'وضع تجريبي'}
                </span>
              </div>
              {msgs.length === 0 ? <div className="small muted">مفيش رسايل.</div> : null}
              {msgs.map((m) => (
                <div key={m._id} className={`bubble ${m.direction === 'out' ? 'out' : 'in'}`}>
                  {m.body}
                  <span className="t">
                    {new Date(m.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                    {m.status === 'failed' ? ' · فشلت' : ''}
                    {m.status === 'ready' ? ' · جاهزة للإرسال' : ''}
                  </span>
                  {m.link ? (
                    <div className="wa-link">
                      <a className="btn sm" href={m.link} target="_blank" rel="noreferrer">افتح واتساب وأرسل</a>
                      {m.status === 'ready' ? (
                        <button className="btn ghost sm" disabled={busy} onClick={() => markSent(m._id)}>علّم كإرسال</button>
                      ) : (
                        <span className="badge ok">اتبعتت</span>
                      )}
                    </div>
                  ) : null}
                </div>
              ))}
              {failed ? <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}>رسالة فشلت: {failed.error}</div> : null}
              <div className="sim-box">
                <input
                  className="input"
                  placeholder="رد العميل (مثال: 1)"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && sendReply(reply)}
                />
                <button className="btn sm" disabled={busy} onClick={() => sendReply(reply)}>إرسال</button>
              </div>
              <div className="small muted" style={{ marginTop: 6 }}>
                ده محاكي: بيسجّل رد العميل كأنه جالك على واتساب، وبيحدّث حالة الأوردر على طول.
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
