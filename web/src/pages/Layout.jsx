import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api, setToken } from '../api.js';
import { Logo } from '../brand.jsx';
import { IconChart, IconReceipt, IconBag, IconSettings, IconKey, IconSparkle, IconStats } from '../icons.jsx';

export default function Layout() {
  const nav = useNavigate();
  const [seller, setSeller] = useState(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    api('/me')
      .then((d) => setSeller(d.seller))
      .catch((e) => {
        if (e.status === 401) {
          setToken('');
          nav('/login', { replace: true });
        } else setFailed(e.message);
      });
  }, [nav]);

  function logout() {
    setToken('');
    nav('/login', { replace: true });
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <Logo size={48} />
        </div>
        <nav>
          <NavLink to="/app" end><IconChart /> <span>نظرة عامة</span></NavLink>
          <NavLink to="/app/orders"><IconReceipt /> <span>الأوردرات</span></NavLink>
          <NavLink to="/app/products"><IconBag /> <span>المنتجات</span></NavLink>
          <NavLink to="/app/stats"><IconStats /> <span>إحصائيات</span></NavLink>
          <NavLink to="/app/ads"><IconSparkle /> <span>إعلاني</span></NavLink>
          <NavLink to="/app/settings"><IconSettings /> <span>الإعدادات</span></NavLink>
          {seller?.isAdmin ? <NavLink to="/app/admin"><IconKey /> <span>الخطط</span></NavLink> : null}
        </nav>
        <div className="store">
          {seller ? (
            <>
              <div className="name">{seller.storeName}</div>
              <a href={`/s/${seller.username}`} target="_blank" rel="noreferrer">
                /s/{seller.username} ↗
              </a>
              <button className="btn ghost sm" style={{ marginTop: 10, width: '100%' }} onClick={logout}>
                خروج
              </button>
            </>
          ) : (
            <span className="muted small">{failed || 'بيحمّل...'}</span>
          )}
        </div>
      </aside>
      <main className="main">
        <Outlet context={{ seller, setSeller }} />
      </main>
    </div>
  );
}
