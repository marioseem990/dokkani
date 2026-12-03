import { useEffect, useState } from 'react';

export function Toaster() {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let t;
    const h = (e) => {
      setMsg(e.detail);
      clearTimeout(t);
      t = setTimeout(() => setMsg(''), 2800);
    };
    window.addEventListener('dokkani-toast', h);
    return () => window.removeEventListener('dokkani-toast', h);
  }, []);
  return msg ? <div className="toast">{msg}</div> : null;
}

export const toast = (m) => window.dispatchEvent(new CustomEvent('dokkani-toast', { detail: m }));

export function Badge({ tone = 'gray', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <div className="hint">{hint}</div> : null}
    </label>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <h2 style={{ fontSize: 19 }}>{title}</h2>
          <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon = '📦', title, sub, action }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      <div style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>{title}</div>
      {sub ? <div className="small" style={{ marginBottom: 12 }}>{sub}</div> : null}
      {action}
    </div>
  );
}

export function Thumb({ src, label, className = 'thumb' }) {
  return (
    <div className={className}>
      {src ? <img src={src} alt={label || ''} loading="lazy" /> : <span>{label ? label.slice(0, 1) : '🛍️'}</span>}
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" />;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('اتنسخ ✅');
  } catch {
    toast('مقدرتش أنسخ، انسخه بإيدك');
  }
}
