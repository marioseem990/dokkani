import { Link } from 'react-router-dom';

export default function Landing() {
  return (
    <div className="landing">
      <div className="container">
        <div className="nav">
          <div className="logo">
            <span className="mark">د</span> دكاني
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="btn ghost sm" to="/login">دخول</Link>
            <Link className="btn sm" to="/signup">اعمل متجرك</Link>
          </div>
        </div>

        <section className="hero">
          <div>
            <h1>
              متجرك أونلاين
              <br />
              في لينك واحد
            </h1>
            <p className="lead">
              بدل ما تبيع في الرسايل ودفتر الأوردرات: اعمل صفحة منتجاتك في دقيقة، حط اللينك في البايو،
              والأوردرات تيجي لك على واتساب.
            </p>
            <div className="cta">
              <Link className="btn" to="/signup">اعمل متجرك مجاناً</Link>
              <Link className="btn ghost" to="/demo">شوف متجر تجريبي</Link>
            </div>
            <div className="trust">
              <span>✓ بدون كارت بنك</span>
              <span>✓ لينك جاهز في دقيقة</span>
              <span>✓ الأوردرات على واتساب</span>
            </div>
          </div>

          <div className="phone-frame">
            <div className="screen">
              <div style={{ background: 'linear-gradient(160deg,#a9502f,#8a3f24)', color: '#fff', padding: '18px 14px' }}>
                <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.18)', display: 'grid', placeItems: 'center', fontWeight: 800, marginBottom: 8 }}>ن</div>
                <div style={{ fontWeight: 800, fontSize: 17 }}>نورا ستايل</div>
                <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 3 }}>هدوم وإكسسوارات بنختارها بإيدنا</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: 10 }}>
                {[
                  ['فستان صيفي كتان', '450 ج.م'],
                  ['تيشيرت أوفر سايز', '220 ج.م'],
                  ['حقيبة كتف جلد', '380 ج.م'],
                  ['إيشارب حرير', '150 ج.م'],
                ].map(([t, p]) => (
                  <div key={t} style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
                    <div style={{ aspectRatio: '1/1', background: 'linear-gradient(135deg,#f8f0e6,#fdfaf5)' }} />
                    <div style={{ padding: '7px 8px 9px' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700 }}>{t}</div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--brand-dark)' }}>{p}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="features">
          <div className="feature">
            <div className="ico">🔗</div>
            <h3>لينك واحد في البايو</h3>
            <p>صفحة سريعة تفتح من الموبايل، منتجاتك بصورها وأسعارها ومقاساتها، والعميل يطلب من غير حساب.</p>
          </div>
          <div className="feature">
            <div className="ico">💬</div>
            <h3>أوردرات على واتساب</h3>
            <p>كل أوردر جديد يوصلك رسالة على واتساب، والعميل يستلم رسالة تأكيد يرد عليها بـ 1 أو 2.</p>
          </div>
          <div className="feature">
            <div className="ico">📦</div>
            <h3>مخزون وفلوس في مكان واحد</h3>
            <p>المخزون ينقص لوحده مع كل أوردر، وتشوف المبيعات وطريقة الدفع: كاش عند الاستلام، انستاباي، فودافون كاش.</p>
          </div>
        </section>

        <section>
          <h2 style={{ fontSize: 24, marginBottom: 6 }}>إزاي بيشتغل؟</h2>
          <p className="muted" style={{ marginBottom: 18 }}>تلات خطوات، مش محتاج مبرمج ولا متجر إلكتروني معقد.</p>
          <div className="steps">
            <div className="step"><b>1</b>اعمل حساب باسم متجرك واختار لينكك.</div>
            <div className="step"><b>2</b>ضيف منتجاتك بصورة وسعر ومقاسات.</div>
            <div className="step"><b>3</b>حط اللينك في البايو واستقبل الأوردرات.</div>
          </div>
        </section>

        <div className="footer">
          <div className="logo" style={{ fontSize: 16 }}>
            <span className="mark" style={{ width: 26, height: 26, fontSize: 14, borderRadius: 8 }}>د</span> دكاني
          </div>
          <div>اتعمل لمتاجر مصر · الأوردرات على واتساب · بدون عمولة على البيعة</div>
        </div>
      </div>
    </div>
  );
}
