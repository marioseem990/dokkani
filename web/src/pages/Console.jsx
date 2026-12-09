import { useEffect, useState } from 'react';

const KEY = 'dokkani_admin_session';

// The admin session is an HttpOnly cookie: nothing secret is kept in the page.
async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/admin${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const e = new Error(data.error || 'error');
    e.status = res.status;
    throw e;
  }
  return data;
}

function Login({ onDone }) {
  const [f, setF] = useState({ email: '', password: '', code: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const body = { email: f.email, password: f.password };
      const c = f.code.trim();
      if (/^\d{6}$/.test(c.replace(/\s/g, ''))) body.code = c; else body.recoveryCode = c;
      const d = await call('/auth/login', { method: 'POST', body });
      sessionStorage.setItem(KEY, JSON.stringify({ email: d.email, exp: Date.now() + (d.expiresInMinutes || 20) * 60 * 1000 }));
      onDone();
    } catch (e2) {
      setErr(e2.status === 429 ? 'Too many attempts. Try later.' : 'Invalid credentials.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ maxWidth: 360, margin: '12vh auto', padding: 20 }} dir="ltr">
      <h2>Admin</h2>
      <form onSubmit={submit} className="stack" style={{ display: 'grid', gap: 10 }}>
        <input className="input" type="email" autoComplete="username" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <input className="input" inputMode="numeric" autoComplete="one-time-code" placeholder="Authenticator code or recovery code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        {err ? <div className="err">{err}</div> : null}
        <button className="btn" disabled={busy}>Sign in</button>
      </form>
    </div>
  );
}

function Panel({ session, onLogout }) {
  const [tab, setTab] = useState('sellers');
  const [rows, setRows] = useState(null);
  const [audit, setAudit] = useState(null);
  const [ov, setOv] = useState(null);
  const [plans, setPlans] = useState(null);
  const [detail, setDetail] = useState(null);
  const [days, setDays] = useState(30);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [left, setLeft] = useState(Math.max(0, Math.round((session.exp - Date.now()) / 1000)));

  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.round((session.exp - Date.now()) / 1000);
      setLeft(Math.max(0, s));
      if (s <= 0) onLogout();
    }, 1000);
    return () => clearInterval(t);
  }, [session.exp, onLogout]);

  async function run(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e.status === 401) onLogout();
      setErr(e.message);
      return null;
    }
  }
  const load = () => run(async () => setRows((await call('/sellers')).sellers));
  const loadAudit = () => run(async () => setAudit((await call('/audit')).entries));
  const loadOv = () => run(async () => setOv(await call('/overview')));
  const loadPlans = () => run(async () => setPlans((await call('/plans')).plans));
  const openDetail = (id) => run(async () => setDetail(await call(`/sellers/${id}/activity`)));
  async function savePlans() {
    const out = await run(() => call('/plans', { method: 'PUT', body: { plans } }));
    if (out) { setPlans(out.plans); loadAudit(); }
  }
  useEffect(() => { load(); loadAudit(); loadOv(); loadPlans(); }, []);

  async function decide(id, plan) {
    setBusy(id);
    setErr('');
    await run(() => call(`/sellers/${id}/plan`, { method: 'POST', body: { plan, days } }));
    await load();
    await loadAudit();
    setBusy('');
  }

  const shown = (rows || []).filter((r) => `${r.storeName} ${r.username} ${r.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');

  return (
    <div style={{ maxWidth: 980, margin: '30px auto', padding: 20 }} dir="ltr">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Admin console</h2>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <span className="small muted">{session.email} · session {mm}:{ss}</span>
          <button className="btn ghost sm" onClick={onLogout}>Sign out</button>
        </div>
      </div>
      <div className="row" style={{ gap: 8, margin: '12px 0' }}>
        <button className={`btn sm ${tab === 'sellers' ? '' : 'ghost'}`} onClick={() => setTab('sellers')}>Sellers and Pro</button>
        <button className={`btn sm ${tab === 'plans' ? '' : 'ghost'}`} onClick={() => setTab('plans')}>Plan definitions</button>
        <button className={`btn sm ${tab === 'audit' ? '' : 'ghost'}`} onClick={() => { setTab('audit'); loadAudit(); }}>Audit log</button>
      </div>
      {err ? <div className="err">{err}</div> : null}
      {ov ? (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          {[['Users', ov.users], ['Subscribed (Pro)', ov.subscribed], ['Free', ov.free], ['Total sold (EGP)', ov.soldTotal], ['Sold orders', ov.ordersSold], ['All orders', ov.ordersTotal], ['Products', ov.products], ['New users 30d', ov.newUsers30d], ['Orders 30d', ov.orders30d]].map(([k, v]) => (
            <div key={k} className="card" style={{ padding: 10, minWidth: 120 }}><div className="small muted">{k}</div><div style={{ fontSize: 22, fontWeight: 700 }}>{Number(v || 0).toLocaleString('en-US')}</div></div>
          ))}
        </div>
      ) : null}
      {detail ? (
        <div className="card" style={{ padding: 12, marginBottom: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b>{detail.seller.storeName} · {detail.seller.email}</b>
            <button className="btn ghost sm" onClick={() => setDetail(null)}>Close</button>
          </div>
          <div className="small muted">Read-only. Products {detail.products} · orders {detail.orders} · sold orders {detail.soldOrders} · sold EGP {detail.soldTotal} · last order {detail.lastOrderAt ? new Date(detail.lastOrderAt).toLocaleString() : '-'}</div>
          <div className="small">{detail.recentOrders.map((o) => `#${o.orderNumber} ${o.status} ${o.total}`).join(' | ')}</div>
        </div>
      ) : null}
      {tab === 'plans' ? (
        <div style={{ display: 'grid', gap: 10, maxWidth: 420 }}>
          {plans && Object.keys(plans).map((k) => (
            <div key={k} className="card" style={{ padding: 10, display: 'grid', gap: 6 }}>
              <b>{k}</b>
              <label className="small">Label<input className="input" value={plans[k].label} onChange={(e) => setPlans({ ...plans, [k]: { ...plans[k], label: e.target.value } })} /></label>
              <label className="small">Price (EGP)<input className="input" type="number" value={plans[k].price} onChange={(e) => setPlans({ ...plans, [k]: { ...plans[k], price: e.target.value } })} /></label>
              <label className="small">Days<input className="input" type="number" value={plans[k].days} onChange={(e) => setPlans({ ...plans, [k]: { ...plans[k], days: e.target.value } })} /></label>
            </div>
          ))}
          <button className="btn" onClick={savePlans}>Save plan definitions</button>
        </div>
      ) : null}
      {tab === 'sellers' ? (
        <>
          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <select className="select" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 130 }}>
              <option value={30}>30 days</option>
              <option value={365}>1 year</option>
            </select>
            <input className="input" placeholder="Search store or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Store</th><th>Email</th><th>Plan</th><th>Until</th><th>Products</th><th>Orders</th><th>Sold EGP</th><th>Last order</th><th>Review</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>{r.storeName}<div className="cell-sub">/s/{r.username}</div></td>
                    <td className="cell-sub">{r.email}</td>
                    <td>{r.plan === 'pro' ? <span className="badge ok">Pro</span> : <span className="badge gray">Free</span>}</td>
                    <td className="cell-sub">{r.proUntil ? new Date(r.proUntil).toLocaleDateString() : '-'}</td>
                    <td>{r.products}</td><td>{r.orders}</td><td>{r.soldTotal}</td>
                    <td className="cell-sub">{r.lastOrderAt ? new Date(r.lastOrderAt).toLocaleDateString() : '-'}</td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        <button className="btn ghost sm" onClick={() => openDetail(r.id)}>View</button>
                        <button className="btn sm" disabled={busy === r.id} onClick={() => decide(r.id, 'pro')}>Approve {days === 365 ? '1y' : '30d'}</button>
                        {r.plan === 'pro' ? <button className="btn ghost sm" disabled={busy === r.id} onClick={() => decide(r.id, 'free')}>Reject / end Pro</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : tab === 'audit' ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Target</th><th>Detail</th><th>IP</th></tr></thead>
            <tbody>
              {(audit || []).map((a) => (
                <tr key={a.id}>
                  <td className="cell-sub nowrap">{new Date(a.at).toLocaleString()}</td>
                  <td>{a.action}</td><td className="cell-sub">{a.actor}</td><td className="cell-sub">{a.target}</td><td className="cell-sub">{a.detail}</td><td className="cell-sub">{a.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export default function Console() {
  const read = () => {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      return s && s.exp > Date.now() ? s : null;
    } catch { return null; }
  };
  const [session, setSession] = useState(read);
  const logout = () => {
    sessionStorage.removeItem(KEY);
    setSession(null);
    call('/auth/logout', { method: 'POST' }).catch(() => {});
  };
  return session ? <Panel session={session} onLogout={logout} /> : <Login onDone={() => setSession(read())} />;
}
