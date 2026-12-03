import { useState } from 'react';

async function call(path, body, token) {
  const res = await fetch(`/api/admin${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  let d = {};
  try { d = await res.json(); } catch { d = {}; }
  if (!res.ok) throw new Error(d.error || 'error');
  return d;
}

// One-time admin setup. Needs the server-side bootstrap token. Closes for good once 2FA is enabled.
export default function ConsoleSetup() {
  const [f, setF] = useState({ token: '', email: '', password: '', code: '' });
  const [enroll, setEnroll] = useState('');
  const [sec, setSec] = useState(null);
  const [codes, setCodes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function go(fn) {
    setBusy(true);
    setErr('');
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const start = (e) => { e.preventDefault(); go(async () => {
    const d = await call('/bootstrap', { token: f.token, email: f.email, password: f.password });
    setEnroll(d.enrollToken);
    const s = await call('/2fa/setup', {}, d.enrollToken);
    setSec(s);
  }); };
  const verify = (e) => { e.preventDefault(); go(async () => {
    const d = await call('/2fa/verify', { code: f.code }, enroll);
    setCodes(d.recoveryCodes);
    setF({ token: '', email: '', password: '', code: '' });
  }); };

  return (
    <div style={{ maxWidth: 420, margin: '10vh auto', padding: 20 }} dir="ltr">
      <h2>Admin setup</h2>
      {codes ? (
        <div>
          <p>2FA is on. Save these recovery codes now. They are shown once.</p>
          <pre data-testid="recovery" style={{ userSelect: 'all' }}>{codes.join('\n')}</pre>
        </div>
      ) : sec ? (
        <form onSubmit={verify} style={{ display: 'grid', gap: 10 }}>
          <p>Add this key to an authenticator app, then enter the 6-digit code.</p>
          <code data-testid="totp-secret" style={{ userSelect: 'all', wordBreak: 'break-all' }}>{sec.secret}</code>
          <code style={{ userSelect: 'all', wordBreak: 'break-all', fontSize: 11 }}>{sec.otpauth}</code>
          <input className="input" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={f.code} onChange={set('code')} />
          {err ? <div className="err">{err}</div> : null}
          <button className="btn" disabled={busy}>Verify and enable</button>
        </form>
      ) : (
        <form onSubmit={start} style={{ display: 'grid', gap: 10 }}>
          <input className="input" type="password" placeholder="Setup token" autoComplete="off" value={f.token} onChange={set('token')} />
          <input className="input" type="email" placeholder="Admin email" autoComplete="username" value={f.email} onChange={set('email')} />
          <input className="input" type="password" placeholder="New password (16+ characters)" autoComplete="new-password" value={f.password} onChange={set('password')} />
          {err ? <div className="err">{err}</div> : null}
          <button className="btn" disabled={busy}>Continue</button>
        </form>
      )}
    </div>
  );
}
