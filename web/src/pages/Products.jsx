import { useEffect, useRef, useState } from 'react';
import { api, money } from '../api.js';
import { Empty, Field, Modal, Thumb, toast } from '../components/ui.jsx';

const EMPTY = { title: '', description: '', price: '', stock: '', options: '', image: '', active: true };

async function fileToDataUrl(file, max = 900, quality = 0.82) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export default function Products() {
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null);

  async function load() {
    const d = await api('/products');
    setProducts(d.products);
  }
  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function remove(p) {
    if (!confirm(`تحذف "${p.title}"؟`)) return;
    await api(`/products/${p._id}`, { method: 'DELETE' });
    toast('اتحذف');
    load();
  }

  async function toggle(p) {
    await api(`/products/${p._id}`, { method: 'PATCH', body: { active: !p.active } });
    load();
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>المنتجات</h1>
          <div className="sub">{products.length} منتج في متجرك</div>
        </div>
        <button className="btn" onClick={() => setEditing({ ...EMPTY })}>+ ضيف منتج</button>
      </div>

      {products.length === 0 ? (
        <div className="card">
          <Empty icon="🛍️" title="متجرك فاضي" sub="ضيف أول منتج بصورة وسعر، وهيبان على لينك متجرك." action={<button className="btn" onClick={() => setEditing({ ...EMPTY })}>ضيف منتج</button>} />
        </div>
      ) : (
        <div className="grid-products">
          {products.map((p) => (
            <div className="pcard" key={p._id}>
              <Thumb src={p.imageUrl} label={p.title} />
              <div className="body">
                <div className="t">{p.title}</div>
                <div className="p">{money(p.price)} ج.م</div>
                <div className="s">
                  المخزون: {p.stock} {p.stock <= 2 ? '⚠️' : ''} {!p.active ? '· مخفي' : ''}
                </div>
                <div className="row-b">
                  <button className="btn ghost sm" onClick={() => setEditing(p)}>تعديل</button>
                  <button className="btn ghost sm" onClick={() => toggle(p)}>{p.active ? 'إخفاء' : 'إظهار'}</button>
                  <button className="btn danger sm" onClick={() => remove(p)}>حذف</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <ProductModal
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </>
  );
}

function ProductModal({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({
    ...initial,
    price: initial.price ?? '',
    stock: initial.stock ?? '',
    options: (initial.options || []).join(', '),
    image: initial.imageUrl ? '' : initial.image || '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState(initial.imageUrl || '');
  const fileRef = useRef(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function pickImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setForm((f) => ({ ...f, image: dataUrl }));
      setPreview(dataUrl);
    } catch {
      setErr('مقدرتش أقرأ الصورة، جرّب صورة تانية');
    }
  }

  async function save(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const body = {
        title: form.title,
        description: form.description,
        price: Number(form.price) || 0,
        stock: Number(form.stock) || 0,
        options: form.options.split(',').map((s) => s.trim()).filter(Boolean),
        active: form.active,
      };
      if (form.image) body.image = form.image;
      if (initial._id) await api(`/products/${initial._id}`, { method: 'PATCH', body });
      else await api('/products', { method: 'POST', body });
      toast('اتحفظ');
      onSaved();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={initial._id ? 'تعديل المنتج' : 'منتج جديد'} onClose={onClose}>
      {err ? <div className="err">{err}</div> : null}
      <form onSubmit={save}>
        <div className="uploader" onClick={() => fileRef.current?.click()} style={{ marginBottom: 14 }}>
          {preview ? <img src={preview} alt="" /> : <div className="small muted">اضغط تختار صورة المنتج<br /><span style={{ fontSize: 11 }}>بتتصغّر أوتوماتيك</span></div>}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImage} />
        </div>
        <Field label="اسم المنتج">
          <input className="input" value={form.title} onChange={set('title')} required placeholder="فستان صيفي كتان" />
        </Field>
        <Field label="الوصف (اختياري)">
          <textarea className="textarea" value={form.description} onChange={set('description')} placeholder="الخامة، المقاسات، أي تفاصيل مهمة" />
        </Field>
        <div className="row">
          <Field label="السعر (ج.م)">
            <input className="input" type="number" min="0" value={form.price} onChange={set('price')} required placeholder="450" />
          </Field>
          <Field label="المخزون">
            <input className="input" type="number" min="0" value={form.stock} onChange={set('stock')} placeholder="10" />
          </Field>
        </div>
        <Field label="المقاسات أو الألوان (اختياري)" hint="افصل بينهم بفاصلة: S, M, L">
          <input className="input" value={form.options} onChange={set('options')} placeholder="S, M, L" />
        </Field>
        <button className="btn block" disabled={busy} type="submit">{busy ? 'بيحفظ...' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}
