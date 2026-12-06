import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import Landing from './pages/Landing.jsx';
import Auth from './pages/Auth.jsx';
import Storefront from './pages/Storefront.jsx';
import Layout from './pages/Layout.jsx';
import Overview from './pages/Overview.jsx';
import Orders from './pages/Orders.jsx';
import Products from './pages/Products.jsx';
import Settings from './pages/Settings.jsx';
import Upgrade from './pages/Upgrade.jsx';
import Console from './pages/Console.jsx';
import ConsoleSetup from './pages/ConsoleSetup.jsx';
import Ads from './pages/Ads.jsx';
import Stats from './pages/Stats.jsx';
import ChatWidget from './components/ChatWidget.jsx';
import { Toaster } from './components/ui.jsx';
import { hasSession } from './api.js';

function Guard({ children }) {
  return hasSession() ? children : <Navigate to="/login" replace />;
}

function StoreRoute() {
  const { username } = useParams();
  return <Storefront username={username} />;
}

export default function App() {
  return (
    <>
      <Toaster />
      <ChatWidget />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth mode="login" />} />
        <Route path="/signup" element={<Auth mode="signup" />} />
        <Route
          path="/app"
          element={
            <Guard>
              <Layout />
            </Guard>
          }
        >
          <Route index element={<Overview />} />
          <Route path="orders" element={<Orders />} />
          <Route path="products" element={<Products />} />
          <Route path="ads" element={<Ads />} />
          <Route path="stats" element={<Stats />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="/console" element={<Console />} />
        <Route path="/console/setup" element={<ConsoleSetup />} />
        <Route path="/upgrade" element={<Upgrade />} />
        <Route path="/s/:username" element={<StoreRoute />} />
        <Route path="/:username" element={<StoreRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
