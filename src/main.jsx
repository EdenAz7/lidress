import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import './styles.css';
import { configured } from './lib/supabase.js';
import SiteGate from './components/SiteGate.jsx';
import { AuthProvider, RequireAuth, ProfileGate } from './lib/auth.jsx';
import { NotificationsProvider } from './lib/notifications.jsx';
import { FavoritesProvider } from './lib/favorites.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Catalog from './pages/Catalog.jsx';
import Swipe from './pages/Swipe.jsx';
import Listing from './pages/Listing.jsx';
import Book from './pages/Book.jsx';
import Favorites from './pages/Favorites.jsx';
import Orders from './pages/Orders.jsx';
import Rental from './pages/Rental.jsx';
import Closet from './pages/Closet.jsx';
import Editor from './pages/Editor.jsx';
import Profile from './pages/Profile.jsx';
import Notifications from './pages/Notifications.jsx';
import PublicProfile from './pages/PublicProfile.jsx';
import Welcome from './pages/Welcome.jsx';
import Reset from './pages/Reset.jsx';
import GetApp from './pages/GetApp.jsx';
import Chats from './pages/Chats.jsx';
import Support from './pages/Support.jsx';
import Faq from './pages/Faq.jsx';
import Settings from './pages/Settings.jsx';
import OwnerCalendar from './pages/OwnerCalendar.jsx';
import HowItWorks from './pages/HowItWorks.jsx';
import A11yMenu, { applyA11y } from './components/A11yMenu.jsx';
import { TopNav } from './components/ui.jsx';
import { registerServiceWorker } from './lib/install.js';
import { Accessibility, Terms } from './pages/Static.jsx';
import { lazy, Suspense } from 'react';
import { t } from './lib/i18n.js';
const AdminShell = lazy(() => import('./pages/admin/AdminShell.jsx'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function NotConfigured() {
  return (
    <div className="shell"><div className="page pad center-col">
      <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" style={{ width: 240 }} />
      <h1 className="h1">{t("האתר עוד לא מחובר למסד הנתונים")}</h1>
      <p className="muted">{t("צריך למלא את כתובת הפרויקט והמפתח בקובץ src/config.js.")}</p>
    </div></div>
  );
}

function App() {
  if (!configured) return <NotConfigured />;
  return (
    <SiteGate>
    <AuthProvider>
      <FavoritesProvider>
      <NotificationsProvider>
        <ScrollTop />
        <Routes>
          <Route path="/admin/*" element={<Suspense fallback={null}><AdminShell /></Suspense>} />
          <Route path="*" element={<div className="shell"><TopNav /><ProfileGate><Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/catalog" element={<Catalog />} />
            <Route path="/swipe" element={<Swipe />} />
            <Route path="/d/:id" element={<Listing />} />
            <Route path="/d/:id/book" element={<RequireAuth><Book /></RequireAuth>} />
            <Route path="/favorites" element={<RequireAuth><Favorites /></RequireAuth>} />
            <Route path="/orders" element={<RequireAuth><Orders /></RequireAuth>} />
            <Route path="/r/:id" element={<RequireAuth><Rental /></RequireAuth>} />
            <Route path="/closet" element={<RequireAuth><Closet /></RequireAuth>} />
            <Route path="/calendar" element={<RequireAuth><OwnerCalendar /></RequireAuth>} />
            <Route path="/publish" element={<RequireAuth><Editor /></RequireAuth>} />
            <Route path="/publish/:id" element={<RequireAuth><Editor /></RequireAuth>} />
            <Route path="/me" element={<Profile />} />
            <Route path="/u/:id" element={<PublicProfile />} />
            <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/reset" element={<Reset />} />
            <Route path="/app" element={<GetApp />} />
            <Route path="/chats" element={<RequireAuth><Chats /></RequireAuth>} />
            <Route path="/support" element={<Support />} />
            <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/how" element={<HowItWorks />} />
            <Route path="/accessibility" element={<Accessibility />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes></ProfileGate><A11yMenu /></div>} />
        </Routes>
      </NotificationsProvider>
      </FavoritesProvider>
    </AuthProvider>
    </SiteGate>
  );
}

registerServiceWorker();
applyA11y();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter><App /></HashRouter>
  </React.StrictMode>
);
