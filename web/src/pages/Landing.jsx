import { Link } from 'react-router-dom';
import { Logo, BRAND_TAGLINE } from '../brand.jsx';

const DEMO_PHOTOS = ['/demo/p1.jpg', '/demo/p2.jpg', '/demo/p3.jpg', '/demo/p4.jpg', '/demo/p5.jpg', '/demo/p6.jpg'];

const STEPS = [
  {
    n: '١',
    title: 'اعمل متجرك',
    body: 'سجّل في دقيقة، ارفع صور منتجاتك وحط السعر والمقاسات. من غير كود ولا إعدادات.',
  },
  {
    n: '٢',
    title: 'حط اللينك في البايو',
    body: 'لينك قصير زي dokkani.com/اسمك تحطه في بايو انستجرام أو فيسبوك، والعميل يفتح المتجر على طول.',
  },
  {
    n: '٣',
    title: 'استقبل الأوردرات على واتساب',
    body: 'كل أوردر بيوصلك على واتساب برسالة تأكيد جاهزة، والعميل يأكّد أو يلغي بضغطة.',
  },
];

const FREE_FEATURES = [
  'متجر بلينك واحد خاص بيك',
  'منتجات بصور وأسعار ومقاسات',
  'أوردرات على واتساب مع رسالة تأكيد جاهزة',
  'متابعة الحالة والمخزون من لوحة واحدة',
  'الدفع عند الاستلام أو انستاباي أو فودافون كاش',
];

export default function Landing() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="container lp-nav-in">
          <Logo size={32} />
          <nav className="lp-links">
            <a href="#how">إزاي بيشتغل</a>
            <a href="#preview">شكل المتجر</a>
            <a href="#pricing">السعر</a>
          </nav>
          <div className="lp-nav-cta">
            <Link className="btn ghost sm" to="/login">دخول</Link>
            <Link className="btn sm" to="/signup">ابدأ مجاناً</Link>
          </div>
        </div>
      </header>

      <section className="lp-hero">
        <div className="container lp-hero-in">
          <div className="lp-hero-copy">
            <span className="lp-eyebrow">للبائعين على انستجرام وفيسبوك</span>
            <h1>
              متجرك كله في <span className="hl">لينك واحد</span>.
            </h1>
            <p className="lp-lead">
              اعمل صفحة منتجاتك في دقايق، حط اللينك في البايو، وكل أوردر يوصلك على واتساب
              برسالة تأكيد جاهزة للإرسال. من غير كارت ومن غير كود.
            </p>
            <div className="lp-cta">
              <Link className="btn lg" to="/signup">ابدأ متجرك مجاناً</Link>
              <Link className="btn ghost lg" to="/demo">شوف متجر تجريبي</Link>
            </div>
            <p className="lp-note">مجاني تماماً في النسخة الأولى · بيشتغل من الموبايل · من غير أي رسوم شهرية</p>
          </div>

          <div className="lp-hero-art" aria-hidden="true">
            <div className="lp-phone">
              <div className="lp-phone-screen">
                <div className="lp-shop-head">
                  <span className="lp-shop-av">ن</span>
                  <div className="lp-shop-name">نورا ستايل</div>
                  <div className="lp-shop-bio">هدوم وإكسسوارات بنختارها بإيدنا</div>
                </div>
                <div className="lp-shop-grid">
                  {DEMO_PHOTOS.slice(0, 4).map((src, i) => (
                    <div className="lp-shop-card" key={src}>
                      <img src={src} alt="" loading="lazy" />
                      <div className="lp-shop-meta">
                        <span>{['فستان كتان', 'تيشيرت أوفر سايز', 'حقيبة جلد', 'طقم فضة'][i]}</span>
                        <b>{[450, 220, 380, 290][i]} ج.م</b>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="lp-shop-cta">أضف للسلة</div>
              </div>
            </div>
            <div className="lp-bubble">
              <span className="lp-bubble-title">واتساب · رسالة التأكيد</span>
              أهلاً منة الله 👋 أوردرك من نورا ستايل وصلنا: #1001 — 890 ج.م. للتأكيد رد بـ 1
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="how">
        <div className="container">
          <div className="lp-section-head">
            <h2>تلات خطوات، وبس</h2>
            <p>من غير ما تتعلم أي حاجة جديدة. لو بتعرف ترفع صورة على انستجرام، هتعرف تعمل متجر.</p>
          </div>
          <div className="lp-steps">
            {STEPS.map((s) => (
              <article className="lp-step" key={s.n}>
                <span className="lp-step-n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section alt" id="preview">
        <div className="container lp-preview-in">
          <div className="lp-preview-copy">
            <h2>شكل المتجر على موبايل العميل</h2>
            <p>
              صفحة واحدة، سريعة، عربي من اليمين للشمال، وصور منتجاتك هي البطل. العميل يختار
              المقاس، يحط اسمه ورقمه وعنوانه، ويأكد الأوردر في أقل من دقيقة.
            </p>
            <ul className="lp-ticks">
              <li>يشتغل على أي موبايل من غير تطبيق</li>
              <li>العميل يدفع عند الاستلام أو انستاباي أو فودافون كاش</li>
              <li>المخزون بيقل تلقائياً مع كل أوردر</li>
            </ul>
            <Link className="btn ghost" to="/demo">افتح المتجر التجريبي</Link>
          </div>
          <div className="lp-preview-grid">
            {DEMO_PHOTOS.map((src) => (
              <div className="lp-preview-tile" key={src}>
                <img src={src} alt="" loading="lazy" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="pricing">
        <div className="container">
          <div className="lp-section-head">
            <h2>السعر</h2>
            <p>النسخة الأولى مجانية بالكامل. مفيش كارت، مفيش تجربة محددة بأيام.</p>
          </div>
          <div className="lp-plans">
            <article className="lp-plan featured">
              <div className="lp-plan-tag">متاح دلوقتي</div>
              <h3>مجاني</h3>
              <div className="lp-price">مجاني</div>
              <ul className="lp-ticks">
                {FREE_FEATURES.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <Link className="btn block" to="/signup">ابدأ دلوقتي</Link>
            </article>
            <article className="lp-plan">
              <div className="lp-plan-tag soon">خصم خاص</div>
              <h3>خطة المحترفين</h3>
              <div className="lp-price">
                ١٤٩ <span>ج.م / شهر</span>
                <span style={{ textDecoration: 'line-through', color: '#9ca3af', fontSize: 15, marginInlineStart: 8 }}>٢٥٠</span>
              </div>
              <ul className="lp-ticks muted-ticks">
                <li>إرسال تلقائي على واتساب من غير ضغطة</li>
                <li>تقارير مبيعات وأفضل المنتجات</li>
                <li>أكثر من لينك وأكثر من متجر</li>
              </ul>
              <Link className="btn ghost block" to="/signup">سجّل وخلينا نبلغك</Link>
            </article>
          </div>
        </div>
      </section>

      <section className="lp-final">
        <div className="container lp-final-in">
          <h2>جاهز تفتح متجرك؟</h2>
          <p>دقيقة واحدة وتلاقي لينك متجرك جاهز تحطه في البايو.</p>
          <Link className="btn lg on-dark" to="/signup">اعمل متجرك مجاناً</Link>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="container lp-footer-in">
          <Logo size={26} />
          <span className="small">{BRAND_TAGLINE} — صُنع في مصر</span>
          <nav className="lp-links small">
            <Link to="/demo">متجر تجريبي</Link>
            <Link to="/login">دخول</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
