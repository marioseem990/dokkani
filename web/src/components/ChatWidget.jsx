import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const GREETING = 'أهلاً 👋 أنا مساعد دكاني. اسألني عن فتح متجر، لينك المتجر، الأوردرات على واتساب، أو خطة برو.';

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: 'assistant', text: GREETING }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setErr('');
    const next = [...messages, { role: 'user', text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    try {
      const d = await api('/chat', { method: 'POST', body: { messages: next.slice(-8) } });
      setMessages([...next, { role: 'assistant', text: d.reply }]);
    } catch (e) {
      setErr(e.message);
      setMessages([...next, { role: 'assistant', text: 'مش قادر أرد دلوقتي. جرّب تاني بعد شوية.' }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        className={`chat-fab ${open ? 'on' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="مساعد دكاني"
      >
        {open ? '✕' : '💬'}
        {open ? null : <span className="chat-fab-t">مساعد دكاني</span>}
      </button>

      {open ? (
        <div className="chat-panel" role="dialog" aria-label="مساعد دكاني">
          <div className="chat-head">
            <span className="chat-dot" />
            <div>
              <div className="chat-title">مساعد دكاني</div>
              <div className="chat-sub">أسئلة عن المتجر والأوردرات وبرو</div>
            </div>
            <button className="chat-x" onClick={() => setOpen(false)} aria-label="إغلاق">✕</button>
          </div>

          <div className="chat-list" ref={listRef}>
            {messages.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role === 'user' ? 'me' : 'bot'}`}>
                {m.text}
              </div>
            ))}
            {busy ? <div className="chat-msg bot typing">بيكتب…</div> : null}
          </div>

          {err ? <div className="chat-err">{err}</div> : null}

          <div className="chat-input">
            <input
              className="input"
              placeholder="اكتب سؤالك…"
              value={input}
              maxLength={400}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send()}
            />
            <button className="btn sm" disabled={busy || !input.trim()} onClick={send}>إرسال</button>
          </div>
          <div className="chat-foot">إجابات من معلومات دكاني بس. لو محتاج مساعدة في متجر معيّن، كلم صاحبه على واتساب.</div>
        </div>
      ) : null}
    </>
  );
}
