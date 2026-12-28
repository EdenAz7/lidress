import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Suspense, useEffect } from 'react';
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
import Favorites from './pages/Favorites.jsx';
import Orders from './pages/Orders.jsx';
import Closet from './pages/Closet.jsx';
import Profile from './pages/Profile.jsx';
import Notifications from './pages/Notifications.jsx';
import PublicProfile from './pages/PublicProfile.jsx';
import Welcome from './pages/Welcome.jsx';
import Reset from './pages/Reset.jsx';
import Confirm from './pages/Confirm.jsx';
import GetApp from './pages/GetApp.jsx';
import Chats from './pages/Chats.jsx';
import Question from './pages/Question.jsx';
import Support from './pages/Support.jsx';
import Cancel from './pages/Cancel.jsx';
import Faq from './pages/Faq.jsx';
import Settings from './pages/Settings.jsx';
import HowItWorks from './pages/HowItWorks.jsx';
import Unsubscribe from './pages/Unsubscribe.jsx';
import Landing from './pages/Landing.jsx';
import NotFound from './pages/NotFound.jsx';
import A11yMenu, { applyA11y } from './components/A11yMenu.jsx';
import { Loader, TopNav } from './components/ui.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Tour from './components/Tour.jsx';
import CookieNotice from './components/CookieNotice.jsx';
import { OfflineBar, RouteTitle, SkipLink } from './components/PageFrame.jsx';
import { lazyPage } from './lib/lazyPage.js';
import { watchErrors } from './lib/errors.js';
import { rememberPage } from './lib/previousPage.js';
import { registerServiceWorker } from './lib/install.js';
import { Accessibility, Terms } from './pages/Static.jsx';
import { LANDING } from './lib/landing.js';
import { t } from './lib/i18n.js';

// The heavier pages load on their own, so the first page opens faster.
const later = {
  book: () => import('./pages/Book.jsx'),
  rental: () => import('./pages/Rental.jsx'),
  editor: () => import('./pages/Editor.jsx'),
  calendar: () => import('./pages/OwnerCalendar.jsx'),
};
const Book = lazyPage(later.book);
const Rental = lazyPage(later.rental);
const Editor = lazyPage(later.editor);
const OwnerCalendar = lazyPage(later.calendar);
const AdminShell = lazyPage(() => import('./pages/admin/AdminShell.jsx'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); rememberPage(pathname); }, [pathname]);
  return null;
}

// Addresses used to look like li-dress.com/#/r/123. Emails and phone notifications that were already sent, and
// links people saved, still do: open the same page at its address of today.
const oldAddress = () => (window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : '');
function OldLinks() {
  const nav = useNavigate();
  useEffect(() => {
    const go = () => { const to = oldAddress(); if (to) nav(to, { replace: true }); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [nav]);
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

function Site() {
  const { pathname } = useLocation();
  return (
    <div className="shell">
      <SkipLink />
      <TopNav />
      <OfflineBar />
      <ErrorBoundary where={pathname}><Suspense fallback={<Loader />}><ProfileGate><Routes>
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
        <Route path="/confirm" element={<Confirm />} />
        <Route path="/app" element={<GetApp />} />
        <Route path="/chats" element={<RequireAuth><Chats /></RequireAuth>} />
        <Route path="/q/:id" element={<RequireAuth><Question /></RequireAuth>} />
        <Route path="/support" element={<Support key="support" />} />
        <Route path="/contact" element={<Support key="contact" contact />} />
        <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
        <Route path="/unsubscribe/:token" element={<Unsubscribe />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/how" element={<HowItWorks />} />
        <Route path="/accessibility" element={<Accessibility />} />
        <Route path="/cancel" element={<Cancel />} />
        <Route path="/terms" element={<Terms />} />
        {LANDING.map((p) => <Route key={p.path} path={p.path} element={<Landing />} />)}
        <Route path="*" element={<NotFound />} />
      </Routes></ProfileGate></Suspense></ErrorBoundary>
      <Tour />
      <A11yMenu />
      <CookieNotice />
    </div>
  );
}

export function App() {
  if (!configured) return <NotConfigured />;
  return (
    <SiteGate>
    <AuthProvider>
      <FavoritesProvider>
      <NotificationsProvider>
        <ScrollTop />
        <OldLinks />
        <RouteTitle />
        <Routes>
          <Route path="/admin/*" element={<ErrorBoundary><Suspense fallback={null}><AdminShell /></Suspense></ErrorBoundary>} />
          <Route path="*" element={<Site />} />
        </Routes>
      </NotificationsProvider>
      </FavoritesProvider>
    </AuthProvider>
    </SiteGate>
  );
}

export function start() {
  watchErrors();
  if (oldAddress()) window.history.replaceState(null, '', oldAddress());
  registerServiceWorker();
  applyA11y();
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary><BrowserRouter><App /></BrowserRouter></ErrorBoundary>
    </React.StrictMode>
  );
  document.documentElement.classList.remove('wait');
  // fetch the other pages quietly once this one is up, so they open at once
  setTimeout(() => { if (configured) Object.values(later).forEach((load) => load().catch(() => {})); }, 4000);
}
