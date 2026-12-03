import { useEffect, useMemo, useState } from 'react';
import { api, money, GOVS, PAYMENT_LABEL } from '../api.js';
import { Thumb } from '../components/ui.jsx';

export default function Storefront({ username }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [cart, setCart] = useState([]);
  const [sheet, setSheet] = useState(null);
  const [checkout, setCheckout] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api(`/public/${username}`)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [username]);

  const subtotal = useMemo(() => cart.reduce((s, i) => s + i.price * i.qty, 0), [cart]);
  const shipping = data?.store?.shippingFee || 0;
  const total = subtotal + (cart.length ? shipping : 0);

  function addToCart(product, variant, qty) {
    setCart((c) => {
      const key = `${product.id}|${variant}`;
      const found = c.find((i) => i.key === key);
      if (found) return c.map((i) => (i.key === key ? { ...i, qty: Math.min(i.qty + qty, product.stock) } : i));
      return [...c, { key, productId: product.id, title: product.title, price: product.price, qty, variant, stock: product.stock }];
    });
    setSheet(null);
  }

  if (err) {
    return (
      <div className="shop">
        <div className="empty" style={{ paddingTop: 80 }}>
          <div className="big">🔍</div>
          <div style={{ fontWeight: 700 }}>المتجر مش موجود</div>
          <div className="small">اتأكد من اللينك.</div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="shop">
        <div className="empty" style={{ paddingTop: 80 }}>بيحمّل...</div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="shop">
        <div className="success">
          <div className="tick">✓</div>
          <h1 style={{ fontSize: 22 }}>وصلنا أوردرك 🎉</h1>
          <p className="muted" style={{ marginTop: 8 }}>
            رقم الأوردر <b>#{done.orderNumber}</b> — الإجمالي <b>{money(done.total)} ج.م</b>
          </p>
          <p className="small muted" style={{ marginTop: 10, maxWidth: 320, marginInline: 'auto' }}>
            هيوصلك رسالة واتساب من {data.store.storeName} لتأكيد الأوردر. لو محتاج تعدّل حاجة رد على الرسالة.
          </p>
          <button className="btn ghost" style={{ marginTop: 22 }} onClick={() => { setDone(null); setCart([]); }}>
            رجوع للمتجر
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="shop">
      <div className="shop-head">
        <picture>
          <source media="(max-width: 699px)" srcSet="/brand/svg/dokkany-mark-mono.svg" />
          <img className="shop-brand" src="/brand/svg/dokkany-lockup-horizontal.svg" alt="دكاني" />
        </picture>
        <div className="av">{data.store.storeName.slice(0, 1)}</div>
        <h1>{data.store.storeName}</h1>
        {data.store.bio ? <div className="bio">{data.store.bio}</div> : null}
        <div className="ship">🚚 الشحن {money(shipping)} ج.م لكل المحافظات</div>
      </div>

      {data.products.length === 0 ? (
        <div className="empty">
          <div className="big">🛍️</div>
          <div>لسه مفيش منتجات معروضة.</div>
        </div>
      ) : (
        <div className="shop-grid">
          {data.products.map((p) => (
            <div className="shop-item" key={p.id} onClick={() => setSheet(p)}>
              <Thumb src={p.imageUrl} label={p.title} />
              <div className="b">
                <div className="t">{p.title}</div>
                <div className="p">{money(p.price)} ج.م</div>
                {p.stock <= 0 ? <div className="s" style={{ color: 'var(--danger)' }}>خلص</div> : p.stock <= 3 ? <div className="s">آخر {p.stock} قطع</div> : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {data.store.poweredBy ? (
        <div className="shop-foot">
          <a href="/" className="powered">مدعوم بدكاني · اعمل متجرك مجاناً</a>
        </div>
      ) : null}

      {cart.length > 0 ? (
        <div style={{ position: 'sticky', bottom: 0, background: '#fff', borderTop: '1px solid var(--line)', padding: 12 }}>
          <button className="btn block" onClick={() => setCheckout(true)}>
            إتمام الأوردر · {money(total)} ج.م ({cart.reduce((s, i) => s + i.qty, 0)} قطعة)
          </button>
        </div>
      ) : null}

      {sheet ? <ProductSheet product={sheet} onClose={() => setSheet(null)} onAdd={addToCart} /> : null}
      {checkout ? (
        <Checkout
          store={data.store}
          cart={cart}
          subtotal={subtotal}
          shipping={shipping}
          total={total}
          onClose={() => setCheckout(false)}
          onDone={(res) => { setCheckout(false); setDone(res); }}
        />
      ) : null}
    </div>
  );
}

function ProductSheet({ product, onClose, onAdd }) {
  const [variant, setVariant] = useState(product.options?.[0] || '');
  const [qty, setQty] = useState(1);
  const soldOut = product.stock <= 0;

  return (
    <div className="shop-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="inner">
        <div className="modal-head">
          <h2 style={{ fontSize: 18 }}>{product.title}</h2>
          <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        <Thumb src={product.imageUrl} label={product.title} className="thumb" />
        <div style={{ marginTop: 12, fontWeight: 800, fontSize: 20, color: 'var(--brand-dark)' }}>{money(product.price)} ج.م</div>
        {product.description ? <p className="small muted" style={{ marginTop: 6 }}>{product.description}</p> : null}

        {product.options?.length ? (
          <>
            <div className="small" style={{ fontWeight: 700, marginTop: 14 }}>اختار المقاس</div>
            <div className="opt-list">
              {product.options.map((o) => (
                <button key={o} className={`opt ${variant === o ? 'active' : ''}`} onClick={() => setVariant(o)}>{o}</button>
              ))}
            </div>
          </>
        ) : null}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '14px 0' }}>
          <span className="small" style={{ fontWeight: 700 }}>الكمية</span>
          <div className="qty">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
            <span>{qty}</span>
            <button onClick={() => setQty((q) => Math.min(product.stock, q + 1))}>+</button>
          </div>
        </div>

        <div className="sticky-cta">
          <button className="btn block" disabled={soldOut} onClick={() => onAdd(product, variant, qty)}>
            {soldOut ? 'خلص من المخزن' : 'أضف للسلة'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Checkout({ store, cart, subtotal, shipping, total, onClose, onDone }) {
  const [form, setForm] = useState({ customerName: '', customerPhone: '', governorate: 'الإسكندرية', customerAddress: '', note: '', paymentMethod: 'cod' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const res = await api(`/public/${store.username}/orders`, {
        method: 'POST',
        body: { ...form, items: cart.map((i) => ({ productId: i.productId, qty: i.qty, variant: i.variant })) },
      });
      onDone(res);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shop-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="inner">
        <div className="modal-head">
          <h2 style={{ fontSize: 18 }}>إتمام الأوردر</h2>
          <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>

        <div className="od-items" style={{ marginBottom: 14 }}>
          {cart.map((i) => (
            <div className="od-item" key={i.key}>
              <span>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.qty}</span>
              <span className="nowrap">{money(i.price * i.qty)} ج.م</span>
            </div>
          ))}
          <div className="od-item"><span className="muted">الشحن</span><span>{money(shipping)} ج.م</span></div>
          <div className="od-item"><span style={{ fontWeight: 800 }}>الإجمالي</span><span style={{ fontWeight: 800 }}>{money(total)} ج.م</span></div>
        </div>

        {err ? <div className="err">{err}</div> : null}

        <form onSubmit={submit}>
          <label className="field">
            <span>اسمك</span>
            <input className="input" value={form.customerName} onChange={set('customerName')} required />
          </label>
          <label className="field">
            <span>رقم الموبايل (واتساب)</span>
            <input className="input" value={form.customerPhone} onChange={set('customerPhone')} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" required />
          </label>
          <div className="row">
            <label className="field">
              <span>المحافظة</span>
              <select className="select" value={form.governorate} onChange={set('governorate')}>
                {GOVS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            <span>العنوان بالتفصيل</span>
            <textarea className="textarea" value={form.customerAddress} onChange={set('customerAddress')} placeholder="الشارع، العمارة، الدور، علامة مميزة" required />
          </label>
          <label className="field">
            <span>طريقة الدفع</span>
            <select className="select" value={form.paymentMethod} onChange={set('paymentMethod')}>
              <option value="cod">{PAYMENT_LABEL.cod}</option>
              <option value="instapay">{PAYMENT_LABEL.instapay}</option>
              <option value="vodafone_cash">{PAYMENT_LABEL.vodafone_cash}</option>
            </select>
          </label>
          <label className="field">
            <span>ملاحظة (اختياري)</span>
            <input className="input" value={form.note} onChange={set('note')} placeholder="مثال: كلمني قبل التسليم" />
          </label>
          <button className="btn block" disabled={busy} type="submit">{busy ? 'بيبعت...' : `أكّد الأوردر · ${money(total)} ج.م`}</button>
          <p className="small muted center" style={{ marginTop: 10 }}>هنبعتلك رسالة واتساب تأكيد على نفس الرقم.</p>
        </form>
      </div>
    </div>
  );
}
